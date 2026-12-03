<div align="center">

# 🎙️ Voice

**Talk to any CLI agent in Herdr. Local Whisper, one key.**

<img alt="Herdr: mod" src="https://img.shields.io/badge/Herdr-mod-cba6f7?style=flat-square&labelColor=1e1e2e"> <img alt="macOS: 14+" src="https://img.shields.io/badge/macOS-14%2B-89b4fa?style=flat-square&labelColor=1e1e2e"> <img alt="works with: any CLI agent" src="https://img.shields.io/badge/works%20with-any%20CLI%20agent-89b4fa?style=flat-square&labelColor=1e1e2e"> <img alt="audio: stays on your Mac" src="https://img.shields.io/badge/audio-stays%20on%20your%20Mac-a6e3a1?style=flat-square&labelColor=1e1e2e"> <img alt="license: MIT" src="https://img.shields.io/badge/license-MIT-f9e2af?style=flat-square&labelColor=1e1e2e">

<img src="preview.png" alt="Voice" width="820">

<sub>You press ⌘⇧J and say "yes": the stuck agent's 1 Yes is pressed. The stuck-agent cards and voice switches live in Dispatch; on its own, Voice is a bar along the bottom.</sub>

</div>

Press **⌘⇧J**, talk, stop. Your words answer a stuck agent, ask what's going on, become a new task, or are typed into **whatever agent is focused**: Claude Code, Codex, Kiro, Cursor, OpenCode, Gemini, Hermes, or a plain shell. Nothing is written per agent. Transcription runs on your Mac with [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and your [OpenSuperWhisper](https://github.com/Starmel/OpenSuperWhisper) model.

## ✨ What you get

| | | |
|---|---|---|
| 🤖 | **Any agent** | It types into the focused terminal, so every CLI agent works. End with "send it" to press Enter. |
| ✅ | **Answer stuck agents** | "Yes", "two", "always allow", "no, use pnpm instead". It only presses on clear words; anything else presses nothing. |
| 📣 | **"What's going on?"** | Who needs you and why, who's working, who's done. Out loud if you like. |
| ⏰ | **"Tell me when X is done"** | A reminder when that agent finishes. |
| 🚀 | **New tasks** | "In a codex session, …" goes to Dispatch, which starts it. |
| ⚡ | **Fast and local** | whisper-server keeps your model loaded while voice is on; off unloads it. Apple speech as a fallback. |

<details>
<summary><b>Settings</b></summary>

Shared with Dispatch, which shows them as toggles:

| Setting | Default | |
|---|---|---|
| **ON / OFF** | on | Off: no mic, Whisper unloaded |
| **ANSWER STUCK** | on | Your words answer the connected stuck agent |
| **SPEAK BACK** | off | Status and confirmations out loud (macOS `say`) |
| **AUTO-SEND** | off | Press Enter after typing what you said |

Without Dispatch: the palette's **Voice: turn on or off**, or `voice.prefs` in `~/.config/herdr-app/shared.json`.
</details>

## 🚀 Install

**One command** (macOS, with [Herdr App](https://herdr.dev) installed):

```sh
curl -fsSL https://raw.githubusercontent.com/NebulaTris/herdr-voice/main/install.sh | sh
```

It copies `mods/voice` into Herdr and binds **⌘⇧J** (only if that key is free in your `keys.json`), then checks it. No restart: Herdr picks it up live. Running it again updates (your old copy is backed up). [Read the script](install.sh) first if you like.

<details>
<summary><b>Other ways</b></summary>

**Ask your Herdr agent:**

> Add the Herdr mod at https://github.com/NebulaTris/herdr-voice. Read every file first, keep my existing mods and keys, and check it.

**By hand:**

```sh
git clone https://github.com/NebulaTris/herdr-voice
cp -R herdr-voice/mods/voice ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/voice
```

Then add `"cmd-shift-j"` from this repo's `keys.json` to the `global` section of yours.
</details>

### Needs

- [Herdr App](https://herdr.dev) on macOS 14+
- Xcode command line tools, once: `xcode-select --install` (it builds two tiny Swift helpers)
- Recommended: `brew install whisper-cpp` and a Whisper model (your [OpenSuperWhisper](https://github.com/Starmel/OpenSuperWhisper) model is used as is). Without them it uses Apple's on-device speech.

## 🎮 Use

| Do | What happens |
|---|---|
| ⌘⇧J | talk (again to stop early) |
| "…, send it" | type it and press Enter |
| "yes" · "two" · "no" | answer the connected stuck agent |
| "what's going on?" | fleet status |
| "tell me when X is done" | a reminder |
| ■ on the bar | turn voice on or off |

## 🔒 What it runs

The microphone (macOS asks once). `whisper-server` on 127.0.0.1:47391 while voice is on, or `whisper-cli` per phrase. `defaults read ru.starmel.OpenSuperWhisper` to find your model. `pbcopy`/`pbpaste` to type into the focused terminal (your clipboard is put back), `hc` to answer agents, `say` if SPEAK BACK is on. **Audio and text never leave your Mac.**

## 🧰 Troubleshooting

| If… | Then… |
|---|---|
| The bar says APPLE, not WHISPER | Install whisper.cpp (`brew install whisper-cpp`) and a model, then turn voice off and on. |
| "The microphone didn't start" | System Settings → Privacy & Security → Microphone → allow Herdr. |
| It hears names wrong | Whisper is told the harness names; Apple speech isn't. Whisper fixes most of it. |
| It pressed nothing | On purpose: say a number, yes or no. Approvals only happen on clear words. |

## 🗑️ Uninstall

```sh
curl -fsSL https://raw.githubusercontent.com/NebulaTris/herdr-voice/main/install.sh | sh -s -- --uninstall
```

Moves the mod to `~/.config/herdr-app/backup-mods/` (nothing is deleted) and unbinds only the keys it added.

## 🧩 The family

Small mods that work alone and better together. They come from [Pixel HQ Plus](https://github.com/NebulaTris/herdr-pixel-hq-plus), a pixel-art office layout for Herdr with all of them (27 mods).

| | Mod | What it does |
|---|---|---|
| 🔎 | [**Agent Threads**](https://github.com/NebulaTris/herdr-agent-threads) | Spotlight for every coding agent's conversations, inside Herdr. |
| 🏢 | [**Harness HQ**](https://github.com/NebulaTris/herdr-harness-hq) | Every coding-agent harness, as a pixel pet at its desk. |
| 🌐 | [**Pixel Browser**](https://github.com/NebulaTris/herdr-pixel-browser) | Open your agents' links in a real browser, inside Herdr. |
| 🐕 | [**Dispatch**](https://github.com/NebulaTris/herdr-dispatch) | Who's stuck, and why. Plus tasks by voice or text. |
| 🎙️ | **Voice** (you're here) | Talk to any CLI agent in Herdr. Local Whisper, one key. |

## 🛠️ For contributors

[`RECIPE.md`](RECIPE.md) is the full brief: what it looks like, how it behaves, what it's built from and what to watch out for. Another agent can rebuild the mod from it.

```sh
node --test mods/voice/test_route.mjs
```

## 🙏 Credits

[whisper.cpp](https://github.com/ggml-org/whisper.cpp) (MIT). [OpenSuperWhisper](https://github.com/Starmel/OpenSuperWhisper) (MIT): Voice uses the model you picked there. Made by [@NebulaTris](https://github.com/NebulaTris) with Claude. MIT licensed.
