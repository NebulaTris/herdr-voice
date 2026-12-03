// What a spoken phrase means. Pure, so it can be tested.
//   intent(text)                → {type: "status" | "watch" | "stop-watch" | "dispatch" | "text", ...}
//   answer(text, options)       → {option} | {freeText, via?} | {unclear}
// Approvals only happen on clear words: "yes", "two", "allow", "no"… A phrase that matches none of
// the options presses nothing.

const NUMS = { one: 1, first: 1, two: 2, second: 2, to: 2, too: 2, three: 3, third: 3, four: 4, fourth: 4, for: 4, five: 5, fifth: 5, six: 6 };
const words = (s) => String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").replace(/\s+/g, " ").trim();

export function intent(raw) {
  const t = words(raw);
  if (!t) return { type: "none" };
  if (/^(?:what'?s going on|what is going on|status|fleet status|who needs me|does anyone need me|anyone stuck|is anyone stuck|what'?s happening|how are (?:the|my) agents(?: doing)?)\b/.test(t)) return { type: "status" };
  let m = t.match(/^(?:tell|let) me (?:know )?when (.+?) (?:is|are|gets|has|have) (?:done|finished|ready|complete|completed)$/);
  if (m) return { type: "watch", name: m[1].replace(/^the /, "") };
  if (/^(?:stop watching|forget the reminders|cancel (?:the )?reminders?)/.test(t)) return { type: "stop-watch" };
  m = String(raw).trim().match(/^(?:dispatch|new task|start a task|spawn(?: an? agent)?)[,:]?\s+(.+)$/i);
  if (m) return { type: "dispatch", text: m[1] };
  if (/^(?:in|on|with|using) (?:an? |the |my )?(?:new )?\S+(?: \S+)? (?:session|agent|instance)\b/.test(t)) return { type: "dispatch", text: String(raw).trim() };
  // "…send it" / "…and press enter" at the end: send, without those words.
  m = String(raw).trim().match(/^(.*?)[,.\s]*(?:and\s+)?(?:send it|send|submit(?: it)?|press enter|hit enter|enter)[.!]?$/i);
  if (m && m[1].trim()) return { type: "text", text: m[1].trim(), enter: true };
  return { type: "text", text: String(raw).trim(), enter: false };
}

export function answer(raw, options = []) {
  const t = words(raw);
  if (!t) return { unclear: true };
  if (!options.length) return { freeText: String(raw).trim() };
  const lab = (o) => words(o.label);
  const find = (pred) => options.find(pred);

  // A number: "two", "option 2", "the second one", "number three".
  const n = t.match(/^(?:option |number |choice |pick |press |the )?(\d|one|first|two|second|three|third|four|fourth|five|fifth|six)(?: one| option)?(?: please)?$/);
  if (n) {
    const k = String(NUMS[n[1]] ?? n[1]);
    const o = find((o) => o.key === k) ?? options[Number(k) - 1];
    if (o) return { option: o };
  }
  // The option's own words: "yes and don't ask again", "keep 1m", "apply all models".
  const exact = find((o) => lab(o) === t || (t.length > 6 && lab(o).startsWith(t)));
  if (exact) return { option: exact };

  const yes = /^(?:yes|yeah|yep|yup|sure|ok|okay|approve|approved|allow|allow it|go ahead|do it|proceed|confirm|accept|run it|go for it)(?: please| it)?$/;
  const always = /^(?:yes )?(?:always|always allow|don'?t ask again|allow always|yes always)(?: .*)?$/;
  const no = /^(?:no|nope|nah|deny|denied|reject|cancel|stop|don'?t|do not|skip)(?: please| it| thanks)?$/;
  if (always.test(t)) { const o = find((o) => /always|don'?t ask/.test(lab(o))); if (o) return { option: o }; }
  if (yes.test(t)) { const o = find((o) => /^(?:yes|allow|approve|proceed|apply|continue|ok)\b/.test(lab(o)) && !/always|don'?t ask|auto mode/.test(lab(o))) ?? find((o) => /^(?:yes|allow|approve)/.test(lab(o))); if (o) return { option: o }; }
  if (no.test(t)) { const o = find((o) => /^(?:no|deny|reject|cancel|skip|keep)\b/.test(lab(o))); if (o) return { option: o }; }

  // "No, use pnpm instead": say it to the agent through its "tell it what to do differently" option.
  const nb = String(raw).trim().match(/^(?:no|nope|don'?t)[,.]?\s+(?:instead\s+)?(.{3,})$/i);
  const tell = find((o) => /tell .* (?:what to do|differently)|what to do differently|instead/.test(lab(o)));
  if (nb && tell) return { option: tell, freeText: nb[1].trim() };
  return { unclear: true };
}

// Whisper's habits on near-silence, and stray markup.
export function clean(t) {
  const s = String(t ?? "").replace(/\[(?:BLANK_AUDIO|MUSIC|NOISE|SILENCE|INAUDIBLE)[^\]]*\]|\((?:silence|music|noise)[^)]*\)/gi, " ").replace(/\s+/g, " ").trim();
  return /^(?:thank you\.?|thanks for watching[.!]?|you|\.+|bye\.?)$/i.test(s) ? "" : s;
}

