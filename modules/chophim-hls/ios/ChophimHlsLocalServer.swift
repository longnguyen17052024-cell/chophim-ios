import Foundation
import Network

// AVFoundation only supports intercepting HLS playlists through
// AVAssetResourceLoader; media segments are fetched by its own loader. A
// loopback HTTP proxy lets the player use its normal loader while we add the
// browser headers, follow upstream redirects, and replace the CDN's
// `image/png` Content-Type with `video/mp2t`.
final class ChophimHlsLocalServer {
  static let shared = ChophimHlsLocalServer()

  private let queue = DispatchQueue(label: "com.chophim.hls.local-server")
  private let stateLock = NSLock()
  private var listener: NWListener?
  private var boundPort: UInt16?
  private var sessions: [String: [String: String]] = [:]
  private var seededManifests: [String: SeededManifest] = [:]
  // Cleaned media segments keyed by their upstream URL. Segments are fetched
  // whole so the PNG footer can be removed before any Range slicing; caching a
  // few of them keeps HEAD/GET/Range responses consistent and avoids fetching
  // the same object twice while the player buffers.
  private var segmentCache: [String: Data] = [:]
  private var segmentOrder: [String] = []
  private static let segmentCacheLimit = 8
  // Sessions whose media playlist addresses pieces of a larger file with
  // EXT-X-BYTERANGE (Chophim). Those `.png` objects have a PNG prefix and must
  // keep the byte-range pass-through path; only non-byte-range playlists
  // (Hentaizet) serve one whole `.png` per segment with a PNG footer.
  private var byteRangeSessions: Set<String> = []

  private struct SeededManifest {
    let text: String
    let baseURL: URL
  }

  private let urlSession: URLSession = {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForRequest = 30
    configuration.timeoutIntervalForResource = 90
    configuration.httpShouldSetCookies = true
    configuration.httpCookieStorage = .shared
    configuration.httpCookieAcceptPolicy = .always
    configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
    configuration.httpAdditionalHeaders = [
      "Accept-Encoding": "identity"
    ]
    return URLSession(configuration: configuration)
  }()

  private var recentRequests: [String] = []

  private init() {}

  private func record(
    method: String,
    status: Int,
    url: URL,
    error: Error?,
    variant: Int? = nil,
    note: String? = nil
  ) {
    var line = "\(method) \(status) \(url.host ?? "?")/\(url.lastPathComponent)"
    if let variant {
      line += " [h\(variant)]"
    }
    if let error {
      line += " err=\((error as NSError).code)"
    }
    if let note {
      line += " · " + note
    }
    stateLock.lock()
    recentRequests.append(line)
    if recentRequests.count > 12 {
      recentRequests.removeFirst(recentRequests.count - 12)
    }
    stateLock.unlock()
  }

  /// Record what AVPlayer asked the loopback server for. Upstream status alone
  /// can't tell a rejected playlist apart from a demuxer that keeps requesting
  /// byte ranges, so keep the client side of the request visible as well.
  private func recordRequest(
    method: String,
    kind: String,
    range: String?,
    url: URL
  ) {
    var line = "→ \(method) \(kind) \(url.lastPathComponent)"
    if let range {
      line += " range=\(range)"
    }
    stateLock.lock()
    recentRequests.append(line)
    if recentRequests.count > 12 {
      recentRequests.removeFirst(recentRequests.count - 12)
    }
    stateLock.unlock()
  }

  /// Last few upstream requests, newest last. Shown in the player when
  /// playback fails so the real cause (for example a 403) is visible.
  func diagnostics() -> String {
    stateLock.lock()
    defer { stateLock.unlock() }
    return recentRequests.joined(separator: "\n")
  }

  deinit {
    listener?.cancel()
    urlSession.invalidateAndCancel()
  }

  func start() throws -> UInt16 {
    stateLock.lock()
    defer { stateLock.unlock() }

    if let boundPort {
      return boundPort
    }

    let parameters = NWParameters.tcp
    parameters.allowLocalEndpointReuse = true

    // NWListener does not honor requiredLocalEndpoint. The port is token-gated
    // and only reachable from this device's network interfaces.
    let listener = try NWListener(using: parameters, on: .any)
    listener.newConnectionHandler = { [weak self] connection in
      self?.handle(connection)
    }

    let semaphore = DispatchSemaphore(value: 0)
    var result: Result<UInt16, Error>?
    var finished = false
    listener.stateUpdateHandler = { state in
      guard !finished else {
        return
      }
      switch state {
      case .ready:
        finished = true
        if let port = listener.port?.rawValue, port > 0 {
          result = .success(port)
        } else {
          result = .failure(Self.error("Không lấy được cổng máy chủ HLS."))
        }
        semaphore.signal()
      case .failed(let error):
        finished = true
        result = .failure(error)
        semaphore.signal()
      default:
        break
      }
    }

    listener.start(queue: queue)
    if semaphore.wait(timeout: .now() + 5) == .timedOut {
      listener.cancel()
      throw Self.error("Máy chủ HLS cục bộ không khởi động được.")
    }

    guard let result else {
      listener.cancel()
      throw Self.error("Máy chủ HLS cục bộ không khởi động được.")
    }

    switch result {
    case .success(let port):
      self.listener = listener
      self.boundPort = port
      return port
    case .failure(let error):
      listener.cancel()
      throw error
    }
  }

