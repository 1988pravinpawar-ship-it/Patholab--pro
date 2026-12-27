import {
  LabInvoice,
  LabSettings,
  PatientLabReport,
  PrintPageSettings,
  TestParameter,
} from '../types/pathology';
import { ARCHIVE_WRITE_LOG_KEY, BASE_STORAGE_KEYS, IDB_STORE, openShadowDb, resolveTenantStorageKey } from './storageKeys';
import {
  getStoredBillPageSettings,
  getStoredPrintPageSettings,
  getStoredSignatories,
  saveSettings,
  syncInvoiceFromReport,
} from './storage';
import { paginateReportResults } from './reportPagination';
import { buildGroupedBillRows } from './billGrouping';
import { computeBillLogicalSignature, computeReportLogicalSignature } from './documentFilename';
import { normalizeAmountInWords } from './numberFormat';

const ARCHIVE_DIR_HANDLE_IDB_KEY = '__patholab_fs_archive_dir_handle_v1';
const PDF_AUTOSAVE_SIGS_KEY = 'patholab_pdf_autosave_sigs_v1';

export const ARCHIVE_MONTH_FOLDERS = [
  '01_January',
  '02_February',
  '03_March',
  '04_April',
  '05_May',
  '06_June',
  '07_July',
  '08_August',
  '09_September',
  '10_October',
  '11_November',
  '12_December',
] as const;

export function sanitizeArchiveFilename(filename: string): string {
  const raw = String(filename || 'Document.bin')
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const dotIdx = raw.lastIndexOf('.');
  if (dotIdx > 0) {
    const stem = raw.slice(0, dotIdx).replace(/[\s.]+$/g, '').trim().slice(0, 140);
    const ext = raw.slice(dotIdx);
    return `${stem || 'Document'}${ext}`;
  }
  return raw.slice(0, 160) || 'Document.bin';
}

/**
 * Option A Lazy Path Resolver:
 * Computes [Year, MonthFolder, YYYY-MM-DD] WITHOUT pre-creating any folders on disk.
 * Folders are created ONLY at the moment a real non-empty document is saved.
 */
export function buildLazyDateRelativeSegments(dateStr?: string): {
  year: string;
  monthFolder: string;
  dateFolder: string;
} {
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || '').trim())
    ? String(dateStr).trim()
    : new Date().toISOString().slice(0, 10);
  const year = cleanDate.slice(0, 4);
  const mNum = Math.max(1, Math.min(12, parseInt(cleanDate.slice(5, 7), 10) || 1));
  const monthFolder = ARCHIVE_MONTH_FOLDERS[mNum - 1];
  return { year, monthFolder, dateFolder: cleanDate };
}

export function buildLazyArchiveRelativePath(
  dateStr: string | undefined,
  filename: string,
  categoryFolder?: 'Reports' | 'Bills'
): string {
  const { year, monthFolder, dateFolder } = buildLazyDateRelativeSegments(dateStr);
  const safeName = sanitizeArchiveFilename(filename);
  return categoryFolder
    ? `${categoryFolder}/${year}/${monthFolder}/${dateFolder}/${safeName}`
    : `${year}/${monthFolder}/${dateFolder}/${safeName}`;
}

export function resolveArchiveDestination(
  settings: LabSettings,
  kind: ArchiveWriteLogEntry['kind']
): { rootFolder: string; categoryFolder?: 'Reports' | 'Bills' } {
  const pilot = settings.v4PilotConfig;
  const isBill = kind === 'bill-pdf' || kind === 'bill-docx';
  const separate = pilot?.separateReportBillFolders !== false;
  const dedicated = isBill
    ? (pilot?.billArchiveFolderPath || '').trim()
    : (pilot?.reportArchiveFolderPath || '').trim();
  if (separate && dedicated) {
    return { rootFolder: dedicated };
  }
  const baseRoot = (pilot?.archiveFolderPath || '').trim();
  if (separate) {
    return { rootFolder: baseRoot, categoryFolder: isBill ? 'Bills' : 'Reports' };
  }
  return { rootFolder: baseRoot };
}

export async function listDesktopDrives(): Promise<string[]> {
  if (typeof window === 'undefined') return [];
  const desktop = (window as unknown as {
    patholabDesktop?: { listDrives?: () => Promise<{ ok?: boolean; drives?: string[] }> };
  }).patholabDesktop;
  if (!desktop?.listDrives) return [];
  try {
    const res = await desktop.listDrives();
    return Array.isArray(res?.drives) ? res.drives : [];
  } catch {
    return [];
  }
}

export interface ArchiveWriteLogEntry {
  id: string;
  savedAt: string;
  kind: 'report-docx' | 'report-pdf' | 'bill-docx' | 'bill-pdf';
  filename: string;
  relativePath: string;
  fullPath?: string;
  bytes: number;
  mode: 'electron-atomic' | 'browser-fs-atomic' | 'browser-download' | 'skipped-no-folder' | 'error';
  message?: string;
}

