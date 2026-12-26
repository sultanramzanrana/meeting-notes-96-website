import { packMeeting, unpackMeeting, summarizeLocal, extractActions, extractDecisions } from "./vault.mjs";
import { uploadEncryptedToDrive, restoreLatestFromDrive } from "./drive.mjs";
import { requestFreshApproval } from "./approval.mjs";
import { driveSignInReady, requestDriveToken } from "./google-auth.mjs";
import { consentGate } from "./transcribe.mjs";
import { approveWith96 } from "./msr96.mjs";
import { MSR96_API_BASE, SHARED_96_AUTH_ORIGIN } from "./config.mjs";
import { readSharedSession, clearSharedSession, keyMaterialFromSession, recordSharedAudit, sharedLoginUrl } from "./shared-96-auth.mjs";
import { createClient as createAuth96Client } from "./auth96.mjs";
import { sealAutosave, openAutosave, parseAutosave, getOrCreateDeviceKey } from "./autosave.mjs";

function sharedKey() {
  return keyMaterialFromSession(readSharedSession(localStorage));
}
function refreshAuthState() {
  const session = readSharedSession(localStorage);
  $("authState").textContent = session
    ? "Signed in with shared 96. Fresh approval is asked only for share, export, import and delete."
    : "One 96 login for every app. No separate Meeting Notes signup or passphrase.";
  $("login96Btn").hidden = Boolean(session);
  $("signOut96Btn").hidden = !session;
}

// Sign out always works locally, even offline: clear the shared
// session record, drop the in-memory Drive token, then tell Auth96
// on a best-effort basis. Nothing here can trap the person signed in.
async function signOut96() {
  const session = readSharedSession(localStorage);
  clearSharedSession(localStorage);
  driveToken = null;
  if (session?.userId) {
    try {
      const client = createAuth96Client({ app: "meeting-notes-96",
        apiBase: MSR96_API_BASE, username: session.userId,
        storage: localStorage });
      await client.signOut();
    } catch { /* local sign-out already done */ }
  }
  refreshAuthState();
  $("vaultState").textContent = "You are signed out.";
}

async function require96(action) {
  const session = readSharedSession(localStorage);
  // Encrypted export/share/import need shared-96 key material, so with
  // no session they cannot succeed: say so before any approval prompt
  // instead of prompting first and failing on the key afterwards.
  if (!session && ["export", "share", "import"].includes(action)) {
    const label = "Sign in once with 96 first. There is no separate Meeting Notes login or passphrase.";
    $("vaultState").textContent = label;
    recordSharedAudit(localStorage, { action, approved: false, label });
    return { ok: false, label };
  }
  let decision;
  if (session) {
    // Signed in with the one 96 login: server approval, fail closed.
    decision = await approveWith96({ action, username: session.userId,
      apiBase: MSR96_API_BASE, storage: localStorage });
  } else {
    // Not signed in yet: local device confirmation only, said plainly.
    // Never claim server approval happened.
    const localApproval = await requestFreshApproval({ action });
    decision = localApproval.ok
      ? { ok: true, label: "Confirmed on this device. Sign in with 96 for full approval." }
      : { ok: false, label: "That did not confirm. Nothing was changed." };
  }
  if (!decision.ok) $("vaultState").textContent = decision.label;
  recordSharedAudit(localStorage, { action, approved: decision.ok, label: decision.label });
  return decision;
}

const $ = (id) => document.getElementById(id);
const LOCAL_KEY = "meeting-notes-96:current";
const DRIVE_QUEUE_KEY = "meeting-notes-96:drive-queue";
let driveToken = null; // memory only, never stored

function currentMeeting() {
  return {
    title: $("title").value.trim(),
    notes: $("notes").value,
    transcript: $("transcript").value,
    summary: [...$("summary").children].map((li) => li.textContent),
    decisions: [...$("decisions").children].map((li) => li.textContent),
    actions: [...$("actions").children].map((li) => li.textContent),
    details: [...$("details").children].map((li) => li.textContent),
    updatedAt: new Date().toISOString(),
  };
}

function renderList(id, items) {
  $(id).replaceChildren();
  for (const item of items) {
    const li = document.createElement("li");
    li.textContent = item;
    $(id).appendChild(li);
  }
}