  func createSession(headers: [String: String]) -> String {
    let identifier = UUID().uuidString
    stateLock.lock()
    sessions[identifier] = ChophimHlsHeaders.normalized(headers)
    stateLock.unlock()
    return identifier
  }

  func removeSession(_ identifier: String) {
    stateLock.lock()
    sessions.removeValue(forKey: identifier)
    seededManifests.removeValue(forKey: identifier)
    byteRangeSessions.remove(identifier)
    stateLock.unlock()
  }

  private func markByteRanges(_ manifest: String, session: String) {
    let usesByteRanges = manifest.range(of: "#EXT-X-BYTERANGE", options: .caseInsensitive) != nil
    stateLock.lock()
    if usesByteRanges {
      byteRangeSessions.insert(session)
    } else {
      byteRangeSessions.remove(session)
    }
    stateLock.unlock()
  }

  private func usesByteRanges(session: String) -> Bool {
    stateLock.lock()
    defer { stateLock.unlock() }
    return byteRangeSessions.contains(session)
  }

  /// Register a manifest that was resolved outside the player (for example a
  /// token-protected Loadvid stream). AVPlayer cannot play the blob URL the web
  /// player uses, so we serve a rewritten, locally proxied playlist instead.
  func registerManifest(
    _ manifest: String,
    baseURL: URL,
    headers: [String: String]
  ) throws -> (url: URL, session: String) {
    _ = try start()

    let identifier = UUID().uuidString
    stateLock.lock()
    sessions[identifier] = ChophimHlsHeaders.normalized(headers)
    seededManifests[identifier] = SeededManifest(text: manifest, baseURL: baseURL)
    stateLock.unlock()

    guard let url = localURL(original: baseURL, kind: "manifest", session: identifier) else {
      removeSession(identifier)
      throw Self.error("Không tạo được đường dẫn manifest cục bộ.")
    }

    return (url, identifier)
  }

  private func seededManifest(for session: String) -> SeededManifest? {
    stateLock.lock()
    defer { stateLock.unlock() }
    return seededManifests[session]
  }

  func localURL(original: URL, kind: String, session: String) -> URL? {
    guard let scheme = original.scheme?.lowercased(),
          scheme == "http" || scheme == "https" else {
      return nil
    }

    stateLock.lock()
    let port = boundPort
    stateLock.unlock()
    guard let port else {
      return nil
    }

    var components = URLComponents()
    components.scheme = "http"
    components.host = "127.0.0.1"
    components.port = Int(port)
    components.path = "/hls/\(session)/\(fileName(original: original, kind: kind))"
    components.queryItems = [
      URLQueryItem(name: "u", value: original.absoluteString),
      URLQueryItem(name: "k", value: kind),
      URLQueryItem(name: "s", value: session)
    ]
    return components.url
  }

  private func fileName(original: URL, kind: String) -> String {
    let pathExtension = original.pathExtension.lowercased()

    switch kind {
    case "manifest":
      if pathExtension == "vtt" || pathExtension == "webvtt" {
        return "manifest.vtt"
      }
      return "manifest.m3u8"
    case "key":
      return "key.bin"
    case "init":
      return pathExtension == "m4s" ? "init.m4s" : "init.mp4"
    case "segment":
      if ["m4s", "mp4", "m4v"].contains(pathExtension) {
        return "segment.m4s"
      }
      if ["aac", "m4a"].contains(pathExtension) {
        return "segment.\(pathExtension)"
      }
      if pathExtension == "mp3" {
        return "segment.mp3"
      }
      return "segment.ts"
    case "asset":
      return pathExtension.isEmpty ? "asset.bin" : "asset.\(pathExtension)"
    default:
      return pathExtension.isEmpty ? "resource.bin" : "resource.\(pathExtension)"
    }
  }

  private func handle(_ connection: NWConnection) {
    connection.stateUpdateHandler = { [weak connection] state in
      if case .failed = state {
        connection?.cancel()
      }
    }
    connection.start(queue: queue)
    receive(connection: connection, buffer: Data())
  }

