// Fresh 96 approval helper.
// Uses the device platform authenticator (fingerprint / face / PIN) through
// WebAuthn when available. This is a local fresh-approval check in the
// prototype; full MSR 4096 server verification plugs in behind this API.

export async function requestFreshApproval({ action = "approve", credentialId = null } = {}) {
  if (!window.PublicKeyCredential || !navigator.credentials?.get) {
    return { ok: false, method: "unavailable", reason: "Device approval is not supported in this browser" };
  }
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const options = {
      publicKey: {
        challenge,
        timeout: 60000,
        userVerification: "required",
        rpId: location.hostname,
      },
    };
    if (credentialId) {
      options.publicKey.allowCredentials = [{ type: "public-key", id: credentialId, transports: ["internal"] }];
    }
    const assertion = await navigator.credentials.get(options);
    return { ok: Boolean(assertion), method: "webauthn", action };
  } catch (e) {
    return { ok: false, method: "webauthn", reason: e.name || "approval cancelled" };
  }
}
