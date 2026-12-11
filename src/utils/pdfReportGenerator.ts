import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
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
import { getDisplayTestName } from './testDisplay';
import { capitalizeFirstLetter, capitalizeProperly } from './textFormatting';
import { APP_VERSION } from './appVersion';

/**
 * Resolve Reference Range strictly respecting historical snapshots:
 * If a legacy saved report row has NO saved normalRange snapshot, NEVER backfill from today's TestMaster;
 * return explicit warning string so historical truth stays protected.
 */
export function resolveHistoricalReportRange(
  resultItem: Pick<TestResultValue, 'normalRange' | 'testId'>,
  gender: 'Male' | 'Female' | 'Other',
  ageYears?: number,
  _master?: TestParameter
): string {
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
  patient: { patientId?: string },
  billNumber?: string,
  source: PrintPageSettings['barcodeValueSource'] = 'pid'
): { value: string; labelPrefix: string } {
  if (source === 'bill' && billNumber) {
    return { value: billNumber, labelPrefix: `BILL #${billNumber}` };
  }
  if (source === 'sample') {
    const pid = patient.patientId || '1';
    return { value: `SMP-${pid}`, labelPrefix: `SMP-${pid}` };
  }
  const pid = patient.patientId || '1';
  return { value: pid, labelPrefix: `PID #${pid}` };
}

export function resolvePdfCssFontStack(fontFamily?: PrintPageSettings['fontFamily']): string {
  switch (fontFamily) {
    case 'Noto Sans Devanagari':
      return '"Noto Sans Devanagari", "Mukta", "Nirmala UI", Arial, sans-serif';
    case 'Georgia':
      return 'Georgia, "Times New Roman", "Noto Serif", serif';
    case 'Calibri':
      return 'Calibri, "Segoe UI", Arial, "Noto Sans", sans-serif';
    case 'Times New Roman':
      return '"Times New Roman", Times, Georgia, serif';
    case 'Arial':
    default:
      return 'Arial, Helvetica, "Segoe UI", "Noto Sans", "Noto Sans Devanagari", sans-serif';
  }
}

export const CBC_CANONICAL_ORDER: string[] = [
  'cbc-hb',
  'cbc-rbc',
  'cbc-pcv',
  'cbc-mcv',
  'cbc-mch',
  'cbc-mchc',
  'cbc-rdw-cv',
  'cbc-rdw',
  'cbc-wbc',
  'cbc-neutrophils',
  'cbc-neut',
  'cbc-lymphocytes',
  'cbc-lymph',
  'cbc-monocytes',
  'cbc-mono',
  'cbc-eosinophils',
  'cbc-eos',
  'cbc-basophils',
  'cbc-baso',
  'cbc-3part-lymph',
  'cbc-3part-mid',
  'cbc-3part-gran',
  'cbc-anc',
  'cbc-alc',
  'cbc-aec',
  'cbc-amc',
  'cbc-abc',
  'cbc-platelets',
  'cbc-mpv',
  'cbc-plcc',
  'cbc-pbs-rbc',
  'cbc-pbs-wbc',
  'cbc-pbs-platelet',
  'cbc-ps',
  'cbc-esr',
  'cbc-retic',
  'cbc-rpi',
];

export function getCbcCanonicalRank(testId: string): number {
  const idx = CBC_CANONICAL_ORDER.indexOf(String(testId || '').toLowerCase());
  return idx >= 0 ? idx : 999;
}

