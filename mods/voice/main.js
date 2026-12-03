// Voice: talk to any CLI agent in Herdr. One key, no per-agent code.
//
// ⌘⇧J (voice.talk) listens until you stop talking, transcribes with Whisper (OpenSuperWhisper's model,
// on this Mac), then sends it where it belongs:
//   1. an agent that's stuck and connected in Dispatch's voice section: your words answer it
//      ("yes", "two", "no, use pnpm instead"). Approvals only on clear words; anything else presses nothing.
//   2. "what's going on?" → who needs you, who's working (said out loud if SPEAK BACK is on).
//      "tell me when <name> is done" → a reminder when it finishes.
//   3. "in a codex session, …" / "dispatch …", or nothing focused → Dispatch sends it as a new task.
//   4. otherwise: typed into the focused terminal (Claude, Codex, Kiro, a shell…). End with "send it"
//      to press Enter, or turn on AUTO-SEND.
// Status row pill: VOICE with the engine; click to talk, the square to turn voice on or off.
// Off means off: no key, no mic, and Whisper's server is stopped (its model leaves memory).

import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, focused, run, hc, theme, checking, nextCommand, notify, shared, setShared, layout } from "herdr";
import { prefs, setPref, state, setState, detect, startServer, stopServer, serverUp, listen, stop, level, speak, typeIntoFocused, modelName } from "./engine.js";
import { intent, answer } from "./route.js";
import { whyStuck } from "./brain.js";

const MONO = "JetBrains Mono";
const C = { chrome: "#181825", raised: "#313244", line: "#45475a", text: "#cdd6f4", dim: "#a6adc8", faint: "#6c7086",
  work: "#89b4fa", needs: "#f38ba8", done: "#a6e3a1", warn: "#f9e2af", mauve: "#cba6f7" };
const mono = (size, color, bold = false) => { const d = div().font_family(MONO).text_size(size).text_color(color); return bold ? d.font_bold() : d; };
// A 7×10 pixel microphone.
export const mic = (s, c) => div().relative().w(7 * s).h(10 * s).flex_none().children([
  [2, 0, 3, 6], [1, 1, 5, 4], [0, 4, 1, 2], [6, 4, 1, 2], [1, 6, 5, 1], [3, 7, 1, 2], [1, 9, 5, 1],
].map(([x, y, w, h]) => div().absolute().left(x * s).top(y * s).w(w * s).h(h * s).bg(c)));
const pause = (cx, ms) => cx.sleep(ms);
// Pixel HQ Plus keeps Dispatch in a right-hand column with this id; other layouts may not have it.
export const showPanel = () => { try { if (JSON.stringify(layout() ?? {}).includes('"id":"panel"')) run("layout.show", { id: "panel" }); } catch {} };

