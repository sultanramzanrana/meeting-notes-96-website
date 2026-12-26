// Meeting Notes 96 96 wiring: guard/sealed/fresh-approval/custodian, fail-closed.
import test from "node:test";
import assert from "node:assert/strict";
import { wiring, PRODUCT } from "./protect96-wiring.mjs";

test("meeting-notes-96 wiring binds exact product, actions, backend status", () => {
  const w = wiring();
  assert.equal(w.product, PRODUCT);
  assert.equal(w.ecosystem, "security");
  assert.equal(w.backendStatus, "planned");
  assert.ok(w.actions.length > 0);
});
test("meeting-notes-96 sealed envelope cross-product and plaintext refused", () => {
  const w = wiring();
  assert.equal(w.validateEnvelope({ product: "other" }).allowed, false);
  assert.equal(w.validateEnvelope(null).allowed, false);
  assert.equal(w.validateCustodianSealedRecord(
    { product: PRODUCT, message: "hi" }).allowed, false);
});
test("meeting-notes-96 fresh approval fails closed without verifier / bad action", async () => {
  const w = wiring();
  const a = w.actions[0];
  assert.equal((await w.checkFreshApproval(
    { action: a, token: "x.y", digest: "d", approver: "u" })).allowed, false);
  assert.equal((await w.checkFreshApproval(
    { action: "not-an-action", token: "x.y" })).reason, "unknown_action");
});
test("meeting-notes-96 custodian approval: blind signing refused, clear+hybrid grants once", () => {
  const w = wiring();
  const base = { action: w.actions[0], classical_ok: true, pq_ok: true,
    jti: "j".repeat(24), issued_at: Date.now() };
  assert.equal(w.checkCustodianApproval({ ...base, clear_words: "ok" }).allowed, false);
  const good = { ...base, clear_words: "I approve this exact action" };
  assert.equal(w.checkCustodianApproval(good).allowed, true);
  assert.equal(w.checkCustodianApproval(good).allowed, false); // replay
});
