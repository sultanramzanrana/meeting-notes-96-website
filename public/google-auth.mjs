// Google sign-in for Drive app-folder access only (drive.appdata scope).
// The app can only see its own hidden Drive folder, not the user's files.
import { GOOGLE_CLIENT_ID, DRIVE_SCOPE } from "./config.mjs";

export function driveSignInReady(clientId = GOOGLE_CLIENT_ID) {
  return typeof clientId === "string" && clientId.endsWith(".apps.googleusercontent.com");
}

export function requestDriveToken({ clientId = GOOGLE_CLIENT_ID, google = window.google } = {}) {
  return new Promise((resolve, reject) => {
    if (!driveSignInReady(clientId)) {
      reject(new Error("Google OAuth client ID is not set yet"));
      return;
    }
    if (!google?.accounts?.oauth2) {
      reject(new Error("Google sign-in library is not loaded"));
      return;
    }
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (response) => {
        if (response?.access_token) resolve(response.access_token);
        else reject(new Error(response?.error || "Google sign-in was cancelled"));
      },
      error_callback: (err) => reject(new Error(err?.type || "Google sign-in failed")),
    });
    client.requestAccessToken();
  });
}