  private func receive(connection: NWConnection, buffer: Data) {
    connection.receive(
      minimumIncompleteLength: 1,
      maximumLength: 64 * 1024
    ) { [weak self] data, _, isComplete, error in
      guard let self else {
        connection.cancel()
        return
      }

      var nextBuffer = buffer
      if let data {
        nextBuffer.append(data)
      }

      if let headerEnd = nextBuffer.range(of: Data("\r\n\r\n".utf8)) {
        let headerData = nextBuffer.subdata(in: 0..<headerEnd.lowerBound)
        self.route(connection: connection, headerData: headerData)
        return
      }

      if error != nil || isComplete || nextBuffer.count > 64 * 1024 {
        connection.cancel()
        return
      }

      self.receive(connection: connection, buffer: nextBuffer)
    }
  }

  private func route(connection: NWConnection, headerData: Data) {
    guard let request = parseRequest(headerData) else {
      sendError(connection: connection, method: "GET", status: 400, message: "Yêu cầu không hợp lệ.")
      return
    }

    guard request.method == "GET" || request.method == "HEAD" else {
      sendError(connection: connection, method: request.method, status: 405, message: "Phương thức không hỗ trợ.")
      return
    }

    guard let components = URLComponents(string: request.target),
          components.path.hasPrefix("/hls/"),
          let queryItems = components.queryItems,
          let originalString = queryItems.first(where: { $0.name == "u" })?.value,
          let sessionIdentifier = queryItems.first(where: { $0.name == "s" })?.value,
          let originalURL = URL(string: originalString),
          let scheme = originalURL.scheme?.lowercased(),
          scheme == "http" || scheme == "https" else {
      sendError(connection: connection, method: request.method, status: 400, message: "Đường dẫn HLS không hợp lệ.")
      return
    }

    guard let headers = headers(for: sessionIdentifier) else {
      sendError(connection: connection, method: request.method, status: 403, message: "Phiên HLS không hợp lệ.")
      return
    }

    let kind = queryItems.first(where: { $0.name == "k" })?.value ?? "asset"
    let range = request.headers["range"]
    recordRequest(method: request.method, kind: kind, range: range, url: originalURL)

    if kind == "manifest", let seeded = seededManifest(for: sessionIdentifier) {
      serveSeededManifest(
        connection: connection,
        method: request.method,
        manifest: seeded,
        session: sessionIdentifier
      )
    } else if kind == "manifest" {
      fetchManifest(
        connection: connection,
        method: request.method,
        originalURL: originalURL,
        headers: headers,
        session: sessionIdentifier
      )
    } else {
      fetchResource(
        connection: connection,
        method: request.method,
        originalURL: originalURL,
        kind: kind,
        headers: headers,
        range: range,
        session: sessionIdentifier
      )
    }
  }

  private func headers(for sessionIdentifier: String) -> [String: String]? {
    stateLock.lock()
    let headers = sessions[sessionIdentifier]
    stateLock.unlock()
    return headers
  }

  private func serveSeededManifest(
    connection: NWConnection,
    method: String,
    manifest: SeededManifest,
    session: String
  ) {
    markByteRanges(manifest.text, session: session)
    let rewritten = ChophimHlsManifestRewriter.rewrite(
      manifest.text,
      baseURL: manifest.baseURL,
      makeURL: { [weak self] absoluteURL, kind in
        self?.localURL(
          original: absoluteURL,
          kind: kind,
          session: session
        )
      }
    )
    let payload = Data(rewritten.utf8)
    send(
      connection: connection,
      method: method,
      status: 200,
      headers: [
        "Content-Type": "application/vnd.apple.mpegurl",
        "Cache-Control": "no-store",
        "Accept-Ranges": "bytes"
      ],
      contentLength: Int64(payload.count),
      body: payload
    )
  }

