// Voice engine, shared by the Voice and Dispatch mods (each keeps a copy; this one is the source).
//
// Whisper first: whisper.cpp's `whisper-server` with OpenSuperWhisper's model and language
// (read from its settings), kept loaded while voice is on, so a phrase comes back in about a second.
// Without the server it runs `whisper-cli` once per phrase; without whisper.cpp it falls back to
// Apple's on-device speech recognition. Nothing leaves this Mac either way.
//
// Shared state (every mod sees it): "voice.prefs" {on, answerStuck, speakBack, autoSend}
//                                   "voice.state" {listening, busy, engine, model, level, last, connected, note}

import { exec, appHome, shared, setShared } from "herdr";
import { clean } from "./route.js";
export { clean };

export const DATA = () => `${appHome()}/data/voice`;
const SRC = () => `${appHome()}/mods/voice`;
const PORT = 47391;
// Names Whisper should expect, so "Claude" doesn't come back as "cla".
const PROMPT = "Claude, Claude Code, Codex, OpenCode, Kiro, Cursor, Gemini, Hermes, Antigravity, Copilot, Herdr, sub-agents, git, npm, README.";

export const DEFAULT_PREFS = { on: true, answerStuck: true, speakBack: false, autoSend: false };
export function prefs() { return { ...DEFAULT_PREFS, ...(shared("voice.prefs") ?? {}) }; }
export function setPref(k, v) { setShared("voice.prefs", { ...prefs(), [k]: v }); }
export function state() { return shared("voice.state") ?? {}; }
export function setState(patch) { setShared("voice.state", { ...state(), ...patch }); }

const sh = (script, timeout = 30_000) => exec("/bin/sh", ["-c", script], { timeout });
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

// ── What's available ───────────────────────────────────────────────────────────────────────────
let found = null; // { server, cli, model, lang, at }
export async function detect(force = false) {
  if (found && !force && Date.now() - found.at < 60_000) return found;
  const r = await sh(`
    for b in whisper-server whisper-cli; do p=$(command -v $b 2>/dev/null || ls /opt/homebrew/bin/$b /usr/local/bin/$b 2>/dev/null | head -1); echo "$b=$p"; done
    echo "model=$(defaults read ru.starmel.OpenSuperWhisper selectedWhisperModelPath 2>/dev/null)"
    echo "lang=$(defaults read ru.starmel.OpenSuperWhisper whisperLanguage 2>/dev/null)"
    ls "$HOME/Library/Application Support/ru.starmel.OpenSuperWhisper/whisper-models/"ggml-*.bin ${q(DATA())}/models/ggml-*.bin 2>/dev/null | head -5 | sed 's/^/any=/'
    [ -d /Applications/OpenSuperWhisper.app ] && echo osw=1`);
  const kv = {}, any = [];
  for (const l of r.stdout.split("\n")) { const i = l.indexOf("="); if (i > 0) { const k = l.slice(0, i), v = l.slice(i + 1).trim(); if (k === "any") any.push(v); else kv[k] = v; } }
  const model = kv.model && any.includes(kv.model) ? kv.model : kv.model || any[0] || null;
  found = { server: kv["whisper-server"] || null, cli: kv["whisper-cli"] || null, model: model || null,
    lang: kv.lang && kv.lang !== "auto" ? kv.lang : "auto", osw: kv.osw === "1", at: Date.now() };
  return found;
}
export const modelName = (p) => (p ? p.split("/").pop().replace(/^ggml-|\.bin$/g, "") : null);

// ── The helpers (compiled on first use, again when their source changes) ────────────────────────
async function helper(name, needsSpeech) {
  const bin = `${DATA()}/${name}`, src = `${SRC()}/${name}.swift`, plist = `${SRC()}/Info.plist`;
  const r = await sh(`mkdir -p ${q(DATA())} && { [ -x ${q(bin)} ] && [ ${q(bin)} -nt ${q(src)} ] || swiftc -O ${q(src)} -o ${q(bin)} -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker ${q(plist)} 2>&1 | grep -v warning | tail -3; } ; [ -x ${q(bin)} ] && echo ok`, 240_000);
  if (!r.stdout.includes("ok")) throw new Error(`The ${name} helper didn't build. It needs Xcode's command line tools (xcode-select --install).`);
  return bin;
}

