// Sealed local auto-save for Meeting Notes 96.
//
// The current meeting is never written to localStorage as plaintext.
// It is AES-GCM sealed with a random device key that is generated
// non-extractable and kept in IndexedDB, so a localStorage dump (or a
// backup/screenshot of it) contains ciphertext only. Honest limit:
// any script running on this origin can ask the browser to use the
// key, so this is at-rest sealing, not the device+fingerprint 96 key
// wrapping that remains the production gate for .mn96 files.
//
// Backward compatibility: saves written by older versions are plain
// JSON meeting objects. parseAutosave() reports them as "legacy" so
// the app can load them once and immediately re-seal them, replacing
// the plaintext copy.

const enc = new TextEncoder();
const dec = new TextDecoder();

export const AUTOSAVE_FORMAT = "mn96-autosave";

function b64(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function unb64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function createDeviceKey() {
  return crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false, // non-extractable: the key bytes never leave the browser
    ["encrypt", "decrypt"]
  );
}

export async function sealAutosave(meeting, key) {
  if (!key) throw new Error("sealed auto-save key unavailable");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(meeting ?? {}))));
  return JSON.stringify({
    format: AUTOSAVE_FORMAT,
    version: 1,
    iv: b64(iv),
    data: b64(cipher),
    updatedAt: meeting?.updatedAt || new Date().toISOString(),
  });
}

export async function openAutosave(text, key) {
  const parsed = parseAutosave(text);
  if (parsed.kind === "legacy") return parsed.meeting;
  if (parsed.kind !== "sealed") throw new Error("No sealed auto-save to open");
  if (!key) throw new Error("sealed auto-save key unavailable");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(parsed.envelope.iv) },
    key,
    unb64(parsed.envelope.data)
  );
  return JSON.parse(dec.decode(plain));
}

// Classify a stored auto-save value without decrypting it.
export function parseAutosave(text) {
  if (!text) return { kind: "empty" };
  let value;
  try { value = JSON.parse(text); } catch { return { kind: "invalid" }; }
  if (!value || typeof value !== "object") return { kind: "invalid" };
  if (value.format === AUTOSAVE_FORMAT) {
    if (value.version !== 1 || typeof value.iv !== "string" ||
        typeof value.data !== "string") return { kind: "invalid" };
    return { kind: "sealed", envelope: value };
  }
  // Legacy plaintext save: a bare meeting object from an older version.
  if ("title" in value || "notes" in value || "transcript" in value) {
    return { kind: "legacy", meeting: value };
  }
  return { kind: "invalid" };
}

// Browser-only: fetch the device key from IndexedDB, creating it on
// first use. Rejects when IndexedDB is unavailable so the caller can
// refuse to fall back to plaintext.
export function getOrCreateDeviceKey() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const open = indexedDB.open("meeting-notes-96", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = () => reject(open.error || new Error("IndexedDB open failed"));
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction("keys", "readonly").objectStore("keys")
        .get("autosave-device-key-v1");
      read.onerror = () => { db.close(); reject(read.error); };
      read.onsuccess = async () => {
        if (read.result) { db.close(); resolve(read.result); return; }
        try {
          const key = await createDeviceKey();
          const write = db.transaction("keys", "readwrite").objectStore("keys")
            .put(key, "autosave-device-key-v1");
          write.onerror = () => { db.close(); reject(write.error); };
          write.onsuccess = () => { db.close(); resolve(key); };
        } catch (e) { db.close(); reject(e); }
      };
    };
  });
}
