// Dispatch's two pieces of reading, kept free of Herdr so they can be tested:
//   parseCommand(text): "could you do the following in a codex session: add tests" → {harness, task, subagents}
//   whyStuck(screen):  an agent's screen → {kind, reason, options: [{key, label}]} or null

// Harness words → Herdr program keys (programs.json / the built-in table).
const HARNESS_WORDS = [
  ["claude", /\bclaude(?:\s+code)?\b/i], ["codex", /\bcodex\b/i], ["opencode", /\bopen\s?code\b/i],
  ["gemini", /\bgemini(?:\s+cli)?\b/i], ["cursor", /\bcursor(?:\s+agent)?\b/i], ["kiro", /\bkiro\b/i],
  ["hermes", /\bhermes\b/i], ["pi", /\bpi\b(?!\s*=)/i], ["amp", /\bamp\b/i], ["copilot", /\bcopilot\b/i],
  ["goose", /\bgoose\b/i], ["qwen", /\bqwen(?:\s+code)?\b/i], ["aider", /\baider\b/i], ["droid", /\b(?:factory\s+)?droid\b/i],
  ["crush", /\bcrush\b/i], ["kimi", /\bkimi\b/i], ["antigravity", /\bantigravity\b/i], ["grok", /\bgrok\b/i],
];