  private func fetchManifest(
    connection: NWConnection,
    method: String,
    originalURL: URL,
    headers: [String: String],
    session: String
  ) {
    performDataRequest(
      url: originalURL,
      method: "GET",
      headers: headers,
      range: nil,
      allowHeaderFallback: true
    ) { [weak self] data, response, error in
      guard let self else {
        return
      }
      self.queue.async {
        if let error {
          self.sendError(
            connection: connection,
            method: method,
            status: 502,
            message: "Không tải được manifest: \(error.localizedDescription)"
          )
          return
        }

        guard let httpResponse = response as? HTTPURLResponse,
              (200...299).contains(httpResponse.statusCode) else {
          let status = (response as? HTTPURLResponse)?.statusCode ?? -1
          self.sendError(
            connection: connection,
            method: method,
            status: 502,
            message: "Manifest trả về HTTP \(status)."
          )
          return
        }

        let body = data ?? Data()
        let finalURL = httpResponse.url ?? originalURL
        let isWebVTT = body.starts(with: Data("WEBVTT".utf8))

        let payload: Data
        if isWebVTT {
          payload = body
        } else if let text = String(data: body, encoding: .utf8),
                  text.trimmingCharacters(in: .whitespacesAndNewlines).hasPrefix("#EXTM3U") {
          self.markByteRanges(text, session: session)
          payload = Data(
            ChophimHlsManifestRewriter.rewrite(
              text,
              baseURL: finalURL,
              makeURL: { [weak self] absoluteURL, kind in
                self?.localURL(
                  original: absoluteURL,
                  kind: kind,
                  session: session
                )
              }
            ).utf8
          )
        } else {
          let snippet = String(data: body.prefix(160), encoding: .utf8)?
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
          self.sendError(
            connection: connection,
            method: method,
            status: 502,
            message: "Manifest không hợp lệ. \(snippet)"
          )
          return
        }

        self.send(
          connection: connection,
          method: method,
          status: 200,
          headers: [
            "Content-Type": isWebVTT ? "text/vtt" : "application/vnd.apple.mpegurl",
            "Cache-Control": "no-store",
            "Accept-Ranges": "bytes"
          ],
          contentLength: Int64(payload.count),
          body: payload
        )
      }
    }.resume()
  }

  private func fetchResource(
    connection: NWConnection,
    method: String,
    originalURL: URL,
    kind: String,
    headers: [String: String],
    range: String?,
    session: String
  ) {
    // Segments may be PNG-labeled MPEG-TS with a footer after the last packet.
    // Always fetch the whole object, strip the footer, and only then apply the
    // client Range so HEAD, GET and ranged GET all describe the same bytes.
    // Only `.png` objects carry this footer; `.ts`/`.m4s` keep the byte-range
    // pass-through path below so fMP4 byte-range playlists are unaffected.
    // Playlists that use EXT-X-BYTERANGE (Chophim) address slices of one larger
    // `.png`, so they must never take this whole-object path.
    if kind == "segment",
       originalURL.pathExtension.lowercased() == "png",
       !usesByteRanges(session: session) {
      serveSegment(
        connection: connection,
        method: method,
        originalURL: originalURL,
        headers: headers,
        range: range
      )
      return
    }

    if method == "HEAD" {
      fetchHead(
        connection: connection,
        originalURL: originalURL,
        kind: kind,
        headers: headers
      )
      return
    }

    performDataRequest(
      url: originalURL,
      method: "GET",
      headers: headers,
      range: range,
      allowHeaderFallback: true
    ) { [weak self] data, response, error in
      guard let self else {
        return
      }
      self.queue.async {
        if let error {
          self.sendError(
            connection: connection,
            method: method,
            status: 502,
            message: "Không tải được tài nguyên: \(error.localizedDescription)"
          )
          return
        }

        guard let httpResponse = response as? HTTPURLResponse else {
          self.sendError(
            connection: connection,
            method: method,
            status: 502,
            message: "Phản hồi không hợp lệ."
          )
          return
        }

        if httpResponse.statusCode == 416 {
          var responseHeaders = self.baseResponseHeaders(
            kind: kind,
            url: originalURL,
            data: data,
            response: httpResponse
          )
          if let contentRange = httpResponse.value(forHTTPHeaderField: "Content-Range") {
            responseHeaders["Content-Range"] = contentRange
          }
          self.send(
            connection: connection,
            method: method,
            status: 416,
            headers: responseHeaders,
            contentLength: 0,
            body: Data()
          )
          return
        }

        guard (200...299).contains(httpResponse.statusCode) else {
          let snippet = String(data: (data ?? Data()).prefix(160), encoding: .utf8)?
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
          self.sendError(
            connection: connection,
            method: method,
            status: 502,
            message: "Tài nguyên trả về HTTP \(httpResponse.statusCode). \(snippet)"
          )
          return
        }

        var payload = data ?? Data()
        if range == nil {
          let (cleaned, dropped) = Self.stripTSTrailer(
            kind: kind,
            status: httpResponse.statusCode,
            payload: payload
          )
          if dropped > 0 {
            payload = cleaned
            self.record(
              method: "GET",
              status: httpResponse.statusCode,
              url: originalURL,
              error: nil,
              note: "cắt \(dropped)B đuôi PNG thừa (còn \(payload.count)B TS)"
            )
          }
        }
        var status = httpResponse.statusCode
        var contentRange = httpResponse.value(forHTTPHeaderField: "Content-Range")
        var totalLength = self.totalLength(
          from: httpResponse,
          fallback: Int64(payload.count)
        )

        if httpResponse.statusCode == 200,
           let range,
           let parsedRange = self.parseRange(range) {
          guard parsedRange.start < Int64(payload.count) else {
            self.send(
              connection: connection,
              method: method,
              status: 416,
              headers: [
                "Content-Type": "text/plain; charset=utf-8",
                "Content-Range": "bytes */\(payload.count)",
                "Cache-Control": "no-store"
              ],
              contentLength: 0,
              body: Data()
            )
            return
          }

          let start = Int(parsedRange.start)
          let requestedEnd = parsedRange.end ?? Int64(payload.count - 1)
          let end = Int(
            min(
              max(requestedEnd, Int64(start)),
              Int64(payload.count - 1)
            )
          )
          payload = payload.subdata(in: start..<(end + 1))
          status = 206
          totalLength = max(totalLength, Int64(end + 1))
          contentRange = "bytes \(start)-\(end)/\(totalLength)"
        }

        var responseHeaders = self.baseResponseHeaders(
          kind: kind,
          url: originalURL,
          data: payload,
          response: httpResponse
        )
        if let contentRange {
          responseHeaders["Content-Range"] = contentRange
        }

        self.send(
          connection: connection,
          method: method,
          status: status,
          headers: responseHeaders,
          contentLength: Int64(payload.count),
          body: payload
        )
      }
    }.resume()
  }