// ── The server: loaded while voice is on ───────────────────────────────────────────────────────
export async function serverUp() {
  const r = await sh(`curl -s -m 1 -o /dev/null -w '%{http_code}' http://127.0.0.1:${PORT}/ 2>/dev/null`, 5000).catch(() => ({ stdout: "" }));
  return /^[234]/.test(r.stdout.trim());
}
export async function startServer() {
  const f = await detect();
  if (!f.server || !f.model) return false;
  if (await serverUp()) return true;
  await sh(`mkdir -p ${q(DATA())}; nohup ${q(f.server)} -m ${q(f.model)} -l ${q(f.lang)} --host 127.0.0.1 --port ${PORT} > ${q(DATA() + "/server.log")} 2>&1 & echo $! > ${q(DATA() + "/server.pid")}`);
  for (let i = 0; i < 40; i++) { if (await serverUp()) return true; await sh("sleep 0.5", 3000); }
  return false;
}
export async function stopServer() {
  await sh(`p=$(cat ${q(DATA() + "/server.pid")} 2>/dev/null); [ -n "$p" ] && kill "$p" 2>/dev/null; rm -f ${q(DATA() + "/server.pid")}; pkill -f 'whisper-server.*--port ${PORT}' 2>/dev/null; true`);
}

// ── One phrase ─────────────────────────────────────────────────────────────────────────────────
// Records until you stop talking (or stop() is called), then transcribes. Returns {text, engine}.
export async function listen({ max = 90 } = {}) {
  const f = await detect();
  const whisper = Boolean(f.model && (f.server || f.cli));
  if (!whisper) {
    const bin = await helper("dictate", true);
    const r = await exec(bin, [f.lang && f.lang !== "auto" ? f.lang : ""].filter(Boolean), { timeout: (max + 15) * 1000 });
    const out = JSON.parse(r.stdout.trim().split("\n").pop() || "{}");
    if (out.error) throw new Error(out.error);
    return { text: clean(out.text), engine: "apple" };
  }
  const bin = await helper("record", false);
  const wav = `${DATA()}/phrase.wav`;
  const r = await exec(bin, [wav, "--max", String(max)], { timeout: (max + 15) * 1000 });
  const out = JSON.parse(r.stdout.trim().split("\n").pop() || "{}");
  if (out.error) throw new Error(out.error);
  if (!out.heard || out.seconds < 0.3) return { text: "", engine: "whisper" };
  return { text: clean(await transcribe(wav, f)), engine: "whisper" };
}

export async function transcribe(wav, f) {
  if (f.server && (await serverUp())) {
    const r = await sh(`curl -s -m 60 http://127.0.0.1:${PORT}/inference -F file=@${q(wav)} -F response_format=json -F temperature=0 -F prompt=${q(PROMPT)}`, 70_000);
    try { return JSON.parse(r.stdout).text ?? ""; } catch {}
  }
  if (f.cli) {
    const r = await sh(`${q(f.cli)} -m ${q(f.model)} -l ${q(f.lang)} -nt -np --prompt ${q(PROMPT)} -f ${q(wav)} 2>/dev/null`, 120_000);
    return r.stdout;
  }
  throw new Error("Whisper isn't installed.");
}

export async function stop() {
  await sh(`pkill -TERM -f ${q(DATA() + "/record")} 2>/dev/null; pkill -TERM -f ${q(DATA() + "/dictate")} 2>/dev/null; true`, 5000);
}
export async function level() {
  const r = await sh(`cat ${q(DATA() + "/phrase.wav.level")} 2>/dev/null`, 3000).catch(() => ({ stdout: "" }));
  return Number(r.stdout) || 0;
}

// ── Out loud and into terminals ────────────────────────────────────────────────────────────────
export function speak(text) {
  if (!prefs().speakBack || !text) return Promise.resolve();
  return sh(`say ${q(String(text).slice(0, 400))}`, 60_000).catch(() => {});
}
// Paste into the focused terminal without pressing Enter; your clipboard is put back after.
export async function typeIntoFocused(run, text, enter = false) {
  const tmp = `${DATA()}/clip.txt`;
  await sh(`mkdir -p ${q(DATA())}; pbpaste > ${q(tmp)} 2>/dev/null; printf %s ${q(text)} | pbcopy`);
  run("terminal.paste", {});
  await sh(`sleep 0.35; pbcopy < ${q(tmp)}; rm -f ${q(tmp)}`, 5000);
  return enter;
}
