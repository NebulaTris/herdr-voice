// node --test mods/voice/test_route.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { intent, answer, clean } from "./route.js";

const CLAUDE = [
  { key: "1", label: "Yes" },
  { key: "2", label: "Yes, and always allow access to /tmp/dz/dispatch-try from this project" },
  { key: "3", label: "Yes, and switch to auto mode" },
  { key: "4", label: "No" },
];
const CLAUDE_TELL = [{ key: "1", label: "Yes" }, { key: "2", label: "Yes, and don't ask again for npm run build commands" }, { key: "3", label: "No, and tell Claude what to do differently" }];
const MENU = [{ key: "1", label: "Apply (all models)" }, { key: "2", label: "Apply (Opus 5.5 only)" }, { key: "3", label: "Keep 1M" }];

test("approvals need clear words", () => {
  for (const [said, key] of [["Yes.", "1"], ["yeah go ahead", undefined], ["Go ahead.", "1"], ["two", "2"], ["Option 4", "4"], ["the second one", "2"],
    ["always allow", "2"], ["No.", "4"], ["deny", "4"], ["Keep 1M", "3"], ["apply all models", "1"]]) {
    const opts = said === "Keep 1M" || said === "apply all models" ? MENU : CLAUDE;
    const r = answer(said, opts);
    if (key === undefined) assert.equal(r.unclear, true, said);
    else assert.equal(r.option?.key, key, said);
  }
  assert.equal(answer("maybe later", CLAUDE).unclear, true);
  assert.equal(answer("delete everything", CLAUDE).unclear, true);
  assert.equal(answer("apply", MENU).unclear, true); // two options start with Apply: press nothing
});

test("no, and do this instead", () => {
  const r = answer("No, use pnpm instead of npm", CLAUDE_TELL);
  assert.equal(r.option.key, "3");
  assert.equal(r.freeText, "use pnpm instead of npm");
  assert.equal(answer("don't ask again", CLAUDE_TELL).option.key, "2");
});

test("a question with no options takes the words as the answer", () => {
  assert.deepEqual(answer("Keep the old config", []), { freeText: "Keep the old config" });
});

test("intents", () => {
  assert.equal(intent("What's going on?").type, "status");
  assert.equal(intent("is anyone stuck").type, "status");
  assert.deepEqual(intent("Tell me when the auth fix is done."), { type: "watch", name: "auth fix" });
  assert.deepEqual(intent("dispatch: write tests for the parser"), { type: "dispatch", text: "write tests for the parser" });
  assert.equal(intent("In a Claude session, fix the footer").type, "dispatch");
  assert.deepEqual(intent("run the tests again, send it"), { type: "text", text: "run the tests again", enter: true });
  assert.deepEqual(intent("refactor the login handler"), { type: "text", text: "refactor the login handler", enter: false });
});

test("whisper's habits on silence", () => {
  assert.equal(clean(" [BLANK_AUDIO] "), "");
  assert.equal(clean("Thank you."), "");
  assert.equal(clean(" Fix the bug [MUSIC] in the parser. "), "Fix the bug in the parser.");
});