  // MARK: - Segments

  /// Serve a media segment from the cache, or fetch the whole upstream object,
  /// strip the PNG footer and cache the TS payload. `Range` is applied to the
  /// cleaned bytes so a ranged response can never include the footer.
  private func serveSegment(
    connection: NWConnection,
    method: String,
    originalURL: URL,
    headers: [String: String],
    range: String?
  ) {
    if let cached = cachedSegment(originalURL) {
      respondSegment(
        connection: connection,
        method: method,
        originalURL: originalURL,
        range: range,
        payload: cached
      )
      return
    }

    performDataRequest(
      url: originalURL,
      method: "GET",
      headers: headers,
      range: nil,
      allowHeaderFallback: true
    ) { [weak self] data, response, error in
      guard let self else {
        return
      }
      self.queue.async {
        if let error {
          self.sendError(
            connection: connection,
            method: method,
            status: 502,
            message: "Không tải được tài nguyên: \(error.localizedDescription)"
          )
          return
        }

        guard let httpResponse = response as? HTTPURLResponse else {
          self.sendError(
            connection: connection,
            method: method,
            status: 502,
            message: "Phản hồi không hợp lệ."
          )
          return
        }

        guard (200...299).contains(httpResponse.statusCode) else {
          let snippet = String(data: (data ?? Data()).prefix(160), encoding: .utf8)?
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
          self.sendError(
            connection: connection,
            method: method,
            status: 502,
            message: "Tài nguyên trả về HTTP \(httpResponse.statusCode). \(snippet)"
          )
          return
        }

        var payload = data ?? Data()
        let (cleaned, dropped) = Self.stripTSTrailer(
          kind: "segment",
          status: httpResponse.statusCode,
          payload: payload
        )
        if dropped > 0 {
          payload = cleaned
          self.record(
            method: "GET",
            status: httpResponse.statusCode,
            url: originalURL,
            error: nil,
            note: "cắt \(dropped)B đuôi PNG thừa (còn \(payload.count)B TS)"
          )
        }
        self.storeSegment(payload, for: originalURL)

        self.respondSegment(
          connection: connection,
          method: method,
          originalURL: originalURL,
          range: range,
          payload: payload
        )
      }
    }.resume()
  }

  private func cachedSegment(_ url: URL) -> Data? {
    stateLock.lock()
    defer { stateLock.unlock() }
    return segmentCache[url.absoluteString]
  }

  private func storeSegment(_ data: Data, for url: URL) {
    let key = url.absoluteString
    stateLock.lock()
    defer { stateLock.unlock() }
    if segmentCache[key] == nil {
      segmentOrder.append(key)
    }
    segmentCache[key] = data
    while segmentOrder.count > Self.segmentCacheLimit {
      let evicted = segmentOrder.removeFirst()
      segmentCache.removeValue(forKey: evicted)
    }
  }