let driveTimer = null;
let autosaveKeyPromise = null;
let autosaveSeq = 0;
function autosaveKey() {
  if (!autosaveKeyPromise) autosaveKeyPromise = getOrCreateDeviceKey();
  return autosaveKeyPromise;
}
async function autoSave() {
  const meeting = currentMeeting();
  const seq = ++autosaveSeq;
  try {
    // Sealed at rest with a non-extractable device key; the meeting is
    // never written to localStorage as plaintext, and there is no
    // plaintext fallback if sealing is unavailable.
    const sealed = await sealAutosave(meeting, await autosaveKey());
    if (seq === autosaveSeq) {
      localStorage.setItem(LOCAL_KEY, sealed);
      $("saveState").textContent = "Auto-saved sealed on this device: " + new Date().toLocaleTimeString();
    }
  } catch {
    autosaveKeyPromise = null;
    if (seq === autosaveSeq) {
      $("saveState").textContent = "Auto-save could not seal on this device, so nothing was saved in plain text. Export an encrypted copy instead.";
    }
  }
  if ($("driveAuto").checked && readSharedSession(localStorage)) {
    clearTimeout(driveTimer);
    driveTimer = setTimeout(async () => {
      try {
        const blob = await packMeeting(meeting, sharedKey());
        localStorage.setItem(DRIVE_QUEUE_KEY, JSON.stringify({ queuedAt: new Date().toISOString(), blob }));
        $("vaultState").textContent = "Encrypted Drive copy auto-saved on device, ready for Drive upload.";
      } catch (e) {
        $("vaultState").textContent = "Drive auto-save failed: " + e.message;
      }
    }, 1200);
  }
}

function fillMeeting(m) {
  $("title").value = m.title || "";
  $("notes").value = m.notes || "";
  $("transcript").value = m.transcript || "";
  renderList("summary", m.summary || []);
  renderList("decisions", m.decisions || []);
  renderList("actions", m.actions || []);
  renderList("details", m.details || []);
}

async function loadLocal() {
  const stored = localStorage.getItem(LOCAL_KEY);
  const parsed = parseAutosave(stored);
  if (parsed.kind === "empty") return;
  if (parsed.kind === "invalid") {
    // Never overwrite a save we cannot read; it may still be recoverable.
    $("saveState").textContent = "A saved meeting on this device could not be read, so it was left untouched.";
    return;
  }
  try {
    const m = parsed.kind === "legacy"
      ? parsed.meeting
      : await openAutosave(stored, await autosaveKey());
    fillMeeting(m);
    if (parsed.kind === "legacy") {
      // Older versions saved plain text: re-seal now so the plaintext
      // copy is replaced, not kept.
      await autoSave();
      $("saveState").textContent = "Restored your meeting and sealed the auto-save on this device.";
    } else {
      $("saveState").textContent = "Restored sealed auto-saved meeting from this device.";
    }
  } catch {
    $("saveState").textContent = "The sealed auto-save on this device could not be opened here, so it was left untouched.";
  }
}

for (const id of ["title", "notes", "transcript"]) $(id).addEventListener("input", autoSave);
$("driveAuto").addEventListener("change", autoSave);
setInterval(autoSave, 30000);

$("summaryBtn").addEventListener("click", () => {
  const text = $("notes").value + "\n" + $("transcript").value;
  if (!text.trim()) { $("recState").textContent = "Write notes or add a transcript first, then make the summary."; return; }
  renderList("summary", summarizeLocal(text));
  renderList("decisions", extractDecisions(text));
  renderList("actions", extractActions(text));
  const used = new Set([...summarizeLocal(text), ...extractDecisions(text), ...extractActions(text)]);
  const details = text.split(/[.!?\n]+/).map((x) => x.trim()).filter((x) => x.length > 25 && !used.has(x)).slice(0, 8);
  renderList("details", details);
  autoSave();
});

// Live writing where the browser supports it. Honest limit: quality varies,
// Urdu needs a supported browser/voice model; paste transcript always works.
let recognition = null;
$("transcribeBtn").addEventListener("click", () => {
  const gate = consentGate($("consent").checked);
  if (!gate.ok && !recognition) { $("recState").textContent = gate.reason; return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    $("recState").textContent = "Live notes are not supported in this browser. Paste the transcript instead, or open this page in Chrome.";
    return;
  }
  if (recognition) {
    recognition.stop();
    recognition = null;
    $("transcribeBtn").textContent = "Start live notes";
    $("recState").textContent = "Live notes stopped.";
    return;
  }
  recognition = new SR();
  recognition.lang = $("lang").value;
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) { const result = e.results[i];
      if (result.isFinal) $("transcript").value += result[0].transcript.trim() + "\n";
    }
    autoSave();
  };
  recognition.onerror = (e) => { $("recState").textContent = e.error === "not-allowed" ? "Microphone blocked. Allow microphone permission, then start live notes again." : "Live notes error: " + e.error; };
  recognition.onend = () => { recognition = null; $("transcribeBtn").textContent = "Start live notes"; };
  try { recognition.start(); } catch (e) { recognition = null; $("recState").textContent = "Live notes could not start: " + e.message; return; }
  $("transcribeBtn").textContent = "Stop live notes";
  $("recState").textContent = "Live notes on (" + ($("lang").value === "ur-PK" ? "Urdu" : "English") + "). Speak now. Browser speech service may process audio; no bot joins the call.";
});