function computeQuickByteSignature(bytes: Uint8Array): string {
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(bytes.length / 128));
  for (let i = 0; i < bytes.length; i += step) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619);
  }
  return `${bytes.length}:${(hash >>> 0).toString(16)}`;
}

export function hasAlreadyAutoDownloadedSignature(filename: string, sig: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(resolveTenantStorageKey(PDF_AUTOSAVE_SIGS_KEY));
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[filename] === sig;
  } catch {
    return false;
  }
}

export function markAutoDownloadedSignature(filename: string, sig: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const key = resolveTenantStorageKey(PDF_AUTOSAVE_SIGS_KEY);
    const raw = localStorage.getItem(key);
    const map: Record<string, string> = raw ? JSON.parse(raw) : {};
    map[filename] = sig;
    // Cap stored keys to latest 150
    const entries = Object.entries(map);
    const trimmed = entries.length > 150 ? Object.fromEntries(entries.slice(entries.length - 150)) : map;
    localStorage.setItem(key, JSON.stringify(trimmed));
  } catch {
    // ignore
  }
}

export function hasAlreadyAutoSavedLogicalKey(logicalKey: string): boolean {
  if (!logicalKey) return false;
  return hasAlreadyAutoDownloadedSignature(`logical:${logicalKey}`, 'saved');
}

export function markAutoSavedLogicalKey(logicalKey: string): void {
  if (!logicalKey) return;
  markAutoDownloadedSignature(`logical:${logicalKey}`, 'saved');
}

function triggerBrowserFileDownload(bytes: Uint8Array, filename: string, mimeType: string = 'application/pdf'): boolean {
  try {
    if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return false;
    }
    const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const blob = new Blob([copy], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  } catch {
    return false;
  }
}

export function getArchiveWriteLogs(): ArchiveWriteLogEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ARCHIVE_WRITE_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function appendArchiveWriteLog(entry: ArchiveWriteLogEntry): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const prev = getArchiveWriteLogs();
    localStorage.setItem(ARCHIVE_WRITE_LOG_KEY, JSON.stringify([entry, ...prev].slice(0, 60)));
  } catch {
    // ignore storage errors
  }
}