  private func respondSegment(
    connection: NWConnection,
    method: String,
    originalURL: URL,
    range: String?,
    payload: Data
  ) {
    var status = 200
    var contentRange: String? = nil
    var body = payload

    if method != "HEAD", let range, let parsedRange = parseRange(range) {
      guard parsedRange.start < Int64(payload.count) else {
        send(
          connection: connection,
          method: method,
          status: 416,
          headers: [
            "Content-Type": "text/plain; charset=utf-8",
            "Content-Range": "bytes */\(payload.count)",
            "Cache-Control": "no-store"
          ],
          contentLength: 0,
          body: Data()
        )
        return
      }

      let start = Int(parsedRange.start)
      let requestedEnd = parsedRange.end ?? Int64(payload.count - 1)
      let end = Int(
        min(
          max(requestedEnd, Int64(start)),
          Int64(payload.count - 1)
        )
      )
      body = payload.subdata(in: start..<(end + 1))
      status = 206
      contentRange = "bytes \(start)-\(end)/\(payload.count)"
    }

    var responseHeaders = baseResponseHeaders(
      kind: "segment",
      url: originalURL,
      data: payload,
      response: nil
    )
    if let contentRange {
      responseHeaders["Content-Range"] = contentRange
    }

    // A HEAD response still reports the cleaned full length so it matches the
    // bytes a following GET will deliver (the raw upstream length includes the
    // PNG footer).
    let contentLength = method == "HEAD" ? Int64(payload.count) : Int64(body.count)
    send(
      connection: connection,
      method: method,
      status: status,
      headers: responseHeaders,
      contentLength: contentLength,
      body: method == "HEAD" ? nil : body
    )
  }

  private func fetchHead(
    connection: NWConnection,
    originalURL: URL,
    kind: String,
    headers: [String: String]
  ) {
    // The client's Range header is intentionally ignored here. A HEAD response
    // describes the whole resource, while AVPlayer gets byte ranges from the
    // manifest on its normal GET requests.
    performDataRequest(
      url: originalURL,
      method: "HEAD",
      headers: headers,
      range: nil,
      allowHeaderFallback: true
    ) { [weak self] data, response, error in
      guard let self else {
        return
      }
      self.queue.async {
        if error == nil,
           let httpResponse = response as? HTTPURLResponse,
           (200...299).contains(httpResponse.statusCode) {
          let totalLength = self.totalLength(from: httpResponse, fallback: -1)
          let responseHeaders = self.baseResponseHeaders(
            kind: kind,
            url: originalURL,
            data: data,
            response: httpResponse
          )
          self.send(
            connection: connection,
            method: "HEAD",
            status: 200,
            headers: responseHeaders,
            contentLength: totalLength >= 0 ? totalLength : nil,
            body: nil
          )
          return
        }

        self.fetchHeadWithGet(
          connection: connection,
          originalURL: originalURL,
          kind: kind,
          headers: headers
        )
      }
    }
  }

  private func fetchHeadWithGet(
    connection: NWConnection,
    originalURL: URL,
    kind: String,
    headers: [String: String]
  ) {
    performDataRequest(
      url: originalURL,
      method: "GET",
      headers: headers,
      range: "bytes=0-0",
      allowHeaderFallback: true
    ) { [weak self] data, response, error in
      guard let self else {
        return
      }
      self.queue.async {
        if let error {
          self.sendError(
            connection: connection,
            method: "HEAD",
            status: 502,
            message: "Không lấy được thông tin tài nguyên: \(error.localizedDescription)"
          )
          return
        }

        guard let httpResponse = response as? HTTPURLResponse,
              (200...299).contains(httpResponse.statusCode) else {
          let status = (response as? HTTPURLResponse)?.statusCode ?? -1
          self.sendError(
            connection: connection,
            method: "HEAD",
            status: 502,
            message: "Tài nguyên trả về HTTP \(status)."
          )
          return
        }

        let totalLength = self.totalLength(
          from: httpResponse,
          fallback: Int64((data ?? Data()).count)
        )
        let responseHeaders = self.baseResponseHeaders(
          kind: kind,
          url: originalURL,
          data: data,
          response: httpResponse
        )
        self.send(
          connection: connection,
          method: "HEAD",
          status: 200,
          headers: responseHeaders,
          contentLength: totalLength >= 0 ? totalLength : nil,
          body: nil
        )
      }
    }.resume()
  }

  private func baseResponseHeaders(
    kind: String,
    url: URL,
    data: Data?,
    response: HTTPURLResponse?
  ) -> [String: String] {
    return [
      "Content-Type": contentType(
        kind: kind,
        url: url,
        data: data,
        response: response
      ),
      "Cache-Control": "no-store",
      "Accept-Ranges": "bytes"
    ]
  }

  private func contentType(
    kind: String,
    url: URL,
    data: Data?,
    response: HTTPURLResponse?
  ) -> String {
    let pathExtension = url.pathExtension.lowercased()

    switch kind {
    case "key":
      return "application/octet-stream"
    case "init":
      return "video/mp4"
    case "segment":
      if ["m4s", "mp4", "m4v"].contains(pathExtension) {
        return "video/mp4"
      }
      if ["aac", "m4a"].contains(pathExtension) {
        return "audio/mp4"
      }
      if pathExtension == "mp3" {
        return "audio/mpeg"
      }
      return "video/mp2t"
    case "asset":
      if let data, data.starts(with: Data("WEBVTT".utf8)) {
        return "text/vtt"
      }
      switch pathExtension {
      case "vtt":
        return "text/vtt"
      case "srt":
        return "text/plain; charset=utf-8"
      case "json":
        return "application/json"
      case "jpg", "jpeg":
        return "image/jpeg"
      case "png":
        return "image/png"
      case "webp":
        return "image/webp"
      default:
        return response?.mimeType ?? "application/octet-stream"
      }
    default:
      return response?.mimeType ?? "application/octet-stream"
    }
  }

