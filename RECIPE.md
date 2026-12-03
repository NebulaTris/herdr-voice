# Voice

A bar that lets you talk to any CLI agent in Herdr: ⌘⇧J, speak, and the words answer a stuck agent, ask for status, become a new task, or are typed into the focused terminal. Local Whisper (OpenSuperWhisper's model) or Apple speech.

![Voice](preview.png)

This is the brief for building Voice from an empty folder. The files in this repo are one build of it.

## What you see

- A 26 px bar docked at the bottom (or a 150 px pill in a status row), `#181825` with a 1 px `#313244` left border, JetBrains Mono.
- Left to right: a pixel microphone (7 × 10 cells at 2 px; `#a6adc8`, `#45475a` when off, pink `#f38ba8` and pulsing while listening), **VOICE** (bold 10 px), the state in bold 9 px: `WHISPER` or `APPLE` (green `#a6e3a1`), `LOADING` / `…` (mauve `#cba6f7`), `LISTENING` (pink), `OFF` (grey `#6c7086`).
- While listening, an 18 × 4 px level meter.
- What it heard or did, truncated (pink when it pressed nothing).
- A 10 px square on the right: filled green when on, an outline when off.

## How it behaves

- **⌘⇧J** / click / palette **Voice: talk to the focused agent** → `talk("auto")`; **Voice: say a new task** → `talk("dispatch")`; **Voice: turn on or off**. Pressing ⌘⇧J while listening stops and sends.
- The target is fixed when you start talking: the focused terminal, and the stuck agent named in `voice.state.connected`.
- Recording stops 1.4 s after speech ends, after 8 s with no speech, after 90 s, or on SIGTERM.
- Routing, in order: `intent()` says dispatch → `dispatch.inbox` (shared) and show Dispatch; status → summary of blocked (with reasons from the screen), working, done; watch → `voice.watch`, checked every 4 s, a notification (action `agent.focus`) when that agent is done or idle; a connected agent still `blocked` with ANSWER STUCK on → `answer()` against the options read from its screen; nothing focused → Dispatch; else paste into the focused terminal, Enter if the phrase ended "send it" or AUTO-SEND is on.
- Agent statuses only matter for answering (blocked) and reminders (done / idle).
- Off: no listening, `whisper-server` killed. On: detect engine, start `whisper-server` if there's a model.

## Built from

- `mod.json`: `place: "bottom"`, `size: 26`, three palette entries (`voice.talk`, `voice.task`, `voice.toggle`). `keys.json`: `cmd-shift-j` → `voice.talk`.
- `main.js`: a `View`; `nextCommand()` loop (`talk`, `task`, `stop`, `toggle`, `refresh`); `close()` stops the server. Herdr: `agents`, `focused`, `run`, `hc`, `theme`, `checking`, `nextCommand`, `notify`, `shared`, `setShared`, `layout`. Commands: `terminal.paste`, `layout.show {id: "panel"}` (only if the layout has it).
- `engine.js`: prefs/state in shared keys `voice.prefs`, `voice.state`; `detect()` (whisper-server, whisper-cli, OpenSuperWhisper's `selectedWhisperModelPath` and `whisperLanguage` via `defaults read`, models in its folder or `data/voice/models`); `startServer()` (`nohup whisper-server -m … -l … --host 127.0.0.1 --port 47391`); `listen()`; `transcribe()` (POST `/inference` with `response_format=json`, `temperature=0`, and a prompt naming the harnesses so "Claude" isn't heard as "cla"); `typeIntoFocused()` (save clipboard, `pbcopy`, `terminal.paste`, restore).
- `record.swift`: AVAudioEngine tap → 16 kHz mono Int16 WAV; adaptive noise floor from the first 0.5 s; speech when RMS > 3.2 × floor and > 0.012; writes the level to `<wav>.level` every 100 ms; prints `{"wav","seconds","heard"}`.
- `dictate.swift`: SFSpeechRecognizer (on-device when supported) for the fallback. Both are built with `swiftc -O` and `-sectcreate __TEXT __info_plist Info.plist` (microphone and speech usage strings).
- `route.js`: `intent()`, `answer()`, `clean()`. `brain.js`: `whyStuck()` (from Dispatch).

## Watch out

- Approvals must come only from clear words. A number, yes/no words, an option's own words, or "no, <instead>" through a "tell it what to do differently" option. Ambiguous phrases (two options start with what was said) press nothing.
- Whisper invents "Thank you." and `[BLANK_AUDIO]` on near-silence: drop them, and skip recordings with no speech.
- Claude Code's arrow menus have no numbers: the option's keys are ↓ × n then Enter.
- `hc send` presses Enter itself; don't press it again.
- There's no `setTimeout` in a mod: wait with `cx.sleep` or a shell `sleep`.
- The helpers are compiled from `mods/voice/`: renaming the folder means changing `SRC` in `engine.js`.
- Herdr's launcher shell may show its own prompt (oh-my-zsh's update question) before an agent starts.

## Done when

- `herdr-app check` passes; `node --test mods/voice/test_route.mjs` passes.
- ⌘⇧J with a Claude Code pane focused: say "list the files here, send it" → the words appear in Claude's prompt and are sent.
- An agent waiting on "Do you want to proceed?": say "yes" → `1` is pressed; say "maybe" → nothing is pressed and the bar says so.
- "What's going on?" → the bar lists who needs you.
- The square off → `pgrep -f whisper-server` finds nothing.
