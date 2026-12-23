// MSR 4096 server verification adapter for Meeting Notes 96.
// Fail-closed: when a verification endpoint is configured, share, export
// and delete proceed only on an explicit server approval. When no
// endpoint is configured yet, the app must say so plainly and fall back
// to the local fresh device approval + passphrase prototype gate; it
// must never claim server verification happened.

export async function verify96WithServer({ action, endpoint, fetchFn = fetch, proof = null }) {
  if (!endpoint) return { ok: false, method: "not-configured", action };
  if (!action) return { ok: false, method: "server", reason: "action required" };
  try {
    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, proof }),
    });
    if (!res.ok) return { ok: false, method: "server", reason: "verification refused: " + res.status };
    const data = await res.json();
    return { ok: data?.approved === true, method: "server", action };
  } catch (e) {
    return { ok: false, method: "server", reason: "verification unreachable: " + e.message };
  }
}

export function gateDecision({ serverResult, localApproval }) {
  if (serverResult?.method === "server") {
    return serverResult.ok
      ? { ok: true, label: "96 server verified" }
      : { ok: false, label: "96 server verification failed. Action stopped." };
  }
  if (localApproval?.method === "webauthn" && !localApproval.ok) {
    return { ok: false, label: "Fresh device approval was not given. Action stopped." };
  }
  return { ok: true, label: "Local fresh approval only. 96 server verification is not connected yet." };
}
