import Foundation

enum ChophimHlsManifestRewriter {
  static func rewrite(
    _ rawManifest: String,
    baseURL: URL,
    makeURL: (URL, String) -> URL?
  ) -> String {
    // The web player shows a pre-roll ad that is spliced into the playlist
    // behind #EXT-X-DISCONTINUITY. AVPlayer is much stricter than hls.js about
    // those blocks (different host, codec or tracks), so drop them up front.
    let manifest = stripAds(rawManifest, baseURL: baseURL)
    let lines = manifest.components(separatedBy: .newlines)
    var output: [String] = []
    output.reserveCapacity(lines.count)
    var expectingVariant = false
    var maxDuration: Double = 0

    for line in lines {
      let trimmed = line.trimmingCharacters(in: .whitespaces)

      if trimmed.hasPrefix("#EXTINF:") {
        maxDuration = Swift.max(maxDuration, extinfDuration(trimmed))
        output.append(line)
        continue
      }

      if trimmed.hasPrefix("#EXT-X-STREAM-INF:") {
        expectingVariant = true
        output.append(line)
        continue
      }

      if trimmed.hasPrefix("#EXT-X-I-FRAME-STREAM-INF:") {
        output.append(
          rewriteURIAttribute(in: line, kind: "manifest", baseURL: baseURL, makeURL: makeURL)
        )
        continue
      }

      if trimmed.hasPrefix("#EXT-X-MEDIA:") {
        output.append(
          rewriteURIAttribute(in: line, kind: "manifest", baseURL: baseURL, makeURL: makeURL)
        )
        continue
      }

      if trimmed.hasPrefix("#EXT-X-KEY:") || trimmed.hasPrefix("#EXT-X-SESSION-KEY:") {
        output.append(
          rewriteURIAttribute(in: line, kind: "key", baseURL: baseURL, makeURL: makeURL)
        )
        continue
      }

      if trimmed.hasPrefix("#EXT-X-MAP:") {
        output.append(
          rewriteURIAttribute(in: line, kind: "init", baseURL: baseURL, makeURL: makeURL)
        )
        continue
      }

      if trimmed.hasPrefix("#EXT-X-PART:") || trimmed.hasPrefix("#EXT-X-PRELOAD-HINT:") {
        output.append(
          rewriteURIAttribute(in: line, kind: "segment", baseURL: baseURL, makeURL: makeURL)
        )
        continue
      }

      if trimmed.hasPrefix("#EXT-X-SESSION-DATA:") || trimmed.hasPrefix("#EXT-X-DATERANGE:") {
        output.append(
          rewriteURIAttribute(in: line, kind: "asset", baseURL: baseURL, makeURL: makeURL)
        )
        continue
      }

      if !trimmed.isEmpty && !trimmed.hasPrefix("#") {
        let kind = expectingVariant ? "manifest" : "segment"
        expectingVariant = false
        output.append(
          wrappedURI(trimmed, kind: kind, baseURL: baseURL, makeURL: makeURL)
        )
        continue
      }

      output.append(line)
    }

    // RFC 8216 requires EXT-X-TARGETDURATION to be at least the rounded
    // duration of every segment. Loadvid sometimes emits one segment slightly
    // longer than the advertised target; AVFoundation is stricter than hls.js
    // and stalls on such playlists, so raise the target instead of rejecting.
    let requiredTarget = Int(ceil(maxDuration))
    if requiredTarget > 0 {
      let targetPrefix = "#EXT-X-TARGETDURATION:"
      if let index = output.firstIndex(where: {
        $0.trimmingCharacters(in: .whitespaces).hasPrefix(targetPrefix)
      }) {
        let existing = Int(
          output[index]
            .trimmingCharacters(in: .whitespaces)
            .dropFirst(targetPrefix.count)
        ) ?? 0
        if existing < requiredTarget {
          output[index] = "\(targetPrefix)\(requiredTarget)"
        }
      } else {
        let insertAt = output.firstIndex(where: {
          $0.trimmingCharacters(in: .whitespaces).hasPrefix("#EXTM3U")
        }).map { $0 + 1 } ?? 0
        output.insert("\(targetPrefix)\(requiredTarget)", at: insertAt)
      }
    }

    return output.joined(separator: "\n")
  }

  // MARK: - Ad stripping

  /// Ad blocks longer than this are never removed, so real content that
  /// happens to sit in a different directory is not cut by mistake.
  private static let maxAdDuration: Double = 180

  private struct Block {
    var lines: [String] = []
    var duration: Double = 0
    var segmentCount = 0
    /// Host + directory of the first segment.
    var signature: String?
  }

