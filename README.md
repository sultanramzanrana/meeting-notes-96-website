# Meeting Notes 96 (working name)

Original privacy-first meeting notepad with MSR 4096 (96) protection.
Inspired by the category only — no anarlog code, name, or design copied.

## What it does
- Live notes only, with consent. No recording, no bot joins the call.
- Live writing where the browser supports it (English/Urdu option), or paste a transcript.
- Rough notes + transcript -> local summary + action items.
- Auto-save on the device first, always.
- Google Drive save option: every file is 96-encrypted on the device before
  upload (.mn96 ciphertext), so Google Drive cannot read title, notes,
  transcript, or summary. Drive only sees file size, count, and timing.
- Auto-save toggle keeps an encrypted Drive copy ready.
- Share/export/delete need fresh 96 approval.

## Honest prototype limits
- 96 gate is a passphrase prototype here. Real device + fingerprint key
  wrapping plugs into `public/vault.mjs` next.
- Drive sync code is built (app-folder upload/list, encrypted blobs only,
  plain uploads refused in tests) and a Google OAuth client ID is
  configured in `public/config.mjs` (public value, not a secret). The
  live Drive sign-in round trip still needs Sultan's phone test; until
  proven there, auto-save also queues the encrypted snapshot on-device
  and Export downloads it for Drive.
- Transcription quality depends on browser/device. Local Whisper-style
  transcription and AI summaries are later steps, free/local first.
- Recording other people needs their consent and local law compliance.

## Rules
No money / free tiers only. Core private, frontend public. Coder-first.
GitHub planning board + Actions automation from the start.

## Test
`node tests/vault.test.mjs && python3 tools/check_theme.py`

## Transcription status

Live browser notes (English/Urdu option) or paste a transcript. On-device
file transcription is not in the current customer UI; the library code is
kept for a later, separately approved step and is not loaded by the page.
