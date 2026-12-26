// Sign-out wiring tests: clearing the shared 96 session always
// works locally and is idempotent. Run: node tests/auth-signout.test.mjs
import assert from "node:assert";
import fs from "node:fs";
import { readSharedSession, clearSharedSession, SHARED_AUDIT_KEY }
  from "../public/shared-96-auth.mjs";

let pass = 0;
const mem = new Map();
const storage = {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => mem.set(k, v),
  removeItem: (k) => mem.delete(k),
};

// Signed out already: no-op, no audit noise.
assert.equal(clearSharedSession(storage), false);
assert.equal(storage.getItem(SHARED_AUDIT_KEY), null);
pass++;

// Signed in: session record removed, sign-out audited once.
storage.setItem("shared96:session",
  JSON.stringify({ userId: "sultan", deviceCredentialId: "cred1" }));
assert.ok(readSharedSession(storage));
assert.equal(clearSharedSession(storage), true);
assert.equal(readSharedSession(storage), null);
const audit = JSON.parse(storage.getItem(SHARED_AUDIT_KEY));
assert.equal(audit.length, 1);
assert.equal(audit[0].action, "signout");
assert.equal(audit[0].app, "meeting-notes-96");
pass++;

// Second sign-out stays a clean no-op.
assert.equal(clearSharedSession(storage), false);
assert.equal(JSON.parse(storage.getItem(SHARED_AUDIT_KEY)).length, 1);
pass++;

// UI wiring present, no HTML sink in own app code.
const app = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
assert.ok(html.includes('id="signOut96Btn"'));
assert.ok(app.includes("signOut96Btn") && app.includes("clearSharedSession"));
assert.ok(!/\.innerHTML\s*\+?=/.test(app), "no innerHTML sink");
pass++;

console.log(`PASS ${pass}/4 auth sign-out`);
