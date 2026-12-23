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
import { detectLanguage } from "../public/vault.mjs";
import { validateAudioFile, planChunks, whisperLanguage, consentGate } from "../public/transcribe.mjs";

const urduText = "آج فیصلہ ہوا کہ لانچ پیر کو ہوگا۔ احمد ڈیمو چیک کرے گا اور رپورٹ بھیجنا اس کی ذمہ داری ہے۔";
assert.ok(extractDecisions(urduText).some((d) => d.includes("فیصلہ")));
pass++;
assert.ok(extractActions(urduText).some((a) => a.includes("کرے گا")));
pass++;
assert.equal(detectLanguage(urduText), "ur");
assert.equal(detectLanguage("Plain English meeting notes here."), "en");
pass++;
const urduSummary = summarizeLocal(urduText + " یہ جملہ خلاصے کے لیے کافی لمبا ہے اور اہم بات بتاتا ہے۔", 2);
assert.ok(urduSummary.length >= 1);
pass++;
assert.equal(validateAudioFile(null).ok, false);
assert.equal(validateAudioFile({ name: "a.mp3", type: "audio/mpeg", size: 1000 }).ok, true);
assert.equal(validateAudioFile({ name: "a.txt", type: "text/plain", size: 1000 }).ok, false);
pass++;
assert.deepEqual(planChunks(65), [{ start: 0, end: 30 }, { start: 30, end: 60 }, { start: 60, end: 65 }]);
assert.deepEqual(planChunks(0), []);
pass++;
assert.equal(whisperLanguage("ur-PK"), "urdu");
assert.equal(whisperLanguage("en-US"), "english");
pass++;
assert.equal(consentGate(false).ok, false);
assert.equal(consentGate(true).ok, true);
pass++;
import { downloadEncryptedFromDrive, restoreLatestFromDrive } from "../public/drive.mjs";
import { verify96WithServer, gateDecision } from "../public/msr96.mjs";

const downloaded = await downloadEncryptedFromDrive({
  accessToken: "test-token", fileId: "drive1",
  fetchFn: async (url) => { assert.ok(url.includes("alt=media")); return { ok: true, text: async () => blob }; },
});
assert.equal((await unpackMeeting(downloaded, "correct-96-pass")).title, meeting.title);
pass++;

const restored = await restoreLatestFromDrive({
  accessToken: "test-token",
  fetchFn: async (url) => url.includes("alt=media")
    ? { ok: true, text: async () => blob }
    : { ok: true, json: async () => ({ files: [
        { id: "old", name: "a.mn96", modifiedTime: "2026-12-20T00:00:00Z" },
        { id: "new", name: "b.mn96", modifiedTime: "2026-12-23T00:00:00Z" },
      ] }) },
});
assert.equal(restored.file.id, "new");
pass++;

await assert.rejects(() => downloadEncryptedFromDrive({
  accessToken: "t", fileId: "x",
  fetchFn: async () => ({ ok: true, text: async () => JSON.stringify({ title: "plain" }) }),
}));
pass++;

assert.equal((await verify96WithServer({ action: "export", endpoint: "" })).method, "not-configured");
pass++;
const refused = await verify96WithServer({ action: "delete", endpoint: "https://example.invalid/verify",
  fetchFn: async () => ({ ok: false, status: 403 }) });
assert.equal(refused.ok, false);
assert.equal(gateDecision({ serverResult: refused, localApproval: { ok: true, method: "webauthn" } }).ok, false);
pass++;
const approved = await verify96WithServer({ action: "share", endpoint: "https://example.invalid/verify",
  fetchFn: async () => ({ ok: true, json: async () => ({ approved: true }) }) });
assert.equal(gateDecision({ serverResult: approved, localApproval: null }).ok, true);
pass++;
assert.equal(gateDecision({ serverResult: { method: "not-configured" },
  localApproval: { ok: false, method: "webauthn" } }).ok, false);
pass++;
console.log(`PASS ${pass}/26`);
