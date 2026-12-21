import assert from "node:assert";
import { packMeeting, unpackMeeting, summarizeLocal, extractActions } from "../public/vault.mjs";

const meeting = {
  title: "Secret Budget Meeting",
  notes: "Sultan will check the vendor price tomorrow. We will send the final list on Friday.",
  transcript: "The team agreed the launch date is next Monday. Ahmed will prepare the demo and Sara will check the budget numbers carefully before Friday.",
  summary: [],
  actions: [],
  updatedAt: "2026-12-19T00:00:00Z",
};

let pass = 0;
const blob = await packMeeting(meeting, "correct-96-pass");
assert.ok(!blob.includes("Secret Budget"), "title must not appear in blob");
assert.ok(!blob.includes("vendor price"), "notes must not appear in blob");
pass++;

const opened = await unpackMeeting(blob, "correct-96-pass");
assert.equal(opened.title, meeting.title);
assert.equal(opened.transcript, meeting.transcript);
pass++;

await assert.rejects(() => unpackMeeting(blob, "wrong-pass"));
pass++;

await assert.rejects(() => packMeeting(meeting, ""));
pass++;

const summary = summarizeLocal(meeting.transcript + " " + meeting.notes, 2);
assert.ok(summary.length >= 1 && summary.length <= 2);
pass++;

const actions = extractActions(meeting.notes + "\n" + meeting.transcript);
assert.ok(actions.some((a) => a.includes("will check")));
pass++;

// count continues below

import { extractDecisions } from "../public/vault.mjs";
import { assertEncryptedBlob, uploadEncryptedToDrive } from "../public/drive.mjs";

const decisions = extractDecisions("We decided the launch date is Monday. Random line here for length.");
assert.ok(decisions.some((d) => d.includes("decided")));
pass++;

assert.throws(() => assertEncryptedBlob(JSON.stringify({ title: "plain notes" })));
pass++;

let uploadedBody = "";
const saved = await uploadEncryptedToDrive({
  accessToken: "test-token",
  blobText: blob,
  fetchFn: async (url, opts) => {
    uploadedBody = opts.body;
    assert.ok(url.includes("upload/drive/v3/files"));
    assert.ok(!opts.body.includes("Secret Budget"), "plain title must never go to Drive");
    return { ok: true, json: async () => ({ id: "drive1", name: "meeting-x.mn96" }) };
  },
});
assert.equal(saved.id, "drive1");
assert.ok(uploadedBody.includes("appDataFolder"));
pass++;

await assert.rejects(() => uploadEncryptedToDrive({ accessToken: "t", blobText: "plain secret notes" }));
pass++;

// count continues below

import { driveSignInReady } from "../public/google-auth.mjs";
assert.equal(driveSignInReady(""), false);
assert.equal(driveSignInReady("123-abc.apps.googleusercontent.com"), true);
assert.equal(driveSignInReady("not-a-client-id"), false);
pass++;
console.log(`PASS ${pass}/11`);
