// Shared 96 auth client for Meeting Notes 96.
// One login for every 96 app: no separate signup, no app passphrase.
// The shared package (built by the MSR 4096 chat) owns the device
// credential, fresh approval events and the shared audit record.
// Same-origin apps share the audit record in localStorage under one key,
// so Meeting Notes 96 and Photo Vault 96 write to the same audit trail.

export const SHARED_SESSION_KEY = "shared96:session";
export const SHARED_AUDIT_KEY = "shared96:audit";

export function readSharedSession(storage) {
  try {
    const s = JSON.parse(storage.getItem(SHARED_SESSION_KEY) || "null");
    if (!s?.userId || !s?.deviceCredentialId) return null;
    return s;
  } catch { return null; }
}

// Sign out of the one 96 login on this device: remove the shared
// session record so no app on this origin treats the person as
// signed in, and write the sign-out to the shared audit trail.
// Idempotent; returns true only when a session was present.
export function clearSharedSession(storage) {
  const had = readSharedSession(storage) !== null;
  try { storage.removeItem(SHARED_SESSION_KEY); } catch {}
  if (had) recordSharedAudit(storage, { action: "signout", approved: true });
  return had;
}

export function keyMaterialFromSession(session) {
  if (!session?.userId || !session?.deviceCredentialId) {
    throw new Error("Sign in once with 96 first. There is no separate Meeting Notes login.");
  }
  // Key material binds the encrypted file to the one shared device
  // credential. The shared package replaces this derivation with its
  // device-bound key when it ships; the interface stays the same.
  return "shared96:" + session.userId + ":" + session.deviceCredentialId;
}

export function recordSharedAudit(storage, entry) {
  let audit = [];
  try { audit = JSON.parse(storage.getItem(SHARED_AUDIT_KEY) || "[]"); } catch {}
  if (!Array.isArray(audit)) audit = [];
  audit.push({ app: "meeting-notes-96", at: new Date().toISOString(), ...entry });
  storage.setItem(SHARED_AUDIT_KEY, JSON.stringify(audit.slice(-500)));
  return audit.length;
}

export function sharedLoginUrl(authOrigin, returnUrl) {
  if (!authOrigin) return null;
  return authOrigin.replace(/\/$/, "") + "/login?return=" + encodeURIComponent(returnUrl);
}