  /// Một số CDN (edge Loadvid của Hentaizet) ghi segment MPEG-TS kèm theo một
  /// "đuôi" PNG giả (~129 byte, kết thúc bằng chunk `IEND` + CRC) sau packet
  /// 188-byte cuối cùng để object store có thể serve file như một hình ảnh.
  /// hls.js bỏ qua phần thừa này, nhưng demuxer TS của AVFoundation từ chối
  /// trọn item (CoreMediaErrorDomain "fswO" / 1718449215). Cắt dữ liệu TS về
  /// ranh giới packet cuối. Trả về (dữ liệu đã cắt, số byte đuôi bị bỏ).
  private static func stripTSTrailer(
    kind: String,
    status: Int,
    payload: Data
  ) -> (data: Data, dropped: Int) {
    guard
      kind == "segment",
      status == 200,
      payload.count > 188,
      payload.count % 188 != 0,
      payload.first == 0x47
    else {
      return (payload, 0)
    }
    // Dòng TS thật gồm các packet 188-byte liên tiếp: vài cửa sổ đầu phải
    // trúng byte đồng bộ. Nếu không khớp thì không đụng vào dữ liệu này.
    for offset in stride(from: 0, to: Swift.min(payload.count, 188 * 5), by: 188)
    where payload[offset] != 0x47 {
      return (payload, 0)
    }
    let kept = payload.count - payload.count % 188
    return (payload.prefix(kept), payload.count - kept)
  }

  private func parseRequest(_ data: Data) -> Request? {
    guard let text = String(data: data, encoding: .utf8) else {
      return nil
    }

    let lines = text.components(separatedBy: "\r\n")
    guard let requestLine = lines.first else {
      return nil
    }

    let parts = requestLine.split(separator: " ").map(String.init)
    guard parts.count >= 2 else {
      return nil
    }

    var headers: [String: String] = [:]
    for line in lines.dropFirst() {
      guard let separator = line.firstIndex(of: ":") else {
        continue
      }
      let name = String(line[..<separator])
        .trimmingCharacters(in: .whitespaces)
        .lowercased()
      let value = String(line[line.index(after: separator)...])
        .trimmingCharacters(in: .whitespaces)
      if !name.isEmpty {
        headers[name] = value
      }
    }

    return Request(
      method: parts[0].uppercased(),
      target: parts[1],
      headers: headers
    )
  }

  private func makeRequest(
    url: URL,
    method: String,
    headers: [String: String],
    range: String?,
    adjustHeaders: Bool = true
  ) -> URLRequest {
    var request = URLRequest(url: url)
    request.httpMethod = method
    request.timeoutInterval = 30
    request.cachePolicy = .reloadIgnoringLocalCacheData

    let effectiveHeaders = adjustHeaders
      ? ChophimHlsHeaders.adjustedForRequest(headers, url: url)
      : headers
    for (name, value) in effectiveHeaders {
      request.setValue(value, forHTTPHeaderField: name)
    }
    request.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
    if let range {
      request.setValue(range, forHTTPHeaderField: "Range")
    }
    return request
  }

  private func performDataRequest(
    url: URL,
    method: String,
    headers: [String: String],
    range: String?,
    allowHeaderFallback: Bool,
    completion: @escaping (Data?, URLResponse?, Error?) -> Void
  ) -> URLSessionDataTask {
    let request = makeRequest(url: url, method: method, headers: headers, range: range)
    return urlSession.dataTask(with: request) { [weak self] data, response, error in
      guard let self else { return }
      let status = (response as? HTTPURLResponse)?.statusCode ?? -1
      self.record(method: method, status: status, url: url, error: error, variant: nil)
      let shouldFallback = allowHeaderFallback && (status == 403 || status == 401)
      if shouldFallback {
        self.tryFallbackDataRequests(
          url: url,
          method: method,
          baseHeaders: headers,
          range: range,
          originalData: data,
          originalResponse: response,
          originalError: error,
          completion: completion
        )
        return
      }
      completion(data, response, error)
    }
  }

