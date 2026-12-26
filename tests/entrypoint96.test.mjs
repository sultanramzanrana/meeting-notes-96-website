// Entrypoint wiring: vault pack sealed gate, fail-closed.
import test from "node:test";
import assert from "node:assert/strict";
import { packMeeting, unpackMeeting, validateSealedMeetingWrite }
  from "../public/vault.mjs";

const b64 = (n) => Buffer.alloc(n, 7).toString("base64url");
const envelope = (product) => ({
  record_id: "r".repeat(24), account_ref: "a".repeat(24), product,
  suite_id: "96-NEON-1", epoch: 1, size_bucket: 1024,
  ciphertext: b64(12 + 16 + 1024), wrapped_dek_owner: b64(60),
  wrapped_dek_recovery: null, version: 1, created_minute: 1,
});

test("meeting-notes-96 sealed write gate exact product only", () => {
  assert.deepEqual(validateSealedMeetingWrite(envelope("meeting-notes-96")),
    { ok: true, sealed: true, stored: false });
  assert.equal(validateSealedMeetingWrite(envelope("vpn-96")).ok, false);
  assert.equal(validateSealedMeetingWrite(null).ok, false);
});
test("meeting-notes-96 pack refuses bad envelope, packs good one unstripped payload", async () => {
  const meeting = { title: "T", notes: "n" };
  await assert.rejects(
    () => packMeeting({ ...meeting, sealedEnvelope: envelope("vpn-96") }, "pass-96"),
    /sealed_envelope_refused/);
  const blob = await packMeeting(
    { ...meeting, sealedEnvelope: envelope("meeting-notes-96") }, "pass-96");
  const opened = await unpackMeeting(blob, "pass-96");
  assert.equal(opened.title, "T");
  assert.equal("sealedEnvelope" in opened, false);
});
