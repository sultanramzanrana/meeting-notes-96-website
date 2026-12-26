// Meeting Notes 96 — prototype vault pack/unpack.
// There is NO separate Meeting Notes passphrase: callers pass key
// material from the one shared 96 session (see shared-96-auth.mjs).
// Real MSR 4096 device+fingerprint key wrapping plugs in here later;
// until then that key material is not a device-bound secret.
// A .mn96 blob contains ciphertext only: title, notes, transcript and
// summary are inside the encrypted payload, never in the file name.

import { validateSealedEnvelope } from "./sealed96.mjs";

const enc = new TextEncoder();
const dec = new TextDecoder();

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

async function deriveKey(keyMaterial, salt) {
  const base = await crypto.subtle.importKey("raw", enc.encode(keyMaterial), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

// Protect96 sealed write gate for meeting-notes-96: exact envelope
// only, validated fail-closed; this validator stores/reads nothing.
export function validateSealedMeetingWrite(envelope) {
  const v = validateSealedEnvelope(envelope, { product: "meeting-notes-96" });
  return v.allowed ? { ok: true, sealed: true, stored: false }
    : { ok: false, reason: "sealed_envelope_refused" };
}

export async function packMeeting(meeting, keyMaterial) {
  if (!keyMaterial) throw new Error("96 approval required");
  // A sealed envelope attached to a write must validate for this exact
  // product or the pack refuses; it is never packed into the payload.
  if (meeting?.sealedEnvelope !== undefined &&
      !validateSealedMeetingWrite(meeting.sealedEnvelope).ok)
    throw new Error("sealed_envelope_refused");
  const { sealedEnvelope: _sealed, ...payload } = meeting ?? {};
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(keyMaterial, salt);
  const plaintext = enc.encode(JSON.stringify(payload));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext));
  return JSON.stringify({
    format: "mn96",
    version: 1,
    salt: b64(salt),
    iv: b64(iv),
    data: b64(cipher),
  });
}

export async function unpackMeeting(blobText, keyMaterial) {
  const blob = JSON.parse(blobText);
  if (blob.format !== "mn96") throw new Error("Not a Meeting Notes 96 file");
  const key = await deriveKey(keyMaterial, unb64(blob.salt));
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(blob.iv) },
    key,
    unb64(blob.data)
  );
  return JSON.parse(dec.decode(plain));
}

export function summarizeLocal(text, maxSentences = 5) {
  const sentences = (text || "")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?۔])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 18);
  if (sentences.length <= maxSentences) return sentences;
  const freq = new Map();
  for (const w of text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []) {
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  return sentences
    .map((s, i) => ({
      s,
      i,
      score: (s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []).reduce((a, w) => a + (freq.get(w) || 0), 0)
        + (/(decided|agreed|approved|will|deadline|فیصلہ|طے|منظور|کرے گا|ذمہ داری)/i.test(s) ? 8 : 0)
        + (i === 0 || i === sentences.length - 1 ? 2 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);
}

function splitSentences(text) {
  const seen = new Set();
  return (text || "")
    .split(/\n|(?<=[.!?۔])\s+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => {
      if (s.length <= 12) return false;
      const key = s.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

// English, Roman Urdu and Urdu script markers, so a local summary works
// in whichever language the meeting was written in.
const ACTION_MARKERS = /(\b(will|todo|action|deadline|karna|karenge|bhejna|check kar|follow up|next step)\b|کرے گا|کریں گے|کرنا ہے|بھیجنا|چیک کر|اگلا قدم|ذمہ داری)/i;
const DECISION_MARKERS = /(\b(decided|decision|agreed|approved|final|locked|tay|faisla|manzoor)\b|فیصلہ|طے ہوا|طے پایا|منظور|اتفاق ہوا|حتمی)/i;

export function extractActions(text) {
  return splitSentences(text).filter((s) => ACTION_MARKERS.test(s)).slice(0, 12);
}

export function extractDecisions(text) {
  return splitSentences(text).filter((s) => DECISION_MARKERS.test(s)).slice(0, 12);
}

export function detectLanguage(text) {
  const urdu = ((text || "").match(/[\u0600-\u06FF]/g) || []).length;
  const latin = ((text || "").match(/[A-Za-z]/g) || []).length;
  if (urdu > 0 && urdu >= latin) return "ur";
  if (urdu > 0) return "mixed";
  return "en";
}