export function getHematologySubSectionHeading(
  testId: string,
  testName: string,
  category: string
): string | null {
  const catLower = String(category || '').toLowerCase();
  if (
    !catLower.includes('cbc') &&
    !catLower.includes('haematology') &&
    !catLower.includes('hematology') &&
    !catLower.includes('blood count')
  ) {
    return null;
  }
  const idLower = String(testId || '').toLowerCase();
  const nameLower = String(testName || '').toLowerCase().trim();

  // Check Peripheral Blood Smear FIRST so pbs-rbc/pbs-wbc/pbs-platelet never match generic RBC/WBC/Platelet rules
  if (
    idLower.includes('pbs') ||
    idLower === 'cbc-ps' ||
    idLower.includes('smear') ||
    nameLower.includes('morphology') ||
    nameLower.includes('peripheral blood smear') ||
    nameLower.includes('on smear')
  ) {
    return 'PERIPHERAL BLOOD SMEAR';
  }

  if (
    idLower.includes('pcv') ||
    idLower.includes('mcv') ||
    idLower.includes('mch') ||
    idLower.includes('rdw') ||
    nameLower.includes('hematocrit') ||
    nameLower.includes('hct') ||
    nameLower.includes('mcv') ||
    nameLower.includes('mch') ||
    nameLower.includes('rdw')
  ) {
    return 'RBC INDICES';
  }
  if (
    idLower === 'cbc-wbc' ||
    nameLower.includes('total wbc') ||
    nameLower.includes('tlc') ||
    nameLower === 'wbc count' ||
    nameLower === 'wbc'
  ) {
    return 'LEUCOCYTE COUNT';
  }
  if (
    idLower.includes('neut') ||
    idLower.includes('lymph') ||
    idLower.includes('mono') ||
    idLower.includes('eos') ||
    idLower.includes('baso') ||
    idLower.includes('3part') ||
    idLower.includes('anc') ||
    idLower.includes('alc') ||
    idLower.includes('aec') ||
    idLower.includes('amc') ||
    idLower.includes('abc') ||
    nameLower.includes('neutrophil') ||
    nameLower.includes('lymphocyte') ||
    nameLower.includes('monocyte') ||
    nameLower.includes('eosinophil') ||
    nameLower.includes('basophil')
  ) {
    return 'DIFFERENTIAL LEUCOCYTE COUNT';
  }
  // Check Platelet Indices BEFORE Platelet Count
  if (
    idLower.includes('mpv') ||
    idLower.includes('plcc') ||
    idLower.includes('pdw') ||
    idLower.includes('pct') ||
    nameLower.includes('mpv') ||
    nameLower.includes('p-lcc') ||
    nameLower.includes('platelet large') ||
    nameLower.includes('pdw') ||
    nameLower.includes('plateletcrit')
  ) {
    return 'PLATELET INDICES';
  }
  if (idLower.includes('platelet') || nameLower.includes('platelet')) {
    return 'PLATELET COUNT';
  }
  if (idLower.includes('esr') || nameLower.includes('sedimentation')) {
    return 'ERYTHROCYTE SEDIMENTATION RATE';
  }
  return null;
}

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
      if (master?.criticalLow !== undefined && num <= master.criticalLow) return 'L';
      if (master?.criticalHigh !== undefined && num >= master.criticalHigh) return 'H';
      if (master?.minNormal !== undefined && num < master.minNormal) return 'L';
      if (master?.maxNormal !== undefined && num > master.maxNormal) return 'H';
      const rangeMatch = String(resultItem.normalRange || '').match(
        /(\d+(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:\.\d+)?)/i
      );
      if (rangeMatch) {
        const low = parseFloat(rangeMatch[1]);
        const high = parseFloat(rangeMatch[2]);
        if (!isNaN(low) && num < low) return 'L';
        if (!isNaN(high) && num > high) return 'H';
      }
    }
    return 'H';
  }
  return null;
}

export function buildWhatsAppReportText(
  report: PatientLabReport,
  settings: LabSettings,
  results: TestResultValue[],
  testMasters: TestParameter[]
): string {
  const { patient } = report;
  const cleanName = capitalizeProperly(patient.fullName || 'Patient');
  const cleanDoc = capitalizeProperly(
    (patient.referringDoctor || 'Self').replace('/ स्वतः', '').trim() || 'Self'
  );
  const ageGender = `${patient.age || '-'} ${
    patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit
  } / ${patient.gender}`;
  const dateStr = patient.reportDate || patient.sampleCollectionDate || '';

  const lines = [
    `*${settings.labName || 'PathoLab Pro'}*`,
    settings.phone ? `Contact: ${settings.phone}` : '',
    '--------------------------------',
    '*PATHOLOGY REPORT*',
    `Patient Name: *${cleanName}*`,
    `Patient ID: *#${patient.patientId}*`,
    `Date: ${dateStr}`,
    `Age / Sex: ${ageGender}`,
    `Ref. Doctor: ${cleanDoc}`,
    '--------------------------------',
  ].filter(Boolean);

  const grouped = new Map<string, TestResultValue[]>();
  results.forEach((item) => {
    const cat = item.category || 'Clinical Investigations';
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat)!.push(item);
  });

  const useShort = settings.useShortTestNames !== false;
  grouped.forEach((items, cat) => {
    lines.push(`\n*${capitalizeProperly(cat)}*`);
    let lastSub: string | null = null;
    items.forEach((item) => {
      const subHead = getHematologySubSectionHeading(item.testId, item.testName, cat);
      if (subHead && subHead !== lastSub) {
        lastSub = subHead;
        lines.push(`_${subHead}_`);
      }
      const flag = getPrintFlagSymbol(item, testMasters);
      const flagTag = flag ? ` *[${flag}]*` : '';
      const unitStr = item.unit && item.unit !== '-' ? ` ${item.unit}` : '';
      const refStr = item.normalRange && item.normalRange !== '-' ? ` (Ref: ${item.normalRange})` : '';
      const dispName = getDisplayTestName(item.testId, item.testName, useShort);
      lines.push(`• ${capitalizeProperly(dispName)}: *${item.result || '-'}${unitStr}*${flagTag}${refStr}`);
    });
  });

  if (patient.clinicalHistory?.trim()) {
    lines.push(`\nClinical Notes: ${capitalizeFirstLetter(patient.clinicalHistory.trim())}`);
  }
  if (report.overallInterpretation?.trim()) {
    lines.push(`\nRemarks: ${capitalizeFirstLetter(report.overallInterpretation.trim())}`);
  }
  lines.push('\n_Please correlate clinically with your physician._');
  return lines.join('\n');
}