// What speech recognition makes of the names, accepted only in "in a ___ session" phrasing.
const SPOKEN = [
  ["claude", /cla|clod|claud|clawed|cloud|clade|clyde|clot|claw|clawd|lord|cod(?=\s+code)/],
  ["codex", /code\s?x|codecs|codex|kodak's|co-?dex/], ["opencode", /open\s?code|open\s+coat/], ["kiro", /kiro|kero|kira|cairo|keto/],
  ["cursor", /cursor|curser|cursive/], ["gemini", /gemini|jiminy|gemma ni/], ["hermes", /hermes|hermies|her mess/], ["antigravity", /anti-?\s?gravity/],
];
const NOUN = "(?:session|agent|tab|instance|terminal|window|chat)";

const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

export function parseCommand(raw, fallback = "claude") {
  let text = String(raw ?? "").trim();
  if (!text) return null;
  // Which harness: the first one named in a routing phrase, else the first named anywhere.
  let harness = null;
  for (const [key, re] of HARNESS_WORDS) {
    const routed = new RegExp(`\\b(?:in|on|with|using|via|to|ask|tell|get|use|start|spawn|open|launch|have)\\s+(?:an?\\s+|the\\s+|my\\s+)?(?:new\\s+)?${re.source}`, "i");
    if (routed.test(text)) { harness = key; break; }
  }
  if (!harness) for (const [key, re] of SPOKEN) {
    if (new RegExp(`\\b(?:in|on|with|using|via|start|open|spawn|launch)\\s+(?:an?\\s+|the\\s+|my\\s+)?(?:new\\s+)?(?:${re.source})(?:\\s+code)?\\s+${NOUN}\\b`, "i").test(text)) { harness = key; break; }
  }
  if (!harness) for (const [key, re] of HARNESS_WORDS) if (re.test(text) && key !== "pi" && key !== "amp") { harness = key; break; }
  // Sub-agents: asked for by name, for parallel work, or "N agents".
  const many = text.match(/\b(\d+|one|two|three|four|five|six)\s+(?:sub-?\s?)?agents?\b/i);
  const subagents = /\bsub-?\s?agents?\b|\bin parallel\b|\bparallel(?:ly|ize)?\b|\bsplit (?:it|this|the work)\b|\bfan out\b/i.test(text) || Boolean(many && (NUM[many[1].toLowerCase()] ?? Number(many[1])) > 1);
  const count = many ? (NUM[many[1].toLowerCase()] ?? Number(many[1])) : null;

  // The task: what's left once the routing words are gone.
  const names = HARNESS_WORDS.map(([, re]) => re.source).join("|");
  const strip = [
    /^(?:hey|ok(?:ay)?|so|please|alright)[,\s]+/i,
    /^(?:could|can|would|will)\s+you\s+(?:please\s+)?/i,
    /^(?:i\s+(?:want|need)\s+you\s+to|i'?d\s+like\s+you\s+to)\s+/i,
    new RegExp(`^(?:please\\s+)?(?:ask|tell|get|have|use|start|spawn|open|launch|fire up|kick off|create)\\s+(?:an?\\s+|the\\s+|my\\s+)?(?:new\\s+)?(?:${names})(?:\\s+(?:session|agent|tab|instance|terminal))?\\s*(?:and\\s+|to\\s+|that\\s+|which\\s+|so it\\s+)?(?:have it\\s+|let it\\s+)?`, "i"),
    // "in a <anything> session", whatever the recogniser made of the name.
    new RegExp(`^(?:in|on|with|using|via)\\s+(?:an?\\s+|the\\s+|my\\s+)?(?:new\\s+)?[\\w'-]+(?:\\s+[\\w'-]+)?\\s+${NOUN}\\b[,:]?\\s*`, "i"),
    /^(?:can|could|would|will)\s+you\s+(?:please\s+)?/i,
    /^please\s+/i,
    /^(?:do|run|handle|take care of|work on)\s+(?:the\s+)?following(?:\s+task)?\s*/i,
    new RegExp(`\\s*,?\\s*\\b(?:in|on|with|using|via)\\s+(?:an?\\s+|the\\s+|my\\s+)?(?:new\\s+)?(?:${names})(?:\\s+(?:session|agent|tab|instance|terminal))?\\b`, "ig"),
    /\s*,?\s*\b(?:with|using|and spawn|spawn|use)\s+(?:\d+|one|two|three|four|five|six)?\s*(?:sub-?\s?agents?|agents)\b(?:\s+(?:as needed|accordingly|if needed|in parallel))?/ig,
    /\s*,?\s*\b(?:in parallel|accordingly)\b/ig,
    /^(?:the\s+)?following(?:\s+task)?\s*/i,
    /^(?:task|to|and)\s*[:\-–]?\s*/i,
    /^[?.!:\-–,\s]+/,
    /\s*\?+\s*$/,
  ];
  let task = text;
  for (let pass = 0; pass < 2; pass++) for (const re of strip) task = task.replace(re, (m) => (re.flags.includes("g") && !re.source.startsWith("^") ? " " : ""));
  task = task.replace(/\s{2,}/g, " ").trim().replace(/^(?:to|and|that)\s+/i, "");
  if (task) task = task[0].toUpperCase() + task.slice(1);
  return { harness: harness ?? fallback, task: task || text, subagents, count, named: Boolean(harness) };
}

export function subagentNote(count) {
  return `\n\nWork in parallel where it helps: split this into ${count ? `${count} ` : ""}independent parts and start each as a sub-agent with \`hc run\` (for example \`hc run --name part-1 -- claude "<the part>"\`; see \`hc --help\`). They appear beside you in Herdr. Wait for them with \`hc wait\`, check their work, and finish by summarising what each did.`;
}

// ── Why is it stuck? ─────────────────────────────────────────────────────────────────────────
// Rules (─── ╌╌╌ ═══) become "§" so a dialog's first line can be found; frames and colours go.
const RULE_LINE = /^[\s│┃|]*[─━═╌┄┈╍┅┉▔▁-]{8,}[\s│┃|]*$/;
const CLEAN = (s) => (RULE_LINE.test(s) ? "§" : s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "").replace(/[│┃┆┊║╎╏▌▐╭╮╰╯┌┐└┘]/g, " ").replace(/\s+$/g, ""));
const NUMBERED = /^\s*(?:[❯›>▸*]\s*)?(\d)[.)]\s+(.{2,120}?)\s*$/;
const HINT = /\b(?:enter to (?:confirm|select|continue)|esc to (?:cancel|close|skip|go back)|tab to amend|↑\/?↓|arrow keys|ctrl\+c to|press enter)\b/i;
const POINTER = /^(\s*)[❯›▸]\s+(\S.{0,118}?)\s*$/;

