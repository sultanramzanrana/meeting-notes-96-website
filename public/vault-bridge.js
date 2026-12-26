// Receives the sealed 96 Digital Vault recovery backup from the vault only,
// and auto-saves it in 96 Meeting Notes storage on this device.
// The backup is sealed (AES-GCM with the user's recovery code); this page
// never sees the phrase, the code, or any password.
(function () {
  var VAULT_ORIGIN = "https://vault.msr4096.com";
  var KEY = "meeting96.vaultRecovery";
  function valid(backup) {
    return !!backup && backup.kind === "vault96-sealed-recovery" &&
      backup.sealed && typeof backup.sealed.ct === "string" &&
      typeof backup.sealed.iv === "string" && typeof backup.sealed.salt === "string" &&
      JSON.stringify(backup).length < 300000;
  }
  window.addEventListener("message", function (event) {
    if (event.origin !== VAULT_ORIGIN) return;
    var data = event.data || {};
    if (data.type !== "vault96-recovery-autosave") return;
    var ok = false, savedAt = null;
    try {
      if (valid(data.backup)) {
        savedAt = new Date().toISOString();
        localStorage.setItem(KEY, JSON.stringify({ savedAt: savedAt, backup: data.backup }));
        ok = true;
        var el = document.getElementById("state");
        if (el) el.textContent = "Sealed vault recovery backup auto-saved in 96 Meeting Notes on this device. Nobody here can read it — only your recovery code on paper can open it in your vault.";
      }
    } catch (e) { ok = false; }
    if (event.source) {
      event.source.postMessage({ type: "vault96-recovery-saved", ok: ok, savedAt: savedAt }, VAULT_ORIGIN);
    }
  });
  // Ready signal contains no data.
  if (window.parent !== window) {
    window.parent.postMessage({ type: "vault96-notes-bridge-ready" }, "*");
  }
})();
