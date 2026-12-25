/**
 * Safely copies text to the clipboard across normal browsers, restricted iframes
 * (where navigator.clipboard.writeText rejects with NotAllowedError), and offline
 * desktop environments. Never throws or leaks an unhandled Promise rejection.
 */
export async function safeCopyText(text: string): Promise<boolean> {
  const value = String(text ?? '');
  if (!value || typeof document === 'undefined') return false;

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Clipboard write permission denied (e.g. iframe policy) — fall back below.
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.className = 'fixed -top-[9999px] -left-[9999px] opacity-0 pointer-events-none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, value.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}
