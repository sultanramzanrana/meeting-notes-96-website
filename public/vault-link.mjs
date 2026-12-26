// Shows the sealed 96 Digital Vault recovery backup auto-saved in
// 96 Meeting Notes (on this device). Sealed only — never readable here.
const KEY = "meeting96.vaultRecovery";
const state = document.getElementById("vaultLinkState");
const downloadBtn = document.getElementById("vaultLinkDownload");
function read() {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}
function render() {
  const saved = read();
  if (!state) return;
  if (saved && saved.backup && saved.backup.kind === "vault96-sealed-recovery") {
    const when = saved.savedAt ? new Date(saved.savedAt).toLocaleString() : "earlier";
    state.textContent = "Sealed vault recovery backup auto-saved here: " + when +
      ". It is sealed — 96 Meeting Notes cannot read it. Only your recovery code on paper can open it in 96 Digital Vault.";
    if (downloadBtn) downloadBtn.hidden = false;
  } else {
    state.textContent = "No vault recovery backup yet. Make one in 96 Digital Vault and it will auto-save here, sealed.";
    if (downloadBtn) downloadBtn.hidden = true;
  }
}
if (downloadBtn) {
  downloadBtn.addEventListener("click", () => {
    const saved = read();
    if (!saved || !saved.backup) return;
    const blob = new Blob([JSON.stringify(saved.backup, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "vault96-recovery-backup.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });
}
window.addEventListener("storage", (e) => { if (e.key === KEY) render(); });
render();