  private func tryFallbackDataRequests(
    url: URL,
    method: String,
    baseHeaders: [String: String],
    range: String?,
    originalData: Data?,
    originalResponse: URLResponse?,
    originalError: Error?,
    completion: @escaping (Data?, URLResponse?, Error?) -> Void
  ) {
    let variants = ChophimHlsHeaders.fallback(for: url, base: baseHeaders)
    attemptFallbackDataRequest(
      variants: variants,
      index: 0,
      url: url,
      method: method,
      range: range,
      originalData: originalData,
      originalResponse: originalResponse,
      originalError: originalError,
      completion: completion
    )
  }

  private func attemptFallbackDataRequest(
    variants: [[String: String]],
    index: Int,
    url: URL,
    method: String,
    range: String?,
    originalData: Data?,
    originalResponse: URLResponse?,
    originalError: Error?,
    completion: @escaping (Data?, URLResponse?, Error?) -> Void
  ) {
    guard index < variants.count else {
      completion(originalData, originalResponse, originalError)
      return
    }

    let request = makeRequest(
      url: url,
      method: method,
      headers: variants[index],
      range: range,
      adjustHeaders: false
    )
    urlSession.dataTask(with: request) { [weak self] data, response, error in
      guard let self else { return }
      let status = (response as? HTTPURLResponse)?.statusCode ?? -1
      self.record(method: method, status: status, url: url, error: error, variant: index)
      if (200...299).contains(status) || status == 206 || status == 416 {
        completion(data, response, error)
        return
      }
      self.attemptFallbackDataRequest(
        variants: variants,
        index: index + 1,
        url: url,
        method: method,
        range: range,
        originalData: data ?? originalData,
        originalResponse: response ?? originalResponse,
        originalError: error ?? originalError,
        completion: completion
      )
    }.resume()
  }

  private func parseRange(_ value: String) -> (start: Int64, end: Int64?)? {
    let lowercased = value.lowercased()
    guard lowercased.hasPrefix("bytes=") else {
      return nil
    }
    let spec = value.dropFirst("bytes=".count)
    guard !spec.contains(",") else {
      return nil
    }
    let parts = spec.split(
      separator: "-",
      maxSplits: 1,
      omittingEmptySubsequences: false
    )
    guard parts.count == 2,
          let start = Int64(parts[0]),
          start >= 0 else {
      return nil
    }
    let end = parts[1].isEmpty ? nil : Int64(parts[1])
    return (start, end)
  }

  private func totalLength(from response: HTTPURLResponse, fallback: Int64) -> Int64 {
    if let contentRange = response.value(forHTTPHeaderField: "Content-Range"),
       let totalPart = contentRange.split(separator: "/").last,
       let total = Int64(totalPart) {
      return total
    }
    let expected = response.expectedContentLength
    if expected > 0 {
      return expected
    }
    return fallback
  }

  private func sendError(
    connection: NWConnection,
    method: String,
    status: Int,
    message: String
  ) {
    NSLog("[ChophimHls] \(status): \(message)")
    let body = Data(message.utf8)
    send(
      connection: connection,
      method: method,
      status: status,
      headers: [
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store"
      ],
      contentLength: Int64(body.count),
      body: body
    )
  }

  private func send(
    connection: NWConnection,
    method: String,
    status: Int,
    headers: [String: String],
    contentLength: Int64?,
    body: Data?
  ) {
    var responseHeaders = headers
    responseHeaders["Connection"] = "close"
    if let contentLength, contentLength >= 0 {
      responseHeaders["Content-Length"] = String(contentLength)
    }

    var head = "HTTP/1.1 \(status) \(reason(for: status))\r\n"
    for (name, value) in responseHeaders {
      head += "\(name): \(value)\r\n"
    }
    head += "\r\n"

    var payload = Data(head.utf8)
    if method != "HEAD", let body {
      payload.append(body)
    }

    connection.send(
      content: payload,
      contentContext: .finalMessage,
      isComplete: true,
      completion: .contentProcessed { _ in
        connection.cancel()
      }
    )
  }

  private func reason(for status: Int) -> String {
    switch status {
    case 200:
      return "OK"
    case 206:
      return "Partial Content"
    case 400:
      return "Bad Request"
    case 403:
      return "Forbidden"
    case 404:
      return "Not Found"
    case 405:
      return "Method Not Allowed"
    case 416:
      return "Range Not Satisfiable"
    case 500:
      return "Internal Server Error"
    case 502:
      return "Bad Gateway"
    default:
      return "OK"
    }
  }

  private static func error(_ message: String) -> NSError {
    return NSError(
      domain: "ChophimHlsLocalServer",
      code: 1,
      userInfo: [NSLocalizedDescriptionKey: message]
    )
  }

  private struct Request {
    let method: String
    let target: String
    let headers: [String: String]
  }
}
