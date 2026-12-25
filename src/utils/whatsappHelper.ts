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
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
