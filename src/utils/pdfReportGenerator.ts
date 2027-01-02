import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  BillPageSetup,
  LabInvoice,
  LabSettings,
  PatientLabReport,
  PrintPageSettings,
  SignatoryMasterItem,
  TestParameter,
  TestResultValue,
} from '../types/pathology';
import { getGenderFilteredNormalRange, parsePatientAgeYears } from './calculator';
import { PaginatedReportPage } from './reportPagination';
import { getBillShortTestName, getDisplayTestName } from './testDisplay';
import { capitalizeProperly } from './textFormatting';
import { toEnglishText } from './englishText';
import { formatNumericUhid } from './uhidHelper';
import {
  CBC_CANONICAL_ORDER,
  getCbcCanonicalRank,
  getHematologySubSectionHeading,
} from './cbcOrder';
import { APP_VERSION } from './appVersion';
import { buildPatientDocumentFilename, cleanPatientNameForFilename, formatDateForFilename } from './documentFilename';
import { formatResultMatchingRange, normalizeAmountInWords } from './numberFormat';
import { formatDisplayDate } from './dateFormat';
import { getPrintPalette } from '../core/printFormatPolicy';
import {
  DEFAULT_MEDICO_LEGAL_DISCLAIMER,
  isPageInterpretationsCombined,
  resolveProfileInterpretation,
} from './profileInterpretations';
import {
  drawRealCode128Canvas,
  formatPatientBarcode,
  getStoredBarcodeConfig,
  resolveBarcodeCoordsMm,
} from './barcodeEngine';
import {
  computeBillAutoScale,
  computeStrictBillQrPolicy,
  dataUrlToUint8Array as decodeDataUrlBytes,
  resolveBillPaymentQrDataUrl,
  resolveStaticReportQrDataUrl,
} from './billQr';
import {
  isTargetBlackAndWhite,
  resolveUnifiedDocumentLayoutMm,
} from './unifiedDocumentLayout';
import { loadDigitalLetterhead } from './letterheadStorage';

function loadCanvasImageSafe(dataUrl?: string): Promise<HTMLImageElement | null> {
  if (!dataUrl || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function applyCanvasGrayscale(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  try {
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      d[i] = lum;
      d[i + 1] = lum;
      d[i + 2] = lum;
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // non-fatal
  }
}

/**
 * Resolve Reference Range strictly respecting historical snapshots:
 * If a legacy saved report row has NO saved normalRange snapshot, NEVER backfill from today's TestMaster;
 * return explicit warning string so historical truth stays protected.
 */
export function resolveHistoricalReportRange(
  resultItem: Pick<TestResultValue, 'normalRange' | 'testId' | 'normalRangeBlank'>,
  gender: 'Male' | 'Female' | 'Other',
  ageYears?: number,
  master?: TestParameter
): string {
  if (resultItem.normalRangeBlank || master?.normalRangeBlank) {
    return '';
  }
  const saved = resultItem.normalRange;
  if (typeof saved !== 'string' || saved.trim() === '') {
    return 'Original Range Snapshot Unavailable';
  }
  if (saved.trim() === '-') {
    return '-';
  }
  return getGenderFilteredNormalRange(saved, gender, ageYears, undefined);
}

export function formatReportPageNumber(
  pageNumber: number,
  totalPages: number,
  format: PrintPageSettings['pageNumberFormat'] = 'Page X of Y'
): string {
  if (format === 'X / Y') return `${pageNumber} / ${totalPages}`;
  if (format === 'Page X') return `Page ${pageNumber}`;
  return `Page ${pageNumber} of ${totalPages}`;
}

export function resolveBarcodeValue(
  patient: { patientId?: string; reportDate?: string; sampleCollectionDate?: string },
  billNumber?: string,
  source: PrintPageSettings['barcodeValueSource'] = 'pid',
  opts?: { labName?: string; customBarcode?: string; copyNumber?: number }
): { value: string; labelPrefix: string } {
  const formatted = formatPatientBarcode({
    patientId: patient.patientId,
    dateStr: patient.reportDate || patient.sampleCollectionDate,
    labName: opts?.labName,
    customBarcode: opts?.customBarcode,
    billNumber,
    source,
    copyNumber: opts?.copyNumber,
  });
  return { value: formatted.value, labelPrefix: formatted.labelPrefix };
}

export function resolvePdfCssFontStack(fontFamily?: PrintPageSettings['fontFamily']): string {
  const devanagariTail = '"Noto Sans Devanagari", "Mukta", "Nirmala UI", "Mangal", "Aparajita", "Kokila", sans-serif';
  switch (fontFamily) {
    case 'Noto Sans Devanagari':
      return `${devanagariTail}, Arial`;
    case 'Georgia':
      return `Georgia, "Times New Roman", "Noto Serif", ${devanagariTail}`;
    case 'Calibri':
      return `Calibri, "Segoe UI", Arial, ${devanagariTail}`;
    case 'Times New Roman':
      return `"Times New Roman", Times, Georgia, ${devanagariTail}`;
    case 'Arial':
    default:
      return `Arial, Helvetica, "Segoe UI", "Noto Sans", ${devanagariTail}`;
  }
}

async function ensurePdfFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.race([
      Promise.allSettled([
        document.fonts.load('400 16px "Noto Sans Devanagari"'),
        document.fonts.load('700 16px "Noto Sans Devanagari"'),
        document.fonts.load('400 16px "Mukta"'),
        document.fonts.ready,
      ]),
      new Promise<void>((resolve) => window.setTimeout(resolve, 900)),
    ]);
  } catch {
    // Offline fallback uses local Windows Mangal / Nirmala UI
  }
}

export {
  CBC_CANONICAL_ORDER,
  getCbcCanonicalRank,
  getHematologySubSectionHeading,
};

export function getPrintFlagSymbol(
  resultItem: TestResultValue,
  testMasters: TestParameter[]
): 'H' | 'L' | null {
  if (resultItem.status === 'high') return 'H';
  if (resultItem.status === 'low') return 'L';
  if (resultItem.status === 'critical') {
    const num =
      resultItem.numericResult !== null && resultItem.numericResult !== undefined
        ? resultItem.numericResult
        : parseFloat(String(resultItem.result || '').replace(/,/g, ''));
    const master = testMasters.find((m) => m.id === resultItem.testId);
    if (!isNaN(num)) {
      const rangeMatch = String(resultItem.normalRange || '').replace(/,/g, '').match(
        /(\d+(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:\.\d+)?)/i
      );
      if (rangeMatch) {
        const low = parseFloat(rangeMatch[1]);
        const high = parseFloat(rangeMatch[2]);
        if (!isNaN(low) && !isNaN(high) && num >= low && num <= high) return null;
        if (!isNaN(low) && num < low) return 'L';
        if (!isNaN(high) && num > high) return 'H';
      }
      if (master?.minNormal !== undefined && master?.maxNormal !== undefined && num >= master.minNormal && num <= master.maxNormal) {
        return null;
      }
      if (master?.criticalLow !== undefined && num <= master.criticalLow) return 'L';
      if (master?.criticalHigh !== undefined && num >= master.criticalHigh) return 'H';
      if (master?.minNormal !== undefined && num < master.minNormal) return 'L';
      if (master?.maxNormal !== undefined && num > master.maxNormal) return 'H';
    }
    return 'H';
  }
  return null;
}

export function buildWhatsAppReportNotificationText(
  report: PatientLabReport,
  settings: LabSettings
): string {
  const { patient } = report;
  const cleanName = capitalizeProperly(patient.fullName || 'Patient');
  const labName = String(settings.labName || 'Pathology Laboratory').trim();
  const dateStr = formatDisplayDate(
    patient.reportDate || patient.sampleCollectionDate || '',
    settings.dateFormat || 'DD-MM-YYYY'
  );
  const uhidDisplay = formatNumericUhid(patient.uhid);
  const lines = [
    `नमस्कार ${cleanName},`,
    '',
    `${labName} मधून आपला तपासणी रिपोर्ट (PID #${patient.patientId || '-'}${uhidDisplay ? `, UHID: ${uhidDisplay}` : ''}, दिनांक ${dateStr}) तयार झाला आहे.`,
    'कृपया सोबत जोडलेला रिपोर्ट तपासून घ्यावा किंवा लॅबमधून त्याची हार्ड कॉपी कलेक्ट करून घ्यावी.',
    settings.phone ? `संपर्क: ${settings.phone}` : '',
    '',
    'धन्यवाद,',
    labName,
  ];
  return lines
    .filter((l, idx, arr) => !(l === '' && arr[idx - 1] === ''))
    .filter((l) => l !== '' || true)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function buildWhatsAppReportText(
  report: PatientLabReport,
  settings: LabSettings,
  results: TestResultValue[],
  testMasters: TestParameter[],
  pageConfig?: Partial<PrintPageSettings>
): string {
  const { patient } = report;
  const cleanName = capitalizeProperly(patient.fullName || 'Patient');
  const cleanDoc = capitalizeProperly(
    toEnglishText(patient.referringDoctor || 'Self', 'Self') || 'Self'
  );
  const ageGender = `${patient.age || '-'} ${
    patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit
  } / ${patient.gender}`;
  const dateStr = formatDisplayDate(
    patient.reportDate || patient.sampleCollectionDate || '',
    settings.dateFormat || 'DD-MM-YYYY'
  );
  const patientAgeYears = parsePatientAgeYears(patient.age, patient.ageUnit);

  const hasOnlyHema =
    results.length > 0 &&
    results.every((r) => {
      const c = String(r.category || '').toLowerCase();
      return c.includes('cbc') || c.includes('haematology') || c.includes('hematology') || c.includes('blood count');
    });
  const waReportHeading = hasOnlyHema ? 'HAEMATOLOGY REPORT' : 'CLINICAL PATHOLOGY REPORT';

  const lines = [
    String(settings.labName || 'PathoLab Pro').toUpperCase(),
    settings.tagline ? settings.tagline : '',
    settings.address ? settings.address : '',
    settings.phone ? `Contact: ${settings.phone}` : '',
    '==============================',
    waReportHeading,
    `Patient : ${cleanName} (PID #${patient.patientId}${formatNumericUhid(patient.uhid) ? ` | UHID: ${formatNumericUhid(patient.uhid)}` : ''})`,
    `Age/Sex : ${ageGender}`,
    `Date    : ${dateStr}`,
    `Ref. Dr : ${cleanDoc}`,
    '==============================',
  ].filter(Boolean);

  const grouped = new Map<string, TestResultValue[]>();
  results.forEach((item) => {
    const cat = item.category || 'Clinical Investigations';
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat)!.push(item);
  });

  const useShort = settings.useShortTestNames !== false;
  const subGroupHema = pageConfig?.subGroupHematology !== false;
  const markAdded = pageConfig?.markAddedProfileTests !== false;
  const showNotes = Boolean(pageConfig?.showTestNotes);
  let testNumber = 0;

  grouped.forEach((items, cat) => {
    const cleanCat = String(cat || '').replace(/\s*\(CBC\)\s*/i, '').trim().toUpperCase();
    lines.push(`\n${cleanCat}`);
    let lastSub: string | null = null;
    items.forEach((item) => {
      const subHead = subGroupHema ? getHematologySubSectionHeading(item.testId, item.testName, cat) : null;
      if (subHead && subHead !== lastSub) {
        lastSub = subHead;
        lines.push(`\n${subHead}`);
      }
      testNumber += 1;
      const master = testMasters.find((m) => m.id === item.testId);
      const displayRange = resolveHistoricalReportRange(item, patient.gender, patientAgeYears, master);
      const flag = getPrintFlagSymbol(item, testMasters);
      const flagLabel = flag === 'H' ? ' (HIGH)' : flag === 'L' ? ' (LOW)' : flag ? ` (${flag})` : '';
      const unitStr = item.unit && item.unit !== '-' ? ` ${item.unit}` : '';
      const hideRef = Boolean(item.normalRangeBlank || master?.normalRangeBlank);
      const refStr = !hideRef && displayRange && displayRange !== '-' ? `  [Normal: ${displayRange}]` : '';
      const isAdded = Boolean(item.addedInsideProfile && markAdded);
      const dispName = getDisplayTestName(item.testId, item.testName, useShort);
      const addedTag = isAdded ? ' (Added)' : '';
      const outsourceTag = item.isOutsourced ? ' (Outsourced)' : '';
      const resText = item.result ? formatResultMatchingRange(item.result, displayRange) : '-';
      lines.push(
        `${testNumber}. ${capitalizeProperly(dispName)}${addedTag}${outsourceTag}: ${resText}${unitStr}${flagLabel}${refStr}`
      );
      if (showNotes && item.customNote?.trim() && !item.customNote.includes('ऑटो-कॅल्क्युलेटेड')) {
        lines.push(`   Note: ${capitalizeProperly(item.customNote.trim())}`);
      }
    });
  });

  lines.push('\n==============================');
  if (patient.clinicalHistory?.trim()) {
    lines.push(`Clinical Notes: ${capitalizeProperly(patient.clinicalHistory.trim())}`);
  }
  if (report.overallInterpretation?.trim()) {
    lines.push(`Interpretation: ${capitalizeProperly(report.overallInterpretation.trim())}`);
  }
  const techName = report.technicianName || settings.technicianName;
  const pathName = report.pathologistName || settings.pathologistName;
  if (techName || pathName) {
    lines.push(`Authorized By: ${[techName, pathName].filter(Boolean).join(' | ')}`);
  }
  lines.push('Note: Laboratory results should be correlated clinically.');
  return lines.join('\n');
}

export function buildWhatsAppBillText(params: {
  report: PatientLabReport;
  invoice: LabInvoice;
  settings: LabSettings;
  billRows: Array<{ srNo: number; name: string; rate: number; qty: number; amount: number }>;
  amountInWords: string;
  signatoryNameOverride?: string;
  ageSexOverride?: string;
}): string {
  const { report, invoice, settings, billRows, amountInWords, signatoryNameOverride, ageSexOverride } = params;
  const { patient } = report;
  const refDoc = invoice.hideDoctorOnBill
    ? '-'
    : capitalizeProperly(toEnglishText(invoice.doctorName || patient.referringDoctor || 'Self', 'Self') || 'Self');
  const ageSex =
    ageSexOverride ||
    invoice.ageSexDisplay ||
    `${patient.age || '-'} ${patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit} / ${patient.gender}`;
  const gross = invoice.totalAmount ?? billRows.reduce((s, r) => s + r.amount, 0);
  const disc = invoice.discountAmount || 0;
  const gst = invoice.gstAmount || 0;
  const conc = invoice.concessionAmount || 0;
  const otherCharges = report.billing?.otherCharges || 0;
  const net =
    invoice.netPayable ??
    Math.max(0, Math.round((gross - disc - conc + otherCharges + gst) * 100) / 100);
  const paid = Math.round((Number(invoice.paidAmount) || 0) * 100) / 100;
  const bal =
    invoice.balanceAmount ??
    Math.max(0, Math.round((net - paid) * 100) / 100);
  const paymentMode =
    (invoice.paymentHistory && invoice.paymentHistory.length > 0
      ? invoice.paymentHistory[invoice.paymentHistory.length - 1].paymentMode
      : invoice.paymentMode || report.billing?.paymentMode) || 'Cash';
  const sig = signatoryNameOverride ?? invoice.signatoryName ?? settings.technicianName ?? '';

  const lines = [
    `*${String(settings.labName || 'PATHOLOGY LABORATORY').toUpperCase()}*`,
    settings.phone ? `Tel: ${settings.phone}` : '',
    '--------------------------------',
    `*${settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT'}*`,
    `Bill No: *#${invoice.billNumber}*  |  Date: ${formatDisplayDate(invoice.billDate || patient.reportDate || '-', settings.dateFormat || 'DD-MM-YYYY')}`,
    `Patient: *${capitalizeProperly(invoice.patientName || patient.fullName || '-')}*`,
    `Patient ID: *#${invoice.patientId || patient.patientId || '1'}*${formatNumericUhid(patient.uhid) ? `  |  UHID: *${formatNumericUhid(patient.uhid)}*` : ''}`,
    `Ref. Doctor: ${refDoc}`,
    `Age / Sex: ${ageSex}`,
    '--------------------------------',
    ...billRows.map((r) => `${r.srNo}. ${r.name} — *Rs. ${r.amount}*`),
    '--------------------------------',
    `Gross Amount: Rs. ${gross}`,
    disc > 0 ? `Discount: - Rs. ${disc}` : '',
    gst > 0 ? `GST: + Rs. ${gst}` : '',
    `*Net Payable: Rs. ${net}*`,
    conc > 0 ? `Waived / Concession: Rs. ${conc}` : '',
    `Paid Amount (${paymentMode}): *Rs. ${paid}*`,
    `*Balance Due: Rs. ${bal}*`,
    `_${normalizeAmountInWords(amountInWords, net)}_`,
    sig ? `\nAuthorized Signatory: ${sig}` : '',
    'Thank you for visiting!',
  ].filter(Boolean);

  return lines.join('\n');
}

