export function extractFilename(contentDisposition, fallback = 'download') {
  if (!contentDisposition) {
    return fallback;
  }
  const quotedMatch = /filename="([^"]+)"/i.exec(contentDisposition);
  if (quotedMatch && quotedMatch[1]) {
    return quotedMatch[1];
  }
  const plainMatch = /filename=([^;\s]+)/i.exec(contentDisposition);
  if (plainMatch && plainMatch[1]) {
    return plainMatch[1];
  }
  return fallback;
}

export async function parseBlobError(err, fallback = 'Download failed. Please try again.') {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (parsed?.error?.message) {
        return parsed.error.message;
      }
      if (parsed?.message) {
        return parsed.message;
      }
    } catch {
      return fallback;
    }
    return fallback;
  }
  return err?.response?.data?.error?.message || err?.message || fallback;
}

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadBlob(requestFn, fallbackFilename = 'download') {
  try {
    const res = await requestFn();
    const filename = extractFilename(
      res.headers?.['content-disposition'],
      fallbackFilename
    );
    triggerBlobDownload(res.data, filename);
    return filename;
  } catch (err) {
    const message = await parseBlobError(err);
    const wrapped = new Error(message);
    wrapped.status = err?.response?.status;
    throw wrapped;
  }
}
