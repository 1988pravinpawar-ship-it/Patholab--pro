export type DownloadExpectedKind = 'exe' | 'zip' | 'html' | 'bat';

export interface DownloadResult {
  ok: boolean;
  filename: string;
  sizeBytes?: number;
  error?: string;
}

/**
 * Reliably downloads a static or server asset using fetch() + same-origin Blob URL.
 * Validates binary headers (MZ for EXE, PK for ZIP, <html for HTML, @echo for BAT)
 * so proxy/HTML error pages are caught immediately.
 */
export async function triggerSafeDownload(
  url: string,
  filename: string,
  expectedKind: DownloadExpectedKind
): Promise<DownloadResult> {
  try {
    const cacheBustedUrl = `${url}${url.includes('?') ? '&' : '?'}v=${Date.now()}`;
    const response = await fetch(cacheBustedUrl, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} (${response.statusText || 'Download failed'})`);
    }

    const buffer = await response.arrayBuffer();
    if (!buffer || buffer.byteLength < 64) {
      throw new Error('Empty or corrupted file received from server');
    }

    const bytes = new Uint8Array(buffer);

    if (expectedKind === 'exe') {
      if (bytes[0] !== 0x4d || bytes[1] !== 0x5a) {
        throw new Error('EXE फाईलऐवजी चुकीची HTML/Proxy फाईल मिळाली. कृपया नवीन टॅबमध्ये उघडून डाऊनलोड करा.');
      }
    } else if (expectedKind === 'zip') {
      if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
        throw new Error('ZIP फाईलऐवजी चुकीची HTML/Proxy फाईल मिळाली. कृपया नवीन टॅबमध्ये उघडून डाऊनलोड करा.');
      }
    } else if (expectedKind === 'html') {
      const headText = new TextDecoder('utf-8').decode(bytes.slice(0, Math.min(bytes.length, 4096)));
      if (!headText.toLowerCase().includes('<html') || headText.includes('<title>Cookie check</title>')) {
        throw new Error('ऑफलाइन HTML फाईल सत्यापित झाली नाही. कृपया नवीन टॅबमध्ये उघडून पुन्हा प्रयत्न करा.');
      }
    } else if (expectedKind === 'bat') {
      const headText = new TextDecoder('utf-8').decode(bytes.slice(0, Math.min(bytes.length, 512)));
      if (!headText.includes('@echo')) {
        throw new Error('BAT लाँचर फाईल सत्यापित झाली नाही.');
      }
    }

    const mimeMap: Record<DownloadExpectedKind, string> = {
      exe: 'application/octet-stream',
      zip: 'application/zip',
      html: 'text/html;charset=utf-8',
      bat: 'application/x-bat',
    };

    const blob = new Blob([buffer], { type: mimeMap[expectedKind] });
    const blobUrl = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();

    window.setTimeout(() => {
      try {
        document.body.removeChild(anchor);
        URL.revokeObjectURL(blobUrl);
      } catch {
        // Ignore cleanup errors
      }
    }, 5000);

    return {
      ok: true,
      filename,
      sizeBytes: buffer.byteLength,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Download failed';
    return {
      ok: false,
      filename,
      error: message,
    };
  }
}