$("driveBtn").addEventListener("click", async () => {
  try {
    const blob = await packMeeting(currentMeeting(), sharedKey());
    let token = driveToken;
    if (!token && driveSignInReady()) {
      token = await requestDriveToken();
      driveToken = token;
    }
    if (!token) {
      localStorage.setItem(DRIVE_QUEUE_KEY, JSON.stringify({ queuedAt: new Date().toISOString(), blob }));
      $("vaultState").textContent = "Encrypted copy queued on this device. Live Drive upload needs the free Google OAuth client ID first.";
      return;
    }
    const saved = await uploadEncryptedToDrive({ accessToken: token, blobText: blob });
    $("vaultState").textContent = "Encrypted copy saved to your Google Drive app folder: " + (saved.name || saved.id);
  } catch (e) {
    $("vaultState").textContent = "Drive save failed: " + e.message;
  }
});

$("exportBtn").addEventListener("click", async () => {
  const decision = await require96("export");
  if (!decision.ok) return;
  try {
    const blob = await packMeeting(currentMeeting(), sharedKey());
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([blob], { type: "application/json" }));
    a.download = "meeting-" + Date.now() + ".mn96";
    a.click();
    URL.revokeObjectURL(a.href);
    $("vaultState").textContent = "Encrypted .mn96 exported. Upload it to your Google Drive; Drive cannot read it.";
  } catch (e) {
    $("vaultState").textContent = "Export failed: " + e.message;
  }
});

$("importFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const decision = await require96("import");
  if (!decision.ok) { e.target.value = ""; return; }
  try {
    const m = await unpackMeeting(await file.text(), sharedKey());
    $("title").value = m.title || "";
    $("notes").value = m.notes || "";
    $("transcript").value = m.transcript || "";
    renderList("summary", m.summary || []);
    renderList("decisions", m.decisions || []);
    renderList("actions", m.actions || []);
    renderList("details", m.details || []);
    autoSave();
    $("vaultState").textContent = "Meeting opened after approval. " + decision.label;
  } catch {
    $("vaultState").textContent = "Could not open: wrong 96 approval or damaged file.";
  }
});

$("deleteBtn").addEventListener("click", async () => {
  if (!readSharedSession(localStorage)) {
    $("vaultState").textContent = "Sign in once with 96 first. There is no separate Meeting Notes login.";
    return;
  }
  const decision = await require96("delete");
  if (!decision.ok) return;
  localStorage.removeItem(LOCAL_KEY);
  localStorage.removeItem(DRIVE_QUEUE_KEY);
  $("title").value = $("notes").value = $("transcript").value = "";
  renderList("summary", []);
  renderList("decisions", []);
  renderList("actions", []);
  renderList("details", []);
  $("vaultState").textContent = "Local meeting deleted after 96 approval.";
});

$("shareBtn").addEventListener("click", async () => {
  const decision = await require96("share");
  if (!decision.ok) return;
  try {
    const blob = await packMeeting(currentMeeting(), sharedKey());
    const file = new File([blob], "meeting-" + Date.now() + ".mn96", { type: "application/json" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: "Meeting Notes 96 encrypted meeting" });
      $("vaultState").textContent = "Encrypted .mn96 shared after fresh 96 approval. " + decision.label;
    } else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(a.href);
      $("vaultState").textContent = "Share is not supported here, so the encrypted .mn96 was downloaded instead. " + decision.label;
    }
  } catch (e) {
    $("vaultState").textContent = "Share failed: " + e.message;
  }
});

$("restoreBtn").addEventListener("click", async () => {
  // Restoring opens an encrypted meeting: same fresh approval as import.
  const decision = await require96("import");
  if (!decision.ok) return;
  try {
    let token = driveToken;
    if (!token && driveSignInReady()) {
      token = await requestDriveToken();
      driveToken = token;
    }
    if (!token) { $("vaultState").textContent = "Drive sign-in is needed to restore."; return; }
    const restored = await restoreLatestFromDrive({ accessToken: token });
    if (!restored) { $("vaultState").textContent = "No encrypted meeting found in your Drive app folder."; return; }
    const m = await unpackMeeting(restored.blobText, sharedKey());
    $("title").value = m.title || "";
    $("notes").value = m.notes || "";
    $("transcript").value = m.transcript || "";
    renderList("summary", m.summary || []);
    renderList("decisions", m.decisions || []);
    renderList("actions", m.actions || []);
    renderList("details", m.details || []);
    autoSave();
    $("vaultState").textContent = "Latest encrypted meeting restored from your Drive and opened after approval. " + decision.label;
  } catch (e) {
    $("vaultState").textContent = "Restore failed: " + e.message;
  }
});

$("login96Btn").addEventListener("click", () => {
  const url = sharedLoginUrl(SHARED_96_AUTH_ORIGIN, location.href);
  if (!url) {
    $("authState").textContent = "Shared 96 login is being connected. No separate signup or passphrase will be asked here.";
    return;
  }
  location.href = url;
});
$("signOut96Btn").addEventListener("click", signOut96);
refreshAuthState();
loadLocal();

// Installable app shell. Meeting data is never cached by the service worker.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  $("installBtn").hidden = false;
});
$("installBtn").addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  $("installBtn").hidden = true;
});
