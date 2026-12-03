// Dispatch's microphone: listen once, print what was said, stop.
// Apple's own speech recognition (on this Mac when it can, no API key). It stops 1.6 s after you
// stop talking, after 45 s, or when sent SIGTERM (the mic button again). Prints one JSON line:
//   {"text": "..."}   or   {"error": "..."}
// Partial results go to stderr as they come, for anyone watching.
import AVFoundation
import Foundation
import Speech

setvbuf(stdout, nil, _IONBF, 0)
func finish(_ obj: [String: String]) -> Never {
  let data = try! JSONSerialization.data(withJSONObject: obj)
  print(String(data: data, encoding: .utf8)!)
  exit(0)
}

let locale = Locale(identifier: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : Locale.current.identifier)
guard let recognizer = SFSpeechRecognizer(locale: locale) ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US")) else {
  finish(["error": "Speech recognition isn't available for this language."])
}

var best = ""
var lastChange = Date()
var heard = false
let engine = AVAudioEngine()
let request = SFSpeechAudioBufferRecognitionRequest()
request.shouldReportPartialResults = true
if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }

func stop() -> Never {
  engine.stop()
  engine.inputNode.removeTap(onBus: 0)
  request.endAudio()
  finish(["text": best])
}
signal(SIGTERM) { _ in
  engine.stop(); request.endAudio()
  let data = try! JSONSerialization.data(withJSONObject: ["text": best])
  print(String(data: data, encoding: .utf8)!)
  exit(0)
}

SFSpeechRecognizer.requestAuthorization { status in
  guard status == .authorized else {
    finish(["error": "Speech recognition isn't allowed. Turn it on for Herdr in System Settings → Privacy & Security → Speech Recognition."])
  }
  DispatchQueue.main.async {
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in request.append(buffer) }
    engine.prepare()
    do { try engine.start() } catch {
      finish(["error": "The microphone didn't start. Allow it for Herdr in System Settings → Privacy & Security → Microphone."])
    }
    recognizer.recognitionTask(with: request) { result, error in
      if let r = result {
        let text = r.bestTranscription.formattedString
        if text != best { best = text; lastChange = Date(); heard = true; FileHandle.standardError.write((text + "\n").data(using: .utf8)!) }
        if r.isFinal { stop() }
      }
      if error != nil && heard { stop() }
    }
  }
}

let started = Date()
Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { _ in
  if heard && Date().timeIntervalSince(lastChange) > 1.6 { stop() }
  if !heard && Date().timeIntervalSince(started) > 8 { finish(["text": ""]) }
  if Date().timeIntervalSince(started) > 45 { stop() }
}
RunLoop.main.run()