function drawCanvasBarcode(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  height: number,
  label: string,
  targetWidth = 250
): void {
  const clean = (value || '1').trim();
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 2;
  bars.push({ x: cursor, w: 2 });
  cursor += 4;
  bars.push({ x: cursor, w: 1 });
  cursor += 3;

  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    for (let b = 0; b < 4; b++) {
      const w = ((code >> b) & 1) === 1 ? 3 : 1.5;
      bars.push({ x: cursor, w });
      const gap = (((code >> (b + 1)) ^ i) & 1) === 1 ? 2.5 : 1.5;
      cursor += w + gap;
    }
  }
  bars.push({ x: cursor, w: 1 });
  cursor += 2.5;
  bars.push({ x: cursor, w: 2.5 });
  cursor += 2;

  const scale = targetWidth / Math.max(24, cursor);
  ctx.save();
  ctx.fillStyle = '#000000';
  bars.forEach((bar) => {
    ctx.fillRect(x + bar.x * scale, y, Math.max(1.5, bar.w * scale), height);
  });
  if (label) {
    ctx.font = '700 18px "Noto Sans Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + targetWidth / 2, y + height + 18);
  }
  ctx.restore();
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

  const leftPx = Math.max(8, pageConfig.marginLeftMm || 10) * 6;
  const rightPx = Math.max(8, pageConfig.marginRightMm || 10) * 6;
  const contentW = pxW - leftPx - rightPx;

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
      filename: `PathoLab_Report_PID${patient.patientId || '1'}_${safeName}.pdf`,
    };
  }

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
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';

    let y = Math.max(6, pageConfig.marginTopMm || 8) * 6;
    const headerHeightPx = Math.max(8, pageConfig.headerHeightMm ?? 20) * 6;

    if (pageConfig.showLabHeader) {
      const headerStart = y;
      ctx.fillStyle = '#000000';
      ctx.font = `900 ${Math.round(32 * headerScale)}px ${mainFont}`;
      ctx.fillText(String(settings.labName || 'PATHOLOGY LABORATORY').toUpperCase(), leftPx, y);
      y += Math.round(38 * headerScale);

      if (settings.tagline) {
        ctx.fillStyle = '#111827';
        ctx.font = `700 ${Math.round(17 * headerScale)}px ${mainFont}`;
        ctx.fillText(settings.tagline, leftPx, y);
        y += Math.round(22 * headerScale);
      }

      ctx.font = `500 ${Math.round(16 * headerScale)}px ${mainFont}`;
      ctx.fillText(`${settings.address || ''} • Contact: ${settings.phone || ''}`, leftPx, y);
      y += Math.round(21 * headerScale);

      ctx.font = `500 ${Math.round(15 * headerScale)}px ${monoFont}`;
      const regLine = `Reg: ${settings.regNumber || '-'} ${
        settings.gstin ? `| GSTIN: ${settings.gstin}` : ''
      } | Email: ${settings.email || '-'}`;
      ctx.fillText(regLine, leftPx, y);
      y += Math.round(21 * headerScale);
      y = Math.max(y, headerStart + headerHeightPx);

      if (pageConfig.showHeaderDivider !== false) {
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(leftPx, y);
        ctx.lineTo(leftPx + contentW, y);
        ctx.stroke();
      }
      y += 12;
    } else {
      y += Math.max(headerHeightPx, (pageConfig.marginTopMm || 10) * 6);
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

    if (showPatientBlock) {
      const colLeft = leftPx;
      const colRight = leftPx + Math.round(contentW * 0.56);
      const pName = capitalizeProperly(patient.fullName || '-');
      const pDoc = capitalizeProperly(
        (patient.referringDoctor || 'Self').replace('/ स्वतः', '').trim() || 'Self'
      );
      const ageSex = `${patient.age || '-'} ${
        patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit
      } / ${patient.gender}`;
      const pDate = patient.reportDate || patient.sampleCollectionDate || '-';
      let yL = y;
      let yR = y;

      ctx.fillStyle = '#111827';
      ctx.font = `600 19px ${mainFont}`;
      ctx.fillText('Patient Name: ', colLeft, yL);
      const lblW = ctx.measureText('Patient Name: ').width;
      ctx.fillStyle = '#000000';
      ctx.font = `700 20px ${mainFont}`;
      ctx.fillText(pName, colLeft + lblW, yL);
      yL += 28;

      ctx.fillStyle = '#111827';
      ctx.font = `600 19px ${mainFont}`;
      ctx.fillText('Ref. Doctor: ', colLeft, yL);
      const docLblW = ctx.measureText('Ref. Doctor: ').width;
      ctx.fillStyle = '#000000';
      ctx.font = `700 19px ${mainFont}`;
      ctx.fillText(pDoc, colLeft + docLblW, yL);
      yL += 30;

      if (pageConfig.showQRCode !== false) {
        const bc = resolveBarcodeValue(patient, report.billing?.billNumber, pageConfig.barcodeValueSource || 'pid');
        drawCanvasBarcode(
          ctx,
          bc.value,
          colLeft,
          yL,
          largeBarcode ? 44 : 32,
          pageConfig.showBarcodeLabel === false ? '' : bc.labelPrefix,
          largeBarcode ? 255 : 155
        );
        yL += largeBarcode ? 66 : 54;
      }

      ctx.fillStyle = '#111827';
      ctx.font = `600 19px ${mainFont}`;
      ctx.fillText('Patient ID: ', colRight, yR);
      const pidW = ctx.measureText('Patient ID: ').width;
      ctx.fillStyle = '#000000';
      ctx.font = `700 20px ${monoFont}`;
      ctx.fillText(`#${patient.patientId || '1'}`, colRight + pidW, yR);
      yR += 28;

      ctx.fillStyle = '#111827';
      ctx.font = `600 19px ${mainFont}`;
      ctx.fillText('Date: ', colRight, yR);
      const dateW = ctx.measureText('Date: ').width;
      ctx.fillStyle = '#000000';
      ctx.font = `700 19px ${mainFont}`;
      ctx.fillText(pDate, colRight + dateW, yR);
      yR += 28;

      ctx.fillStyle = '#111827';
      ctx.font = `600 19px ${mainFont}`;
      ctx.fillText('Age / Sex: ', colRight, yR);
      const sexW = ctx.measureText('Age / Sex: ').width;
      ctx.fillStyle = '#000000';
      ctx.font = `700 19px ${mainFont}`;
      ctx.fillText(ageSex, colRight + sexW, yR);
      yR += 32;

      y = Math.max(yL, yR) + 8;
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

    const wName = (pageConfig.testNameColWidthPct || 42) / 100;
    const wRes = (pageConfig.resultColWidthPct || 16) / 100;
    const wUnit = (pageConfig.unitColWidthPct || 15) / 100;
    const wTot = wName + wRes + wUnit + (pageConfig.rangeColWidthPct || 27) / 100;

    const colNameW = Math.round((wName / wTot) * contentW);
    const colResW = Math.round((wRes / wTot) * contentW);
    const colUnitW = Math.round((wUnit / wTot) * contentW);

    const xName = leftPx;
    const xRes = leftPx + colNameW + 4;
    const xUnit = leftPx + colNameW + colResW + 6;
    const xRange = leftPx + colNameW + colResW + colUnitW + 6;
    const footerLimitY = pxH - (Math.max(10, pageConfig.footerHeightMm ?? 16) * 6 + 75);

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(leftPx, y);
    ctx.lineTo(leftPx + contentW, y);
    ctx.stroke();
    y += 6;

    ctx.fillStyle = '#000000';
    ctx.font = `700 18px ${mainFont}`;
    ctx.fillText('Test Description', xName + 2, y);
    ctx.fillText('Result', xRes, y);
    ctx.fillText('Unit', xUnit, y);
    ctx.fillText('Biological Reference Range', xRange, y);
    y += 24;

    ctx.beginPath();
    ctx.moveTo(leftPx, y);
    ctx.lineTo(leftPx + contentW, y);
    ctx.stroke();
    y += 10;

    ctx.fillStyle = '#000000';
    ctx.font = `700 20px ${mainFont}`;
    ctx.textAlign = 'center';
    const centerX = leftPx + contentW / 2;
    ctx.fillText(reportBanner, centerX, y);
    const bannerW = ctx.measureText(reportBanner).width;
    ctx.beginPath();
    ctx.lineWidth = 1.5;
    ctx.moveTo(centerX - bannerW / 2, y + 23);
    ctx.lineTo(centerX + bannerW / 2, y + 23);
    ctx.stroke();
    ctx.textAlign = 'left';
    y += 30;

    for (const block of page.profiles) {
      if (y > footerLimitY - 45) break;
      const catTitle = String(block.category || '')
        .replace(/\s*\(CBC\)\s*/i, '')
        .trim()
        .toUpperCase();
      ctx.fillStyle = '#000000';
      ctx.font = `700 18px ${mainFont}`;
      ctx.fillText(catTitle, xName + 2, y);
      const catW = ctx.measureText(catTitle).width;
      ctx.beginPath();
      ctx.lineWidth = 1.2;
      ctx.moveTo(xName + 2, y + 21);
      ctx.lineTo(xName + 2 + catW, y + 21);
      ctx.stroke();
      y += 26;

      let lastSubHead: string | null = null;
      for (const item of block.tests) {
        if (y > footerLimitY) break;
        const flag = getPrintFlagSymbol(item, testMasters);
        const isAbn = flag !== null;
        const master = testMasters.find((m) => m.id === item.testId);
        const patientAgeYears = parsePatientAgeYears(patient.age, patient.ageUnit);
        const rangeStr = resolveHistoricalReportRange(item, patient.gender, patientAgeYears, master);
        const subHead =
          pageConfig.subGroupHematology === false
            ? null
            : getHematologySubSectionHeading(item.testId, item.testName, block.category);

        if (subHead && subHead !== lastSubHead) {
          lastSubHead = subHead;
          y += 4;
          ctx.fillStyle = '#000000';
          ctx.font = `700 17px ${mainFont}`;
          drawTrackedText(ctx, subHead, xName + 2, y, trackingPx);
          const subW = ctx.measureText(subHead).width;
          ctx.beginPath();
          ctx.lineWidth = 1.1;
          ctx.moveTo(xName + 2, y + 19);
          ctx.lineTo(xName + 2 + subW, y + 19);
          ctx.stroke();
          y += 24;
        }

        const isAdded = Boolean(item.addedInsideProfile && pageConfig.markAddedProfileTests !== false);
        ctx.fillStyle = '#000000';
        ctx.font = isAdded ? `700 ${nameFontPx}px ${mainFont}` : `600 ${nameFontPx}px ${mainFont}`;
        const dispTest = `${capitalizeProperly(getDisplayTestName(item.testId, item.testName, useShort) || '-')}${
          isAdded ? ' *' : ''
        }`;
        const nameLines = wrapCanvasText(ctx, dispTest, colNameW - 10);
        nameLines.forEach((line, idx) => {
          drawTrackedText(ctx, line, xName + 2, y + idx * rowStepPx, trackingPx);
        });

        ctx.fillStyle = isAbn ? '#000000' : '#111827';
        ctx.font = isAbn ? `900 ${resFontPx}px ${mainFont}` : `400 ${nameFontPx}px ${mainFont}`;
        const resDisplay = `${item.result || '-'}${flag ? `  ${flag}` : ''}`;
        drawTrackedText(ctx, resDisplay, xRes, y, trackingPx);

        ctx.fillStyle = '#111827';
        ctx.font = `400 ${unitFontPx}px ${mainFont}`;
        const unitDisplay =
          item.unit && item.unit !== '-' ? item.unit : item.testId.startsWith('cbc-pbs') ? '' : '-';
        ctx.fillText(unitDisplay, xUnit, y);

        ctx.fillStyle = '#000000';
        ctx.font = `400 ${unitFontPx}px ${mainFont}`;
        const rangeLines = wrapCanvasText(ctx, rangeStr || '-', contentW - (xRange - leftPx) - 4);
        rangeLines.slice(0, 2).forEach((line, idx) => {
          ctx.fillText(line, xRange, y + idx * Math.round(20 * fontScale * lineScale));
        });

        let rowH = Math.max(nameLines.length, Math.min(2, rangeLines.length)) * rowStepPx + Math.max(2, Math.round(3 * lineScale));

        if (
          pageConfig.showTestNotes &&
          item.customNote?.trim() &&
          !item.customNote.includes('ऑटो-कॅल्क्युलेटेड') &&
          !/[\u0900-\u097F]/.test(item.customNote)
        ) {
          ctx.fillStyle = '#111827';
          ctx.font = `400 ${Math.round(15 * fontScale)}px ${mainFont}`;
          const noteLines = wrapCanvasText(
            ctx,
            `Note: ${capitalizeFirstLetter(item.customNote.trim())}`,
            colNameW - 10
          );
          noteLines.slice(0, 2).forEach((line, idx) => {
            ctx.fillText(line, xName + 2, y + rowH + idx * 18);
          });
          rowH += Math.min(2, noteLines.length) * 18 + 3;
        }
        y += rowH;
      }
      y += 6;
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
        wrapCanvasText(ctx, capitalizeFirstLetter(patient.clinicalHistory.trim()), innerW)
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
        wrapCanvasText(ctx, capitalizeFirstLetter(report.overallInterpretation.trim()), innerW)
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

    const footerHeightPx = Math.max(8, pageConfig.footerHeightMm ?? 16) * 6;
    const footerLineY = pxH - (pageConfig.marginBottomMm || 8) * 6 - footerHeightPx - 32;

    if (pageConfig.showFooterDivider !== false) {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(leftPx, footerLineY);
      ctx.lineTo(leftPx + contentW, footerLineY);
      ctx.stroke();
    }

    const sigY = footerLineY + Math.max(14, footerHeightPx * 0.45);
    const activeSigs = storedSignatories.filter(
      (s) =>
        selectedSignatoryIds.includes(s.id) &&
        (s.role !== 'Pathologist' || pageConfig.showPathologist) &&
        (s.role !== 'Lab Technician' || pageConfig.showTechnician)
    );
    const leftSig =
      activeSigs[0] ||
      (pageConfig.showTechnician
        ? { name: technicianName, designation: 'Lab Technologist', qualification: '' }
        : null);
    const rightSig =
      activeSigs[1] ||
      (pageConfig.showPathologist
        ? { name: pathologistName, designation: pathologistDegree, qualification: '' }
        : null);

    if (leftSig) {
      if (!leaveBlankSignature) {
        ctx.fillStyle = '#111827';
        ctx.font = `italic 18px ${mainFont}`;
        ctx.fillText(`[${leftSig.name}]`, leftPx + 12, sigY - 26);
      }
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(leftPx, sigY);
      ctx.lineTo(leftPx + 210, sigY);
      ctx.stroke();
      ctx.fillStyle = '#000000';
      ctx.font = `900 18px ${mainFont}`;
      ctx.fillText(leftSig.name, leftPx, sigY + 6);
      ctx.font = `400 16px ${mainFont}`;
      ctx.fillText(
        `${leftSig.designation || ''} ${leftSig.qualification ? `(${leftSig.qualification})` : ''}`.trim(),
        leftPx,
        sigY + 28
      );
    }

    if (pageConfig.showPageNumbers !== false) {
      const pageTxt = formatReportPageNumber(page.pageNumber, totalPages, pageConfig.pageNumberFormat || 'Page X of Y');
      const pos = pageConfig.pageNumberPosition || 'bottom-center';
      ctx.fillStyle = '#111827';
      ctx.font = `700 17px ${monoFont}`;
      if (pos === 'top-right') {
        ctx.textAlign = 'right';
        ctx.fillText(pageTxt, leftPx + contentW, Math.max(16, (pageConfig.marginTopMm || 8) * 3));
      } else if (pos === 'bottom-right') {
        ctx.textAlign = 'right';
        ctx.fillText(pageTxt, leftPx + contentW, footerLineY - 24);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(pageTxt, leftPx + contentW / 2, sigY + 10);
      }
      ctx.textAlign = 'left';
    }

    if (rightSig) {
      const rx = leftPx + contentW - 220;
      if (!leaveBlankSignature) {
        ctx.fillStyle = '#111827';
        ctx.font = `italic 18px ${mainFont}`;
        ctx.fillText(`[${rightSig.name}]`, rx + 12, sigY - 26);
      }
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(rx, sigY);
      ctx.lineTo(leftPx + contentW, sigY);
      ctx.stroke();
      ctx.fillStyle = '#000000';
      ctx.font = `900 18px ${mainFont}`;
      ctx.fillText(rightSig.name, rx, sigY + 6);
      ctx.font = `400 16px ${mainFont}`;
      ctx.fillText(
        `${rightSig.designation || ''} ${rightSig.qualification ? `(${rightSig.qualification})` : ''}`.trim(),
        rx,
        sigY + 28
      );
    }

    if (pageConfig.showDisclaimer) {
      const disc =
        pageConfig.disclaimerText?.trim() && !/[\u0900-\u097F]/.test(pageConfig.disclaimerText)
          ? pageConfig.disclaimerText.trim()
          : 'Laboratory results should be correlated clinically. Please contact the lab for any clarification. • Authorized Computer Generated Report';
      ctx.fillStyle = '#111827';
      ctx.font = `400 15px ${mainFont}`;
      ctx.textAlign = 'center';
      ctx.fillText(disc.slice(0, 130), leftPx + contentW / 2, pxH - (pageConfig.marginBottomMm || 12) * 6 - 14);
      ctx.textAlign = 'left';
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

  const pdfBytes = await assemblePdfWithPdfLib(pageImages, {
    title: `${capitalizeProperly(patient.fullName || 'Patient')} - Pathology Report (PID #${patient.patientId || '1'})`,
    subject: `Pathology Lab Report - ${patient.reportDate || ''}`,
    author: settings.labName || 'PathoLab Pro',
  });
  const pdfCopy = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer;
  const blob = new Blob([pdfCopy], { type: 'application/pdf' });
  const safeName = (patient.fullName || 'Patient').replace(/[^a-zA-Z0-9\u0900-\u097F_-]+/g, '_');
  return {
    blob,
    bytes: pdfBytes,
    filename: `PathoLab_Report_PID${patient.patientId || '1'}_${safeName}.pdf`,
  };
}

export async function generateInvoicePdf(params: {
  report: PatientLabReport;
  invoice: LabInvoice;
  settings: LabSettings;
  billRows: Array<{ srNo: number; name: string; subtext?: string; rate: number; qty: number; amount: number }>;
  amountInWords: string;
  pageConfig?: Partial<PrintPageSettings>;
}): Promise<{ blob: Blob; bytes: Uint8Array; filename: string }> {
  const { report, invoice, settings, billRows, amountInWords, pageConfig } = params;
  const { patient } = report;

  const isA4 = pageConfig?.pageSize === 'A4';
  const mmToPt = 2.83465;
  const pageWidthMm = isA4 ? 210 : 148;
  const pageHeightMm = isA4 ? 297 : 210;
  const widthPt = pageWidthMm * mmToPt;
  const heightPt = pageHeightMm * mmToPt;
  const pxW = Math.round(pageWidthMm * 6);
  const pxH = Math.round(pageHeightMm * 6);
  const leftPx = 48;
  const contentW = pxW - 96;
  const mainFont = resolvePdfCssFontStack(pageConfig?.fontFamily);
  const monoFont = 'Arial, Helvetica, sans-serif';
  const trackingPx = Number(pageConfig?.letterSpacingPx || 0);

  if (typeof document === 'undefined') {
    const bytes = await generateSelectableVectorPdfTestSample({
      title: `${settings.labName || 'PATHOLOGY LAB'} — OFFICIAL BILL #${invoice.billNumber}`,
      lines: [
        `Bill No: #${invoice.billNumber} | Date: ${invoice.billDate}`,
        `Patient: ${patient.fullName} (PID #${patient.patientId}) | Gender: ${patient.gender}`,
        ...billRows.map((r) => `${r.srNo}. ${r.name}  x${r.qty}  Rs.${r.amount}`),
        `Net Payable: Rs.${invoice.netPayable} | Paid: Rs.${invoice.paidAmount} | Balance: Rs.${invoice.balanceAmount}`,
        `In Words: ${amountInWords}`,
      ],
    });
    const safeBill = (invoice.billNumber || patient.patientId || 'Bill').replace(/[^a-zA-Z0-9_-]+/g, '_');
    return {
      bytes,
      blob: new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
        type: 'application/pdf',
      }),
      filename: `PathoLab_Bill_${safeBill}_${(patient.fullName || 'Patient').replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`,
    };
  }

  const canvas = document.createElement('canvas');
  canvas.width = pxW;
  canvas.height = pxH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, pxW, pxH);
  ctx.textBaseline = 'top';

  let y = 44;
  ctx.fillStyle = '#000000';
  ctx.font = `900 ${isA4 ? 30 : 24}px ${mainFont}`;
  drawTrackedText(ctx, String(settings.labName || 'PATHOLOGY LABORATORY').toUpperCase(), leftPx, y, trackingPx);
  y += isA4 ? 36 : 28;
  ctx.font = `600 16px ${mainFont}`;
  ctx.fillStyle = '#111827';
  ctx.fillText(`${settings.address || ''} • Tel: ${settings.phone || ''}`, leftPx, y);
  y += 22;

  ctx.fillStyle = '#000000';
  ctx.font = `900 18px ${monoFont}`;
  ctx.fillText(`BILL / RECEIPT #${invoice.billNumber}`, leftPx, y);
  ctx.textAlign = 'right';
  ctx.fillText(`Date: ${invoice.billDate || patient.reportDate || '-'}`, leftPx + contentW, y);
  ctx.textAlign = 'left';
  y += 26;

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(leftPx, y);
  ctx.lineTo(leftPx + contentW, y);
  ctx.stroke();
  y += 14;

  ctx.font = `700 18px ${mainFont}`;
  ctx.fillText(`Patient: ${capitalizeProperly(patient.fullName || '-')}`, leftPx, y);
  ctx.textAlign = 'right';
  ctx.fillText(`PID: #${patient.patientId || '1'}`, leftPx + contentW, y);
  ctx.textAlign = 'left';
  y += 26;

  ctx.font = `600 16px ${mainFont}`;
  ctx.fillText(
    `Age / Sex: ${patient.age || '-'} ${patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit} / ${patient.gender}`,
    leftPx,
    y
  );
  y += 26;

  const billScaleLarge = (pageConfig?.billBarcodeScale || 'standard') === 'large';
  drawCanvasBarcode(
    ctx,
    invoice.billNumber || patient.patientId || '1',
    leftPx,
    y,
    billScaleLarge ? 38 : 28,
    pageConfig?.showBarcodeLabel === false ? '' : `BILL #${invoice.billNumber}`,
    billScaleLarge ? 240 : 170
  );
  y += billScaleLarge ? 62 : 52;

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(leftPx, y);
  ctx.lineTo(leftPx + contentW, y);
  ctx.stroke();
  y += 8;

  ctx.font = `800 16px ${mainFont}`;
  ctx.fillText('Sr', leftPx, y);
  ctx.fillText('Particulars', leftPx + 42, y);
  ctx.textAlign = 'right';
  ctx.fillText('Amount', leftPx + contentW, y);
  ctx.textAlign = 'left';
  y += 24;

  ctx.beginPath();
  ctx.moveTo(leftPx, y);
  ctx.lineTo(leftPx + contentW, y);
  ctx.stroke();
  y += 10;

  ctx.font = `500 16px ${mainFont}`;
  for (const row of billRows) {
    if (y > pxH - 220) break;
    ctx.fillText(String(row.srNo), leftPx, y);
    drawTrackedText(ctx, row.name.slice(0, 48), leftPx + 42, y, trackingPx);
    ctx.textAlign = 'right';
    ctx.fillText(`Rs.${row.amount}`, leftPx + contentW, y);
    ctx.textAlign = 'left';
    y += 26;
  }

  y += 12;
  ctx.beginPath();
  ctx.moveTo(leftPx, y);
  ctx.lineTo(leftPx + contentW, y);
  ctx.stroke();
  y += 14;

  ctx.font = `700 17px ${mainFont}`;
  ctx.fillText(`Gross: Rs.${invoice.totalAmount}  |  Discount: Rs.${invoice.discountAmount || 0}`, leftPx, y);
  y += 24;
  ctx.font = `900 20px ${mainFont}`;
  ctx.fillText(`Net Payable: Rs.${invoice.netPayable}  |  Paid: Rs.${invoice.paidAmount}  |  Balance: Rs.${invoice.balanceAmount}`, leftPx, y);
  y += 28;
  ctx.font = `600 15px ${mainFont}`;
  ctx.fillText(`In Words: ${amountInWords}`, leftPx, y);

  const footerY = pxH - 80;
  ctx.font = `700 16px ${mainFont}`;
  ctx.fillText(`Authorized Signatory: ${settings.technicianName || 'Cashier'}`, leftPx, footerY);

  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const bytes = await assemblePdfWithPdfLib(
    [
      {
        jpegBytes: dataUrlToUint8Array(jpegDataUrl),
        widthPx: pxW,
        heightPx: pxH,
        widthPt,
        heightPt,
      },
    ],
    {
      title: `Bill #${invoice.billNumber} - ${patient.fullName}`,
      subject: 'Pathology Laboratory Official Bill / Receipt',
      author: settings.labName || 'PathoLab Pro',
    }
  );
  const pdfCopy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const safeBill = (invoice.billNumber || patient.patientId || 'Bill').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeName = (patient.fullName || 'Patient').replace(/[^a-zA-Z0-9\u0900-\u097F_-]+/g, '_');
  return {
    blob: new Blob([pdfCopy], { type: 'application/pdf' }),
    bytes,
    filename: `PathoLab_Bill_${safeBill}_${safeName}.pdf`,
  };
}
