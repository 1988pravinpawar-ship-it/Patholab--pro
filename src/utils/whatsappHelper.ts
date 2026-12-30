/**
 * Shared WhatsApp direct-chat helper.
 * Uses api.whatsapp.com/send?phone=... so mobile WhatsApp App and Desktop
 * WhatsApp Web jump directly to the exact patient phone number instead of
 * opening a contact search screen.
 */

export function normalizeWhatsAppPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  if (digits.length > 10) return `91${digits.slice(-10)}`;
  return '';
}

export function buildDirectWhatsAppUrl(mobileRaw: string, message: string): string {
  const phone = normalizeWhatsAppPhone(mobileRaw);
  const encoded = encodeURIComponent(String(message || ''));
  if (phone) {
    return `https://api.whatsapp.com/send?phone=${phone}&text=${encoded}`;
  }
  return `https://api.whatsapp.com/send?text=${encoded}`;
}

export function openDirectWhatsApp(url: string): void {
  if (!url || typeof document === 'undefined') return;
  try {
    const desktop = (
      window as unknown as {
        patholabDesktop?: { isElectron?: boolean; openExternalUrl?: (u: string) => Promise<{ ok?: boolean }> };
      }
    )?.patholabDesktop;
    if (desktop?.isElectron && typeof desktop.openExternalUrl === 'function') {
      void desktop.openExternalUrl(url);
      return;
    }
  } catch {
    // fall back to standard anchor
  }
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Inside the Electron desktop app, writes the blob atomically to the archive folder
 * and highlights that exact file in Windows Explorer for 1-second drag-and-drop into WhatsApp.
 * Returns true if handled natively, false so caller falls back to browser download.
 */
export async function saveAndRevealBlobInDesktop(
  blob: Blob,
  filename: string,
  categoryFolder: 'Reports' | 'Bills',
  dateStr?: string
): Promise<boolean> {
  try {
    const desktop = (
      window as unknown as {
        patholabDesktop?: {
          isElectron?: boolean;
          saveDocumentAtomic?: (payload: {
            bytes: number[];
            filename: string;
            categoryFolder: string;
            dateStr?: string;
          }) => Promise<{ ok?: boolean; filePath?: string }>;
          showFileInFolder?: (filePath: string) => Promise<{ ok?: boolean }>;
        };
      }
    )?.patholabDesktop;
    if (!desktop?.isElectron || typeof desktop.saveDocumentAtomic !== 'function') {
      return false;
    }
    const buf = new Uint8Array(await blob.arrayBuffer());
    const res = await desktop.saveDocumentAtomic({
      bytes: Array.from(buf),
      filename,
      categoryFolder,
      dateStr: dateStr || new Date().toISOString().slice(0, 10),
    });
    if (res?.ok && res.filePath && typeof desktop.showFileInFolder === 'function') {
      await desktop.showFileInFolder(res.filePath);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