export function drawCanvasBarcode(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  height: number,
  label: string,
  targetWidth = 250
): void {
  drawRealCode128Canvas(ctx, {
    value: value || '1',
    label: label || undefined,
    x,
    y,
    barLengthPx: targetWidth,
    barHeightPx: height,
    orientation: 'horizontal',
    color: '#000000',
    fontPx: 14,
  });
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const rawLines = String(text || '').split(/\r?\n/);
  const result: string[] = [];
  rawLines.forEach((rawLine) => {
    const words = rawLine.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      result.push('');
      return;
    }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${line} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
      } else {
        result.push(line);
        line = words[i];
      }
    }
    result.push(line);
  });
  return result;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  letterSpacingPx = 0
): void {
  const str = String(text || '');
  if (!letterSpacingPx || Math.abs(letterSpacingPx) < 0.05) {
    ctx.fillText(str, x, y);
    return;
  }
  // If browser Canvas supports native letterSpacing cleanly, apply it; otherwise render per grapheme cluster when left-aligned
  const anyCtx = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if (typeof anyCtx.letterSpacing === 'string') {
    const prev = anyCtx.letterSpacing;
    anyCtx.letterSpacing = `${letterSpacingPx}px`;
    ctx.fillText(str, x, y);
    anyCtx.letterSpacing = prev;
    return;
  }
  if (ctx.textAlign === 'center' || ctx.textAlign === 'right') {
    ctx.fillText(str, x, y);
    return;
  }
  let cursor = x;
  for (const ch of str) {
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + letterSpacingPx;
  }
}

interface PdfPageImage {
  jpegBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
  widthPt: number;
  heightPt: number;
}

export async function assemblePdfWithPdfLib(
  pages: PdfPageImage[],
  metadata?: {
    title?: string;
    subject?: string;
    author?: string;
  }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(metadata?.title || 'PathoLab Pro Pathology Document');
  pdfDoc.setSubject(metadata?.subject || 'Official Laboratory Report / Bill');
  pdfDoc.setAuthor(metadata?.author || 'PathoLab Pro');
  pdfDoc.setCreator(`PathoLab Pro v${APP_VERSION}`);
  pdfDoc.setProducer(`PathoLab Pro v${APP_VERSION} (pdf-lib)`);
  pdfDoc.setCreationDate(new Date());

  for (const p of pages) {
    const embeddedImage = await pdfDoc.embedJpg(p.jpegBytes);
    const page = pdfDoc.addPage([p.widthPt, p.heightPt]);
    page.drawImage(embeddedImage, {
      x: 0,
      y: 0,
      width: p.widthPt,
      height: p.heightPt,
    });
  }

  return pdfDoc.save();
}

