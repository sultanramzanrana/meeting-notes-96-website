// Sealed local auto-save: round-trip, no plaintext at rest, wrong-key
// and tamper refusal, and legacy plaintext migration classification.
import assert from "node:assert/strict";
import {
  createDeviceKey, sealAutosave, openAutosave, parseAutosave,
} from "../public/autosave.mjs";

let n = 0;
const ok = (name) => { n++; console.log("ok", n, "-", name); };

const meeting = {
  title: "Secret budget meeting",
  notes: "Decided the private launch date.",
  transcript: "Speaker: the private launch date is set.",
  summary: ["Private launch date decided."],
  decisions: [], actions: [], details: [],
  updatedAt: "2026-12-26T00:00:00.000Z",
};

const key = await createDeviceKey();
assert.equal(key.extractable, false);
ok("device key is non-extractable");

const sealed = await sealAutosave(meeting, key);
assert.equal(parseAutosave(sealed).kind, "sealed");
ok("sealed save is classified as sealed");

for (const leak of [meeting.title, meeting.notes, meeting.transcript,
                    "private launch"]) {
  assert.ok(!sealed.includes(leak), "plaintext leaked: " + leak);
}
ok("sealed save contains no title, notes or transcript plaintext");

assert.deepEqual(await openAutosave(sealed, key), meeting);
ok("sealed save opens back to the exact meeting");

const again = await sealAutosave(meeting, key);
assert.notEqual(again, sealed);
assert.deepEqual(await openAutosave(again, key), meeting);
ok("each seal uses a fresh IV and still opens");

const wrongKey = await createDeviceKey();
await assert.rejects(() => openAutosave(sealed, wrongKey));
ok("a different device key cannot open the save");

const tampered = JSON.parse(sealed);
tampered.data = (tampered.data[0] === "A" ? "B" : "A") + tampered.data.slice(1);
await assert.rejects(() => openAutosave(JSON.stringify(tampered), key));
ok("tampered ciphertext is refused");

await assert.rejects(() => sealAutosave(meeting, null));
await assert.rejects(() => openAutosave(sealed, null));
ok("missing key fails closed instead of writing plaintext");

// Backward compatibility: older versions stored the bare meeting JSON.
const legacy = JSON.stringify(meeting);
assert.equal(parseAutosave(legacy).kind, "legacy");
assert.deepEqual(await openAutosave(legacy, key), meeting);
ok("legacy plaintext save is recognised and loadable for migration");

assert.equal(parseAutosave(null).kind, "empty");
assert.equal(parseAutosave("").kind, "empty");
assert.equal(parseAutosave("not json").kind, "invalid");
assert.equal(parseAutosave('{"format":"mn96-autosave","version":2}').kind, "invalid");
assert.equal(parseAutosave('{"unrelated":true}').kind, "invalid");
await assert.rejects(() => openAutosave("not json", key));
ok("empty and invalid saves are classified, never guessed");

console.log(`autosave tests: ${n}/${n} passed`);
