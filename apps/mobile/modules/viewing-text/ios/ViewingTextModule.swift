import ExpoModulesCore
import Vision

public final class ViewingTextModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ViewingText")
    AsyncFunction("recognize") { (uri: String) -> String in
      let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      guard let url = URL(string: uri), url.isFileURL,
            url.resolvingSymlinksInPath().path.hasPrefix(cache.resolvingSymlinksInPath().path + "/")
      else { throw NSError(domain: "ViewingText", code: 1) }
      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      try VNImageRequestHandler(url: url, options: [:]).perform([request])
      let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
      return String(lines.joined(separator: "\n").prefix(1400))
    }
  }
}
