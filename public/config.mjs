// Public configuration only. A Google OAuth client ID is not a secret.
// Create it free in Google Cloud Console (OAuth consent screen + Web client),
// enable the Google Drive API, then paste the client ID here.
// Never put a client secret, API key, or any private key in this file.
export const GOOGLE_CLIENT_ID = "82730815997-sgsl8quiv46tafrrk2qd78fmpo0jl93c.apps.googleusercontent.com";
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
// MSR 4096 verification endpoint. Empty until the production endpoint is
// live; the app then fails closed on share/export/delete without approval.
export const MSR96_VERIFY_URL = "";
