import { packMeeting, unpackMeeting, summarizeLocal, extractActions, extractDecisions } from "./vault.mjs";
import { uploadEncryptedToDrive, restoreLatestFromDrive } from "./drive.mjs";
import { requestFreshApproval } from "./approval.mjs";
import { driveSignInReady, requestDriveToken } from "./google-auth.mjs";
import { consentGate } from "./transcribe.mjs";
import { approveWith96 } from "./msr96.mjs";
import { MSR96_API_BASE, SHARED_96_AUTH_ORIGIN } from "./config.mjs";
import { readSharedSession, keyMaterialFromSession, recordSharedAudit, sharedLoginUrl } from "./shared-96-auth.mjs";

function sharedKey() {
  return keyMaterialFromSession(readSharedSession(localStorage));
}
function refreshAuthState() {
  const session = readSharedSession(localStorage);
  $("authState").textContent = session
    ? "Signed in with shared 96. Fresh approval is asked only for share, export and delete."
    : "One 96 login for every app. No separate Meeting Notes signup or passphrase.";
  $("login96Btn").hidden = Boolean(session);
}

async function require96(action) {
  const session = readSharedSession(localStorage);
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
  $(id).innerHTML = "";
  for (const item of items) {
    const li = document.createElement("li");
    li.textContent = item;
    $(id).appendChild(li);
  }
}

let driveTimer = null;
async function autoSave() {
  const meeting = currentMeeting();
  localStorage.setItem(LOCAL_KEY, JSON.stringify(meeting));
  $("saveState").textContent = "Auto-saved on this device: " + new Date().toLocaleTimeString();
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

function loadLocal() {
  try {
    const m = JSON.parse(localStorage.getItem(LOCAL_KEY) || "null");
    if (!m) return;
    $("title").value = m.title || "";
    $("notes").value = m.notes || "";
    $("transcript").value = m.transcript || "";
    renderList("summary", m.summary || []);
    renderList("decisions", m.decisions || []);
    renderList("actions", m.actions || []);
    renderList("details", m.details || []);
    $("saveState").textContent = "Restored auto-saved meeting from this device.";
  } catch {}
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
    $("vaultState").textContent = "Latest encrypted meeting restored from your Drive and opened with 96 approval.";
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
