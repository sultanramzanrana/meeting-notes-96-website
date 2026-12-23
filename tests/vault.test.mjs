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
import { approveWith96 } from "../public/msr96.mjs";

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

// Shared Auth96 approval: explicit matching approval only, fail closed.
const fakeCreds96 = { get: async () => ({ id: "cred", type: "public-key", response: {
  clientDataJSON: new TextEncoder().encode("{}").buffer,
  authenticatorData: new Uint8Array(37).buffer,
  signature: new Uint8Array(64).buffer, userHandle: null } }) };
const mock96 = (approved) => async (url, opts = {}) => {
  const body = JSON.parse(opts.body || "{}");
  if (url.endsWith("/api/fingerprint/auth/options")) return { ok: true,
    json: async () => ({ challenge: btoa("1234567890123456"), rpId: "msr4096.com",
      allowCredentials: [{ id: btoa("cred") }] }) };
  if (url.endsWith("/api/fingerprint/auth/verify")) return { ok: true,
    json: async () => ({ verified: true, gateToken: "gate-1" }) };
  if (url.endsWith("/api/approval/app-approve")) { const now = Math.floor(Date.now() / 1000);
    const token = Buffer.from(JSON.stringify({ product: body.app,
      approval: "device+fingerprint", action: body.action, digest: body.digest,
      approver: body.username, deviceBound: true, iat: now, exp: now + 120,
      jti: "j".repeat(22) })).toString("base64url") + ".sig";
    return { ok: true, json: async () => ({ approved, app: body.app,
      action: body.action, digest: body.digest, approval_token: token }) }; }
  return { ok: false, status: 404, json: async () => ({}) };
};
const ok96 = await approveWith96({ action: "share", username: "sultanramzan",
  apiBase: "https://msr4096.com", fetchImpl: mock96(true), credentials: fakeCreds96 });
assert.equal(ok96.ok, true);
pass++;
const no96 = await approveWith96({ action: "delete", username: "sultanramzan",
  apiBase: "https://msr4096.com", fetchImpl: mock96(false), credentials: fakeCreds96 });
assert.equal(no96.ok, false);
assert.equal(no96.label, "That did not confirm. Nothing was changed.");
pass++;
const offline96 = await approveWith96({ action: "export", username: "sultanramzan",
  apiBase: "https://msr4096.com", credentials: fakeCreds96,
  fetchImpl: async () => { throw new Error("down"); } });
assert.equal(offline96.ok, false);
pass++;
import { readSharedSession, keyMaterialFromSession, recordSharedAudit, sharedLoginUrl, SHARED_AUDIT_KEY } from "../public/shared-96-auth.mjs";
const mem = new Map();
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
assert.equal(readSharedSession(storage), null);
assert.throws(() => keyMaterialFromSession(null));
pass++;
storage.setItem("shared96:session", JSON.stringify({ userId: "sultan", deviceCredentialId: "cred1" }));
const session = readSharedSession(storage);
assert.equal(keyMaterialFromSession(session), "shared96:sultan:cred1");
const sharedBlob = await packMeeting(meeting, keyMaterialFromSession(session));
assert.equal((await unpackMeeting(sharedBlob, keyMaterialFromSession(session))).title, meeting.title);
pass++;
recordSharedAudit(storage, { action: "export", approved: true });
recordSharedAudit(storage, { action: "delete", approved: false });
const audit = JSON.parse(storage.getItem(SHARED_AUDIT_KEY));
assert.equal(audit.length, 2);
assert.equal(audit[0].app, "meeting-notes-96");
pass++;
assert.equal(sharedLoginUrl("", "https://example.com/"), null);
assert.ok(sharedLoginUrl("https://auth.example.com/", "https://example.com/app").includes("/login?return="));
pass++;
console.log(`PASS ${pass}/29`);
