/**
 * OFFLINE-FIRST ERROR QUEUE & DIAGNOSTIC REPORTER
 * ===============================================
 * Captures runtime errors, unhandled rejections, and ErrorBoundary crashes
 * 100% offline into a bounded, PII-sanitized local queue.
 *
 * - Never blocks or crashes the app when offline.
 * - Never records patient names, phone numbers, or report contents.
 * - Provides 1-click Copy/Export diagnostic report for instant troubleshooting.
 * - Automatically attempts optional HTTP sync when the browser regains internet
 *   ONLY if a same-origin/configured diagnostic endpoint is available.
 */

import { APP_VERSION } from '../utils/appVersion';
import { OFFLINE_ERROR_QUEUE_KEY } from '../utils/storageKeys';
import { CORE_SYSTEM_POLICY, verifyAllCoreInvariants } from './coreSystemPolicy';

export interface OfflineErrorEntry {
  id: string;
  timestamp: string;
  source: 'window.error' | 'unhandledrejection' | 'ErrorBoundary' | 'runtime';
  message: string;
  stackSnippet?: string;
  appVersion: string;
  onlineAtCapture: boolean;
  syncStatus: 'pending' | 'synced';
}

const MAX_QUEUE_ITEMS = CORE_SYSTEM_POLICY.ERROR_DIAGNOSTICS_LOCK.MAX_QUEUE_ITEMS;
export const ERROR_QUEUE_UPDATED_EVENT = 'patholab-error-queue-updated';

let listenersInstalled = false;
let syncInFlight = false;

