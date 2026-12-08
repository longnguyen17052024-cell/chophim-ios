import ExpoModulesCore
import ExpoVideo

public final class ChophimHlsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ChophimHls")

    Function("getDiagnostics") { () -> String in
      ChophimHlsLocalServer.shared.diagnostics()
    }

    Function("registerManifest") {
      (manifest: String, baseURL: String, headers: [String: String]) -> [String: String] in
      guard let url = URL(string: baseURL),
            let scheme = url.scheme?.lowercased(),
            scheme == "http" || scheme == "https" else {
        throw Exception(name: "ERR_HLS_BASE_URL", description: "Invalid HLS base URL.")
      }
      let registered = try ChophimHlsLocalServer.shared.registerManifest(
        manifest,
        baseURL: url,
        headers: headers
      )
      return [
        "url": registered.url.absoluteString,
        "session": registered.session
      ]
    }

    Function("releaseSession") { (session: String) in
      ChophimHlsLocalServer.shared.removeSession(session)
    }

    OnCreate {
      VideoAssetTransportRegistry.registerProvider(ChophimHlsTransportProvider())
    }

    OnDestroy {
      VideoAssetTransportRegistry.unregisterProvider(
        withId: ChophimHlsTransportProvider.providerIdentifier
      )
    }
  }
}