  /// Removes short blocks (split by #EXT-X-DISCONTINUITY) whose segments live
  /// on a different host or directory than the main feature. Returns the input
  /// untouched when it is not a media playlist or no ad block is detected.
  static func stripAds(_ manifest: String, baseURL: URL) -> String {
    let lines = manifest.components(separatedBy: .newlines)
    let trimmedLines = lines.map { $0.trimmingCharacters(in: .whitespaces) }

    guard !trimmedLines.contains(where: { $0.hasPrefix("#EXT-X-STREAM-INF:") }),
          trimmedLines.contains("#EXT-X-DISCONTINUITY") else {
      return manifest
    }

    var preamble: [String] = []
    var tail: [String] = []
    var blocks: [Block] = []
    var current = Block()
    var started = false
    var pendingDuration: Double = 0

    for (index, line) in lines.enumerated() {
      let trimmed = trimmedLines[index]

      if trimmed == "#EXT-X-ENDLIST" {
        tail.append(line)
        continue
      }

      if trimmed == "#EXT-X-DISCONTINUITY" {
        if !current.lines.isEmpty {
          blocks.append(current)
          current = Block()
        }
        continue
      }

      if !started {
        if trimmed.hasPrefix("#EXTINF:") {
          started = true
        } else {
          preamble.append(line)
          continue
        }
      }

      current.lines.append(line)

      if trimmed.hasPrefix("#EXTINF:") {
        pendingDuration = extinfDuration(trimmed)
      } else if !trimmed.isEmpty && !trimmed.hasPrefix("#") {
        current.segmentCount += 1
        current.duration += pendingDuration
        pendingDuration = 0
        if current.signature == nil {
          current.signature = signature(of: trimmed, baseURL: baseURL)
        }
      }
    }
    if !current.lines.isEmpty {
      blocks.append(current)
    }

    guard blocks.count > 1 else {
      return manifest
    }

    var weight: [String: Double] = [:]
    for block in blocks {
      if let signature = block.signature {
        weight[signature, default: 0] += block.duration
      }
    }
    guard let main = weight.max(by: { $0.value < $1.value })?.key else {
      return manifest
    }

    let keep = blocks.map { block -> Bool in
      guard let signature = block.signature else { return true }
      return signature == main || block.duration > maxAdDuration
    }
    guard keep.contains(false), keep.contains(true) else {
      return manifest
    }

    // Keys and init maps stay in effect across discontinuities, so a dropped
    // block may have been the one that declared what a kept block relies on.
    var output = preamble
    var stateKey = lastTag("#EXT-X-KEY", in: preamble)
    var stateMap = lastTag("#EXT-X-MAP", in: preamble)
    var emittedKey = stateKey
    var emittedMap = stateMap
    var emittedAny = false

    for (index, block) in blocks.enumerated() {
      let startKey = stateKey
      let startMap = stateMap
      if let key = lastTag("#EXT-X-KEY", in: block.lines) { stateKey = key }
      if let map = lastTag("#EXT-X-MAP", in: block.lines) { stateMap = map }

      guard keep[index] else { continue }

      if emittedAny {
        output.append("#EXT-X-DISCONTINUITY")
      }
      if let startKey, startKey != emittedKey,
         !hasTagBeforeSegment("#EXT-X-KEY", in: block.lines) {
        output.append(startKey)
      }
      if let startMap, startMap != emittedMap,
         !hasTagBeforeSegment("#EXT-X-MAP", in: block.lines) {
        output.append(startMap)
      }
      output.append(contentsOf: block.lines)
      emittedKey = stateKey
      emittedMap = stateMap
      emittedAny = true
    }

    output.append(contentsOf: tail)
    return output.joined(separator: "\n")
  }

  private static func extinfDuration(_ line: String) -> Double {
    let body = line.dropFirst("#EXTINF:".count)
    let value = body.split(separator: ",", maxSplits: 1, omittingEmptySubsequences: false).first ?? ""
    return Double(value.trimmingCharacters(in: .whitespaces)) ?? 0
  }

  private static func signature(of segment: String, baseURL: URL) -> String? {
    guard let url = URL(string: segment, relativeTo: baseURL)?.absoluteURL else {
      return nil
    }
    let host = (url.host ?? "").lowercased()
    return "\(host)|\(url.deletingLastPathComponent().path)"
  }

  private static func lastTag(_ prefix: String, in lines: [String]) -> String? {
    lines.last { $0.trimmingCharacters(in: .whitespaces).hasPrefix(prefix) }
  }

  private static func hasTagBeforeSegment(_ prefix: String, in lines: [String]) -> Bool {
    for line in lines {
      let trimmed = line.trimmingCharacters(in: .whitespaces)
      if trimmed.hasPrefix(prefix) { return true }
      if !trimmed.isEmpty && !trimmed.hasPrefix("#") { return false }
    }
    return false
  }

  private static func rewriteURIAttribute(
    in line: String,
    kind: String,
    baseURL: URL,
    makeURL: (URL, String) -> URL?
  ) -> String {
    guard let regex = try? NSRegularExpression(pattern: #"URI="([^"]*)""#) else {
      return line
    }

    let nsRange = NSRange(line.startIndex..<line.endIndex, in: line)
    let matches = regex.matches(in: line, range: nsRange)
    guard !matches.isEmpty else {
      return line
    }

    var result = line
    for match in matches.reversed() {
      guard match.numberOfRanges >= 2,
            let valueRange = Range(match.range(at: 1), in: result) else {
        continue
      }
      let value = String(result[valueRange])
      let wrapped = wrappedURI(
        value,
        kind: kind,
        baseURL: baseURL,
        makeURL: makeURL
      )
      result.replaceSubrange(valueRange, with: wrapped)
    }
    return result
  }

  private static func wrappedURI(
    _ value: String,
    kind: String,
    baseURL: URL,
    makeURL: (URL, String) -> URL?
  ) -> String {
    guard let absolute = URL(string: value, relativeTo: baseURL)?.absoluteURL,
          let localURL = makeURL(absolute, kind) else {
      return value
    }
    return localURL.absoluteString
  }
}
