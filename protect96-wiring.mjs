// Protect96 wiring for Meeting Notes 96 (meeting-notes-96, security).
// Binds protect96 guard + sealed envelope, Auth96 one-login actions and
// fresh approval, and the 96 Distribution custodian contract to this
// exact product. Fail-closed: no signature verifier = no trust; a
// backend that is not live in the registry refuses sealed writes.
// Backend/entrypoint wiring contract; no deploy by this module.
import { readFileSync } from "node:fs";
import { createProductWiring } from "../msr-4096/backend96/wiring96.mjs";

export const PRODUCT = "meeting-notes-96";
const registry = JSON.parse(readFileSync(
  new URL("../msr-4096/backend96/registry.json", import.meta.url), "utf8"));
export const wiring = (opts = {}) =>
  createProductWiring({ registry, product: PRODUCT, ...opts });
export default wiring;