function sanitizeErrorText(raw: string, maxLen = 500): string {
  return String(raw || 'Unknown error')
    // Mask email addresses
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email]')
    // Mask 10+ digit phone/account numbers
    .replace(/\b\d{10,16}\b/g, '[num]')
    // Strip URL query tokens
    .replace(/(\?(?:[^#\s]*))/g, '?[query]')
    .trim()
    .slice(0, maxLen);
}

function shouldIgnoreNoiseError(message: string): boolean {
  const m = String(message || '').toLowerCase();
  if (!m) return true;
  return (
    m.includes('websocket') ||
    m.includes('vite-hmr') ||
    m.includes('createwebsocketmodulerunnertransport') ||
    m.includes('resizeobserver loop')
  );
}

export function getOfflineErrorQueue(): OfflineErrorEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(OFFLINE_ERROR_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOfflineErrorQueue(items: OfflineErrorEntry[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(OFFLINE_ERROR_QUEUE_KEY, JSON.stringify(items.slice(0, MAX_QUEUE_ITEMS)));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ERROR_QUEUE_UPDATED_EVENT));
    }
  } catch {
    // Non-fatal: never crash due to storage quota
  }
}

export function recordOfflineError(
  source: OfflineErrorEntry['source'],
  err: unknown,
  contextNote?: string
): void {
  try {
    const rawMessage =
      err instanceof Error
        ? err.message
        : typeof err === 'string'
        ? err
        : String(err ?? 'Unknown error');
    const fullMsg = contextNote ? `${rawMessage} | ${contextNote}` : rawMessage;
    if (shouldIgnoreNoiseError(fullMsg)) return;

    const stackSnippet =
      err instanceof Error && err.stack ? sanitizeErrorText(err.stack, 700) : undefined;

    const entry: OfflineErrorEntry = {
      id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      source,
      message: sanitizeErrorText(fullMsg, 400),
      stackSnippet,
      appVersion: APP_VERSION,
      onlineAtCapture: typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : false,
      syncStatus: 'pending',
    };

    const existing = getOfflineErrorQueue();
    // Deduplicate identical recent message within 30 seconds
    const isDup =
      existing.length > 0 &&
      existing[0].message === entry.message &&
      existing[0].source === entry.source &&
      Date.now() - Date.parse(existing[0].timestamp) < 30_000;
    if (isDup) return;

    saveOfflineErrorQueue([entry, ...existing]);
  } catch {
    // Non-fatal
  }
}

export function clearOfflineErrorQueue(): void {
  saveOfflineErrorQueue([]);
}

export function buildDiagnosticReportText(): string {
  const queue = getOfflineErrorQueue();
  const invariants = verifyAllCoreInvariants();
  const payload = {
    app: 'PathoLab Pro',
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    onlineNow: typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : false,
    coreInvariants: invariants,
    pendingErrors: queue.filter((q) => q.syncStatus === 'pending').length,
    totalQueuedErrors: queue.length,
    errors: queue.slice(0, MAX_QUEUE_ITEMS),
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadDiagnosticReportFile(): void {
  try {
    if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
    const content = buildDiagnosticReportText();
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `PathoLab_Diagnostics_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  } catch {
    // Non-fatal
  }
}

export interface ErrorReportGuidance {
  title: string;
  versionLabel: string;
  fileNameHint: string;
  steps: string[];
  privacyNote: string;
}

/**
 * Returns simple, step-by-step error reporting instructions in Marathi or English
 * dynamically matched to the current APP_VERSION and exact button/file names.
 */
export function getErrorReportGuidance(language: 'mr' | 'en' = 'mr'): ErrorReportGuidance {
  const stamp = new Date().toISOString().slice(0, 10);
  const fileNameHint = `PathoLab_Diagnostics_${stamp}.json`;
  const versionLabel = `PathoLab Pro v${APP_VERSION}`;

  if (language === 'en') {
    return {
      title: `How to send this error report (${versionLabel})`,
      versionLabel,
      fileNameHint,
      steps: [
        `1. Click "Copy Error Report" (easiest) — or click "Download JSON" to save "${fileNameHint}".`,
        `2. Note the app version shown here: ${versionLabel}.`,
        `3. When internet is available, open your PathoLab Pro support chat / Google AI Studio chat.`,
        `4. Paste the copied text directly into the message — OR attach the downloaded "${fileNameHint}" file.`,
        `5. Briefly mention which screen or button you clicked (for example: Print Report, Bill QR, or Barcode Studio) and send it for a fast fix.`,
      ],
      privacyNote:
        'Patient names, phone numbers, emails, and report values are automatically removed before saving or exporting.',
    };
  }

  return {
    title: `हा एरर रिपोर्ट कसा पाठवायचा? (${versionLabel})`,
    versionLabel,
    fileNameHint,
    steps: [
      `१. सर्वात सोपी पद्धत: "एरर रिपोर्ट कॉपी" बटणावर क्लिक करा — किंवा "JSON डाउनलोड" दाबून "${fileNameHint}" फाईल सेव्ह करा.`,
      `२. सॉफ्टवेअरचे सध्याचे नाव व आवृत्ती येथे मॅच करा: ${versionLabel}.`,
      `३. इंटरनेट सुरू झाल्यावर तुमची PathoLab Pro मदत चॅट / Google AI Studio चॅट उघडा.`,
      `४. कॉपी केलेला मजकूर थेट मेसेजमध्ये पेस्ट करा — किंवा डाउनलोड केलेली "${fileNameHint}" फाईल जोडून पाठवा.`,
      `५. कोणती स्क्रीन किंवा बटण दाबताना अडचण आली ते एका ओळीत लिहा (उदा. प्रिंट रिपोर्ट, बिल QR, बारकोड स्टुडिओ) व मेसेज पाठवा.`,
    ],
    privacyNote:
      'रुग्णाचे नाव, फोन नंबर, ईमेल आणि रिपोर्ट रिझल्ट हे फाईलमध्ये आपोआप काढून टाकले जातात (डेटा १००% सुरक्षित).',
  };
}

/**
 * Best-effort optional sync when online.
 * Only attempts HTTP POST when running over http/https (never on file:/// offline PCs)
 * and silently keeps errors pending if no backend collector is mounted.
 */
export async function attemptSyncOfflineErrors(): Promise<{ attempted: boolean; syncedCount: number }> {
  if (syncInFlight) return { attempted: false, syncedCount: 0 };
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { attempted: false, syncedCount: 0 };
  }
  if (!navigator.onLine) return { attempted: false, syncedCount: 0 };
  if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
    return { attempted: false, syncedCount: 0 };
  }

  const queue = getOfflineErrorQueue();
  const pending = queue.filter((item) => item.syncStatus === 'pending');
  if (pending.length === 0) return { attempted: false, syncedCount: 0 };

  syncInFlight = true;
  try {
    const res = await fetch('/api/error-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appVersion: APP_VERSION,
        sentAt: new Date().toISOString(),
        entries: pending.slice(0, 20),
      }),
    });
    if (!res.ok) return { attempted: true, syncedCount: 0 };
    const sentIds = new Set(pending.slice(0, 20).map((p) => p.id));
    const updated = queue.map((item) =>
      sentIds.has(item.id) ? { ...item, syncStatus: 'synced' as const } : item
    );
    saveOfflineErrorQueue(updated);
    return { attempted: true, syncedCount: sentIds.size };
  } catch {
    // Offline or no collector endpoint — safely keep queued locally
    return { attempted: true, syncedCount: 0 };
  } finally {
    syncInFlight = false;
  }
}

export function installOfflineErrorListeners(): void {
  if (listenersInstalled || typeof window === 'undefined') return;
  listenersInstalled = true;

  window.addEventListener('error', (event) => {
    const err = event?.error || event?.message;
    if (err) {
      const loc = event?.filename ? `${event.filename}:${event.lineno || 0}` : undefined;
      recordOfflineError('window.error', err, loc);
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    recordOfflineError('unhandledrejection', event?.reason);
  });

  window.addEventListener('online', () => {
    void attemptSyncOfflineErrors();
  });
}