function toWinAnsiSafeText(input: string): string {
  return String(input || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || '-';
}

export async function mergePdfDocuments(pdfByteArrays: Uint8Array[]): Promise<Uint8Array> {
  const mergedDoc = await PDFDocument.create();
  mergedDoc.setCreator(`PathoLab Pro v${APP_VERSION}`);
  mergedDoc.setProducer(`PathoLab Pro v${APP_VERSION} (pdf-lib)`);
  mergedDoc.setCreationDate(new Date());
  for (const bytes of pdfByteArrays) {
    if (!bytes || bytes.length === 0) continue;
    const srcDoc = await PDFDocument.load(bytes);
    const copied = await mergedDoc.copyPages(srcDoc, srcDoc.getPageIndices());
    copied.forEach((p) => mergedDoc.addPage(p));
  }
  return mergedDoc.save();
}

export async function generateSelectableVectorPdfTestSample(params: {
  title: string;
  lines: string[];
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const page = pdfDoc.addPage([595.28, 841.89]);
  page.drawText(toWinAnsiSafeText(params.title).slice(0, 95), { x: 42, y: 790, size: 14, font: fontBold, color: rgb(0.09, 0.2, 0.3) });
  let y = 760;
  for (const line of params.lines) {
    if (y < 50) break;
    page.drawText(toWinAnsiSafeText(line).slice(0, 105), { x: 42, y, size: 10, font: fontRegular, color: rgb(0.1, 0.1, 0.1) });
    y -= 16;
  }
  return pdfDoc.save();
}

export interface VectorPdfReportParams {
  report: PatientLabReport;
  settings: LabSettings;
  testMasters: TestParameter[];
  pages: PaginatedReportPage[];
  pageConfig: PrintPageSettings;
  reportStatus: string;
  isDuplicateCopy: boolean;
  storedSignatories: SignatoryMasterItem[];
  selectedSignatoryIds: string[];
  leaveBlankSignature: boolean;
  technicianName: string;
  pathologistName: string;
  pathologistDegree: string;
}

export async function generateVectorPdfReport(
  params: VectorPdfReportParams
): Promise<{ blob: Blob; bytes: Uint8Array; filename: string }> {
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

  const { patient } = report;
  const isA5 = pageConfig.pageSize === 'A5';
  const isLandscape = pageConfig.orientation === 'Landscape';
  const mmToPt = 2.83465;
  const pageWidthMm = isA5 ? (isLandscape ? 210 : 148) : isLandscape ? 297 : 210;
  const pageHeightMm = isA5 ? (isLandscape ? 148 : 210) : isLandscape ? 210 : 297;
  const widthPt = pageWidthMm * mmToPt;
  const heightPt = pageHeightMm * mmToPt;
  const pxW = Math.round(pageWidthMm * 6);
  const pxH = Math.round(pageHeightMm * 6);

  const mainFont = resolvePdfCssFontStack(pageConfig.fontFamily);
  const monoFont = 'Arial, Helvetica, "Segoe UI", sans-serif';
  const trackingPx = Number(pageConfig.letterSpacingPx || 0);
  const pageImages: PdfPageImage[] = [];
  const totalPages = pages.length;

  const uLayout = resolveUnifiedDocumentLayoutMm({
    target: 'pdf',
    unified: settings.unifiedPrintControl,
    pageConfig,
  });
  const leftPx = uLayout.marginLeftMm * 6;
  const rightPx = uLayout.marginRightMm * 6;
  const contentW = pxW - leftPx - rightPx;

  // Pre-resolve independent static Report Payment QR (NO amount lock)
  let staticReportQrImg: HTMLImageElement | null = null;
  if (pageConfig.reportPaymentQrEnabled) {
    const resolved = await resolveStaticReportQrDataUrl({
      mode: pageConfig.reportPaymentQrMode || 'auto',
      imageDataUrl: pageConfig.reportPaymentQrImageDataUrl,
      upiId: pageConfig.reportPaymentQrUpiId,
      payeeName: pageConfig.reportPaymentQrPayeeName || settings.labName,
      highContrast: pageConfig.reportPaymentQrHighContrast !== false,
    });
    if (resolved.dataUrl) {
      staticReportQrImg = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = resolved.dataUrl;
      });
    }
  }

  const headerScale =
    pageConfig.headerFontScale === 'compact'
      ? 0.88
      : pageConfig.headerFontScale === 'large'
      ? 1.15
      : 1;
  const bodyPt = Number(
    pageConfig.fontSizePt ||
      (pageConfig.fontSize === 'compact'
        ? 9.5
        : pageConfig.fontSize === 'small'
        ? 10
        : pageConfig.fontSize === 'large'
        ? 11.5
        : 10.5)
  );
  const lineRatio = Number(
    pageConfig.lineSpacingRatio ||
      (pageConfig.lineSpacing === 'tight'
        ? 1.15
        : pageConfig.lineSpacing === 'relaxed'
        ? 1.5
        : 1.28)
  );
  const fontScale = bodyPt / 10.5;
  const lineScale = lineRatio / 1.28;
  const nameFontPx = Math.round(18 * fontScale);
  const resFontPx = Math.round(19 * fontScale);
  const unitFontPx = Math.round(17 * fontScale);
  const rowStepPx = Math.round(22 * fontScale * lineScale);
  const useShort = settings.useShortTestNames !== false;
  const largeBarcode = (pageConfig.reportBarcodeScale || 'large') === 'large';

  if (typeof document === 'undefined') {
    const safeName = (patient.fullName || 'Patient').replace(/[^a-zA-Z0-9\u0900-\u097F_-]+/g, '_');
    const summaryLines: string[] = [
      `PID: #${patient.patientId || '1'} | Patient: ${patient.fullName || '-'} | ${patient.age || '-'} ${patient.ageUnit || 'Yrs'} / ${patient.gender}`,
      `Date: ${patient.reportDate || patient.sampleCollectionDate || '-'} | Status: ${reportStatus}`,
    ];
    pages.forEach((pg) => {
      pg.profiles.forEach((blk) => {
        summaryLines.push(`[${blk.category}]`);
        blk.tests.forEach((t) => {
          const master = testMasters.find((m) => m.id === t.testId);
          const rng = resolveHistoricalReportRange(t, patient.gender, parsePatientAgeYears(patient.age, patient.ageUnit), master);
          summaryLines.push(`${t.testName}: ${t.result || '-'} ${t.unit && t.unit !== '-' ? t.unit : ''} (Ref: ${rng || '-'})`);
        });
      });
    });
    const pdfBytes = await generateSelectableVectorPdfTestSample({
      title: `${settings.labName || 'PATHOLOGY LAB'} - REPORT PID #${patient.patientId || '1'}`,
      lines: summaryLines,
    });
    const pdfCopy = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer;
    return {
      blob: new Blob([pdfCopy], { type: 'application/pdf' }),
      bytes: pdfBytes,
      filename: buildPatientDocumentFilename({
        patientName: patient.fullName,
        dateStr: patient.reportDate || patient.sampleCollectionDate,
        ext: 'pdf',
      }),
    };
  }

  await ensurePdfFontsLoaded();
  const pdfIsBw = settings.unifiedPrintControl
    ? isTargetBlackAndWhite(settings.unifiedPrintControl, 'pdf') ||
      isTargetBlackAndWhite(settings.unifiedPrintControl, 'report')
    : pageConfig.printColorMode !== 'color';
  const pal = getPrintPalette(pdfIsBw ? 'bw' : 'color');
  const reportLh = typeof document !== 'undefined' ? await loadDigitalLetterhead('report') : null;
  const [lhBgImg, lhLogoImg, lhHeaderImg, lhFooterImg, lhFooterPhotoImgs] = reportLh
    ? await Promise.all([
        loadCanvasImageSafe(reportLh.backgroundImageDataUrl),
        loadCanvasImageSafe(reportLh.logoDataUrl),
        loadCanvasImageSafe(reportLh.headerImageDataUrl),
        loadCanvasImageSafe(reportLh.footerImageDataUrl),
        Promise.all(
          (reportLh.footerPhotos || []).map(async (ph) => ({
            label: ph.label || '',
            img: await loadCanvasImageSafe(ph.dataUrl),
          }))
        ),
      ])
    : [null, null, null, null, []];

  const overflowInterpretations: Array<{
    category: string;
    title: string;
    method: string;
    text: string;
  }> = [];

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const isFirst = page.pageNumber === 1;
    const isLast = page.pageNumber === totalPages;
    const showPatientBlock = pageConfig.patientDetailsOn === 'every-page' || isFirst;

    const canvas = document.createElement('canvas');
    canvas.width = pxW;
    canvas.height = pxH;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pxW, pxH);

    // Draw Digital Letterhead full-page background image (when configured)
    if (
      reportLh &&
      reportLh.mode !== 'default' &&
      reportLh.mode !== 'preprinted' &&
      lhBgImg
    ) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, (reportLh.backgroundOpacityPct ?? 100) / 100));
      ctx.drawImage(lhBgImg, 0, 0, pxW, pxH);
      ctx.restore();
    }

    // Draw Digital Letterhead watermark (text or logo)
    if (reportLh?.watermark?.enabled) {
      ctx.save();
      ctx.translate(pxW / 2, pxH / 2);
      ctx.rotate(((reportLh.watermark.angleDeg ?? -35) * Math.PI) / 180);
      ctx.globalAlpha = Math.max(0.03, Math.min(0.35, (reportLh.watermark.opacityPct ?? 10) / 100));
      if (reportLh.watermark.type === 'logo' && lhLogoImg) {
        const wMm = Math.max(25, Math.min(140, reportLh.watermark.sizePct ?? 65)) * 1.4;
        const dw = wMm * 6;
        const ratio = lhLogoImg.naturalHeight / Math.max(1, lhLogoImg.naturalWidth);
        const dh = dw * ratio;
        ctx.drawImage(lhLogoImg, -dw / 2, -dh / 2, dw, dh);
      } else {
        const wmText = (reportLh.watermark.text || settings.labName || '').trim().toUpperCase();
        if (wmText) {
          const wmPx = Math.max(36, Math.round((reportLh.watermark.sizePct ?? 65) * 1.65));
          ctx.fillStyle = '#0F172A';
          ctx.font = `900 ${wmPx}px ${mainFont}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(wmText, 0, 0);
        }
      }
      ctx.restore();
    }

    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';

    let y = uLayout.marginTopMm * 6;
    const headerHeightPx = uLayout.headerHeightMm * 6;

    if (reportLh?.mode === 'preprinted') {
      y += headerHeightPx;
    } else if (reportLh?.mode === 'images' && lhHeaderImg) {
      const targetH = Math.max(0, Math.min(100, reportLh.headerImageHeightMm || uLayout.headerHeightMm)) * 6;
      const ratio = lhHeaderImg.naturalWidth / Math.max(1, lhHeaderImg.naturalHeight);
      const drawW = Math.min(contentW, targetH * ratio);
      const drawH = drawW / ratio;
      ctx.drawImage(lhHeaderImg, leftPx + (contentW - drawW) / 2, y, drawW, drawH);
      y += Math.max(headerHeightPx, drawH + 8);
      if (pageConfig.showHeaderDivider !== false) {
        ctx.strokeStyle = pal.accentBorder;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(leftPx, y);
        ctx.lineTo(leftPx + contentW, y);
        ctx.stroke();
      }
      y += 12;
    } else if (reportLh?.mode === 'manual' && reportLh.headerLines.some((l) => l.text.trim())) {
      const headerStart = y;
      let textX = leftPx;
      let textW = contentW;
      let logoBottom = y;
      if (lhLogoImg) {
        const logoH = Math.max(6, Math.min(40, reportLh.logoHeightMm || 16)) * 6;
        const logoW = Math.min(contentW * 0.35, (logoH * lhLogoImg.naturalWidth) / Math.max(1, lhLogoImg.naturalHeight));
        const lx =
          reportLh.logoPosition === 'center'
            ? leftPx + (contentW - logoW) / 2
            : reportLh.logoPosition === 'right'
            ? leftPx + contentW - logoW
            : leftPx;
        ctx.drawImage(lhLogoImg, lx, y, logoW, logoH);
        logoBottom = y + logoH + 6;
        if (reportLh.logoPosition === 'left') {
          textX = leftPx + logoW + 18;
          textW = contentW - logoW - 18;
        } else if (reportLh.logoPosition === 'right') {
          textW = contentW - logoW - 18;
        } else {
          y = logoBottom;
        }
      }
      reportLh.headerLines
        .filter((l) => l.text.trim())
        .forEach((ln) => {
          const pxSz = Math.max(10, Math.round((ln.fontSizePt || 10) * 2.35));
          ctx.fillStyle = pdfIsBw && reportLh.colorMode !== 'color' ? '#000000' : ln.color || '#0F172A';
          ctx.font = `${ln.italic ? 'italic ' : ''}${ln.bold ? '800' : '400'} ${pxSz}px ${ln.fontFamily || mainFont}`;
          ctx.textAlign = ln.align || 'left';
          const ax =
            ln.align === 'center'
              ? textX + textW / 2
              : ln.align === 'right'
              ? textX + textW
              : textX;
          ctx.fillText(ln.text, ax, y);
          y += Math.round(pxSz * 1.24);
        });
      ctx.textAlign = 'left';
      y = Math.max(y, logoBottom, headerStart + headerHeightPx);
      if (pageConfig.showHeaderDivider !== false) {
        ctx.strokeStyle = pal.accentBorder;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(leftPx, y);
        ctx.lineTo(leftPx + contentW, y);
        ctx.stroke();
      }
      y += 12;
    } else if (pageConfig.showLabHeader) {
      const headerStart = y;
      let textX = leftPx;
      if (lhLogoImg) {
        const logoH = Math.max(6, Math.min(40, reportLh?.logoHeightMm || 16)) * 6;
        const logoW = Math.min(contentW * 0.28, (logoH * lhLogoImg.naturalWidth) / Math.max(1, lhLogoImg.naturalHeight));
        const lx = reportLh?.logoPosition === 'right' ? leftPx + contentW - logoW : leftPx;
        ctx.drawImage(lhLogoImg, lx, y, logoW, logoH);
        if (reportLh?.logoPosition !== 'right') textX = leftPx + logoW + 18;
      }
      ctx.fillStyle = pal.headerTitle;
      ctx.font = `900 ${Math.round(38 * headerScale)}px ${mainFont}`;
      ctx.fillText(String(toEnglishText(settings.labName, settings.labName) || 'PATHOLOGY LABORATORY').toUpperCase(), textX, y);
      y += Math.round(46 * headerScale);

      if (settings.tagline) {
        ctx.fillStyle = pal.headerSub;
        ctx.font = `700 ${Math.round(20 * headerScale)}px ${mainFont}`;
        ctx.fillText(toEnglishText(settings.tagline, settings.tagline), textX, y);
        y += Math.round(26 * headerScale);
      }

      ctx.fillStyle = pal.headerSub;
      ctx.font = `500 ${Math.round(18 * headerScale)}px ${mainFont}`;
      ctx.fillText(`${toEnglishText(settings.address, settings.address || '')} • Contact: ${settings.phone || ''}`, textX, y);
      y += Math.round(24 * headerScale);

      ctx.font = `500 ${Math.round(17 * headerScale)}px ${monoFont}`;
      const regLine = `Reg: ${settings.regNumber || '-'}${
        settings.enableGst && settings.gstin?.trim() ? ` | GSTIN: ${settings.gstin.trim()}` : ''
      } | Email: ${settings.email || '-'}`;
      ctx.fillText(regLine, textX, y);
      y += Math.round(24 * headerScale);
      y = Math.max(y, headerStart + headerHeightPx);

      if (pageConfig.showHeaderDivider !== false) {
        ctx.strokeStyle = pal.accentBorder;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(leftPx, y);
        ctx.lineTo(leftPx + contentW, y);
        ctx.stroke();
      }
      y += 12;
    } else {
      y += Math.max(headerHeightPx, uLayout.marginTopMm * 6);
    }

    if (
      reportStatus === 'Cancelled' ||
      reportStatus === 'Revised' ||
      reportStatus === 'Recheck Required' ||
      isDuplicateCopy
    ) {
      let badge = '';
      if (reportStatus === 'Cancelled') badge = 'CANCELLED REPORT';
      else if (reportStatus === 'Revised') badge = 'REVISED REPORT';
      else if (reportStatus === 'Recheck Required') badge = 'RECHECK UNDER REVIEW';

      if (badge) {
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2;
        ctx.font = `900 18px ${mainFont}`;
        const bw = ctx.measureText(badge).width + 20;
        ctx.strokeRect(leftPx, y, bw, 28);
        ctx.fillStyle = '#000000';
        ctx.fillText(badge, leftPx + 10, y + 5);
      }
      if (isDuplicateCopy) {
        const dup = 'DUPLICATE COPY';
        ctx.font = `900 18px ${mainFont}`;
        const dw = ctx.measureText(dup).width + 20;
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(leftPx + contentW - dw, y, dw, 28);
        ctx.fillText(dup, leftPx + contentW - dw + 10, y + 5);
      }
      y += 36;
    }

    const rawName = pageConfig.testNameColWidthPct || 36;
    const rawRes = pageConfig.resultColWidthPct || 16;
    const rawUnit = pageConfig.unitColWidthPct || 13;
    const rawRange = pageConfig.rangeColWidthPct || 35;
    const isPrevDefault =
      (rawName === 42 && rawRes === 16 && rawUnit === 15 && rawRange === 27) ||
      (rawName === 27 && rawRes === 29 && rawUnit === 11 && rawRange === 33) ||
      (rawName === 25 && rawRes === 25 && rawUnit === 12 && rawRange === 38);
    const wName = (isPrevDefault ? 36 : rawName) / 100;
    const wRes = (isPrevDefault ? 16 : rawRes) / 100;
    const wUnit = (isPrevDefault ? 13 : rawUnit) / 100;
    const wTot = wName + wRes + wUnit + (isPrevDefault ? 35 : rawRange) / 100;

    const colNameW = Math.round((wName / wTot) * contentW);
    const colResW = Math.round((wRes / wTot) * contentW);
    const colUnitW = Math.round((wUnit / wTot) * contentW);

    const xName = leftPx;
    const xRes = leftPx + colNameW + 10;
    const xUnit = leftPx + colNameW + colResW + 10;
    const xRange = leftPx + colNameW + colResW + colUnitW + 8;

    const barcodeCfg = getStoredBarcodeConfig();
    const shouldRenderBarcode =
      pageConfig.showQRCode !== false &&
      barcodeCfg.enabled !== false &&
      (barcodeCfg.pagesMode === 'every-page' || isFirst);
    const bc = resolveBarcodeValue(
      patient,
      report.billing?.billNumber,
      pageConfig.barcodeValueSource || 'pid',
      { labName: settings.labName, customBarcode: report.customBarcode }
    );
    const isBelowDoctorBc = barcodeCfg.reportPlacement === 'below-doctor';

    if (showPatientBlock) {
      const colLeft = leftPx;
      // Align Patient ID / Date / Age-Sex right above Unit + Biological Reference Range
      const colRight = Math.min(xUnit, leftPx + contentW - 260);
      const maxLeftW = Math.max(220, colRight - colLeft - 24);
      const pName = capitalizeProperly(patient.fullName || '-');
      const pDoc = capitalizeProperly(
        toEnglishText(patient.referringDoctor || 'Self', 'Self') || 'Self'
      );
      const ageSex = `${patient.age || '-'} ${
        patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit
      } / ${patient.gender}`;
      const pDate = formatDisplayDate(
        patient.reportDate || patient.sampleCollectionDate || '-',
        settings.dateFormat || 'DD-MM-YYYY'
      );
      let yRow = y;

      // Row 1: Patient Name (left) & Date (right)
      ctx.fillStyle = '#000000';
      ctx.font = `400 19px ${mainFont}`;
      ctx.fillText('Patient Name: ', colLeft, yRow);
      const lblW = ctx.measureText('Patient Name: ').width;
      ctx.font = `700 20px ${mainFont}`;
      const nameLines = wrapCanvasText(ctx, pName, Math.max(120, maxLeftW - lblW));
      ctx.fillText(nameLines[0] || pName, colLeft + lblW, yRow);

      ctx.font = `400 19px ${mainFont}`;
      ctx.fillText('Date: ', colRight, yRow);
      const dateW = ctx.measureText('Date: ').width;
      ctx.font = `700 19px ${mainFont}`;
      ctx.fillText(pDate, colRight + dateW, yRow);
      yRow += 28;

      // Row 2: Ref. Doctor (left) & Age / Sex (right)
      ctx.font = `400 19px ${mainFont}`;
      ctx.fillText('Ref. Doctor: ', colLeft, yRow);
      const docLblW = ctx.measureText('Ref. Doctor: ').width;
      ctx.font = `700 19px ${mainFont}`;
      const docLines = wrapCanvasText(ctx, pDoc, Math.max(120, maxLeftW - docLblW));
      ctx.fillText(docLines[0] || pDoc, colLeft + docLblW, yRow);

      ctx.font = `400 19px ${mainFont}`;
      ctx.fillText('Age / Sex: ', colRight, yRow);
      const sexW = ctx.measureText('Age / Sex: ').width;
      ctx.font = `700 19px ${mainFont}`;
      ctx.fillText(ageSex, colRight + sexW, yRow);
      yRow += 28;

      // Row 3: Patient ID & UHID (single line)
      ctx.font = `400 19px ${mainFont}`;
      ctx.fillText('Patient ID: ', colLeft, yRow);
      const pidW = ctx.measureText('Patient ID: ').width;
      ctx.font = `700 20px ${monoFont}`;
      const pidTxt = `#${patient.patientId || '1'}`;
      ctx.fillText(pidTxt, colLeft + pidW, yRow);
      const repUhidDisplay = formatNumericUhid(patient.uhid);
      if (repUhidDisplay) {
        const pidValW = ctx.measureText(pidTxt).width;
        let ux = colLeft + pidW + pidValW;
        ctx.font = `600 19px ${mainFont}`;
        ctx.fillStyle = '#000000';
        const sepTxt = '  |  ';
        ctx.fillText(sepTxt, ux, yRow);
        ux += ctx.measureText(sepTxt).width;
        ctx.fillStyle = '#000000';
        const uLbl = 'UHID: ';
        ctx.fillText(uLbl, ux, yRow);
        ux += ctx.measureText(uLbl).width;
        ctx.font = `700 20px ${monoFont}`;
        ctx.fillText(repUhidDisplay, ux, yRow);
      }
      yRow += 30;

      if (shouldRenderBarcode && isBelowDoctorBc) {
        drawRealCode128Canvas(ctx, {
          value: bc.value,
          label: pageConfig.showBarcodeLabel === false || !barcodeCfg.showTextLabel ? undefined : bc.labelPrefix,
          x: colLeft,
          y: yRow,
          barLengthPx: Math.round((largeBarcode ? 240 : 180) * Math.min(1.4, barcodeCfg.scale || 1)),
          barHeightPx: Math.round((largeBarcode ? 38 : 30) * Math.min(1.3, (barcodeCfg.barHeightMm || 9) / 9)),
          orientation: barcodeCfg.orientation,
          color: barcodeCfg.barColor || '#000000',
          shapeStyle: barcodeCfg.shapeStyle,
          quietZoneModules: barcodeCfg.quietZoneModules,
          fontPx: 14,
        });
        yRow += barcodeCfg.orientation === 'vertical'
          ? Math.round((largeBarcode ? 250 : 190) * Math.min(1.2, barcodeCfg.scale || 1))
          : largeBarcode ? 88 : 74;
      }

      y = yRow + 16;
    }

    // Draw positioned vertical/horizontal Code 128B barcode (runs on every page when pagesMode === 'every-page')
    if (shouldRenderBarcode && !isBelowDoctorBc) {
      const coords = resolveBarcodeCoordsMm({
        pageWidthMm,
        pageHeightMm,
        config: barcodeCfg,
        headerHeightMm: uLayout.headerHeightMm,
      });
      const isRightMarginVertical =
        (barcodeCfg.reportPlacement || 'right-margin-vertical') === 'right-margin-vertical';
      const bcTopPx = Math.round(coords.yMm * 6);
      const rawBarLenPx = Math.round((coords.orientation === 'vertical' ? coords.heightMm : coords.widthMm) * 6);
      const bcBarLenPx = rawBarLenPx;
      drawRealCode128Canvas(ctx, {
        value: bc.value,
        label: pageConfig.showBarcodeLabel === false || !barcodeCfg.showTextLabel ? undefined : bc.labelPrefix,
        x: Math.round(coords.xMm * 6),
        y: bcTopPx,
        barLengthPx: bcBarLenPx,
        barHeightPx: Math.round(Math.max(6, (barcodeCfg.barHeightMm || 9) * (barcodeCfg.scale || 1)) * 6),
        orientation: coords.orientation,
        color: barcodeCfg.barColor || '#000000',
        shapeStyle: barcodeCfg.shapeStyle,
        quietZoneModules: barcodeCfg.quietZoneModules,
        fontPx: Math.max(11, Math.round(13 * (barcodeCfg.scale || 1))),
      });
    }

    const cats = page.profiles.map((p) => String(p.category || '').toLowerCase());
    const reportBanner =
      cats.length > 0 &&
      cats.every(
        (c) =>
          c.includes('cbc') ||
          c.includes('haematology') ||
          c.includes('hematology') ||
          c.includes('blood count')
      )
        ? 'HAEMATOLOGY REPORT'
        : 'CLINICAL PATHOLOGY REPORT';

    const footerLimitY = pxH - (Math.max(0, uLayout.footerHeightMm) * 6 + Math.max(24, uLayout.marginBottomMm * 6 + 32));

    ctx.strokeStyle = pal.accentBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(leftPx, y);
    ctx.lineTo(leftPx + contentW, y);
    ctx.stroke();
    y += 6;

    ctx.fillStyle = pal.headerTitle;
    ctx.font = `700 18px ${mainFont}`;
    ctx.fillText('Test Description', xName + 2, y);
    ctx.fillText('Result', xRes, y);
    ctx.fillText('Unit', xUnit, y);
    ctx.fillText('Reference Range', xRange, y);
    y += 24;

    ctx.strokeStyle = pal.accentBorder;
    ctx.beginPath();
    ctx.moveTo(leftPx, y);
    ctx.lineTo(leftPx + contentW, y);
    ctx.stroke();
    y += 8;

    if (pal.mode === 'color') {
      ctx.fillStyle = pal.bannerBg;
      ctx.fillRect(leftPx, y - 2, contentW, 28);
    }
    ctx.fillStyle = pal.bannerText;
    ctx.font = `800 18px ${mainFont}`;
    ctx.textAlign = 'center';
    const centerX = leftPx + contentW / 2;
    ctx.fillText(reportBanner, centerX, y + 3);
    ctx.textAlign = 'left';
    y += 30;

    for (const block of page.profiles) {
      if (y > footerLimitY - 45) break;
      const catTitle = String(block.category || '')
        .replace(/\s*\(CBC\)\s*/i, '')
        .trim()
        .toUpperCase();
      y += 4;
      if (pal.mode === 'color') {
        ctx.fillStyle = pal.categoryBg;
        ctx.fillRect(leftPx, y - 2, contentW, 23);
      }
      ctx.fillStyle = pal.categoryText;
      ctx.font = `800 16px ${mainFont}`;
      ctx.fillText(catTitle, xName + 4, y + 2);
      y += 24;

      let lastSubHead: string | null = null;
      for (let itemIdx = 0; itemIdx < block.tests.length; itemIdx++) {
        const item = block.tests[itemIdx];
        if (y > footerLimitY) break;
        const flag = getPrintFlagSymbol(item, testMasters);
        const isAbn = flag !== null;
        const master = testMasters.find((m) => m.id === item.testId);
        const patientAgeYears = parsePatientAgeYears(patient.age, patient.ageUnit);
        const rangeStr = resolveHistoricalReportRange(item, patient.gender, patientAgeYears, master);
        const isPairedUslPdf = /^diab-usl-/i.test(item.testId || '');
        const nextItem = block.tests[itemIdx + 1];
        const isFollowedByUslPdf = Boolean(nextItem && /^diab-usl-/i.test(nextItem.testId || ''));
        const subHead =
          pageConfig.subGroupHematology === false
            ? null
            : getHematologySubSectionHeading(item.testId, item.testName, block.category);

        if (subHead && subHead !== lastSubHead) {
          lastSubHead = subHead;
          y += 6;
          ctx.fillStyle = pal.subHeadingText;
          ctx.font = `800 15px ${mainFont}`;
          drawTrackedText(ctx, subHead, xName + 4, y, trackingPx);
          y += 21;
        }

        const isAdded = Boolean(item.addedInsideProfile && pageConfig.markAddedProfileTests !== false);
        const nameX = isPairedUslPdf ? xName + 18 : xName + 4;
        const nameAvailW = isPairedUslPdf ? colNameW - 28 : colNameW - 14;
        ctx.fillStyle = isAdded ? '#000000' : isPairedUslPdf ? '#334155' : '#1E293B';
        ctx.font = isAdded
          ? `700 ${nameFontPx}px ${mainFont}`
          : isPairedUslPdf
            ? `500 ${nameFontPx}px ${mainFont}`
            : `400 ${nameFontPx}px ${mainFont}`;
        const rawDispTest = `${capitalizeProperly(getDisplayTestName(item.testId, item.testName, useShort) || '-')}${
          isAdded ? ' *' : ''
        }${item.isOutsourced ? ' (Outsourced)' : ''}`;
        const dispTest = isPairedUslPdf ? `↳ ${rawDispTest}` : rawDispTest;
        const nameLines = wrapCanvasText(ctx, dispTest, nameAvailW);
        nameLines.forEach((line, idx) => {
          drawTrackedText(ctx, line, nameX, y + idx * rowStepPx, trackingPx);
        });

        ctx.fillStyle = flag === 'H' ? pal.highResult : flag === 'L' ? pal.lowResult : pal.normalResult;
        ctx.font = isAbn ? `800 ${resFontPx}px ${mainFont}` : `600 ${nameFontPx}px ${mainFont}`;
        const formattedRes = item.result
          ? formatResultMatchingRange(item.result, rangeStr)
          : '-';
        const resDisplay = `${formattedRes}${flag ? `  ${flag}` : ''}`;
        drawTrackedText(ctx, resDisplay, xRes, y, trackingPx);

        ctx.fillStyle = '#000000';
        ctx.font = `600 ${unitFontPx}px ${mainFont}`;
        const rawUnitDisplay =
          item.unit && item.unit !== '-' ? item.unit : item.testId.startsWith('cbc-pbs') ? '' : '-';
        const unitDisplay =
          isPairedUslPdf && (!rawUnitDisplay || rawUnitDisplay === '-') ? 'Qualitative' : rawUnitDisplay;
        ctx.fillText(unitDisplay, xUnit, y);

        ctx.fillStyle = '#000000';
        ctx.font = `600 ${unitFontPx}px ${mainFont}`;
        const baseRangeText =
          item.normalRangeBlank || master?.normalRangeBlank ? '' : rangeStr || '-';
        const finalRangeText =
          isPairedUslPdf &&
          (!baseRangeText ||
            baseRangeText === '-' ||
            baseRangeText === 'Original Range Snapshot Unavailable')
            ? 'Absent'
            : baseRangeText;
        const rangeLines = finalRangeText
          ? wrapCanvasText(ctx, finalRangeText, contentW - (xRange - leftPx) - 6)
          : [];
        const rangeLineStepPx = Math.round(20 * fontScale * lineScale);
        const visibleRangeLines = rangeLines.slice(0, 4);
        visibleRangeLines.forEach((line, idx) => {
          ctx.fillText(line, xRange, y + idx * rangeLineStepPx);
        });

        const effectiveRowStep = page.isTightened ? Math.max(12, Math.round(rowStepPx * 0.88)) : rowStepPx;
        const effectiveRowPad = page.isTightened
          ? 1
          : isFollowedByUslPdf
            ? 2
            : Math.max(3, Math.round(4 * lineScale));
        let rowH =
          Math.max(
            nameLines.length * effectiveRowStep,
            visibleRangeLines.length * (page.isTightened ? Math.max(12, Math.round(rangeLineStepPx * 0.88)) : rangeLineStepPx)
          ) + effectiveRowPad;

        if (
          pageConfig.showTestNotes &&
          item.customNote?.trim() &&
          !item.customNote.includes('ऑटो-कॅल्क्युलेटेड')
        ) {
          ctx.fillStyle = '#111827';
          ctx.font = `500 ${Math.round(14 * fontScale)}px ${mainFont}`;
          const noteLines = wrapCanvasText(
            ctx,
            `Note: ${capitalizeProperly(item.customNote.trim())}`,
            colNameW - 14
          );
          noteLines.slice(0, 2).forEach((line, idx) => {
            ctx.fillText(line, nameX, y + rowH + idx * 17);
          });
          rowH += Math.min(2, noteLines.length) * 17 + 3;
        }
        y += rowH;

        if (isPairedUslPdf && nextItem) {
          ctx.save();
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(leftPx, y + 1);
          ctx.lineTo(leftPx + contentW, y + 1);
          ctx.stroke();
          ctx.restore();
          y += page.isTightened ? 4 : 7;
        }
      }

      // Per-profile clinical interpretation on last page showing this profile
      const isLastPageForCat = !pages.some(
        (pg) =>
          pg.pageNumber > page.pageNumber &&
          pg.profiles.some((p) => p.category === block.category)
      );
      if (isLastPageForCat) {
        const allCatTests = pages.flatMap((pg) =>
          pg.profiles
            .filter((p) => p.category === block.category)
            .flatMap((p) => p.tests)
        );
        const interp = resolveProfileInterpretation(
          block.category,
          settings,
          report.profileInterpretationOverrides,
          allCatTests
        );
        const combineThisPage = isPageInterpretationsCombined(
          page.pageNumber,
          report.profileInterpretationOverrides
        );
        if (interp.enabled && interp.text.trim()) {
          if (combineThisPage) {
            // Defer to one compact combined block at bottom of this page
            if (interp.method) {
              ctx.fillStyle = '#94A3B8';
              ctx.font = `italic 400 ${Math.round(9.8 * fontScale)}px ${mainFont}`;
              ctx.fillText(`Method: ${interp.method}`, leftPx + 6, y + 1);
              y += Math.round(12 * fontScale);
            }
          } else {
            const qrPulledIntoInterpPdf =
              Boolean(pageConfig.reportPaymentQrEnabled) &&
              Boolean(staticReportQrImg) &&
              (pageConfig.reportPaymentQrPages === 'every-page' || isLast) &&
              pageConfig.reportPaymentQrAnchor !== 'below-tests' &&
              (pageConfig.reportPaymentQrOffsetYmm || 0) < -4;
            const qrSidePdf = pageConfig.reportPaymentQrPosition || 'left';
            const qrReservePdfPx = qrPulledIntoInterpPdf
              ? (Math.min(Math.max(pageConfig.reportPaymentQrSizeMm || 22, 16), 40) + 16) * 6
              : 0;
            const interpX =
              qrPulledIntoInterpPdf && qrSidePdf === 'left' ? leftPx + qrReservePdfPx : leftPx;
            const interpMaxW = Math.max(
              180,
              contentW - 4 - (qrPulledIntoInterpPdf && qrSidePdf !== 'center' ? qrReservePdfPx : 0)
            );
            ctx.font = `400 ${Math.round(12.2 * fontScale)}px ${mainFont}`;
            const interpLines = wrapCanvasText(ctx, interp.text.trim(), interpMaxW);
            const interpLineH = Math.round((page.isTightened ? 13.5 : 16) * fontScale);
            const methodLineH = interp.method ? Math.round((page.isTightened ? 10 : 12) * fontScale) : 0;
            const blockTopGap = page.isTightened ? 3 : 6;
            const boxH = blockTopGap + (page.isTightened ? 14 : 18) + methodLineH + interpLines.length * interpLineH + (page.isTightened ? 3 : 6);
            if (y + boxH <= footerLimitY) {
              const startY = y + blockTopGap;
              ctx.fillStyle = '#0F172A';
              ctx.font = `700 ${Math.round(12 * fontScale)}px ${mainFont}`;
              ctx.fillText(interp.title, interpX, startY);
              let bodyStartY = startY + 16;
              if (interp.method) {
                ctx.fillStyle = '#94A3B8';
                ctx.font = `italic 400 ${Math.round(9.8 * fontScale)}px ${mainFont}`;
                ctx.fillText(`Method: ${interp.method}`, interpX, startY + 14);
                bodyStartY = startY + 16 + methodLineH;
              }
              ctx.fillStyle = '#1F2937';
              ctx.font = `400 ${Math.round(12.2 * fontScale)}px ${mainFont}`;
              interpLines.forEach((line, li) => {
                ctx.fillText(line, interpX, bodyStartY + li * interpLineH);
              });
              y += boxH + 4;
            } else {
              // Never skip an interpretation on a full page: push it to a clean continuation page!
              overflowInterpretations.push({
                category: block.category,
                title: interp.title,
                method: interp.method,
                text: interp.text.trim(),
              });
            }
          }
        }
      }

      y += 6;
    }

    // Combined bottom interpretation box for this page when toggled ON
    if (isPageInterpretationsCombined(page.pageNumber, report.profileInterpretationOverrides)) {
      const seenKeys = new Set<string>();
      const combinedItems = page.profiles
        .filter(
          (block) =>
            !pages.some(
              (pg) =>
                pg.pageNumber > page.pageNumber &&
                pg.profiles.some((p) => p.category === block.category)
            )
        )
        .map((block) => {
          const allCatTests = pages.flatMap((pg) =>
            pg.profiles
              .filter((p) => p.category === block.category)
              .flatMap((p) => p.tests)
          );
          return {
            category: block.category,
            interp: resolveProfileInterpretation(
              block.category,
              settings,
              report.profileInterpretationOverrides,
              allCatTests
            ),
          };
        })
        .filter(({ interp }) => {
          if (!interp.enabled || !interp.text.trim() || seenKeys.has(interp.key)) return false;
          seenKeys.add(interp.key);
          return true;
        });

      if (combinedItems.length > 0) {
        const interpLineH = Math.round(15 * fontScale);
        const headerH = 20;
        let totalH = headerH + 8;
        const laidOut = combinedItems.map(({ category, interp }) => {
          ctx.font = `400 ${Math.round(12 * fontScale)}px ${mainFont}`;
          const lines = wrapCanvasText(ctx, interp.text.trim(), contentW - 4);
          const itemH = 16 + lines.length * interpLineH + 8;
          totalH += itemH;
          return { category, interp, lines, itemH };
        });

        if (y + totalH <= footerLimitY) {
          y += 6;
          ctx.fillStyle = '#0F172A';
          ctx.font = `700 ${Math.round(11.8 * fontScale)}px ${mainFont}`;
          ctx.fillText('Interpretation & Method', leftPx, y);
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(leftPx, y + 16);
          ctx.lineTo(leftPx + contentW, y + 16);
          ctx.stroke();
          let curY = y + headerH + 2;
          laidOut.forEach(({ interp, lines, itemH }) => {
            ctx.fillStyle = '#0F172A';
            ctx.font = `700 ${Math.round(11.2 * fontScale)}px ${mainFont}`;
            const shortTitle = interp.title.replace(/^(Clinical\s+)?Interpretation\s*/i, '');
            const methodTxt = interp.method ? `  •  Method: ${interp.method}` : '';
            ctx.fillText(shortTitle, leftPx, curY);
            if (methodTxt) {
              const titleW = ctx.measureText(shortTitle).width;
              ctx.fillStyle = '#94A3B8';
              ctx.font = `italic 400 ${Math.round(9.4 * fontScale)}px ${mainFont}`;
              ctx.fillText(methodTxt, leftPx + titleW, curY);
            }
            curY += 15;
            ctx.fillStyle = '#1F2937';
            ctx.font = `400 ${Math.round(12 * fontScale)}px ${mainFont}`;
            lines.forEach((line, li) => {
              ctx.fillText(line, leftPx, curY + li * interpLineH);
            });
            curY += itemH - 15;
          });
          y += totalH + 4;
        } else {
          combinedItems.forEach(({ category, interp }) => {
            overflowInterpretations.push({
              category,
              title: interp.title,
              method: interp.method,
              text: interp.text.trim(),
            });
          });
        }
      }
    }

    if (
      isLast &&
      (patient.clinicalHistory?.trim() || report.overallInterpretation?.trim()) &&
      y < footerLimitY
    ) {
      y += 6;
      const boxStart = y;
      let innerY = y + 10;
      const innerW = contentW - 24;
      ctx.fillStyle = '#000000';
      if (patient.clinicalHistory?.trim()) {
        ctx.font = `700 17px ${mainFont}`;
        ctx.fillText('Clinical Notes / Patient History:', leftPx + 12, innerY);
        innerY += 22;
        ctx.font = `400 17px ${mainFont}`;
        wrapCanvasText(ctx, capitalizeProperly(patient.clinicalHistory.trim()), innerW)
          .slice(0, 4)
          .forEach((line) => {
            ctx.fillText(line, leftPx + 12, innerY);
            innerY += 22;
          });
      }
      if (report.overallInterpretation?.trim()) {
        ctx.font = `700 17px ${mainFont}`;
        ctx.fillText('Interpretation / Remarks:', leftPx + 12, innerY);
        innerY += 22;
        ctx.font = `600 17px ${mainFont}`;
        wrapCanvasText(ctx, capitalizeProperly(report.overallInterpretation.trim()), innerW)
          .slice(0, 4)
          .forEach((line) => {
            ctx.fillText(line, leftPx + 12, innerY);
            innerY += 22;
          });
      }
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(leftPx, boxStart, contentW, innerY - boxStart + 8);
    }

    const footerHeightPx = Math.max(0, uLayout.footerHeightMm) * 6;
    const marginBottomPx = uLayout.marginBottomMm * 6;

    const showReportQrOnThisPage = Boolean(
      staticReportQrImg &&
        pageConfig.reportPaymentQrEnabled &&
        (pageConfig.reportPaymentQrPages === 'every-page' || isLast)
    );

    const activeSigs = storedSignatories.filter(
      (s) =>
        selectedSignatoryIds.includes(s.id) &&
        (s.role !== 'Pathologist' || pageConfig.showPathologist) &&
        (s.role !== 'Lab Technician' || pageConfig.showTechnician)
    );
    const leftSig =
      activeSigs[0] ||
      (pageConfig.showTechnician
        ? { name: toEnglishText(technicianName, technicianName), designation: 'Lab Technologist', qualification: '' }
        : null);
    const rightSig =
      activeSigs[1] ||
      (pageConfig.showPathologist
        ? { name: toEnglishText(pathologistName, pathologistName), designation: pathologistDegree, qualification: '' }
        : null);
    const hasAnySig = Boolean(leftSig || rightSig);

    const pageNumPos = pageConfig.pageNumberPosition || 'bottom-center';
    const hasBottomPageNum = pageConfig.showPageNumbers !== false && pageNumPos === 'bottom-center';
    const pageNumBlockH = hasBottomPageNum ? 28 : 0;

    // Pre-calculate QR card dimensions so Footer Line -> Page X of Y -> QR Card matches Screen order exactly
    const rawQrTitle = (pageConfig.reportPaymentQrTitle ?? 'Scan & Pay').trim();
    const qrTitleText = /^[\x00-\x7F\s•|&\-+.,/()]+$/.test(rawQrTitle) ? rawQrTitle.toUpperCase() : rawQrTitle;
    const showTitle = Boolean(qrTitleText);
    const payeeText = (pageConfig.reportPaymentQrPayeeName || '').trim() || settings.labName;
    const showPayee = pageConfig.reportPaymentQrShowPayeeName !== false && Boolean(payeeText);
    const upiText = (pageConfig.reportPaymentQrUpiId || '').trim();
    const showUpi = pageConfig.reportPaymentQrShowUpiText !== false && Boolean(upiText);
    const subText = (pageConfig.reportPaymentQrSubtext || '').trim();

    const titleFs = 15.5;
    const payeeFs = 12;
    const upiFs = 11;
    const subFs = 10.5;
    const padX = 11;
    const padY = 8;

    const extraTextPx =
      padY * 2 +
      (showTitle ? 19 : 0) +
      (showPayee ? 15 : 0) +
      (showUpi ? 14 : 0) +
      (subText ? 13 : 0) +
      8;
    const minQrPx = 16 * 6; // Locked 16mm minimum scannable floor
    const reqQrPx = Math.min(Math.max(pageConfig.reportPaymentQrSizeMm || 22, 16), 40) * 6;
    const autoShrink = pageConfig.reportPaymentQrAutoShrink !== false;
    const disclaimerReservePx = pageConfig.showDisclaimer ? 28 : 0;
    const sigClearancePx = Math.max(76, Math.round(footerHeightPx * 0.78));
    const sigBlockReservePx = hasAnySig ? sigClearancePx + 44 : 0;
    const maxAvailForQr = Math.max(0, pxH - marginBottomPx - disclaimerReservePx - (y + 28) - pageNumBlockH - 18);
    const rawDrawQrPx = showReportQrOnThisPage
      ? autoShrink
        ? Math.min(reqQrPx, maxAvailForQr - extraTextPx)
        : reqQrPx
      : 0;
    const willDrawQr = showReportQrOnThisPage && Boolean(staticReportQrImg) && (!autoShrink || rawDrawQrPx >= minQrPx);
    const finalQrPx = willDrawQr ? Math.max(minQrPx, Math.round(rawDrawQrPx)) : 0;
    const qrCardH = willDrawQr ? Math.ceil(finalQrPx + extraTextPx) : 0;

    // Keep Footer Line, Page X of Y, and Signatures at their original position below tests
    // (unless user explicitly picks Footer: Page Bottom in Page Setup).
    const qrAboveFooterMode = willDrawQr && pageConfig.reportPaymentQrAnchor !== 'below-tests';
    const qrAboveFooterReservePx = qrAboveFooterMode ? qrCardH + 22 : 0;
    const totalBelowFooterLine =
      pageNumBlockH +
      (willDrawQr && pageConfig.reportPaymentQrAnchor === 'below-tests'
        ? Math.max(qrCardH + 16, sigBlockReservePx)
        : sigBlockReservePx) +
      disclaimerReservePx +
      8;
    const preprintedFooterPadPx =
      (!reportLh || reportLh.mode === 'default' || reportLh.mode === 'preprinted') && uLayout.footerHeightMm > 0
        ? Math.round(uLayout.footerHeightMm * 6)
        : 0;
    const naturalFooterLineY = y + 26 + qrAboveFooterReservePx;
    const maxFooterLineY = pxH - marginBottomPx - preprintedFooterPadPx - totalBelowFooterLine;
    const anchorFooterBottom = pageConfig.footerAnchorPosition !== 'below-tests';
    const baseFooterLineY = anchorFooterBottom
      ? Math.max(y + 10 + qrAboveFooterReservePx, maxFooterLineY)
      : Math.max(y + 10 + qrAboveFooterReservePx, Math.min(naturalFooterLineY, maxFooterLineY));
    const footerOffsetYPx = Math.max(0, Number(pageConfig.footerOffsetYmm) || 0) * 6;
    const footerLineY = Math.max(
      y + 6 + (qrAboveFooterMode ? qrCardH + 14 : 0),
      Math.min(pxH - marginBottomPx - preprintedFooterPadPx - 12, baseFooterLineY + footerOffsetYPx)
    );

    if (pageConfig.showFooterDivider !== false) {
      ctx.strokeStyle = pal.accentBorder;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(leftPx, footerLineY);
      ctx.lineTo(leftPx + contentW, footerLineY);
      ctx.stroke();
    }

    if (pageConfig.showPageNumbers !== false) {
      const pageTxt = formatReportPageNumber(page.pageNumber, totalPages, pageConfig.pageNumberFormat || 'Page X of Y');
      ctx.fillStyle = '#000000';
      ctx.font = `700 16px ${monoFont}`;
      if (pageNumPos === 'top-right') {
        ctx.textAlign = 'right';
        ctx.fillText(pageTxt, leftPx + contentW, Math.max(16, uLayout.marginTopMm * 3));
      } else if (pageNumPos === 'bottom-right') {
        ctx.textAlign = 'right';
        ctx.fillText(pageTxt, leftPx + contentW, footerLineY + 10);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(pageTxt, leftPx + contentW / 2, footerLineY + 10);
      }
      ctx.textAlign = 'left';
    }

    // Compute digital/pre-printed letterhead footer clearance BEFORE placing QR so QR never overlaps it
    const validFooterPhotos = lhFooterPhotoImgs.filter((x) => Boolean(x.img));
    const hasLhFooterBanner =
      reportLh?.mode === 'images' &&
      Boolean(lhFooterImg);
    const isPreprintedPaper =
      reportLh?.mode === 'preprinted' || !pageConfig.showLabHeader;
    const lhFooterReservePx = hasLhFooterBanner
      ? Math.max(0, Math.min(90, reportLh!.footerImageHeightMm || uLayout.footerHeightMm)) * 6 + 18
      : isPreprintedPaper
      ? Math.max(0, uLayout.footerHeightMm || 0) * 6 + 12
      : validFooterPhotos.length > 0
      ? Math.max(6, Math.min(28, reportLh!.footerPhotoHeightMm || 12)) * 6 + 16
      : 0;

    // Draw Digital Letterhead footer banner & machine photos BEFORE Payment QR
    // so a footer banner image can NEVER paint over the scannable QR code.
    if (reportLh && reportLh.mode !== 'default' && reportLh.mode !== 'preprinted') {
      const discReserve = pageConfig.showDisclaimer ? 48 : 8;
      let bottomCursorY = pxH - uLayout.marginBottomMm * 6 - discReserve;
      if (reportLh.mode === 'images' && lhFooterImg) {
        const fh = Math.max(0, Math.min(90, reportLh.footerImageHeightMm || uLayout.footerHeightMm)) * 6;
        const ratio = lhFooterImg.naturalWidth / Math.max(1, lhFooterImg.naturalHeight);
        const drawW = Math.min(contentW, fh * ratio);
        const drawH = drawW / ratio;
        ctx.drawImage(lhFooterImg, leftPx + (contentW - drawW) / 2, bottomCursorY - drawH, drawW, drawH);
        bottomCursorY -= drawH + 8;
      }
      if (validFooterPhotos.length > 0) {
        const phH = Math.max(6, Math.min(28, reportLh.footerPhotoHeightMm || 12)) * 6;
        const gap = 16;
        const widths = validFooterPhotos.map((x) =>
          Math.min(180, (phH * (x.img!.naturalWidth || 1)) / Math.max(1, x.img!.naturalHeight || 1))
        );
        const totalW = widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1);
        let px = leftPx + (contentW - totalW) / 2;
        const py = bottomCursorY - phH;
        validFooterPhotos.forEach((x, idx) => {
          ctx.drawImage(x.img!, px, py, widths[idx], phH);
          px += widths[idx] + gap;
        });
      }
    }

    // Draw independent static Report Payment QR (moves ONLY the QR — never shifts Page X of Y!)
    if (willDrawQr && staticReportQrImg) {
      let maxTextW = finalQrPx;
      if (showTitle) {
        ctx.font = `900 ${titleFs}px ${mainFont}`;
        maxTextW = Math.max(maxTextW, ctx.measureText(qrTitleText).width);
      }
      if (showPayee) {
        ctx.font = `700 ${payeeFs}px ${mainFont}`;
        maxTextW = Math.max(maxTextW, ctx.measureText(payeeText).width);
      }
      if (showUpi) {
        ctx.font = `600 ${upiFs}px ${monoFont}`;
        maxTextW = Math.max(maxTextW, ctx.measureText(upiText).width);
      }
      if (subText) {
        ctx.font = `500 ${subFs}px ${mainFont}`;
        maxTextW = Math.max(maxTextW, ctx.measureText(subText).width);
      }
      const cardW = Math.ceil(maxTextW + padX * 2);
      const pos = pageConfig.reportPaymentQrPosition || 'left';
      const baseCardX =
        pos === 'center'
          ? leftPx + (contentW - cardW) / 2
          : pos === 'right'
          ? leftPx + contentW - cardW
          : leftPx;
      const cardX = baseCardX + (pageConfig.reportPaymentQrOffsetXmm || 0) * 6;
      const qrBottomAnchorY = Math.max(y + 8, footerLineY - qrCardH - 10);
      const qrBelowTestsY = footerLineY + 10 + pageNumBlockH;
      const baseCardY =
        pageConfig.reportPaymentQrAnchor === 'below-tests'
          ? qrBelowTestsY
          : qrBottomAnchorY;
      const cardY = baseCardY + (pageConfig.reportPaymentQrOffsetYmm || 0) * 6;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cardX, cardY, cardW, qrCardH);
      if (pageConfig.reportPaymentQrShowBorder !== false) {
        ctx.strokeStyle = pal.qrBorder;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(cardX, cardY, cardW, qrCardH);
      }
      let cy = cardY + padY;
      ctx.textAlign = 'center';
      if (showTitle) {
        ctx.fillStyle = pal.qrTitle;
        ctx.font = `900 ${titleFs}px ${mainFont}`;
        ctx.fillText(qrTitleText, cardX + cardW / 2, cy);
        cy += 19;
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(staticReportQrImg, cardX + (cardW - finalQrPx) / 2, cy, finalQrPx, finalQrPx);
      ctx.imageSmoothingEnabled = true;
      cy += finalQrPx + 6;
      ctx.fillStyle = '#000000';
      if (showPayee) {
        ctx.font = `700 ${payeeFs}px ${mainFont}`;
        ctx.fillText(payeeText, cardX + cardW / 2, cy);
        cy += 15;
      }
      if (showUpi) {
        ctx.font = `600 ${upiFs}px ${monoFont}`;
        ctx.fillText(upiText, cardX + cardW / 2, cy);
        cy += 14;
      }
      if (subText) {
        ctx.font = `500 ${subFs}px ${mainFont}`;
        ctx.fillText(subText, cardX + cardW / 2, cy);
      }
      ctx.textAlign = 'left';
    }

    // Reserve clean calculated rubber-stamp / pen-signature clearance below footer line
    const sigBaseTop = footerLineY + 10 + pageNumBlockH;
    const sigY = willDrawQr
      ? Math.min(pxH - marginBottomPx - disclaimerReservePx - 44, sigBaseTop + Math.max(sigClearancePx, qrCardH - 36))
      : Math.min(pxH - marginBottomPx - disclaimerReservePx - 44, sigBaseTop + sigClearancePx);

    if (leftSig && !(willDrawQr && (pageConfig.reportPaymentQrPosition || 'left') === 'left')) {
      const lCenterX = leftPx + 110;
      if (!leaveBlankSignature) {
        ctx.fillStyle = '#000000';
        ctx.font = `italic 17px ${mainFont}`;
        ctx.textAlign = 'center';
        ctx.fillText(`[${leftSig.name}]`, lCenterX, sigY - 26);
      }
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(leftPx, sigY);
      ctx.lineTo(leftPx + 220, sigY);
      ctx.stroke();
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.font = `900 17px ${mainFont}`;
      ctx.fillText(leftSig.name, lCenterX, sigY + 6);
      ctx.font = `400 14.5px ${mainFont}`;
      ctx.fillText(
        `${leftSig.designation || ''} ${leftSig.qualification ? `(${leftSig.qualification})` : ''}`.trim(),
        lCenterX,
        sigY + 26
      );
      ctx.textAlign = 'left';
    }

    if (rightSig && !(willDrawQr && pageConfig.reportPaymentQrPosition === 'right')) {
      const rx = leftPx + contentW - 220;
      const rCenterX = rx + 110;
      if (!leaveBlankSignature) {
        ctx.fillStyle = '#000000';
        ctx.font = `italic 17px ${mainFont}`;
        ctx.textAlign = 'center';
        ctx.fillText(`[${rightSig.name}]`, rCenterX, sigY - 26);
      }
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(rx, sigY);
      ctx.lineTo(leftPx + contentW, sigY);
      ctx.stroke();
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.font = `900 17px ${mainFont}`;
      ctx.fillText(rightSig.name, rCenterX, sigY + 6);
      ctx.font = `400 14.5px ${mainFont}`;
      ctx.fillText(
        `${rightSig.designation || ''} ${rightSig.qualification ? `(${rightSig.qualification})` : ''}`.trim(),
        rCenterX,
        sigY + 26
      );
      ctx.textAlign = 'left';
    }

    if (pageConfig.showDisclaimer) {
      const disc =
        pageConfig.disclaimerText?.trim()
          ? pageConfig.disclaimerText.trim()
          : DEFAULT_MEDICO_LEGAL_DISCLAIMER;
      ctx.fillStyle = '#1E293B';
      ctx.font = `400 11.5px ${mainFont}`;
      const dLines = wrapCanvasText(ctx, disc, contentW - 10).slice(0, 3);
      const discOffPx = Math.round((pageConfig.disclaimerOffsetYmm || 0) * 6);
      const baseBottomY = Math.max(12, pxH - uLayout.marginBottomMm * 6 - (dLines.length * 14 + 4) + discOffPx);
      ctx.textAlign = 'center';
      dLines.forEach((line, li) => {
        ctx.fillText(line, leftPx + contentW / 2, baseBottomY + li * 14);
      });
      ctx.textAlign = 'left';
    }

    if (pdfIsBw) {
      applyCanvasGrayscale(ctx, pxW, pxH);
    }

    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    pageImages.push({
      jpegBytes: dataUrlToUint8Array(jpegDataUrl),
      widthPx: pxW,
      heightPx: pxH,
      widthPt,
      heightPt,
    });
  }

  // Emit clean continuation page(s) for any clinical interpretations that did not fit on a full page
  if (overflowInterpretations.length > 0) {
    let ovIdx = 0;
    while (ovIdx < overflowInterpretations.length) {
      const ovCanvas = document.createElement('canvas');
      ovCanvas.width = pxW;
      ovCanvas.height = pxH;
      const octx = ovCanvas.getContext('2d')!;
      octx.fillStyle = '#FFFFFF';
      octx.fillRect(0, 0, pxW, pxH);
      octx.textBaseline = 'top';

      let oy = uLayout.marginTopMm * 6;
      const headerHeightPx = uLayout.headerHeightMm * 6;
      if (pageConfig.showLabHeader) {
        const hs = oy;
        octx.fillStyle = pal.headerTitle;
        octx.font = `900 ${Math.round(30 * headerScale)}px ${mainFont}`;
        octx.fillText(String(settings.labName || 'PATHOLOGY LABORATORY').toUpperCase(), leftPx, oy);
        oy += Math.round(36 * headerScale);
        if (settings.address || settings.phone) {
          octx.fillStyle = pal.headerSub;
          octx.font = `500 ${Math.round(15 * headerScale)}px ${mainFont}`;
          octx.fillText(`${settings.address || ''} • Contact: ${settings.phone || ''}`, leftPx, oy);
          oy += Math.round(22 * headerScale);
        }
        oy = Math.max(oy, hs + Math.round(headerHeightPx * 0.6));
        octx.strokeStyle = pal.accentBorder;
        octx.lineWidth = 2;
        octx.beginPath();
        octx.moveTo(leftPx, oy);
        octx.lineTo(leftPx + contentW, oy);
        octx.stroke();
        oy += 12;
      }

      // Slim patient identification strip on continuation page
      octx.fillStyle = '#F8FAFC';
      octx.fillRect(leftPx, oy, contentW, 30);
      octx.strokeStyle = '#CBD5E1';
      octx.lineWidth = 1;
      octx.strokeRect(leftPx, oy, contentW, 30);
      octx.fillStyle = '#0F172A';
      octx.font = `700 13.5px ${mainFont}`;
      const pName = capitalizeProperly(patient.fullName || '-');
      octx.fillText(
        `Patient: ${pName}   |   ID: ${patient.patientId || '-'}   |   Date: ${patient.reportDate || '-'}   |   Interpretation (Cont.)`,
        leftPx + 10,
        oy + 8
      );
      oy += 44;

      octx.fillStyle = pal.bannerText;
      octx.font = `700 15px ${mainFont}`;
      octx.fillText('Interpretations & Notes (Continued)', leftPx, oy);
      oy += 26;

      const ovFooterLimitY = pxH - (Math.max(0, uLayout.footerHeightMm) * 6 + Math.max(24, uLayout.marginBottomMm * 6 + 32));
      while (ovIdx < overflowInterpretations.length) {
        const item = overflowInterpretations[ovIdx];
        octx.font = `400 ${Math.round(13 * fontScale)}px ${mainFont}`;
        const lines = wrapCanvasText(octx, item.text, contentW - 4);
        const lh = Math.round(17.5 * fontScale);
        const mh = item.method ? Math.round(14 * fontScale) : 0;
        const bh = 22 + mh + lines.length * lh + 12;
        if (oy + bh > ovFooterLimitY && oy > 160) break;

        octx.fillStyle = '#0F172A';
        octx.font = `700 ${Math.round(13 * fontScale)}px ${mainFont}`;
        octx.fillText(item.title, leftPx, oy);
        let textY = oy + 19;
        if (item.method) {
          octx.fillStyle = '#94A3B8';
          octx.font = `italic 400 ${Math.round(10.5 * fontScale)}px ${mainFont}`;
          octx.fillText(`Method: ${item.method}`, leftPx, oy + 16);
          textY = oy + 19 + mh;
        }
        octx.fillStyle = '#1F2937';
        octx.font = `400 ${Math.round(13 * fontScale)}px ${mainFont}`;
        lines.forEach((line, li) => {
          octx.fillText(line, leftPx, textY + li * lh);
        });
        oy += bh + 8;
        ovIdx += 1;
      }

      if (pageConfig.showDisclaimer) {
        const disc =
          pageConfig.disclaimerText?.trim()
            ? pageConfig.disclaimerText.trim()
            : DEFAULT_MEDICO_LEGAL_DISCLAIMER;
        octx.fillStyle = '#1E293B';
        octx.font = `400 11.5px ${mainFont}`;
        const dLines = wrapCanvasText(octx, disc, contentW - 10).slice(0, 3);
        const baseBottomY = pxH - uLayout.marginBottomMm * 6 - (dLines.length * 14 + 4);
        octx.textAlign = 'center';
        dLines.forEach((line, li) => {
          octx.fillText(line, leftPx + contentW / 2, baseBottomY + li * 14);
        });
        octx.textAlign = 'left';
      }

      if (pdfIsBw) {
        applyCanvasGrayscale(octx, pxW, pxH);
      }

      const ovJpeg = ovCanvas.toDataURL('image/jpeg', 0.92);
      pageImages.push({
        jpegBytes: dataUrlToUint8Array(ovJpeg),
        widthPx: pxW,
        heightPx: pxH,
        widthPt,
        heightPt,
      });
    }
  }

  const cleanTitleName = cleanPatientNameForFilename(patient.fullName);
  const cleanTitleDate = formatDateForFilename(patient.reportDate || patient.sampleCollectionDate);
  const pdfBytes = await assemblePdfWithPdfLib(pageImages, {
    title: `${cleanTitleName} ${cleanTitleDate}`,
    subject: `Pathology Report - ${cleanTitleDate}`,
    author: settings.labName || 'PathoLab Pro',
  });
  const pdfCopy = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer;
  const blob = new Blob([pdfCopy], { type: 'application/pdf' });
  return {
    blob,
    bytes: pdfBytes,
    filename: buildPatientDocumentFilename({
      patientName: patient.fullName,
      dateStr: patient.reportDate || patient.sampleCollectionDate,
      ext: 'pdf',
    }),
  };
}