async function storeBrowserDirHandle(handle: unknown): Promise<void> {
  try {
    const db = await openShadowDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, ARCHIVE_DIR_HANDLE_IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function getStoredBrowserDirHandle(): Promise<any | null> {
  try {
    const db = await openShadowDb();
    if (!db) return null;
    return await new Promise<any | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const getReq = tx.objectStore(IDB_STORE).get(ARCHIVE_DIR_HANDLE_IDB_KEY);
      getReq.onsuccess = () => resolve(getReq.result || null);
      getReq.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function pickArchiveRootFolder(defaultPath?: string): Promise<{
  ok: boolean;
  label?: string;
  folderPath?: string;
  error?: string;
}> {
  if (typeof window === 'undefined') return { ok: false, error: 'NO_WINDOW' };
  const desktop = (window as unknown as {
    patholabDesktop?: {
      selectArchiveFolder?: (def?: string) => Promise<{ canceled: boolean; folderPath?: string }>;
    };
  }).patholabDesktop;

  if (desktop?.selectArchiveFolder) {
    const res = await desktop.selectArchiveFolder(defaultPath);
    if (res.canceled || !res.folderPath) return { ok: false };
    return { ok: true, label: res.folderPath, folderPath: res.folderPath };
  }

  const win = window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<any>;
  };
  if (typeof win.showDirectoryPicker === 'function') {
    try {
      const handle = await win.showDirectoryPicker({ mode: 'readwrite' });
      await storeBrowserDirHandle(handle);
      return {
        ok: true,
        label: `Browser Folder: ${handle.name || 'Selected Archive'}`,
        folderPath: handle.name || 'BrowserArchive',
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Folder selection cancelled';
      return { ok: false, error: msg };
    }
  }

  return {
    ok: false,
    error: 'Browser folder picker unsupported here; documents will download cleanly when clicked.',
  };
}

export async function openArchiveRootFolder(configuredPath?: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const desktop = (window as unknown as {
    patholabDesktop?: { openArchiveFolder?: (p?: string) => Promise<unknown> };
  }).patholabDesktop;
  if (desktop?.openArchiveFolder) {
    await desktop.openArchiveFolder(configuredPath);
  }
}

export async function saveDocumentLazilyToArchive(params: {
  settings: LabSettings;
  dateStr?: string;
  filename: string;
  bytes: Uint8Array;
  kind: ArchiveWriteLogEntry['kind'];
  requestPermissionIfNeeded?: boolean;
  allowBrowserDownloadFallback?: boolean;
  forceBrowserDownload?: boolean;
  dedupeKey?: string;
  silentAutoSave?: boolean;
}): Promise<{ ok: boolean; mode: ArchiveWriteLogEntry['mode']; relativePath: string; fullPath?: string; skippedDuplicate?: boolean; error?: string }> {
  const {
    settings,
    dateStr,
    filename,
    bytes,
    kind,
    requestPermissionIfNeeded = false,
    allowBrowserDownloadFallback = false,
    forceBrowserDownload = false,
    dedupeKey,
    silentAutoSave = false,
  } = params;
  const safeName = sanitizeArchiveFilename(filename);
  const destination = resolveArchiveDestination(settings, kind);
  const relativePath = buildLazyArchiveRelativePath(dateStr, safeName, destination.categoryFolder);

  // Rule: Never create empty directories if there are zero bytes to save
  if (!bytes || bytes.length === 0) {
    return { ok: false, mode: 'error', relativePath, error: 'EMPTY_DOCUMENT_BYTES' };
  }

  if (typeof window !== 'undefined') {
    const desktop = (window as unknown as {
      patholabDesktop?: {
        saveDocumentAtomic?: (payload: {
          rootFolder?: string;
          categoryFolder?: 'Reports' | 'Bills';
          dateStr?: string;
          filename: string;
          dataBytes: number[];
        }) => Promise<{ ok: boolean; filePath?: string; relativePath?: string; error?: string }>;
      };
    }).patholabDesktop;

    if (desktop?.saveDocumentAtomic) {
      try {
        const res = await desktop.saveDocumentAtomic({
          rootFolder: destination.rootFolder,
          categoryFolder: destination.categoryFolder,
          dateStr,
          filename: safeName,
          dataBytes: Array.from(bytes),
        });
        if (res.ok) {
          appendArchiveWriteLog({
            id: `arc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            savedAt: new Date().toISOString(),
            kind,
            filename: safeName,
            relativePath: res.relativePath || relativePath,
            fullPath: res.filePath,
            bytes: bytes.length,
            mode: 'electron-atomic',
          });
          return {
            ok: true,
            mode: 'electron-atomic',
            relativePath: res.relativePath || relativePath,
            fullPath: res.filePath,
          };
        }
        appendArchiveWriteLog({
          id: `arc-${Date.now()}`,
          savedAt: new Date().toISOString(),
          kind,
          filename: safeName,
          relativePath,
          bytes: bytes.length,
          mode: 'error',
          message: res.error,
        });
        return { ok: false, mode: 'error', relativePath, error: res.error };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return { ok: false, mode: 'error', relativePath, error: msg };
      }
    }

    // Browser File System Access API (Chrome/Edge HTTPS or localhost): createWritable() is atomic swap-on-close
    try {
      const rootHandle = await getStoredBrowserDirHandle();
      if (rootHandle && typeof rootHandle.getDirectoryHandle === 'function') {
        let perm = await rootHandle.queryPermission?.({ mode: 'readwrite' });
        if (perm !== 'granted' && requestPermissionIfNeeded && typeof rootHandle.requestPermission === 'function') {
          perm = await rootHandle.requestPermission({ mode: 'readwrite' });
        }
        if (perm === 'granted') {
          const { year, monthFolder, dateFolder } = buildLazyDateRelativeSegments(dateStr);
          const baseDir = destination.categoryFolder
            ? await rootHandle.getDirectoryHandle(destination.categoryFolder, { create: true })
            : rootHandle;
          const yrDir = await baseDir.getDirectoryHandle(year, { create: true });
          const moDir = await yrDir.getDirectoryHandle(monthFolder, { create: true });
          const dayDir = await moDir.getDirectoryHandle(dateFolder, { create: true });
          const fileHandle = await dayDir.getFileHandle(safeName, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(bytes);
          await writable.close();

          appendArchiveWriteLog({
            id: `arc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            savedAt: new Date().toISOString(),
            kind,
            filename: safeName,
            relativePath,
            fullPath: `${rootHandle.name || 'Archive'}/${relativePath}`,
            bytes: bytes.length,
            mode: 'browser-fs-atomic',
          });
          return {
            ok: true,
            mode: 'browser-fs-atomic',
            relativePath,
            fullPath: `${rootHandle.name || 'Archive'}/${relativePath}`,
          };
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      appendArchiveWriteLog({
        id: `arc-${Date.now()}`,
        savedAt: new Date().toISOString(),
        kind,
        filename: safeName,
        relativePath,
        bytes: bytes.length,
        mode: 'error',
        message: msg,
      });
      return { ok: false, mode: 'error', relativePath, error: msg };
    }
  }

  if (
    allowBrowserDownloadFallback &&
    (kind === 'report-pdf' || kind === 'bill-pdf' || kind === 'report-docx' || kind === 'bill-docx')
  ) {
    const sig = computeQuickByteSignature(bytes);
    if (
      !forceBrowserDownload &&
      ((dedupeKey && hasAlreadyAutoSavedLogicalKey(dedupeKey)) || hasAlreadyAutoDownloadedSignature(safeName, sig))
    ) {
      return {
        ok: true,
        mode: 'browser-download',
        relativePath,
        fullPath: `PC Downloads/${safeName} (Already Saved)`,
        skippedDuplicate: true,
      };
    }
    const isDocx = kind === 'report-docx' || kind === 'bill-docx';
    // Use application/octet-stream on silent auto-save for Word (.docx) so Firefox/Windows saves quietly
    // instead of auto-opening Microsoft Word in Protected View.
    const mime =
      isDocx && silentAutoSave
        ? 'application/octet-stream'
        : isDocx
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : silentAutoSave
        ? 'application/octet-stream'
        : 'application/pdf';
    const downloaded = triggerBrowserFileDownload(bytes, safeName, mime);
    if (downloaded) {
      markAutoDownloadedSignature(safeName, sig);
      if (dedupeKey) markAutoSavedLogicalKey(dedupeKey);
      appendArchiveWriteLog({
        id: `arc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        savedAt: new Date().toISOString(),
        kind,
        filename: safeName,
        relativePath,
        fullPath: `PC Downloads/${safeName}`,
        bytes: bytes.length,
        mode: 'browser-download',
        message: isDocx
          ? 'Auto-saved exact print Word (.docx) document directly to PC Downloads.'
          : 'Auto-saved PDF directly to PC Downloads.',
      });
      return {
        ok: true,
        mode: 'browser-download',
        relativePath,
        fullPath: `PC Downloads/${safeName}`,
      };
    }
  }

  appendArchiveWriteLog({
    id: `arc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    savedAt: new Date().toISOString(),
    kind,
    filename: safeName,
    relativePath,
    bytes: bytes.length,
    mode: 'skipped-no-folder',
    message: 'Select archive root folder in Settings -> 3C to auto-write files to disk.',
  });
  return { ok: false, mode: 'skipped-no-folder', relativePath };
}

function buildReportBillRows(
  report: PatientLabReport,
  invoice: LabInvoice,
  defaultGroupSubtests: boolean = true
) {
  const grouped = buildGroupedBillRows({
    results: report.results || [],
    billing: report.billing || {},
    defaultGroupSubtests,
    groupOverrides: invoice.billGroupOverrides || {},
  });

  if (invoice.customItemsEdited && invoice.items && invoice.items.length > 0) {
    const customSum = invoice.items.reduce((s, it) => s + (Number(it.netAmount) || 0), 0);
    const reportSum = grouped.rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    if (
      Math.abs(customSum - (invoice.totalAmount || reportSum)) <= 0.5 &&
      Math.abs(customSum - reportSum) <= 0.5
    ) {
      return {
        billRows: invoice.items.map((it, i) => ({
          srNo: it.srNo || i + 1,
          name: it.name,
          rate: it.rate ?? it.netAmount,
          qty: it.quantity || 1,
          amount: it.netAmount,
        })),
        amountInWords: normalizeAmountInWords(invoice.amountInWordsOverride, invoice.netPayable || 0),
      };
    }
  }

  return {
    billRows: grouped.rows.map((r) => ({
      srNo: r.srNo,
      name: r.name,
      rate: r.rate,
      qty: r.qty,
      amount: r.amount,
    })),
    amountInWords: normalizeAmountInWords(invoice.amountInWordsOverride, invoice.netPayable || 0),
  };
}

/**
 * Non-blocking Auto-Archive & PC PDF Auto-Save runner called after Report Save / Payment Save:
 * Never mutates historical report or billing data and never blocks UI state.
 */
export async function autoArchivePatientDocuments(params: {
  report: PatientLabReport;
  invoice?: LabInvoice;
  settings: LabSettings;
  testMasters: TestParameter[];
  pageConfig?: PrintPageSettings;
  forceDownload?: boolean;
  allowBrowserPdfDownload?: boolean;
}): Promise<{
  savedCount: number;
  pdfSavedCount: number;
  modes: ArchiveWriteLogEntry['mode'][];
}> {
  const {
    report,
    invoice,
    settings,
    testMasters,
    forceDownload = false,
    allowBrowserPdfDownload: allowBrowserPdfDownloadOverride,
  } = params;
  const pilot = settings.v4PilotConfig;
  const pilotActive = pilot ? pilot.experimentalModeEnabled !== false : true;
  const effectiveFormat = pilot?.autoSaveFormat || 'both';
  const pdfDailyEnabled = settings.autoPdfBackupDaily !== false;
  const allowWord = Boolean(
    pilotActive &&
      (pilot?.autoSaveWordReport !== false) &&
      (effectiveFormat === 'docx' || effectiveFormat === 'both')
  );
  const allowPdf = Boolean(
    pdfDailyEnabled ||
      (pilotActive &&
        (pilot?.autoSavePdfReport !== false) &&
        (effectiveFormat === 'pdf' || effectiveFormat === 'both'))
  );
  const allowBill = Boolean(pilotActive && pilot?.autoSaveBillDocument !== false);
  const allowBrowserDocxDownload = Boolean(
    allowBrowserPdfDownloadOverride === true ||
      (allowBrowserPdfDownloadOverride === undefined &&
        (forceDownload || pilot?.autoSaveWordReport !== false) &&
        (pilot?.autoDownloadPdfToPc ?? true))
  );
  const allowBrowserPdfDownload = Boolean(
    allowBrowserPdfDownloadOverride === true ||
      (allowBrowserPdfDownloadOverride === undefined &&
        forceDownload &&
        settings.autoDownloadDailyPdfFile !== false &&
        (pilot?.autoDownloadPdfToPc ?? true))
  );

  let savedCount = 0;
  let pdfSavedCount = 0;
  const modes: ArchiveWriteLogEntry['mode'][] = [];

  if (!allowWord && !allowPdf && !allowBill) {
    return { savedCount: 0, pdfSavedCount: 0, modes: [] };
  }

  const pageConfig = {
    ...getStoredPrintPageSettings(),
    ...(report.pageSettings || {}),
    ...(params.pageConfig || {}),
  };
  const storedSignatories = getStoredSignatories().filter((s) => s.active);
  const selectedSignatoryIds =
    report.selectedSignatoryIds && report.selectedSignatoryIds.length > 0
      ? report.selectedSignatoryIds
      : storedSignatories.filter((s) => s.defaultSelected !== false).map((s) => s.id);
  const leaveBlankSignature = Boolean(report.leaveBlankSignatureSpace ?? settings.leaveBlankSignatureSpace);
  const technicianName = report.technicianName || settings.technicianName || 'Pravin Pawar (DMLT)';
  const pathologistName = report.pathologistName || settings.pathologistName || 'Dr. S. M. Kulkarni';
  const pathologistDegree = settings.pathologistDegree || 'M.B.B.S., M.D. (Pathology)';
  const dateStr = report.patient?.reportDate || report.patient?.sampleCollectionDate || new Date().toISOString().slice(0, 10);

  const activeResults = (report.results || []).filter(
    (r) => r.printIncluded !== false && r.result && r.result.trim() !== '' && r.result.trim() !== '-'
  );

  // Build grouped categories & paginate ONLY when results exist
  if (activeResults.length > 0 && (allowWord || allowPdf)) {
    const map = new Map<string, typeof activeResults>();
    activeResults.forEach((r) => {
      const cat = r.category || 'Clinical Investigations';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(r);
    });
    const grouped = Array.from(map.entries()).map(([category, tests]) => ({ category, tests }));
    const pages = paginateReportResults(grouped, pageConfig, report.pageShifts);

    if (allowWord) {
      try {
        const { generateWordReportDocx } = await import('./wordReportGenerator');
        const docxOut = await generateWordReportDocx({
          report,
          settings,
          testMasters,
          pages,
          pageConfig,
          reportStatus: report.reportStatus || 'Draft',
          isDuplicateCopy: Boolean(report.isDuplicateCopy),
          storedSignatories,
          selectedSignatoryIds,
          leaveBlankSignature,
          technicianName,
          pathologistName,
          pathologistDegree,
        });
        const res = await saveDocumentLazilyToArchive({
          settings,
          dateStr,
          filename: docxOut.filename,
          bytes: docxOut.bytes,
          kind: 'report-docx',
          allowBrowserDownloadFallback: allowBrowserDocxDownload,
          forceBrowserDownload: false,
          dedupeKey: computeReportLogicalSignature({
            report,
            pageConfig,
            reportStatus: report.reportStatus || 'Draft',
            isDuplicateCopy: Boolean(report.isDuplicateCopy),
            kind: 'docx',
          }),
          silentAutoSave: true,
        });
        if (res.ok && !res.skippedDuplicate) {
          savedCount++;
          modes.push(res.mode);
        }
      } catch (err) {
        console.warn('Auto-archive Word report skipped:', err);
      }
    }

    if (allowPdf) {
      try {
        const { generateVectorPdfReport } = await import('./pdfReportGenerator');
        const pdfOut = await generateVectorPdfReport({
          report,
          settings,
          testMasters,
          pages,
          pageConfig,
          reportStatus: report.reportStatus || 'Draft',
          isDuplicateCopy: Boolean(report.isDuplicateCopy),
          storedSignatories,
          selectedSignatoryIds,
          leaveBlankSignature,
          technicianName,
          pathologistName,
          pathologistDegree,
        });
        const res = await saveDocumentLazilyToArchive({
          settings,
          dateStr,
          filename: pdfOut.filename,
          bytes: pdfOut.bytes,
          kind: 'report-pdf',
          allowBrowserDownloadFallback: allowBrowserPdfDownload,
          forceBrowserDownload: forceDownload,
          dedupeKey: computeReportLogicalSignature({
            report,
            pageConfig,
            reportStatus: report.reportStatus || 'Draft',
            isDuplicateCopy: Boolean(report.isDuplicateCopy),
            kind: 'pdf',
          }),
          silentAutoSave: true,
        });
        if (res.ok && !res.skippedDuplicate) {
          savedCount++;
          pdfSavedCount++;
          modes.push(res.mode);
        }
      } catch (err) {
        console.warn('Auto-archive PDF report skipped:', err);
      }
    }
  }

  if (allowBill) {
    try {
      const inv = invoice || syncInvoiceFromReport(report, { readOnlyPreview: true });
      const billPageSetup = getStoredBillPageSettings();
      const { billRows, amountInWords } = buildReportBillRows(
        report,
        inv,
        billPageSetup.groupSubtestsOnBill !== false
      );
      if (effectiveFormat === 'docx' || effectiveFormat === 'both') {
        const { generateWordBillDocx } = await import('./wordReportGenerator');
        const billDocx = await generateWordBillDocx({
          report,
          invoice: inv,
          settings,
          billRows,
          amountInWords,
          pageConfig,
          billPageSetup,
        });
        const res = await saveDocumentLazilyToArchive({
          settings,
          dateStr: inv.billDate || dateStr,
          filename: billDocx.filename,
          bytes: billDocx.bytes,
          kind: 'bill-docx',
          allowBrowserDownloadFallback: allowBrowserDocxDownload,
          forceBrowserDownload: false,
          dedupeKey: computeBillLogicalSignature({
            invoice: inv,
            rows: billRows,
            kind: 'docx',
            paperSize: billPageSetup.format,
          }),
          silentAutoSave: true,
        });
        if (res.ok && !res.skippedDuplicate) {
          savedCount++;
          modes.push(res.mode);
        }
      }
      if (allowPdf || pilot?.autoSaveFormat === 'pdf' || pilot?.autoSaveFormat === 'both') {
        const { generateInvoicePdf } = await import('./pdfReportGenerator');
        const billPdf = await generateInvoicePdf({
          report,
          invoice: inv,
          settings,
          billRows,
          amountInWords,
          pageConfig,
          billPageSetup,
        });
        const res = await saveDocumentLazilyToArchive({
          settings,
          dateStr: inv.billDate || dateStr,
          filename: billPdf.filename,
          bytes: billPdf.bytes,
          kind: 'bill-pdf',
          allowBrowserDownloadFallback: allowBrowserPdfDownload && activeResults.length === 0,
          forceBrowserDownload: forceDownload && activeResults.length === 0,
          dedupeKey: computeBillLogicalSignature({
            invoice: inv,
            rows: billRows,
            kind: 'pdf',
            paperSize: billPageSetup.format,
          }),
          silentAutoSave: true,
        });
        if (res.ok && !res.skippedDuplicate) {
          savedCount++;
          pdfSavedCount++;
          modes.push(res.mode);
        }
      }
    } catch (err) {
      console.warn('Auto-archive bill skipped:', err);
    }
  }

  return { savedCount, pdfSavedCount, modes };
}

/**
 * Silent post-print Word auto-saver: saves BOTH Report (.docx) and Bill (.docx) cleanly in Word.
 */
export async function autoArchiveReportAndBillWordOnPrint(params: {
  report: PatientLabReport;
  settings: LabSettings;
  testMasters: TestParameter[];
  pages: ReturnType<typeof paginateReportResults>;
  pageConfig: PrintPageSettings;
  reportStatus: PatientLabReport['reportStatus'];
  isDuplicateCopy: boolean;
  storedSignatories: ReturnType<typeof getStoredSignatories>;
  selectedSignatoryIds: string[];
  leaveBlankSignature: boolean;
  technicianName: string;
  pathologistName: string;
  pathologistDegree: string;
}): Promise<{
  reportSaved: boolean;
  reportSkippedDuplicate: boolean;
  billSaved: boolean;
  billSkippedDuplicate: boolean;
  reportFilename?: string;
  billFilename?: string;
}> {
  const {
    report,
    settings,
    testMasters,
    pages,
    pageConfig,
    reportStatus,
    isDuplicateCopy,
    storedSignatories,
    selectedSignatoryIds,
    leaveBlankSignature,
    technicianName,
    pathologistName,
    pathologistDegree,
  } = params;

  const dateStr = report.patient?.reportDate || report.patient?.sampleCollectionDate || new Date().toISOString().slice(0, 10);
  const { generateWordReportDocx, generateWordBillDocx } = await import('./wordReportGenerator');

  let reportSaved = false;
  let reportSkippedDuplicate = false;
  let billSaved = false;
  let billSkippedDuplicate = false;
  let reportFilename: string | undefined;
  let billFilename: string | undefined;

  try {
    const dedupeKey = computeReportLogicalSignature({
      report,
      pageConfig,
      reportStatus: reportStatus || 'Approved',
      isDuplicateCopy,
      kind: 'docx',
    });
    const out = await generateWordReportDocx({
      report,
      settings,
      testMasters,
      pages,
      pageConfig,
      reportStatus: reportStatus || 'Approved',
      isDuplicateCopy,
      storedSignatories,
      selectedSignatoryIds,
      leaveBlankSignature,
      technicianName,
      pathologistName,
      pathologistDegree,
    });
    reportFilename = out.filename;
    const arc = await saveDocumentLazilyToArchive({
      settings,
      dateStr,
      filename: out.filename,
      bytes: out.bytes,
      kind: 'report-docx',
      allowBrowserDownloadFallback: true,
      dedupeKey,
      silentAutoSave: true,
    });
    if (arc.ok) {
      reportSaved = true;
      reportSkippedDuplicate = Boolean(arc.skippedDuplicate);
    }
  } catch (err) {
    console.warn('Post-print Word report auto-save skipped:', err);
  }

  try {
    const inv = syncInvoiceFromReport(report, { readOnlyPreview: true });
    const billPageSetup = getStoredBillPageSettings();
    const { billRows, amountInWords } = buildReportBillRows(
      report,
      inv,
      billPageSetup.groupSubtestsOnBill !== false
    );
    const dedupeKey = computeBillLogicalSignature({
      invoice: inv,
      rows: billRows,
      kind: 'docx',
      paperSize: billPageSetup.format,
    });
    const billOut = await generateWordBillDocx({
      report,
      invoice: inv,
      settings,
      billRows,
      amountInWords,
      pageConfig,
      billPageSetup,
    });
    billFilename = billOut.filename;
    const arc = await saveDocumentLazilyToArchive({
      settings,
      dateStr: inv.billDate || dateStr,
      filename: billOut.filename,
      bytes: billOut.bytes,
      kind: 'bill-docx',
      allowBrowserDownloadFallback: true,
      dedupeKey,
      silentAutoSave: true,
    });
    if (arc.ok) {
      billSaved = true;
      billSkippedDuplicate = Boolean(arc.skippedDuplicate);
    }
  } catch (err) {
    console.warn('Post-print Word bill auto-save skipped:', err);
  }

  return {
    reportSaved,
    reportSkippedDuplicate,
    billSaved,
    billSkippedDuplicate,
    reportFilename,
    billFilename,
  };
}

/**
 * Daily Auto-PDF Backup (Exact Counterpart to Daily JSON Auto-Backup):
 * Saves all filled reports for targetDate (default today) onto the PC:
 * - In Electron / FS Folder: writes individual atomic Year/Month/Date/*.pdf files.
 * - In Browser Downloads mode: combines multiple reports into ONE clean multi-page daily PDF (avoiding browser multi-download popups).
 */
export async function executeDailyPdfBackup(params: {
  reports: PatientLabReport[];
  settings: LabSettings;
  testMasters: TestParameter[];
  targetDate?: string;
  triggerDownload?: boolean;
  forceDownload?: boolean;
}): Promise<{
  success: boolean;
  date: string;
  reportCount: number;
  mode: ArchiveWriteLogEntry['mode'] | 'none';
  filename?: string;
}> {
  const {
    reports,
    settings,
    testMasters,
    targetDate,
    triggerDownload = true,
    forceDownload = false,
  } = params;
  const dateStr = targetDate || new Date().toISOString().slice(0, 10);

  const eligibleReports = (reports || []).filter((r) => {
    const softDeleted = Boolean((r as { isDeleted?: boolean; deletedAt?: string }).isDeleted || (r as { deletedAt?: string }).deletedAt);
    if (softDeleted || r.reportStatus === 'Cancelled') return false;
    const repDate = r.patient?.reportDate || r.patient?.sampleCollectionDate || r.createdAt?.slice(0, 10);
    if (repDate !== dateStr) return false;
    return (r.results || []).some(
      (res) => res.printIncluded !== false && res.result && res.result.trim() !== '' && res.result.trim() !== '-'
    );
  });

  if (eligibleReports.length === 0) {
    return { success: true, date: dateStr, reportCount: 0, mode: 'none' };
  }

  const desktop =
    typeof window !== 'undefined'
      ? (window as unknown as { patholabDesktop?: { saveDocumentAtomic?: unknown } }).patholabDesktop
      : undefined;
  const browserHandle = await getStoredBrowserDirHandle();
  const hasDirectDiskWriter = Boolean(
    desktop?.saveDocumentAtomic ||
      (browserHandle &&
        typeof browserHandle.queryPermission === 'function' &&
        (await browserHandle.queryPermission({ mode: 'readwrite' })) === 'granted')
  );

  const pageBase = getStoredPrintPageSettings();
  const storedSignatories = getStoredSignatories().filter((s) => s.active);
  let lastMode: ArchiveWriteLogEntry['mode'] | 'none' = 'none';
  let lastFilename: string | undefined;

  if (hasDirectDiskWriter) {
    let written = 0;
    for (const rep of eligibleReports) {
      const res = await autoArchivePatientDocuments({
        report: rep,
        settings,
        testMasters,
        pageConfig: { ...pageBase, ...(rep.pageSettings || {}) },
        forceDownload,
      });
      if (res.pdfSavedCount > 0) {
        written++;
        lastMode = res.modes.find((m) => m === 'electron-atomic' || m === 'browser-fs-atomic') || res.modes[0] || lastMode;
      }
    }
    try {
      const pdfMarkerKey = resolveTenantStorageKey(BASE_STORAGE_KEYS.LAST_DAILY_PDF_BACKUP);
      if (typeof localStorage !== 'undefined') localStorage.setItem(pdfMarkerKey, dateStr);
      saveSettings({ ...settings, lastDailyPdfBackupDate: dateStr });
    } catch {
      // ignore
    }
    return { success: written > 0, date: dateStr, reportCount: written, mode: lastMode };
  }

  // Standard Browser Downloads mode: merge all daily reports into ONE clean multi-page daily PDF (or 1 single report PDF)
  if (!triggerDownload) {
    return { success: true, date: dateStr, reportCount: 0, mode: 'skipped-no-folder' };
  }

  const pdfChunks: Uint8Array[] = [];
  let singleFilename = `PathoLab_Daily_Reports_${dateStr}.pdf`;

  const { generateVectorPdfReport, mergePdfDocuments } = await import('./pdfReportGenerator');
  for (const rep of eligibleReports) {
    const activeResults = (rep.results || []).filter(
      (r) => r.printIncluded !== false && r.result && r.result.trim() !== '' && r.result.trim() !== '-'
    );
    if (activeResults.length === 0) continue;
    const map = new Map<string, typeof activeResults>();
    activeResults.forEach((r) => {
      const cat = r.category || 'Clinical Investigations';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(r);
    });
    const grouped = Array.from(map.entries()).map(([category, tests]) => ({ category, tests }));
    const pageConfig = { ...pageBase, ...(rep.pageSettings || {}) };
    const pages = paginateReportResults(grouped, pageConfig, rep.pageShifts);
    const selectedSignatoryIds =
      rep.selectedSignatoryIds && rep.selectedSignatoryIds.length > 0
        ? rep.selectedSignatoryIds
        : storedSignatories.filter((s) => s.defaultSelected !== false).map((s) => s.id);

    const out = await generateVectorPdfReport({
      report: rep,
      settings,
      testMasters,
      pages,
      pageConfig,
      reportStatus: rep.reportStatus || 'Draft',
      isDuplicateCopy: Boolean(rep.isDuplicateCopy),
      storedSignatories,
      selectedSignatoryIds,
      leaveBlankSignature: Boolean(rep.leaveBlankSignatureSpace ?? settings.leaveBlankSignatureSpace),
      technicianName: rep.technicianName || settings.technicianName || 'Pravin Pawar (DMLT)',
      pathologistName: rep.pathologistName || settings.pathologistName || 'Dr. S. M. Kulkarni',
      pathologistDegree: settings.pathologistDegree || 'M.B.B.S., M.D. (Pathology)',
    });
    pdfChunks.push(out.bytes);
    if (eligibleReports.length === 1) {
      singleFilename = out.filename;
    }
  }

  if (pdfChunks.length === 0) {
    return { success: true, date: dateStr, reportCount: 0, mode: 'none' };
  }

  const finalBytes = pdfChunks.length === 1 ? pdfChunks[0] : await mergePdfDocuments(pdfChunks);
  lastFilename = pdfChunks.length === 1 ? singleFilename : `PathoLab_Daily_Reports_${dateStr}.pdf`;

  const saveRes = await saveDocumentLazilyToArchive({
    settings,
    dateStr,
    filename: lastFilename,
    bytes: finalBytes,
    kind: 'report-pdf',
    allowBrowserDownloadFallback: true,
    forceBrowserDownload: forceDownload,
  });

  if (saveRes.ok) {
    lastMode = saveRes.mode;
    try {
      const pdfMarkerKey = resolveTenantStorageKey(BASE_STORAGE_KEYS.LAST_DAILY_PDF_BACKUP);
      if (typeof localStorage !== 'undefined') localStorage.setItem(pdfMarkerKey, dateStr);
      saveSettings({ ...settings, lastDailyPdfBackupDate: dateStr });
    } catch {
      // ignore
    }
  }

  return {
    success: saveRes.ok,
    date: dateStr,
    reportCount: pdfChunks.length,
    mode: lastMode,
    filename: lastFilename,
  };
}

/**
 * Startup Daily Auto-PDF Save check (parallels checkAndRunDailyAutoBackup in storage.ts).
 */
export async function checkAndRunDailyAutoPdfSave(params: {
  reports: PatientLabReport[];
  settings: LabSettings;
  testMasters: TestParameter[];
}): Promise<{ ran: boolean; date?: string; reportCount?: number; filename?: string }> {
  try {
    const { reports, settings, testMasters } = params;
    if (settings.autoPdfBackupDaily === false) {
      return { ran: false };
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    const pdfMarkerKey = resolveTenantStorageKey(BASE_STORAGE_KEYS.LAST_DAILY_PDF_BACKUP);
    const lastRun = typeof localStorage !== 'undefined' ? localStorage.getItem(pdfMarkerKey) : null;
    if (lastRun !== todayStr) {
      const res = await executeDailyPdfBackup({
        reports,
        settings,
        testMasters,
        targetDate: todayStr,
        triggerDownload: settings.autoDownloadDailyPdfFile ?? true,
        forceDownload: false,
      });
      if (res.reportCount > 0 && res.success) {
        return {
          ran: true,
          date: todayStr,
          reportCount: res.reportCount,
          filename: res.filename,
        };
      }
    }
  } catch (err) {
    console.warn('Daily auto PDF check skipped:', err);
  }
  return { ran: false };
}