export default class Voice extends View {
  init(_p, cx) {
    if (checking()) return;
    setState({ listening: false, busy: false, level: 0 });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "talk") this.talk(cx, "auto");
        else if (c === "task") this.talk(cx, "dispatch");
        else if (c === "stop") stop();
        else if (c === "toggle") this.power(!prefs().on, cx);
        else if (c === "refresh") this.power(prefs().on, cx, true);
        cx.notify();
      }
    });
    cx.spawn(async (cx) => { await this.power(prefs().on, cx, true); });
    cx.timer.every(4000, (cx) => this.watch(cx));
  }

  async close() { await stopServer().catch(() => {}); }

  // ── On / off ───────────────────────────────────────────────────────────────────────────────
  async power(on, cx, boot = false) {
    if (!boot) setPref("on", on);
    if (!on) { await stop(); await stopServer(); setState({ engine: "off", note: "Voice is off." }); cx.notify(); return; }
    const f = await detect(true).catch(() => ({}));
    const engine = f.model && (f.server || f.cli) ? "whisper" : "apple";
    setState({ engine, model: modelName(f.model), lang: f.lang, osw: f.osw, hasWhisper: Boolean(f.server || f.cli), note: "" });
    cx.notify();
    if (f.server && f.model) { setState({ warming: true }); cx.notify(); const ok = await startServer(); setState({ warming: false, server: ok }); cx.notify(); }
  }

  // ── Talking ────────────────────────────────────────────────────────────────────────────────
  async talk(cx, mode) {
    const p = prefs();
    if (!p.on) { setState({ note: "Voice is off: turn it on with the square on the VOICE pill or in Dispatch." }); cx.notify(); return; }
    if (state().listening) { await stop(); return; }
    // Where it goes is decided now, before you look elsewhere.
    const f = focused();
    const target = f?.terminal ?? null;
    const conn = state().connected;
    setState({ listening: true, busy: false, note: "", heard: "" });
    cx.notify();
    const meter = cx.timer.every(150, (cx) => cx.spawn(async (cx) => { if (state().listening) { setState({ level: await level() }); cx.notify(); } }));
    let text = "", engine = "";
    try { ({ text, engine } = await listen()); }
    catch (e) { setState({ listening: false, note: String(e?.message ?? e) }); meter?.cancel?.(); cx.notify(); return; }
    meter?.cancel?.();
    setState({ listening: false, busy: true, level: 0, heard: text, engine });
    cx.notify();
    try { await this.route(text, { mode, target, conn, f }, cx); }
    catch (e) { setState({ note: String(e?.message ?? e) }); }
    setState({ busy: false });
    cx.notify();
  }

  async route(text, { mode, target, conn, f }, cx) {
    if (!text) { setState({ note: "I didn't hear anything." }); return; }
    const p = prefs();
    const it = intent(text);

    if (mode === "dispatch" || it.type === "dispatch") return this.toDispatch(it.type === "dispatch" ? it.text : text);
    if (it.type === "status") return this.status();
    if (it.type === "watch") {
      setShared("voice.watch", [...((shared("voice.watch") ?? []).filter((w) => w.name !== it.name)), { name: it.name, at: Date.now() }]);
      setState({ note: `I'll tell you when ${it.name} is done.` });
      return speak(`Okay, I'll tell you when ${it.name} is done.`);
    }
    if (it.type === "stop-watch") { setShared("voice.watch", []); setState({ note: "Reminders cleared." }); return; }

    // A stuck agent connected in Dispatch gets your answer.
    const a = conn && p.answerStuck ? agents().find((x) => x.address === conn && x.status === "blocked") : null;
    if (a) return this.answerStuck(a, text);

    // Nothing to type into: it's a task.
    if (!target) return this.toDispatch(text);
    await typeIntoFocused(run, it.text);
    if (it.enter || p.autoSend) { await pause(cx, 120); await hc(["keys", target, "enter"]).catch(() => {}); }
    setState({ note: `Typed into ${f?.agent ? "the agent" : "the terminal"}${it.enter || p.autoSend ? " and sent" : ""}.` });
  }

  async answerStuck(a, text) {
    const who = (a.tab_name && !/^\d+$/.test(a.tab_name) ? a.tab_name : a.program?.name) ?? a.address;
    const screen = (await hc(["read", a.address]).catch(() => ({ stdout: "" }))).stdout;
    const why = whyStuck(screen.split("\n").slice(-60).join("\n"));
    const r = answer(text, why?.options ?? []);
    if (r.unclear) {
      const opts = (why?.options ?? []).map((o) => `${o.key} ${o.label}`).join(" · ");
      setState({ note: `Pressed nothing in ${who}: "${text}" isn't one of ${opts}. Say a number, yes or no.` });
      return speak("I didn't press anything. Say a number, yes, or no.");
    }
    if (r.option) await hc(["keys", a.address, ...(r.option.keys ?? [r.option.key])]);
    if (r.freeText) { if (r.option) await hc(["read", a.address]).catch(() => {}); await hc(["send", a.address, r.freeText]); }
    setState({ note: `Answered ${who}: ${r.option ? r.option.label : ""}${r.option && r.freeText ? " → " : ""}${r.freeText ?? ""}` });
    return speak(`Done. ${r.option ? r.option.label : "Sent"}.`);
  }

  toDispatch(text) {
    setShared("dispatch.inbox", { text, at: Date.now() });
    showPanel();
    setState({ note: "Sent to Dispatch." });
  }

  async status() {
    const list = agents();
    const blocked = list.filter((a) => a.status === "blocked"), working = list.filter((a) => a.status === "working"), done = list.filter((a) => a.status === "done");
    const name = (a) => (a.tab_name && !/^\d+$/.test(a.tab_name) ? a.tab_name : a.program?.name ?? a.address);
    const parts = [];
    for (const a of blocked.slice(0, 3)) {
      const why = whyStuck((await hc(["read", a.address]).catch(() => ({ stdout: "" }))).stdout.split("\n").slice(-60).join("\n"));
      parts.push(`${name(a)} needs you. ${(why?.reason ?? "").replace(/^Last said: /, "It last said: ")}`);
    }
    if (blocked.length > 3) parts.push(`${blocked.length - 3} more need you.`);
    if (working.length) parts.push(`${working.length} working${working.length <= 3 ? ": " + working.map(name).join(", ") : ""}.`);
    if (done.length) parts.push(`${done.length} finished: ${done.slice(0, 3).map(name).join(", ")}.`);
    const msg = parts.length ? parts.join(" ") : "All quiet. Nobody needs you.";
    setState({ note: msg });
    await speak(msg);
  }

  // Reminders: "tell me when X is done".
  watch(cx) {
    const list = shared("voice.watch") ?? [];
    if (!list.length) return;
    const keep = [];
    for (const w of list) {
      const n = w.name.toLowerCase();
      const a = agents().find((x) => [x.tab_name, x.title, x.program?.name, x.space_name, x.pane_name].some((s) => s && String(s).toLowerCase().includes(n)));
      if (a && (a.status === "done" || a.status === "idle") && Date.now() - w.at > 8000) {
        notify({ title: `${w.name} is done`, body: "You asked to be told.", action: { name: "agent.focus", args: { terminal: a.address } } });
        speak(`${w.name} is done.`);
      } else keep.push(w);
    }
    if (keep.length !== list.length) { setShared("voice.watch", keep); cx.notify(); }
  }

  // ── Status row pill ────────────────────────────────────────────────────────────────────────
  render() {
    const t = theme(), p = prefs(), s = state();
    const on = p.on;
    const color = !on ? C.faint : s.listening ? C.needs : s.busy || s.warming ? C.mauve : C.done;
    const word = !on ? "OFF" : s.listening ? "LISTENING" : s.busy ? "…" : s.warming ? "LOADING" : (s.engine === "whisper" ? "WHISPER" : "APPLE");
    const lvl = Math.max(0, Math.min(1, s.level ?? 0));
    return h_flex().id("voice-status").size_full().px(8).gap(6).items_center().cursor_pointer()
      .bg(t.chrome).border_l_1().border_color(C.raised).hover((st) => st.bg(t.hover))
      .tooltip(!on ? "Voice is off. Click the square to turn it on."
        : `Click or ⌘⇧J to talk to the focused agent (any CLI). ${s.engine === "whisper" ? `Whisper ${s.model ?? ""}` : "Apple speech"}${s.note ? `\n${s.note}` : ""}`)
      .on_click((_e, cx) => { if (on) this.talk(cx, "auto"); })
      .child(div().relative().child(s.listening ? mic(2, C.needs).loop("opacity", { from: 0.4, to: 1, period: 600, easing: "ease-in-out" }) : mic(2, on ? C.dim : C.line)))
      .child(mono(10, on ? C.text : C.faint, true).child("VOICE"))
      .child(mono(9, color, true).child(word))
      .when(Boolean(s.listening), (el) => el.child(div().w(18).h(4).bg(C.raised).child(div().h(4).w(Math.round(18 * lvl)).bg(C.needs))))
      // As a wide bar (docked at the bottom) there's room for what it heard and did.
      .child(mono(9.5, /Pressed nothing|didn't|isn't|Couldn't/.test(s.note ?? "") ? C.needs : C.faint).flex_1().min_w(0).truncate()
        .child(on ? (s.listening ? "" : s.note || (s.heard ? `heard: "${s.heard}"` : "")) : ""))
      .child(div().id("voice-power").size(10).flex_none().cursor_pointer().border_1().border_color(on ? C.done : C.line).bg(on ? C.done : "transparent")
        .tooltip(on ? "Turn voice off (stops the mic and unloads Whisper)" : "Turn voice on")
        .on_click((_e, cx) => { cx.stop_propagation(); cx.spawn(async (cx) => this.power(!on, cx)); }));
  }
}