export async function generateInvoicePdf(params: {
  report: PatientLabReport;
  invoice: LabInvoice;
  settings: LabSettings;
  billRows: Array<{ srNo: number; name: string; subtext?: string; rate: number; qty: number; amount: number }>;
  amountInWords: string;
  pageConfig?: Partial<PrintPageSettings>;
  billPageSetup?: Partial<BillPageSetup>;
  signatoryNameOverride?: string;
  termsText?: string;
  ageSexOverride?: string;
}): Promise<{ blob: Blob; bytes: Uint8Array; filename: string }> {
  const {
    report,
    invoice,
    settings,
    billRows,
    amountInWords,
    pageConfig,
    billPageSetup,
    signatoryNameOverride,
    termsText,
    ageSexOverride,
  } = params;
  const { patient } = report;

  const fmt = billPageSetup?.format || (pageConfig?.pageSize === 'A4' ? 'A4' : 'A5');
  const mmToPt = 2.83465;
  const autoScale = computeBillAutoScale(billPageSetup, billRows.length);
  const pageWidthMm = autoScale.widthMm;

  const normalizeBillItemName = (rawName: string): string => {
    const trimmed = String(rawName || '').trim();
    if (/complete blood count\s*\(cbc\s*profile\)/i.test(trimmed)) {
      return 'Complete Blood Count (CBC)';
    }
    return trimmed;
  };

  const patientDisplayName = capitalizeProperly(invoice.patientName || patient.fullName || '-');
  const pidDisplay = invoice.patientId || patient.patientId || '1';
  const showDoctor = billPageSetup?.showDoctorName !== false && !invoice.hideDoctorOnBill;
  const refDoctorText = capitalizeProperly(
    toEnglishText(invoice.doctorName || patient.referringDoctor || 'Self', 'Self') || 'Self'
  );
  const ageGenderText =
    ageSexOverride ||
    invoice.ageSexDisplay ||
    `${patient.age || '-'} ${patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit} / ${patient.gender}`;

  const grossTotal = invoice.totalAmount ?? billRows.reduce((s, r) => s + r.amount, 0);
  const discountVal = invoice.discountAmount || 0;
  const gstVal = invoice.gstAmount || 0;
  const concessionVal = invoice.concessionAmount || 0;
  const otherChargesVal = report.billing?.otherCharges || 0;
  const netPayable =
    invoice.netPayable ??
    Math.max(0, Math.round((grossTotal - discountVal - concessionVal + otherChargesVal + gstVal) * 100) / 100);
  const retainedVal = invoice.overpaymentRetained || 0;
  const totalPaid = Math.round((Number(invoice.paidAmount) || 0) * 100) / 100;
  const balanceDue =
    invoice.balanceAmount ?? Math.max(0, Math.round((netPayable - totalPaid) * 100) / 100);
  const paymentMode =
    (invoice.paymentHistory && invoice.paymentHistory.length > 0
      ? invoice.paymentHistory[invoice.paymentHistory.length - 1].paymentMode
      : invoice.paymentMode || report.billing?.paymentMode) || 'Cash';
  const rawGlobalSig = (billPageSetup?.globalSignatoryName || '').trim();
  const hideGlobalSigName = billPageSetup?.showGlobalSignatoryName === false;
  const hasInvSigProp = invoice.signatoryName !== undefined;
  const rawInvSig = (invoice.signatoryName || '').trim();
  const signatoryDisplay =
    signatoryNameOverride !== undefined
      ? signatoryNameOverride.trim()
      : hasInvSigProp && rawInvSig === ''
      ? ''
      : rawInvSig && (!rawGlobalSig || rawInvSig !== (settings.technicianName || '').trim())
      ? rawInvSig
      : hideGlobalSigName
      ? ''
      : rawGlobalSig || settings.technicianName || '';
  const termsDisplay =
    termsText ||
    invoice.termsText ||
    billPageSetup?.globalTermsText ||
    'Bring this bill / PID for report collection.';

  const showHeader = billPageSetup?.showLabHeader !== false;
  const showBillBox = billPageSetup?.showBillBox !== false;
  const showBarcode = billPageSetup?.showBarcode !== false && pageConfig?.showQRCode !== false;
  const showPatientId = billPageSetup?.showPatientId !== false;
  const showAgeSex = billPageSetup?.showAgeSex !== false;
  const showWords = billPageSetup?.showAmountInWords !== false;
  const showPayMode = billPageSetup?.showPaymentMode !== false;
  const showPayStatus = Boolean(billPageSetup?.showPaymentStatusBadge);
  const showTerms = billPageSetup?.showTerms !== false;
  const showThankYou = billPageSetup?.showThankYou !== false;
  const showSig = billPageSetup?.showSignature !== false;
  const borderMode = billPageSetup?.borderStyle || 'solid';
  const sigPos = billPageSetup?.signatoryPosition || 'right';
  const qrPos = billPageSetup?.paymentQrPosition || 'bottom-left';
  const sigLabel = billPageSetup?.signatoryLabel || 'Authorized Signatory';
  const thankYouMsg = billPageSetup?.thankYouText || 'Thank you for visiting!';
  const lineItemsSum =
    Math.round(billRows.reduce((s, r) => s + (Number(r.amount) || 0), 0) * 100) / 100;
  const strictQrPolicy = computeStrictBillQrPolicy({
    isCancelled: invoice.status === 'Cancelled',
    grossTotal,
    lineItemsSum,
    discountVal,
    concessionVal,
    otherCharges: report.billing?.otherCharges || 0,
    gstVal,
    netPayable,
    paidAmount: totalPaid,
    balanceDue,
    amountBasis: billPageSetup?.paymentQrAmountBasis || 'net_payable',
  });

  const qrResolved =
    billPageSetup?.showPaymentQr && strictQrPolicy.allowQr
      ? await resolveBillPaymentQrDataUrl(billPageSetup, {
          payeeName: billPageSetup?.paymentQrPayeeName || settings.labName,
          amount: strictQrPolicy.amount,
          note: `Bill ${invoice.billNumber || ''}`.trim(),
        })
      : { dataUrl: '', source: 'none' as const, upiUri: '' };
  const hasQr =
    Boolean(billPageSetup?.showPaymentQr) &&
    strictQrPolicy.allowQr &&
    Boolean(qrResolved.dataUrl);

  const pxPerMm = 6;
  const autoNeededMm =
    (showHeader ? 26 : autoScale.headerReserveMm + 10) +
    15 +
    Math.max(1, billRows.length) * Math.max(4.5, 6.2 * autoScale.scale) +
    Math.max(24, 34 * autoScale.scale) +
    (hasQr ? autoScale.qrSizeMm + 12 : Math.max(12, 16 * autoScale.scale)) +
    autoScale.footerReserveMm +
    (billPageSetup?.marginTopMm ?? 4) +
    (billPageSetup?.marginBottomMm ?? 4) +
    6;

  const pageHeightMm = billPageSetup?.autoHeight
    ? Math.max(75, Math.round(autoNeededMm))
    : autoScale.heightMm;

  const widthPt = pageWidthMm * mmToPt;
  const heightPt = pageHeightMm * mmToPt;
  const pxW = Math.max(220, Math.round(pageWidthMm * pxPerMm));
  const pxH = Math.max(300, Math.round(pageHeightMm * pxPerMm));
  const leftPx = Math.max(6, Math.round((billPageSetup?.marginLeftMm ?? 6) * pxPerMm));
  const rightMarginPx = Math.max(6, Math.round((billPageSetup?.marginRightMm ?? 6) * pxPerMm));
  const topPx = Math.max(6, Math.round((billPageSetup?.marginTopMm ?? 6) * pxPerMm));
  const bottomMarginPx = Math.max(6, Math.round((billPageSetup?.marginBottomMm ?? 6) * pxPerMm));
  const contentW = Math.max(140, pxW - leftPx - rightMarginPx);
  const rightPx = leftPx + contentW;

  // Convert pt font size into canvas px at pxPerMm (1pt = 0.3528mm)
  const baseFontPx = Math.max(7.5, Math.min(26, autoScale.effectiveFontPt * 0.3528 * pxPerMm));
  const fontScale = baseFontPx / 15;
  const mainFont = resolvePdfCssFontStack(billPageSetup?.fontFamily || pageConfig?.fontFamily);
  const monoFont = 'Arial, Helvetica, sans-serif';
  const trackingPx = Number(pageConfig?.letterSpacingPx || 0);
  const borderColor = borderMode === 'minimal' ? '#94A3B8' : '#000000';
  const showBorders = borderMode !== 'none';
  const lineW = Math.max(0.8, 1.3 * Math.min(1.1, autoScale.scale));

  if (typeof document === 'undefined') {
    const bytes = await generateSelectableVectorPdfTestSample({
      title: `${settings.labName || 'PATHOLOGY LAB'} — ${settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT'} #${invoice.billNumber}`,
      lines: [
        `Page: ${pageWidthMm}mm x ${pageHeightMm}mm (${fmt})`,
        `Bill No: #${invoice.billNumber} | Date: ${invoice.billDate || patient.reportDate || '-'}`,
        `Patient: ${patientDisplayName}${showPatientId ? ` | Patient ID: #${pidDisplay}` : ''}`,
        `${showDoctor ? `Ref. Doctor: ${refDoctorText} | ` : ''}${showAgeSex ? `Age / Sex: ${ageGenderText}` : ''}`,
        ...billRows.map((r) => `${r.srNo}. ${normalizeBillItemName(r.name)}  Rs. ${r.amount}`),
        `Gross Amount: Rs.${grossTotal} | Discount: Rs.${discountVal} | Net Payable: Rs.${netPayable} | Paid Amount: Rs.${totalPaid} | Balance Due: Rs.${balanceDue}`,
        showWords ? `Amount in Words: ${amountInWords}` : '',
        showSig && signatoryDisplay ? `${sigLabel}: ${signatoryDisplay}` : '',
        hasQr ? `UPI QR: ${billPageSetup?.paymentQrUpiId || 'Embedded QR Image'}` : '',
      ].filter(Boolean),
    });
    return {
      bytes,
      blob: new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
        type: 'application/pdf',
      }),
      filename: buildPatientDocumentFilename({
        patientName: invoice.patientName || patient.fullName,
        dateStr: invoice.billDate || patient.reportDate || patient.sampleCollectionDate,
        ext: 'pdf',
        isBill: true,
      }),
    };
  }

  await ensurePdfFontsLoaded();

  const canvas = document.createElement('canvas');
  canvas.width = pxW;
  canvas.height = pxH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, pxW, pxH);
  ctx.textBaseline = 'top';

  const fitText = (text: string, maxW: number): string => {
    let str = String(text || '');
    if (ctx.measureText(str).width <= maxW) return str;
    while (str.length > 1 && ctx.measureText(`${str}…`).width > maxW) {
      str = str.slice(0, -1);
    }
    return `${str.trimEnd()}…`;
  };

  const billPdfIsBw = settings.unifiedPrintControl
    ? isTargetBlackAndWhite(settings.unifiedPrintControl, 'pdf') ||
      isTargetBlackAndWhite(settings.unifiedPrintControl, 'bill')
    : pageConfig?.printColorMode !== 'color';
  const billPal = getPrintPalette(billPdfIsBw ? 'bw' : 'color');

  let y = topPx;
  const gapPx = Math.max(4, Math.round(10 * autoScale.scale));

  // 1. UNIFIED HEADER (Identical 2-column structure on EVERY page size)
  if (showHeader) {
    const boxW = Math.round(contentW * (autoScale.billBoxWidthPct / 100));
    const boxX = rightPx - boxW;
    let rightHeaderBottom = topPx;

    if (showBillBox || showBarcode) {
      if (showBillBox) {
        const boxStripH = Math.round(Math.max(12, 22 * fontScale));
        const boxH = Math.round(Math.max(34, 68 * fontScale));
        ctx.fillStyle = billPal.billHeaderBg;
        ctx.fillRect(boxX, topPx, boxW, boxStripH);
        if (showBorders) {
          ctx.strokeStyle = borderColor;
          ctx.lineWidth = lineW;
          ctx.strokeRect(boxX, topPx, boxW, boxH);
          ctx.beginPath();
          ctx.moveTo(boxX, topPx + boxStripH);
          ctx.lineTo(boxX + boxW, topPx + boxStripH);
          ctx.stroke();
        }
        ctx.fillStyle = billPal.billHeaderText;
        ctx.font = `900 ${Math.max(6, Math.round(11.5 * fontScale))}px ${mainFont}`;
        ctx.textAlign = 'center';
        ctx.fillText(
          fitText(settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT', boxW - 6),
          boxX + boxW / 2,
          topPx + Math.max(2, Math.round(4.5 * fontScale))
        );
        ctx.textAlign = 'right';
        ctx.font = `900 ${Math.max(6.5, Math.round(13.5 * fontScale))}px ${monoFont}`;
        ctx.fillText(
          fitText(`Bill No: #${invoice.billNumber}`, boxW - 8),
          boxX + boxW - Math.max(3, Math.round(6 * fontScale)),
          topPx + boxStripH + Math.max(2, Math.round(5 * fontScale))
        );
        ctx.font = `600 ${Math.max(6, Math.round(12 * fontScale))}px ${monoFont}`;
        ctx.fillStyle = '#111827';
        ctx.fillText(
          fitText(`Date: ${formatDisplayDate(invoice.billDate || patient.reportDate || '-', settings.dateFormat || 'DD-MM-YYYY')}`, boxW - 8),
          boxX + boxW - Math.max(3, Math.round(6 * fontScale)),
          topPx + boxStripH + Math.max(10, Math.round(23 * fontScale))
        );
        ctx.textAlign = 'left';
        rightHeaderBottom = topPx + boxH;
      }

      if (showBarcode) {
        const bcW = Math.min(boxW, Math.max(64, Math.round(boxW * 0.92)));
        const bcH = Math.max(10, Math.round(bcW * 0.16));
        const bcX = rightPx - bcW;
        const bcY = rightHeaderBottom + Math.max(2, Math.round(5 * fontScale));
        drawCanvasBarcode(ctx, invoice.billNumber || pidDisplay || '1', bcX, bcY, bcH, '', bcW);
        rightHeaderBottom = bcY + bcH;
      }
    }

    const maxLeftW = showBillBox || showBarcode ? Math.max(60, boxX - leftPx - Math.max(6, Math.round(12 * fontScale))) : contentW;
    let leftY = topPx;
    ctx.fillStyle = billPal.headerTitle;
    ctx.font = `900 ${Math.max(9, Math.round(22 * fontScale))}px ${mainFont}`;
    wrapCanvasText(ctx, String(settings.labName || 'PATHOLOGY LABORATORY').toUpperCase(), maxLeftW).forEach((line) => {
      drawTrackedText(ctx, line, leftPx, leftY, trackingPx);
      leftY += Math.round(Math.max(11, 25 * fontScale));
    });

    if (billPageSetup?.showLabTagline !== false && settings.tagline) {
      ctx.font = `700 ${Math.max(6, Math.round(13 * fontScale))}px ${mainFont}`;
      ctx.fillStyle = '#111827';
      wrapCanvasText(ctx, settings.tagline, maxLeftW).forEach((line) => {
        ctx.fillText(line, leftPx, leftY);
        leftY += Math.round(Math.max(8, 16 * fontScale));
      });
    }

    const contactStr = [
      billPageSetup?.showLabAddress !== false ? settings.address : '',
      billPageSetup?.showLabContact !== false && settings.phone ? `Tel: ${settings.phone}` : '',
      billPageSetup?.showLabEmail && settings.email ? settings.email : '',
    ]
      .filter(Boolean)
      .join(' • ');
    if (contactStr) {
      ctx.font = `500 ${Math.max(6, Math.round(12.5 * fontScale))}px ${mainFont}`;
      ctx.fillStyle = '#111827';
      wrapCanvasText(ctx, contactStr, maxLeftW).forEach((line) => {
        ctx.fillText(line, leftPx, leftY);
        leftY += Math.round(Math.max(7.5, 15.5 * fontScale));
      });
    }

    if (billPageSetup?.showRegGstin !== false) {
      const regText = `Reg: ${settings.regNumber || '-'}${settings.enableGst && settings.gstin ? ` | GSTIN: ${settings.gstin}` : ''}`;
      ctx.font = `600 ${Math.max(5.8, Math.round(12 * fontScale))}px ${monoFont}`;
      ctx.fillStyle = '#111827';
      wrapCanvasText(ctx, regText, maxLeftW).forEach((line) => {
        ctx.fillText(line, leftPx, leftY);
        leftY += Math.round(Math.max(7.5, 15 * fontScale));
      });
    }

    y = Math.max(leftY, rightHeaderBottom) + Math.max(4, Math.round(7 * fontScale));
    if (showBorders) {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = Math.max(1, lineW * 1.4);
      ctx.beginPath();
      ctx.moveTo(leftPx, y);
      ctx.lineTo(rightPx, y);
      ctx.stroke();
    }
    y += gapPx;
  } else {
    y += Math.round(autoScale.headerReserveMm * pxPerMm);
    if (showBillBox || showBarcode) {
      ctx.fillStyle = '#000000';
      ctx.font = `900 ${Math.max(7, Math.round(14 * fontScale))}px ${mainFont}`;
      ctx.fillText(settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT', leftPx, y);
      if (showBillBox) {
        ctx.textAlign = 'right';
        ctx.font = `700 ${Math.max(6.5, Math.round(13 * fontScale))}px ${monoFont}`;
        ctx.fillText(`#${invoice.billNumber} • ${formatDisplayDate(invoice.billDate || patient.reportDate || '-', settings.dateFormat || 'DD-MM-YYYY')}`, rightPx, y);
        ctx.textAlign = 'left';
      }
      y += Math.round(Math.max(12, 20 * fontScale));
      if (showBorders) {
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = lineW;
        ctx.beginPath();
        ctx.moveTo(leftPx, y);
        ctx.lineTo(rightPx, y);
        ctx.stroke();
      }
      y += gapPx;
    }
  }

  // 2. UNIFIED 2-COLUMN PATIENT & DOCTOR BOX (Wider 64% left column for full name + Dr degree, NO middle line, crisp left-aligned right stack)
  const pPadY = Math.max(3, Math.round(8 * fontScale));
  const pLineH = Math.max(9, Math.round(21 * fontScale));
  const patientBoxH = pPadY * 2 + pLineH * (showDoctor || showAgeSex ? 2 : 1);
  const midX = leftPx + Math.round(contentW * 0.58);

  if (showBorders) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = lineW;
    ctx.strokeRect(leftPx, y, contentW, patientBoxH);
  }

  const drawLabelValue = (xPos: number, yPos: number, maxW: number, label: string, value: string) => {
    const scaledFs = Math.max(6.5, Math.round(13.8 * fontScale));
    ctx.fillStyle = '#111827';
    ctx.font = `600 ${scaledFs}px ${mainFont}`;
    ctx.fillText(label, xPos, yPos);
    const labelW = ctx.measureText(label).width;
    ctx.fillStyle = '#000000';
    ctx.font = `700 ${scaledFs}px ${mainFont}`;
    ctx.fillText(fitText(value, Math.max(20, maxW - labelW)), xPos + labelW, yPos);
  };

  const innerPadX = Math.max(4, Math.round(9 * fontScale));
  drawLabelValue(leftPx + innerPadX, y + pPadY, midX - leftPx - innerPadX * 1.5, 'Patient: ', patientDisplayName);
  if (showDoctor) {
    drawLabelValue(leftPx + innerPadX, y + pPadY + pLineH, midX - leftPx - innerPadX * 1.5, 'Ref. Doctor: ', refDoctorText);
  }
  const rightColX = midX + innerPadX;
  const rightColMaxW = Math.max(40, rightPx - rightColX - innerPadX * 0.6);
  const billUhidDisplay = formatNumericUhid(patient.uhid);
  if (showPatientId) {
    const scaledFs = Math.max(6.5, Math.round(13.8 * fontScale));
    const drawInlinePair = (
      xPos: number,
      yPos: number,
      maxW: number,
      segments: Array<{ text: string; bold?: boolean; color?: string }>
    ) => {
      let cx = xPos;
      const limit = xPos + maxW;
      for (const seg of segments) {
        ctx.fillStyle = seg.color || '#000000';
        ctx.font = `${seg.bold ? '700' : '600'} ${scaledFs}px ${mainFont}`;
        const remain = Math.max(0, limit - cx);
        if (remain <= 4) break;
        const txt = fitText(seg.text, remain);
        ctx.fillText(txt, cx, yPos);
        cx += ctx.measureText(txt).width;
      }
    };
    if (billUhidDisplay) {
      drawInlinePair(rightColX, y + pPadY, rightColMaxW, [
        { text: 'Patient ID: ', color: '#111827' },
        { text: `#${pidDisplay}`, bold: true },
        { text: ' | ', color: '#64748B' },
        { text: 'UHID: ', color: '#111827' },
        { text: billUhidDisplay, bold: true },
      ]);
    } else {
      drawLabelValue(rightColX, y + pPadY, rightColMaxW, 'Patient ID: ', `#${pidDisplay}`);
    }
  }
  if (showAgeSex) {
    drawLabelValue(rightColX, y + pPadY + pLineH, rightColMaxW, 'Age / Sex: ', ageGenderText);
  }

  y += patientBoxH + gapPx;

  // Prepare Totals & Bottom QR Footer heights so table fits without clipping
  const totalsRows: Array<{ label: string; value: string; highlight?: boolean; strong?: boolean }> = [
    { label: 'Gross Amount:', value: `Rs. ${grossTotal}` },
    { label: 'Discount:', value: discountVal > 0 ? `- Rs. ${discountVal}` : 'Rs. 0' },
  ];
  if (gstVal > 0) {
    totalsRows.push({ label: `GST (${settings.gstRate || 0}%):`, value: `+ Rs. ${gstVal}` });
  }
  totalsRows.push({ label: 'Net Payable:', value: `Rs. ${netPayable}`, highlight: true, strong: true });
  if (concessionVal > 0) {
    totalsRows.push({
      label: `Waived:`,
      value: `Rs. ${concessionVal}`,
    });
  }
  if (retainedVal > 0) {
    totalsRows.push({ label: 'Retained:', value: `Rs. ${retainedVal}` });
  }
  totalsRows.push({ label: 'Paid Amount:', value: `Rs. ${totalPaid}`, strong: true });
  totalsRows.push({ label: 'Balance Due:', value: `Rs. ${balanceDue}`, strong: true });

  const totRowH = Math.max(11, Math.round(23 * fontScale));
  const totalsBoxH = totalsRows.length * totRowH;
  const totalsW = Math.round(contentW * (autoScale.totalsBoxWidthPct / 100));
  const leftColW = Math.max(60, contentW - totalsW - Math.max(6, Math.round(12 * autoScale.scale)));

  ctx.font = `700 ${Math.max(6, Math.round(12.5 * fontScale))}px ${mainFont}`;
  const wordsLines = showWords
    ? wrapCanvasText(ctx, normalizeAmountInWords(amountInWords, netPayable), leftColW - 14)
    : [];
  const wordsBoxH = showWords ? Math.max(26, Math.round(18 * fontScale) + wordsLines.length * Math.round(15 * fontScale)) : 0;
  const leftColTotalH =
    wordsBoxH +
    (showPayMode || showPayStatus ? Math.round(19 * fontScale) : 0) +
    (showTerms ? Math.round(18 * fontScale) : 0) +
    6;
  const summaryBlockH = Math.max(totalsBoxH, leftColTotalH);

  const qrAmountDisplay =
    strictQrPolicy.allowQr && billPageSetup?.paymentQrShowAmountText !== false
      ? `Pay: Rs. ${strictQrPolicy.amount} (${strictQrPolicy.label})`
      : '';
  const qrPayeeDisplay =
    billPageSetup?.paymentQrShowPayeeName !== false
      ? (billPageSetup?.paymentQrPayeeName || settings.labName || '').trim()
      : '';
  const qrUpiDisplay =
    billPageSetup?.paymentQrShowUpiText !== false && billPageSetup?.paymentQrUpiId
      ? billPageSetup.paymentQrUpiId.trim()
      : '';
  const qrSubDisplay = (billPageSetup?.paymentQrSubtext || 'GPay • PhonePe • Paytm • BHIM').trim();
  const qrTextLineCount =
    (qrAmountDisplay ? 1 : 0) +
    (qrPayeeDisplay ? 1 : 0) +
    (qrUpiDisplay ? 1 : 0) +
    (qrSubDisplay ? 1 : 0);
  const qrSizePx = hasQr ? Math.round(autoScale.qrSizeMm * pxPerMm) : 0;
  const qrLineH = Math.round(11.5 * Math.max(0.65, fontScale));
  const qrCardH = hasQr
    ? qrSizePx + Math.round(20 * Math.max(0.65, fontScale)) + qrTextLineCount * qrLineH
    : 0;
  const billStampSpaceMm = Math.max(autoScale.signatureSpaceMm || 0, 18);
  const footerReservedH = Math.max(
    Math.round(38 * Math.max(0.65, fontScale)) + Math.round(billStampSpaceMm * pxPerMm),
    qrCardH + 14
  );
  const thankYouReserveH = showThankYou ? Math.round(18 * Math.max(0.65, fontScale)) : 0;
  const maxFooterY = pxH - bottomMarginPx - Math.round(autoScale.footerReserveMm * pxPerMm) - footerReservedH - thankYouReserveH;
  const maxTableY = maxFooterY - summaryBlockH - gapPx * 2;

  // 3. UNIFIED 3-COLUMN ITEMS TABLE
  const colSrW = Math.round(contentW * (autoScale.srColWidthPct / 100));
  const colAmtW = Math.round(contentW * (autoScale.amtColWidthPct / 100));
  const colNameW = contentW - colSrW - colAmtW;
  const colNameX = leftPx + colSrW;
  const colAmtX = colNameX + colNameW;
  const hdrH = Math.max(14, Math.round(27 * fontScale));

  ctx.fillStyle = billPal.billHeaderBg;
  ctx.fillRect(leftPx, y, contentW, hdrH);
  if (showBorders) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = lineW;
    ctx.strokeRect(leftPx, y, contentW, hdrH);
    ctx.beginPath();
    ctx.moveTo(colNameX, y);
    ctx.lineTo(colNameX, y + hdrH);
    ctx.moveTo(colAmtX, y);
    ctx.lineTo(colAmtX, y + hdrH);
    ctx.stroke();
  }

  ctx.fillStyle = billPal.billHeaderText;
  ctx.font = `900 ${Math.max(6.5, Math.round(13.5 * fontScale))}px ${mainFont}`;
  ctx.textAlign = 'center';
  ctx.fillText('Sr.', leftPx + colSrW / 2, y + Math.max(2, Math.round(6 * fontScale)));
  ctx.textAlign = 'left';
  ctx.fillText('Test Name', colNameX + Math.max(3, Math.round(8 * fontScale)), y + Math.max(2, Math.round(6 * fontScale)));
  ctx.textAlign = 'right';
  ctx.fillText('Amount', rightPx - Math.max(3, Math.round(8 * fontScale)), y + Math.max(2, Math.round(6 * fontScale)));
  ctx.textAlign = 'left';
  y += hdrH;

  const availableRowsH = Math.max(20, maxTableY - y);
  const idealRowH = Math.max(12, Math.round(25 * fontScale));
  const rowH = billRows.length > 0 ? Math.min(idealRowH, Math.max(10.5, Math.floor(availableRowsH / billRows.length))) : idealRowH;
  const rowFontPx = Math.max(5.8, Math.min(Math.round(13.5 * fontScale), Math.round(rowH * 0.62)));
  const tableBodyTop = y;

  for (const row of billRows) {
    if (y + rowH > maxTableY + 4) break;
    const displayItem = normalizeBillItemName(row.name);
    const textOffsetY = Math.max(1.5, Math.round((rowH - rowFontPx) / 2));

    ctx.fillStyle = '#000000';
    ctx.font = `700 ${rowFontPx}px ${monoFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(row.srNo), leftPx + colSrW / 2, y + textOffsetY);

    ctx.textAlign = 'left';
    ctx.font = `600 ${rowFontPx}px ${mainFont}`;
    drawTrackedText(
      ctx,
      fitText(displayItem, colNameW - Math.max(6, Math.round(14 * fontScale))),
      colNameX + Math.max(3, Math.round(8 * fontScale)),
      y + textOffsetY,
      trackingPx
    );

    ctx.textAlign = 'right';
    ctx.font = `700 ${rowFontPx}px ${monoFont}`;
    ctx.fillText(`Rs. ${row.amount}`, rightPx - Math.max(3, Math.round(8 * fontScale)), y + textOffsetY);
    ctx.textAlign = 'left';

    y += rowH;
    if (showBorders) {
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = Math.max(0.5, lineW * 0.7);
      ctx.beginPath();
      ctx.moveTo(leftPx, y);
      ctx.lineTo(rightPx, y);
      ctx.stroke();
    }
  }

  if (showBorders && y > tableBodyTop) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = lineW;
    ctx.strokeRect(leftPx, tableBodyTop, contentW, y - tableBodyTop);
    ctx.beginPath();
    ctx.moveTo(colNameX, tableBodyTop);
    ctx.lineTo(colNameX, y);
    ctx.moveTo(colAmtX, tableBodyTop);
    ctx.lineTo(colAmtX, y);
    ctx.stroke();
  }

  // Anchor AMOUNT IN WORDS + Totals immediately below items table (matching Screen Bill!), clamped inside page
  const summaryY = Math.min(y + gapPx, maxFooterY - summaryBlockH - gapPx);
  const footerY = Math.min(summaryY + summaryBlockH + gapPx, maxFooterY);

  // 4. UNIFIED SUMMARY & TOTALS BOX
  let leftInfoY = summaryY;
  if (showWords) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(leftPx, summaryY, leftColW, wordsBoxH);
    if (showBorders) {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = lineW;
      ctx.strokeRect(leftPx, summaryY, leftColW, wordsBoxH);
    }
    ctx.fillStyle = '#111827';
    ctx.font = `700 ${Math.max(5.5, Math.round(10.5 * fontScale))}px ${mainFont}`;
    ctx.fillText('AMOUNT IN WORDS:', leftPx + 6, summaryY + 4);
    ctx.fillStyle = '#000000';
    ctx.font = `800 ${Math.max(6, Math.round(12.2 * fontScale))}px ${mainFont}`;
    wordsLines.forEach((line, idx) => {
      ctx.fillText(line, leftPx + 6, summaryY + Math.round(16 * fontScale) + idx * Math.round(14.5 * fontScale));
    });
    leftInfoY = summaryY + wordsBoxH + Math.max(4, Math.round(7 * fontScale));
  }

  if (showPayMode || showPayStatus) {
    const statusText = invoice.status === 'Cancelled' ? 'CANCELLED' : balanceDue === 0 ? 'PAID' : totalPaid > 0 ? 'PARTIAL DUE' : 'UNPAID';
    ctx.fillStyle = '#000000';
    ctx.font = `700 ${Math.max(6, Math.round(12.5 * fontScale))}px ${mainFont}`;
    const line = [
      showPayMode ? `Payment Mode: ${paymentMode}` : '',
      showPayStatus ? `${showPayMode ? '' : 'Status: '}[${statusText}]` : '',
    ]
      .filter(Boolean)
      .join('  ');
    ctx.fillText(fitText(line, leftColW), leftPx, leftInfoY);
    leftInfoY += Math.round(Math.max(9, 17 * fontScale));
  }

  if (showTerms && termsDisplay) {
    ctx.fillStyle = '#111827';
    ctx.font = `500 ${Math.max(5.8, Math.round(11.5 * fontScale))}px ${mainFont}`;
    wrapCanvasText(ctx, `Terms: ${termsDisplay}`, leftColW).slice(0, 3).forEach((ln) => {
      ctx.fillText(ln, leftPx, leftInfoY);
      leftInfoY += Math.round(Math.max(8, 14 * fontScale));
    });
  }

  const totalsX = rightPx - totalsW;
  let ty = summaryY;
  totalsRows.forEach((tr, idx) => {
    if (tr.highlight) {
      ctx.fillStyle = billPal.billNetBg;
      ctx.fillRect(totalsX, ty, totalsW, totRowH);
    }
    const tf = Math.max(6, Math.round((tr.highlight ? 13.5 : 12.2) * fontScale));
    ctx.fillStyle = tr.highlight ? billPal.billNetText : '#000000';
    ctx.font = `${tr.highlight ? 900 : tr.strong ? 700 : 600} ${tf}px ${mainFont}`;
    ctx.textAlign = 'left';
    ctx.fillText(fitText(tr.label, totalsW * 0.56), totalsX + Math.max(3, Math.round(7 * fontScale)), ty + Math.max(1.5, Math.round((totRowH - tf) / 2)));

    ctx.textAlign = 'right';
    ctx.font = `${tr.highlight || tr.strong ? 900 : 700} ${tf}px ${monoFont}`;
    ctx.fillText(tr.value, totalsX + totalsW - Math.max(3, Math.round(7 * fontScale)), ty + Math.max(1.5, Math.round((totRowH - tf) / 2)));
    ctx.textAlign = 'left';

    if (showBorders && idx < totalsRows.length - 1) {
      ctx.strokeStyle = tr.highlight || totalsRows[idx + 1]?.highlight ? borderColor : '#94A3B8';
      ctx.lineWidth = tr.highlight || totalsRows[idx + 1]?.highlight ? lineW : Math.max(0.5, lineW * 0.7);
      ctx.beginPath();
      ctx.moveTo(totalsX, ty + totRowH);
      ctx.lineTo(totalsX + totalsW, ty + totRowH);
      ctx.stroke();
    }
    ty += totRowH;
  });

  if (showBorders) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = lineW;
    ctx.strokeRect(totalsX, summaryY, totalsW, totalsBoxH);
  }

  // 5. UNIFIED FOOTER WITH CRISP SCANNABLE BOTTOM PAYMENT QR & SIGNATURE
  if (showBorders) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.moveTo(leftPx, footerY - 4);
    ctx.lineTo(rightPx, footerY - 4);
    ctx.stroke();
  }

  if (hasQr && qrResolved.dataUrl) {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = qrResolved.dataUrl;
    });
    if (img) {
      const pad = Math.max(3, Math.round(6 * autoScale.scale));
      const qrTitleTxt = (billPageSetup?.paymentQrTitle || 'SCAN & PAY VIA UPI').trim().toUpperCase();
      ctx.font = `900 ${Math.max(5.5, Math.round(9.5 * fontScale))}px ${mainFont}`;
      const titleW = ctx.measureText(qrTitleTxt).width;
      ctx.font = `800 ${Math.max(5.2, Math.round(7.6 * fontScale))}px ${mainFont}`;
      const amtW = qrAmountDisplay ? ctx.measureText(qrAmountDisplay).width : 0;
      ctx.font = `700 ${Math.max(4.8, Math.round(6.8 * fontScale))}px ${mainFont}`;
      const payeeW = qrPayeeDisplay ? ctx.measureText(qrPayeeDisplay).width : 0;
      ctx.font = `600 ${Math.max(4.6, Math.round(6.4 * fontScale))}px ${monoFont}`;
      const upiW = qrUpiDisplay ? ctx.measureText(qrUpiDisplay).width : 0;
      ctx.font = `500 ${Math.max(4.4, Math.round(5.8 * fontScale))}px ${mainFont}`;
      const subW = qrSubDisplay ? ctx.measureText(qrSubDisplay).width : 0;
      const boxW = Math.min(
        Math.round(contentW * 0.52),
        Math.max(qrSizePx + pad * 2 + 16, Math.ceil(Math.max(titleW, amtW, payeeW, upiW, subW) + pad * 2 + 12))
      );
      const boxH = qrCardH;
      const qx =
        qrPos === 'bottom-center'
          ? leftPx + Math.round((contentW - boxW) / 2)
          : qrPos === 'bottom-right'
          ? rightPx - boxW
          : leftPx;
      const qy = footerY + 2;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(qx, qy, boxW, boxH);
      if (billPageSetup?.paymentQrShowBorder !== false) {
        ctx.strokeStyle = billPal.qrBorder;
        ctx.lineWidth = Math.max(1, lineW * 1.2);
        ctx.strokeRect(qx, qy, boxW, boxH);
      }

      ctx.fillStyle = billPal.qrTitle;
      ctx.textAlign = 'center';
      ctx.font = `900 ${Math.max(5.5, Math.round(9.5 * fontScale))}px ${mainFont}`;
      ctx.fillText(
        fitText(qrTitleTxt, boxW - 6),
        qx + boxW / 2,
        qy + 3
      );

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, qx + Math.round((boxW - qrSizePx) / 2), qy + Math.round(14 * Math.max(0.65, fontScale)), qrSizePx, qrSizePx);
      ctx.imageSmoothingEnabled = true;

      let curQrY = qy + Math.round(16 * Math.max(0.65, fontScale)) + qrSizePx;
      const qrCompactStep = Math.max(7.5, Math.round(9.2 * Math.max(0.65, fontScale)));
      if (qrAmountDisplay) {
        ctx.fillStyle = '#000000';
        ctx.font = `800 ${Math.max(5.2, Math.round(7.6 * fontScale))}px ${mainFont}`;
        ctx.fillText(fitText(qrAmountDisplay, boxW - 4), qx + boxW / 2, curQrY);
        curQrY += qrCompactStep;
      }
      if (qrPayeeDisplay) {
        ctx.font = `700 ${Math.max(4.8, Math.round(6.8 * fontScale))}px ${mainFont}`;
        ctx.fillText(fitText(qrPayeeDisplay, boxW - 4), qx + boxW / 2, curQrY);
        curQrY += qrCompactStep;
      }
      if (qrUpiDisplay) {
        ctx.font = `600 ${Math.max(4.6, Math.round(6.4 * fontScale))}px ${monoFont}`;
        ctx.fillText(fitText(qrUpiDisplay, boxW - 4), qx + boxW / 2, curQrY);
        curQrY += qrCompactStep;
      }
      if (qrSubDisplay) {
        ctx.fillStyle = '#000000';
        ctx.font = `500 ${Math.max(4.4, Math.round(5.8 * fontScale))}px ${mainFont}`;
        ctx.fillText(fitText(qrSubDisplay, boxW - 4), qx + boxW / 2, curQrY);
      }
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'left';
    }
  }

  const sigLabelFontPx = Math.max(6, Math.round(12 * fontScale));
  ctx.font = `900 ${sigLabelFontPx}px ${mainFont}`;
  const sigLabelMeasureW = ctx.measureText(sigLabel).width;
  const footTextY = footerY + Math.max(Math.round(billStampSpaceMm * pxPerMm) + 8, qrCardH - Math.round(22 * Math.max(0.65, fontScale)));

  if (showSig) {
    const sigBoxW = Math.min(
      contentW * 0.44,
      Math.max(120, Math.round(195 * autoScale.scale), Math.ceil(sigLabelMeasureW + 16))
    );
    const sigX =
      sigPos === 'left'
        ? leftPx
        : sigPos === 'center'
        ? leftPx + Math.round((contentW - sigBoxW) / 2)
        : rightPx - sigBoxW;
    const sigCenterX = sigX + sigBoxW / 2;
    if (billPageSetup?.showSignatureImage && billPageSetup?.signatureImageDataUrl) {
      const sigImg = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = billPageSetup.signatureImageDataUrl!;
      });
      if (sigImg && sigImg.naturalWidth > 0 && sigImg.naturalHeight > 0) {
        const maxSigH = Math.max(
          16,
          Math.round(
            Math.max(6, Math.min(32, billPageSetup.signatureImageHeightMm || 14)) *
              pxPerMm *
              Math.max(0.55, autoScale.scale)
          )
        );
        const maxSigW = Math.max(40, sigBoxW - 6);
        const ratio = Math.min(maxSigW / sigImg.naturalWidth, maxSigH / sigImg.naturalHeight);
        const drawW = Math.max(12, Math.round(sigImg.naturalWidth * ratio));
        const drawH = Math.max(8, Math.round(sigImg.naturalHeight * ratio));
        ctx.drawImage(sigImg, sigCenterX - drawW / 2, footTextY + 2 - drawH, drawW, drawH);
      }
    }
    if (showBorders) {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = lineW;
      ctx.beginPath();
      ctx.moveTo(sigX, footTextY + 4);
      ctx.lineTo(sigX + sigBoxW, footTextY + 4);
      ctx.stroke();
    }
    ctx.fillStyle = '#000000';
    ctx.font = `900 ${Math.max(6, Math.round(12 * fontScale))}px ${mainFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(fitText(sigLabel, sigBoxW), sigCenterX, footTextY + 8);
    if (signatoryDisplay) {
      ctx.fillStyle = '#111827';
      ctx.font = `500 ${Math.max(5.5, Math.round(11 * fontScale))}px ${mainFont}`;
      ctx.fillText(fitText(signatoryDisplay, sigBoxW), sigCenterX, footTextY + Math.round(22 * Math.max(0.65, fontScale)));
    }
    ctx.textAlign = 'left';
  }

  if (showThankYou) {
    const thankYouY = Math.min(
      pxH - bottomMarginPx - Math.round(12 * Math.max(0.65, fontScale)),
      Math.max(
        footerY + (hasQr ? qrCardH + 10 : 0),
        footTextY + (signatoryDisplay ? Math.round(36 * Math.max(0.65, fontScale)) : Math.round(22 * Math.max(0.65, fontScale)))
      )
    );
    ctx.fillStyle = '#111827';
    ctx.font = `600 ${Math.max(6, Math.round(12 * fontScale))}px ${mainFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(fitText(thankYouMsg, contentW * 0.9), leftPx + contentW / 2, thankYouY);
    ctx.textAlign = 'left';
  }

  if (invoice.status === 'Cancelled') {
    ctx.save();
    ctx.translate(pxW / 2, pxH / 2);
    ctx.rotate(-0.22);
    ctx.strokeStyle = 'rgba(185, 28, 28, 0.28)';
    ctx.lineWidth = Math.max(2, 5 * autoScale.scale);
    ctx.strokeRect(-140 * autoScale.scale, -34 * autoScale.scale, 280 * autoScale.scale, 68 * autoScale.scale);
    ctx.fillStyle = 'rgba(185, 28, 28, 0.28)';
    ctx.font = `900 ${Math.max(18, Math.round(40 * autoScale.scale))}px ${mainFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CANCELLED', 0, 0);
    ctx.restore();
  }

  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const bytes = await assemblePdfWithPdfLib(
    [
      {
        jpegBytes: decodeDataUrlBytes(jpegDataUrl) || dataUrlToUint8Array(jpegDataUrl),
        widthPx: pxW,
        heightPx: pxH,
        widthPt,
        heightPt,
      },
    ],
    {
      title: `Bill #${invoice.billNumber} - ${patientDisplayName}`,
      subject: 'Pathology Laboratory Official Bill / Receipt',
      author: settings.labName || 'PathoLab Pro',
    }
  );
  const pdfCopy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return {
    blob: new Blob([pdfCopy], { type: 'application/pdf' }),
    bytes,
    filename: buildPatientDocumentFilename({
      patientName: invoice.patientName || patient.fullName,
      dateStr: invoice.billDate || patient.reportDate || patient.sampleCollectionDate,
      ext: 'pdf',
      isBill: true,
    }),
  };
}