export function whyStuck(screen) {
  const all = String(screen ?? "").split("\n").map(CLEAN).filter((l) => l.trim()).slice(-40);
  if (!all.length || all.every((l) => l === "§")) return null;
  const lines = all.filter((l) => l !== "§");
  const tail = lines.join("\n");
  const options = [];
  let optionAt = -1; // index in `all` of the first option line

  // Numbered choices ("❯ 1. Yes", "2. No, and tell Claude…", "› 1. Update now"): press the digit.
  const from = Math.max(0, all.length - 16);
  for (let i = from; i < all.length; i++) {
    const m = all[i].match(NUMBERED);
    if (m && !options.some((o) => o.key === m[1])) {
      if (optionAt < 0) optionAt = i;
      options.push({ key: m[1], label: m[2].replace(/\s+[·(].*$/, "").slice(0, 48), keys: [m[1]] });
    }
  }
  // An arrow menu: one line with the pointer, its siblings at the same indent. Press ↓ n times, Enter.
  if (!options.length) {
    for (let i = all.length - 1; i >= from; i--) {
      const m = all[i].match(POINTER);
      if (!m) continue;
      const col = m[1].length + 2;
      const item = (l) => l !== "§" && !HINT.test(l) && /^\s*/.exec(l)[0].length === col && l.trim().length > 1;
      let a = i, b = i;
      while (a - 1 >= 0 && item(all[a - 1])) a--;
      while (b + 1 < all.length && item(all[b + 1])) b++;
      if (b === a) break; // a lone "❯ " prompt, not a menu
      const at = i - a;
      for (let k = a; k <= b; k++) {
        const label = (k === i ? m[2] : all[k].trim()).slice(0, 48), d = k - a - at;
        options.push({ key: String(k - a + 1), label, keys: [...Array(Math.abs(d)).fill(d > 0 ? "down" : "up"), "enter"] });
      }
      optionAt = a;
      break;
    }
  }
  if (!options.length) {
    const yn = lines.slice(-4).find((l) => /\[(?:Y\/n|y\/N|y\/n)\]|\((?:y\/n|Y\/n|y\/N)\)/.test(l));
    if (yn) options.push({ key: "y", label: "Yes", keys: ["y", "enter"] }, { key: "n", label: "No", keys: ["n", "enter"] });
  }

  // What the reason may be read from: not the options, not the key hints, not the footer.
  const above = optionAt >= 0 ? all.slice(0, optionAt) : all;
  const prose = above.filter((l) => l !== "§" && !HINT.test(l) && !NUMBERED.test(l));
  const find = (re) => [...prose].reverse().find((l) => re.test(l))?.trim();
  const rules = [
    ["permission", /\b(do you want to|allow|approve|permission|proceed\?|run this command|make this edit|trust (this|the) folder|y\/n|\[y\/N\]|\(y\/n\))/i],
    ["login", /\b(log ?in|sign ?in|authenticate|api key|unauthori[sz]ed|401\b|expired token|re-?auth)/i],
    ["limit", /\b(rate.?limit|429\b|usage limit|quota|too many requests|limit reached|out of credits|overloaded)/i],
    ["error", /\b(error|exception|traceback|failed|fatal|panic|cannot|could not|couldn't|ENOENT|EACCES|segmentation fault)\b/i],
    ["question", /\?\s*$/],
  ];
  for (const [kind, re] of rules) {
    const line = find(re);
    if (!line) continue;
    let reason = tidy(line, kind);
    // A permission question says little alone: add the command it's about, when the dialog shows one.
    if (kind === "permission" && optionAt >= 0) {
      const q = above.lastIndexOf(above.find((l, i) => l.trim() === line && i >= 0) ?? "");
      const cmd = [...above.slice(0, q)].reverse().find((l) => l !== "§" && /^\s*[$\w./~-][^:]{2,}$/.test(l) && /[\/ ]/.test(l.trim()) && !/^\s*(tip|bash command|create|edit|read)\b/i.test(l.trim()));
      if (cmd && above.slice(above.lastIndexOf(cmd), q).includes("§")) reason += ` (${cmd.trim().slice(0, 80)})`;
    }
    return { kind, reason, options, tail };
  }
  if (options.length) {
    // The dialog's title: the first line after the last rule above the options.
    const lastRule = above.lastIndexOf("§");
    const title = above.slice(lastRule + 1).find((l) => !HINT.test(l))?.trim();
    return { kind: "choice", reason: title ? `Wants you to pick: ${title.slice(0, 140)}` : "It's waiting for you to pick an option.", options, tail };
  }
  const last = prose[prose.length - 1] ?? lines[lines.length - 1];
  return { kind: "waiting", reason: tidy(last, "waiting"), options, tail };
}

const LEAD = { permission: "Wants your OK: ", login: "Needs you to sign in: ", limit: "Hit a limit: ", error: "Ran into an error: ", question: "Asked you: ", waiting: "Last said: " };
function tidy(line, kind) {
  const t = line.replace(/^\s*[❯›>▸*•·⏺●✻✳⎿]+\s*/, "").trim().slice(0, 160);
  return (LEAD[kind] ?? "") + t;
}
