// Voice's microphone: record one phrase to a 16 kHz mono WAV, for Whisper.
//   record <out.wav> [--max 90] [--quiet 1.4] [--wait 8]
// Stops `--quiet` seconds after you stop talking, after `--wait` seconds if you never start,
// after `--max` seconds, or on SIGTERM (push the key again). Prints one JSON line:
//   {"wav": "...", "seconds": 3.2, "heard": true}   or   {"error": "..."}
// While recording it writes the input level (0..1) to <out.wav>.level every 100 ms, for a meter.
// Only the microphone permission is needed; nothing leaves this Mac.
import AVFoundation
import Foundation

setvbuf(stdout, nil, _IONBF, 0)
func say(_ obj: [String: Any]) {
  let data = try! JSONSerialization.data(withJSONObject: obj)
  print(String(data: data, encoding: .utf8)!)
}

var args = Array(CommandLine.arguments.dropFirst())
guard let out = args.first, !out.hasPrefix("-") else { say(["error": "usage: record <out.wav> [--max s] [--quiet s] [--wait s]"]); exit(2) }
func opt(_ name: String, _ def: Double) -> Double {
  if let i = args.firstIndex(of: name), i + 1 < args.count, let v = Double(args[i + 1]) { return v }
  return def
}
let maxSeconds = opt("--max", 90), quietAfter = opt("--quiet", 1.4), waitFor = opt("--wait", 8)
let levelPath = out + ".level"

let engine = AVAudioEngine()
let input = engine.inputNode
let inFormat = input.outputFormat(forBus: 0)
guard inFormat.sampleRate > 0, let target = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true),
      let converter = AVAudioConverter(from: inFormat, to: target) else {
  say(["error": "No microphone found."]); exit(1)
}

var pcm = Data()          // 16-bit little-endian samples
let lock = NSLock()
var floor: Float = 0.004  // noise floor, learnt in the first half second
var floorSamples: [Float] = []
var heard = false
var lastVoice = Date()
let started = Date()

input.installTap(onBus: 0, bufferSize: 2048, format: inFormat) { buffer, _ in
  // Loudness of this buffer (first channel).
  var rms: Float = 0
  if let ch = buffer.floatChannelData?[0] {
    let n = Int(buffer.frameLength)
    var sum: Float = 0
    for i in 0..<n { sum += ch[i] * ch[i] }
    rms = n > 0 ? sqrt(sum / Float(n)) : 0
  }
  let t = Date().timeIntervalSince(started)
  lock.lock()
  if t < 0.5 { floorSamples.append(rms); floor = max(0.003, (floorSamples.reduce(0, +) / Float(floorSamples.count)) * 1.2) }
  else if rms > max(floor * 3.2, 0.012) { heard = true; lastVoice = Date() }
  lock.unlock()
  try? String(format: "%.3f", min(1, rms * 8)).write(toFile: levelPath, atomically: false, encoding: .utf8)

  // Convert to 16 kHz mono Int16.
  let ratio = target.sampleRate / inFormat.sampleRate
  let cap = AVAudioFrameCount(Double(buffer.frameLength) * ratio + 64)
  guard let conv = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: cap) else { return }
  var fed = false
  var err: NSError?
  converter.convert(to: conv, error: &err) { _, status in
    if fed { status.pointee = .noDataNow; return nil }
    fed = true; status.pointee = .haveData; return buffer
  }
  if let p = conv.int16ChannelData?[0], conv.frameLength > 0 {
    let bytes = Data(bytes: p, count: Int(conv.frameLength) * 2)
    lock.lock(); pcm.append(bytes); lock.unlock()
  }
}

func wavHeader(_ dataBytes: Int) -> Data {
  var h = Data()
  func u32(_ v: UInt32) { var x = v.littleEndian; h.append(Data(bytes: &x, count: 4)) }
  func u16(_ v: UInt16) { var x = v.littleEndian; h.append(Data(bytes: &x, count: 2)) }
  h.append("RIFF".data(using: .ascii)!); u32(UInt32(36 + dataBytes)); h.append("WAVE".data(using: .ascii)!)
  h.append("fmt ".data(using: .ascii)!); u32(16); u16(1); u16(1); u32(16000); u32(32000); u16(2); u16(16)
  h.append("data".data(using: .ascii)!); u32(UInt32(dataBytes))
  return h
}

func finish() -> Never {
  engine.stop()
  input.removeTap(onBus: 0)
  lock.lock(); let body = pcm; let didHear = heard; lock.unlock()
  try? FileManager.default.removeItem(atPath: levelPath)
  do { try (wavHeader(body.count) + body).write(to: URL(fileURLWithPath: out)) }
  catch { say(["error": "Couldn't write the recording: \(error.localizedDescription)"]); exit(1) }
  say(["wav": out, "seconds": Double(body.count) / 32000.0, "heard": didHear])
  exit(0)
}
signal(SIGTERM, SIG_IGN)
let term = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
term.setEventHandler { finish() }
term.resume()

engine.prepare()
do { try engine.start() } catch {
  say(["error": "The microphone didn't start. Allow it for Herdr in System Settings → Privacy & Security → Microphone."]); exit(1)
}

Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { _ in
  lock.lock(); let h = heard, last = lastVoice; lock.unlock()
  let t = Date().timeIntervalSince(started)
  if h && Date().timeIntervalSince(last) > quietAfter { finish() }
  if !h && t > waitFor { finish() }
  if t > maxSeconds { finish() }
}
RunLoop.main.run()
