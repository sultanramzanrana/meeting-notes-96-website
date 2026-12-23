// Google Drive app-folder sync for Meeting Notes 96.
// Only encrypted .mn96 ciphertext is uploaded. Plain titles, notes,
// transcripts and summaries must never be sent to Drive.

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";

export function assertEncryptedBlob(blobText) {
  let blob;
  try {
    blob = JSON.parse(blobText);
  } catch {
    throw new Error("Refusing upload: not an encrypted .mn96 blob");
  }
  if (blob.format !== "mn96" || !blob.data || !blob.salt || !blob.iv) {
    throw new Error("Refusing upload: not an encrypted .mn96 blob");
  }
  return blob;
}

export async function uploadEncryptedToDrive({ accessToken, blobText, fetchFn = fetch }) {
  if (!accessToken) throw new Error("Google Drive sign-in required");
  assertEncryptedBlob(blobText);
  const name = "meeting-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10) + ".mn96";
  const metadata = { name, parents: ["appDataFolder"], mimeType: "application/json" };
  const boundary = "mn96-" + Math.random().toString(36).slice(2);
  const body =
    "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
    JSON.stringify(metadata) +
    "\r\n--" + boundary + "\r\nContent-Type: application/json\r\n\r\n" +
    blobText +
    "\r\n--" + boundary + "--";
  const res = await fetchFn("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + accessToken,
      "Content-Type": "multipart/related; boundary=" + boundary,
    },
    body,
  });
  if (!res.ok) throw new Error("Drive upload failed: " + res.status);
  return res.json();
}

export async function listEncryptedFromDrive({ accessToken, fetchFn = fetch }) {
  if (!accessToken) throw new Error("Google Drive sign-in required");
  const q = encodeURIComponent("name contains '.mn96' and trashed=false");
  const res = await fetchFn(
    "https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=" + q + "&fields=files(id,name,modifiedTime,size)",
    { headers: { Authorization: "Bearer " + accessToken } }
  );
  if (!res.ok) throw new Error("Drive list failed: " + res.status);
  const data = await res.json();
  return data.files || [];
}

export async function downloadEncryptedFromDrive({ accessToken, fileId, fetchFn = fetch }) {
  if (!accessToken) throw new Error("Google Drive sign-in required");
  if (!fileId) throw new Error("Drive file id required");
  const res = await fetchFn(
    "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId) + "?alt=media",
    { headers: { Authorization: "Bearer " + accessToken } }
  );
  if (!res.ok) throw new Error("Drive download failed: " + res.status);
  const text = await res.text();
  assertEncryptedBlob(text);
  return text;
}

export async function restoreLatestFromDrive({ accessToken, fetchFn = fetch }) {
  const files = await listEncryptedFromDrive({ accessToken, fetchFn });
  if (!files.length) return null;
  const latest = [...files].sort((a, b) => String(b.modifiedTime || "").localeCompare(String(a.modifiedTime || "")))[0];
  const blobText = await downloadEncryptedFromDrive({ accessToken, fileId: latest.id, fetchFn });
  return { file: latest, blobText };
}
