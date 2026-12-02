export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link); // Important for Firefox
  link.click();
  document.body.removeChild(link);
  // Chromium resolves blob: URLs asynchronously, and one click can start two
  // downloads. Revoking in the same tick can cancel the second one, so release
  // the URL only after the download has had time to start.
  const timer = setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
  timer?.unref?.();
}

export const REVOKE_DELAY_MS = 10000;
