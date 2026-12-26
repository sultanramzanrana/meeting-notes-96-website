// Meeting Notes 96 approval through the shared Auth96 package.
// One 96 login; fresh server approval for share, export and delete.
// Fail-closed: anything except an explicit approval blocks the action.
// Customer wording is plain; internal codes never reach the screen.
import { createClient, WORDING } from "./auth96.mjs";

export async function approveWith96({ action, username, apiBase, storage = null,
  fetchImpl, credentials, target = "current-meeting" }) {
  try {
    const client = createClient({ app: "meeting-notes-96", apiBase, username,
      storage, ...(fetchImpl ? { fetchImpl } : {}),
      ...(credentials ? { credentials } : {}) });
    // Auth96 approve needs a live in-memory session on this client:
    // prove device+fingerprint (signIn) first, then fresh approval.
    if (!client.isSignedIn()) await client.signIn(username);
    await client.approve(action, target);
    return { ok: true, label: WORDING.approved };
  } catch {
    return { ok: false, label: WORDING.refused };
  }
}
