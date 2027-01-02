import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalAlign,
  WidthType,
} from 'docx';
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
import { toEnglishText } from './englishText';
import { parsePatientAgeYears } from './calculator';
import { PaginatedReportPage } from './reportPagination';
import {
  DEFAULT_MEDICO_LEGAL_DISCLAIMER,
  isPageInterpretationsCombined,
  resolveProfileInterpretation,
} from './profileInterpretations';
import {
  drawCanvasBarcode,
  getHematologySubSectionHeading,
  getPrintFlagSymbol,
  resolveBarcodeValue,
  resolveHistoricalReportRange,
} from './pdfReportGenerator';
import { getBillShortTestName, getDisplayTestName } from './testDisplay';
import { capitalizeProperly } from './textFormatting';
import { formatNumericUhid } from './uhidHelper';
import { buildPatientDocumentFilename } from './documentFilename';
import {
  computeBillAutoScale,
  computeStrictBillQrPolicy,
  dataUrlToUint8Array,
  resolveBillPaymentQrDataUrl,
  resolveStaticReportQrDataUrl,
} from './billQr';
import { formatResultMatchingRange, normalizeAmountInWords } from './numberFormat';
import { formatDisplayDate } from './dateFormat';
import { getPrintPalette } from '../core/printFormatPolicy';
import {
  getStoredBarcodeConfig,
  renderCode128PngDataUrl,
} from './barcodeEngine';
import {
  isTargetBlackAndWhite,
  resolveUnifiedDocumentLayoutMm,
} from './unifiedDocumentLayout';
import { loadDigitalLetterhead } from './letterheadStorage';

function getImageRatioSafe(dataUrl?: string): Promise<number> {
  if (!dataUrl || typeof Image === 'undefined') return Promise.resolve(3.5);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width || 350;
      const h = img.naturalHeight || img.height || 100;
      resolve(Math.max(0.3, Math.min(12, w / Math.max(1, h))));
    };
    img.onerror = () => resolve(3.5);
    img.src = dataUrl;
  });
}

function getDocxImageType(dataUrl: string): 'png' | 'jpg' {
  return dataUrl.startsWith('data:image/png') ? 'png' : 'jpg';
}

function mapDocxFont(fontFamily?: PrintPageSettings['fontFamily']): string {
  switch (fontFamily) {
    case 'Georgia':
      return 'Georgia';
    case 'Calibri':
      return 'Calibri';
    case 'Times New Roman':
      return 'Times New Roman';
    case 'Noto Sans Devanagari':
      return 'Noto Sans Devanagari';
    case 'Arial':
    default:
      return 'Arial';
  }
}

function uint8ToDocxBlob(bytes: Uint8Array): Blob {
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Blob([copy], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

function makeDocxBorders(color = 'CBD5E1') {
  return {
    top: { style: BorderStyle.SINGLE, size: 4, color },
    bottom: { style: BorderStyle.SINGLE, size: 4, color },
    left: { style: BorderStyle.SINGLE, size: 4, color },
    right: { style: BorderStyle.SINGLE, size: 4, color },
  };
}

const NO_DOCX_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

const NO_TABLE_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

const HEADER_RULE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

function renderBarcodePngBytes(value: string, label: string): Uint8Array | null {
  const cfg = getStoredBarcodeConfig();
  const dataUrl = renderCode128PngDataUrl({
    value,
    label: cfg.showTextLabel && label ? label : undefined,
    orientation: cfg.orientation,
    color: cfg.barColor || '#000000',
    barLengthPx: 360,
    barHeightPx: Math.round(Math.max(28, (cfg.barHeightMm || 9) * 4.5)),
    shapeStyle: cfg.shapeStyle,
    quietZoneModules: cfg.quietZoneModules,
  });
  return dataUrl ? dataUrlToUint8Array(dataUrl) : null;
}

export interface WordReportParams {
  report: PatientLabReport;
  settings: LabSettings;
  testMasters: TestParameter[];
  pages?: PaginatedReportPage[];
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

export async function generateWordReportDocx(
  params: WordReportParams
): Promise<{ bytes: Uint8Array; blob: Blob; filename: string }> {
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
  const pageWidthMm = isA5 ? (isLandscape ? 210 : 148) : isLandscape ? 297 : 210;
  const pageHeightMm = isA5 ? (isLandscape ? 148 : 210) : isLandscape ? 210 : 297;
  const uWordLayout = resolveUnifiedDocumentLayoutMm({
    target: 'word',
    unified: settings.unifiedPrintControl,
    pageConfig,
  });
  const wordIsBw = settings.unifiedPrintControl
    ? isTargetBlackAndWhite(settings.unifiedPrintControl, 'word') ||
      isTargetBlackAndWhite(settings.unifiedPrintControl, 'report')
    : pageConfig.printColorMode !== 'color';
  const pal = getPrintPalette(wordIsBw ? 'bw' : 'color');
  const hColor = (c: string) => c.replace('#', '').toUpperCase();
  const reportLh = typeof document !== 'undefined' ? await loadDigitalLetterhead('report') : null;
  const lhHeaderImgBytes =
    reportLh?.mode === 'images' && reportLh.headerImageDataUrl
      ? dataUrlToUint8Array(reportLh.headerImageDataUrl)
      : null;
  const lhHeaderImgRatio = lhHeaderImgBytes
    ? await getImageRatioSafe(reportLh!.headerImageDataUrl)
    : 4;
  const lhLogoBytes =
    reportLh?.logoDataUrl ? dataUrlToUint8Array(reportLh.logoDataUrl) : null;
  const lhLogoRatio = lhLogoBytes
    ? await getImageRatioSafe(reportLh!.logoDataUrl)
    : 1;

  // Pre-resolve independent static Report Payment QR (NO amount lock)
  let staticReportQrBytes: Uint8Array | null = null;
  if (pageConfig.reportPaymentQrEnabled) {
    const resolvedQr = await resolveStaticReportQrDataUrl({
      mode: pageConfig.reportPaymentQrMode || 'auto',
      imageDataUrl: pageConfig.reportPaymentQrImageDataUrl,
      upiId: pageConfig.reportPaymentQrUpiId,
      payeeName: pageConfig.reportPaymentQrPayeeName || settings.labName,
      highContrast: pageConfig.reportPaymentQrHighContrast !== false,
    });
    if (resolvedQr.dataUrl) {
      staticReportQrBytes = dataUrlToUint8Array(resolvedQr.dataUrl);
    }
  }

  const fontName = mapDocxFont(pageConfig.fontFamily);
  const basePt = Number(
    pageConfig.fontSizePt ||
      (pageConfig.fontSize === 'compact'
        ? 9.5
        : pageConfig.fontSize === 'small'
        ? 10
        : pageConfig.fontSize === 'large'
        ? 11.5
        : 10.5)
  );
  const halfPt = Math.max(16, Math.round(basePt * 2));
  const lineSpacingDocx = Math.max(204, Math.round(Number(pageConfig.lineSpacingRatio || 1.24) * 240));
  const tableLineTwips = Math.min(lineSpacingDocx, 208);
  const trackingTwips = Math.round(Number(pageConfig.letterSpacingPx || 0) * 20);
  const patientAgeYears = parsePatientAgeYears(patient.age, patient.ageUnit);
  const useShort = settings.useShortTestNames !== false;
  const rawName = pageConfig.testNameColWidthPct || 36;
  const rawRes = pageConfig.resultColWidthPct || 16;
  const rawUnit = pageConfig.unitColWidthPct || 13;
  const rawRange = pageConfig.rangeColWidthPct || 35;
  const isPrevDefault =
    (rawName === 42 && rawRes === 16 && rawUnit === 15 && rawRange === 27) ||
    (rawName === 27 && rawRes === 29 && rawUnit === 11 && rawRange === 33) ||
    (rawName === 25 && rawRes === 25 && rawUnit === 12 && rawRange === 38);
  const wNameRaw = isPrevDefault ? 36 : rawName;
  const wResRaw = isPrevDefault ? 16 : rawRes;
  const wUnitRaw = isPrevDefault ? 13 : rawUnit;
  const wRangeRaw = isPrevDefault ? 35 : rawRange;
  const wSum = Math.max(1, wNameRaw + wResRaw + wUnitRaw + wRangeRaw);
  const pctName = Math.round((wNameRaw / wSum) * 100);
  const pctRes = Math.round((wResRaw / wSum) * 100);
  const pctUnit = Math.round((wUnitRaw / wSum) * 100);
  const pctRange = Math.max(12, 100 - pctName - pctRes - pctUnit);
  const colPcts = [pctName, pctRes, pctUnit, pctRange];
  const cellPad = { top: 4, bottom: 4, left: 26, right: 26 };
  const rowHairlineBorders = NO_DOCX_BORDERS;
  const catBandBorders = NO_DOCX_BORDERS;

  const makeRun = (
    text: string,
    opts?: { bold?: boolean; italics?: boolean; size?: number; color?: string; font?: string; underline?: boolean }
  ) => {
    const baseFont = opts?.font ?? fontName;
    return new TextRun({
      text,
      bold: opts?.bold,
      italics: opts?.italics,
      size: opts?.size ?? halfPt,
      color: opts?.color ?? '000000',
      font: {
        ascii: baseFont,
        hAnsi: baseFont,
        cs: 'Nirmala UI',
        eastAsia: baseFont,
      },
      characterSpacing: trackingTwips || undefined,
      underline: opts?.underline ? { type: UnderlineType.SINGLE } : undefined,
    });
  };

  const resolvedPages: PaginatedReportPage[] =
    pages && pages.length > 0
      ? pages
      : (() => {
          const map = new Map<string, TestResultValue[]>();
          (report.results || [])
            .filter((r) => r.printIncluded !== false && r.result && r.result.trim() !== '' && r.result.trim() !== '-')
            .forEach((r) => {
              const cat = r.category || 'Clinical Investigations';
              if (!map.has(cat)) map.set(cat, []);
              map.get(cat)!.push(r);
            });
          const profiles = Array.from(map.entries()).map(([category, tests]) => ({ category, tests }));
          const count = profiles.reduce((sum, p) => sum + p.tests.length, 0);
          return [{ pageNumber: 1, profiles, testCount: count, isTightened: false }];
        })();

  const activeSigs = storedSignatories.filter(
    (s) =>
      selectedSignatoryIds.includes(s.id) &&
      (s.role !== 'Pathologist' || pageConfig.showPathologist) &&
      (s.role !== 'Lab Technician' || pageConfig.showTechnician)
  );
  const leftSig =
    activeSigs[0] ||
    (pageConfig.showTechnician ? { name: toEnglishText(technicianName, technicianName), designation: 'Lab Technologist', qualification: '' } : null);
  const rightSig =
    activeSigs[1] ||
    (pageConfig.showPathologist ? { name: toEnglishText(pathologistName, pathologistName), designation: pathologistDegree, qualification: '' } : null);

  const barcodeCfg = getStoredBarcodeConfig();
  const bc = resolveBarcodeValue(
    patient,
    report.billing?.billNumber,
    pageConfig.barcodeValueSource || 'pid',
    { labName: settings.labName, customBarcode: report.customBarcode }
  );
  const children: (Paragraph | Table)[] = [];

  resolvedPages.forEach((pg, pageIdx) => {
    const isFirst = pageIdx === 0;
    const isLast = pageIdx === resolvedPages.length - 1;
    const showPatientBlock = pageConfig.patientDetailsOn === 'every-page' || isFirst;

    if (!isFirst) {
      children.push(new Paragraph({ pageBreakBefore: true, spacing: { after: 0 }, children: [] }));
    }

    if (reportLh?.mode === 'preprinted') {
      children.push(
        new Paragraph({
          spacing: { before: 0, after: Math.round(uWordLayout.headerHeightMm * 56.7) },
          children: [],
        })
      );
    } else if (reportLh?.mode === 'images' && lhHeaderImgBytes && reportLh.headerImageDataUrl) {
      const targetHpx = Math.round(Math.max(36, Math.min(200, (reportLh.headerImageHeightMm || uWordLayout.headerHeightMm) * 3.78)));
      const maxWpx = Math.round((pageWidthMm - uWordLayout.marginLeftMm - uWordLayout.marginRightMm) * 3.78);
      const drawWpx = Math.min(maxWpx, Math.round(targetHpx * lhHeaderImgRatio));
      const drawHpx = Math.max(24, Math.round(drawWpx / lhHeaderImgRatio));
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 80 },
          border:
            pageConfig.showHeaderDivider === false
              ? undefined
              : { bottom: { style: BorderStyle.SINGLE, size: 12, color: hColor(pal.accentBorder) } },
          children: [
            new ImageRun({
              type: getDocxImageType(reportLh.headerImageDataUrl),
              data: lhHeaderImgBytes,
              transformation: { width: drawWpx, height: drawHpx },
            }),
          ],
        })
      );
    } else if (reportLh?.mode === 'manual' && reportLh.headerLines.some((l) => l.text.trim())) {
      const validLines = reportLh.headerLines.filter((l) => l.text.trim());
      if (lhLogoBytes && reportLh.logoDataUrl) {
        const lhPx = Math.round(Math.max(24, Math.min(120, (reportLh.logoHeightMm || 16) * 3.78)));
        const lwPx = Math.round(lhPx * lhLogoRatio);
        children.push(
          new Paragraph({
            alignment:
              reportLh.logoPosition === 'center'
                ? AlignmentType.CENTER
                : reportLh.logoPosition === 'right'
                ? AlignmentType.RIGHT
                : AlignmentType.LEFT,
            spacing: { after: 30 },
            children: [
              new ImageRun({
                type: getDocxImageType(reportLh.logoDataUrl),
                data: lhLogoBytes,
                transformation: { width: lwPx, height: lhPx },
              }),
            ],
          })
        );
      }
      validLines.forEach((ln, li) => {
        const isLastLine = li === validLines.length - 1;
        children.push(
          new Paragraph({
            alignment:
              ln.align === 'center'
                ? AlignmentType.CENTER
                : ln.align === 'right'
                ? AlignmentType.RIGHT
                : AlignmentType.LEFT,
            spacing: { after: isLastLine ? 90 : 24, line: lineSpacingDocx },
            border:
              isLastLine && pageConfig.showHeaderDivider !== false
                ? { bottom: { style: BorderStyle.SINGLE, size: 12, color: hColor(pal.accentBorder) } }
                : undefined,
            children: [
              new TextRun({
                text: ln.text,
                bold: Boolean(ln.bold),
                italics: Boolean(ln.italic),
                size: Math.max(12, Math.round((ln.fontSizePt || 10) * 2)),
                color: wordIsBw && reportLh.colorMode !== 'color' ? '000000' : hColor(ln.color || '#0F172A'),
                font: ln.fontFamily?.split(',')[0]?.replace(/['"]/g, '').trim() || fontName,
              }),
            ],
          })
        );
      });
    } else if (pageConfig.showLabHeader) {
      if (lhLogoBytes && reportLh?.logoDataUrl) {
        const lhPx = Math.round(Math.max(24, Math.min(110, (reportLh.logoHeightMm || 16) * 3.78)));
        const lwPx = Math.round(lhPx * lhLogoRatio);
        children.push(
          new Paragraph({
            alignment: reportLh.logoPosition === 'right' ? AlignmentType.RIGHT : AlignmentType.LEFT,
            spacing: { after: 20 },
            children: [
              new ImageRun({
                type: getDocxImageType(reportLh.logoDataUrl),
                data: lhLogoBytes,
                transformation: { width: lwPx, height: lhPx },
              }),
            ],
          })
        );
      }
      children.push(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { after: 40, line: lineSpacingDocx },
          children: [
            makeRun(String(toEnglishText(settings.labName, settings.labName) || 'PATHOLOGY LABORATORY').toUpperCase(), {
              bold: true,
              size: halfPt + 8,
              color: hColor(pal.headerTitle),
            }),
          ],
        })
      );
      if (settings.tagline) {
        children.push(
          new Paragraph({
            spacing: { after: 30 },
            children: [makeRun(toEnglishText(settings.tagline, settings.tagline), { bold: true, size: halfPt - 1, color: hColor(pal.headerSub) })],
          })
        );
      }
      children.push(
        new Paragraph({
          spacing: { after: 30 },
          children: [
            makeRun(`${toEnglishText(settings.address, settings.address || '')} • Contact: ${settings.phone || ''}`, {
              size: halfPt - 2,
              color: hColor(pal.headerSub),
            }),
          ],
        })
      );
      children.push(
        new Paragraph({
          spacing: { after: 100 },
          border:
            pageConfig.showHeaderDivider === false
              ? undefined
              : { bottom: { style: BorderStyle.SINGLE, size: 12, color: hColor(pal.accentBorder) } },
          children: [
            makeRun(
              `Reg: ${settings.regNumber || '-'}${settings.enableGst && settings.gstin?.trim() ? ` | GSTIN: ${settings.gstin.trim()}` : ''} | Email: ${settings.email || '-'}`,
              { size: halfPt - 3, color: hColor(pal.headerSub) }
            ),
          ],
        })
      );
    }

    if (
      reportStatus === 'Cancelled' ||
      reportStatus === 'Revised' ||
      reportStatus === 'Recheck Required' ||
      isDuplicateCopy
    ) {
      const labels: string[] = [];
      if (reportStatus === 'Cancelled') labels.push('CANCELLED REPORT');
      else if (reportStatus === 'Revised') labels.push('REVISED REPORT');
      else if (reportStatus === 'Recheck Required') labels.push('RECHECK UNDER REVIEW');
      if (isDuplicateCopy) {
        labels.push(
          `DUPLICATE COPY${(settings.reprintFeeAmount || 0) > 0 ? ` • REPRINT FEE: Rs.${settings.reprintFeeAmount}` : ''}`
        );
      }
      children.push(
        new Paragraph({
          spacing: { after: 90 },
          children: [makeRun(labels.join('   •   '), { bold: true, size: halfPt, color: '000000' })],
        })
      );
    }

    if (showPatientBlock) {
      const barcodePngBytes =
        pageConfig.showQRCode !== false
          ? renderBarcodePngBytes(
              bc.value,
              pageConfig.showBarcodeLabel === false ? '' : bc.labelPrefix
            )
          : null;
      const showBcInPatientArea = pageConfig.showQRCode !== false && barcodeCfg.enabled !== false;
      const isBelowDoctorBc = barcodeCfg.reportPlacement === 'below-doctor';
      const showRightSideBc = showBcInPatientArea && !isBelowDoctorBc && Boolean(barcodePngBytes);
      const bcColPct = showRightSideBc ? (barcodeCfg.orientation === 'vertical' ? 11 : 24) : 0;
      const availPct = 100 - bcColPct;
      const demoLeftPct = Math.round(Math.min(64, Math.max(48, pctName + pctRes)) * (availPct / 100));
      const demoRightPct = availPct - demoLeftPct;
      const demoTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        borders: NO_TABLE_BORDERS,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: demoLeftPct, type: WidthType.PERCENTAGE },
                borders: NO_DOCX_BORDERS,
                margins: { top: 50, bottom: 50, left: 0, right: 80 },
                verticalAlign: VerticalAlign.TOP,
                children: [
                  new Paragraph({
                    spacing: { before: 0, after: 28, line: tableLineTwips },
                    children: [
                      makeRun('Patient Name: ', { bold: false, color: '000000' }),
                      makeRun(capitalizeProperly(patient.fullName || '-'), { bold: true, color: '000000' }),
                    ],
                  }),
                  new Paragraph({
                    spacing: { before: 0, after: 28, line: tableLineTwips },
                    children: [
                      makeRun('Ref. Doctor: ', { bold: false, color: '000000' }),
                      makeRun(
                        capitalizeProperly(toEnglishText(patient.referringDoctor || 'Self', 'Self') || 'Self'),
                        { bold: true, color: '000000' }
                      ),
                    ],
                  }),
                  new Paragraph({
                    spacing: { before: 0, after: 16, line: tableLineTwips },
                    children: [
                      makeRun('Patient ID: ', { bold: false, color: '000000' }),
                      makeRun(`#${patient.patientId || '1'}`, { bold: true, color: '000000' }),
                      ...(formatNumericUhid(patient.uhid)
                        ? [
                            makeRun('  |  ', { bold: false, color: '64748B' }),
                            makeRun('UHID: ', { bold: false, color: '000000' }),
                            makeRun(formatNumericUhid(patient.uhid), { bold: true, color: '000000' }),
                          ]
                        : []),
                    ],
                  }),
                  ...(showBcInPatientArea && isBelowDoctorBc
                    ? barcodePngBytes
                      ? [
                          new Paragraph({
                            spacing: { before: 18, after: 8 },
                            children: [
                              new ImageRun({
                                type: 'png',
                                data: barcodePngBytes,
                                transformation:
                                  barcodeCfg.orientation === 'vertical'
                                    ? { width: 32, height: 96 }
                                    : { width: 138, height: pageConfig.showBarcodeLabel === false || !barcodeCfg.showTextLabel ? 24 : 36 },
                              }),
                            ],
                          }),
                        ]
                      : pageConfig.showBarcodeLabel !== false
                      ? [
                          new Paragraph({
                            spacing: { before: 12, after: 8 },
                            children: [makeRun(`Tracking Ref: ${bc.labelPrefix}`, { bold: true, size: halfPt - 2 })],
                          }),
                        ]
                      : []
                    : []),
                ],
              }),
              new TableCell({
                width: { size: demoRightPct, type: WidthType.PERCENTAGE },
                borders: NO_DOCX_BORDERS,
                margins: { top: 50, bottom: 50, left: 24, right: 24 },
                verticalAlign: VerticalAlign.TOP,
                children: [
                  new Paragraph({
                    spacing: { before: 0, after: 28, line: tableLineTwips },
                    children: [
                      makeRun('Date: ', { bold: false, color: '000000' }),
                      makeRun(
                        formatDisplayDate(patient.reportDate || patient.sampleCollectionDate || '-', settings.dateFormat || 'DD-MM-YYYY'),
                        { bold: true, color: '000000' }
                      ),
                    ],
                  }),
                  new Paragraph({
                    spacing: { before: 0, after: 16, line: tableLineTwips },
                    children: [
                      makeRun('Age / Sex: ', { bold: false, color: '000000' }),
                      makeRun(`${patient.age || '-'} ${patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit} / ${patient.gender}`, {
                        bold: true,
                        color: '000000',
                      }),
                    ],
                  }),
                ],
              }),
              ...(showRightSideBc && barcodePngBytes
                ? [
                    new TableCell({
                      width: { size: bcColPct, type: WidthType.PERCENTAGE },
                      borders: NO_DOCX_BORDERS,
                      margins: { top: 30, bottom: 30, left: 48, right: 0 },
                      verticalAlign: VerticalAlign.CENTER,
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.RIGHT,
                          spacing: { before: 0, after: 0 },
                          children: [
                            new ImageRun({
                              type: 'png',
                              data: barcodePngBytes,
                              transformation:
                                barcodeCfg.orientation === 'vertical'
                                  ? { width: 26, height: 80 }
                                  : { width: 126, height: pageConfig.showBarcodeLabel === false || !barcodeCfg.showTextLabel ? 22 : 32 },
                            }),
                          ],
                        }),
                      ],
                    }),
                  ]
                : []),
            ],
          }),
        ],
      });
      children.push(demoTable);
      children.push(new Paragraph({ spacing: { before: 0, after: 28 }, children: [] }));
    } else if (
      pageConfig.showQRCode !== false &&
      barcodeCfg.enabled !== false &&
      barcodeCfg.pagesMode === 'every-page'
    ) {
      const contBarcodePng = renderBarcodePngBytes(
        bc.value,
        pageConfig.showBarcodeLabel === false || !barcodeCfg.showTextLabel ? '' : bc.labelPrefix
      );
      if (contBarcodePng) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { before: 0, after: 24 },
            children: [
              new ImageRun({
                type: 'png',
                data: contBarcodePng,
                transformation:
                  barcodeCfg.orientation === 'vertical'
                    ? { width: 32, height: 88 }
                    : { width: 132, height: pageConfig.showBarcodeLabel === false || !barcodeCfg.showTextLabel ? 24 : 34 },
              }),
            ],
          })
        );
      }
    }

    const catsLower = pg.profiles.map((p) => String(p.category || '').toLowerCase());
    const reportBanner =
      catsLower.length > 0 &&
      catsLower.every(
        (c) =>
          c.includes('cbc') ||
          c.includes('haematology') ||
          c.includes('hematology') ||
          c.includes('blood count')
      )
        ? 'HAEMATOLOGY REPORT'
        : 'CLINICAL PATHOLOGY REPORT';

    const tableHeaderBorders = {
      top: { style: BorderStyle.SINGLE, size: 8, color: hColor(pal.accentBorder) },
      bottom: { style: BorderStyle.SINGLE, size: 8, color: hColor(pal.accentBorder) },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    };

    const tableRows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: ['Test Description', 'Result', 'Unit', 'Reference Range'].map((hdr, idx) => (
          new TableCell({
            width: { size: colPcts[idx], type: WidthType.PERCENTAGE },
            borders: tableHeaderBorders,
            margins: { top: 38, bottom: 38, left: 22, right: 22 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { before: 0, after: 0, line: tableLineTwips },
                children: [makeRun(hdr, { bold: true, size: halfPt, color: hColor(pal.headerTitle) })],
              }),
            ],
          })
        )),
      }),
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 4,
            borders: rowHairlineBorders,
            shading: pal.mode === 'color' ? { type: ShadingType.CLEAR, fill: hColor(pal.bannerBg) } : undefined,
            margins: { top: 64, bottom: 44, left: 22, right: 22 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0, line: tableLineTwips },
                children: [makeRun(reportBanner, { bold: true, size: halfPt + 1, color: hColor(pal.bannerText) })],
              }),
            ],
          }),
        ],
      }),
    ];

    for (const grp of pg.profiles) {
      const cleanCat = String(grp.category || '').replace(/\s*\(CBC\)\s*/i, '').trim().toUpperCase();
      tableRows.push(
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 4,
              borders: catBandBorders,
              shading: pal.mode === 'color' ? { type: ShadingType.CLEAR, fill: hColor(pal.categoryBg) } : undefined,
              margins: { top: 58, bottom: 20, left: 26, right: 26 },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 0, line: tableLineTwips },
                  children: [makeRun(cleanCat, { bold: true, size: Math.max(15, halfPt - 1), color: hColor(pal.categoryText) })],
                }),
              ],
            }),
          ],
        })
      );

      let lastSub: string | null = null;
      for (const item of grp.tests) {
        const subHead =
          pageConfig.subGroupHematology === false
            ? null
            : getHematologySubSectionHeading(item.testId, item.testName, grp.category);
        if (subHead && subHead !== lastSub) {
          lastSub = subHead;
          tableRows.push(
            new TableRow({
              children: [
                new TableCell({
                  columnSpan: 4,
                  borders: NO_DOCX_BORDERS,
                  margins: { top: 36, bottom: 10, left: 26, right: 26 },
                  children: [
                    new Paragraph({
                      spacing: { before: 0, after: 0, line: tableLineTwips },
                      children: [makeRun(subHead, { bold: true, size: Math.max(14, halfPt - 2), color: hColor(pal.subHeadingText) })],
                    }),
                  ],
                }),
              ],
            })
          );
        }

        const flag = getPrintFlagSymbol(item, testMasters);
        const isAbnormal = flag !== null;
        const master = testMasters.find((m) => m.id === item.testId);
        const displayRange = resolveHistoricalReportRange(item, patient.gender, patientAgeYears, master);
        const isAdded = Boolean(item.addedInsideProfile && pageConfig.markAddedProfileTests !== false);
        const dispName = `${capitalizeProperly(getDisplayTestName(item.testId, item.testName, useShort))}${
          isAdded ? ' *' : ''
        }${item.isOutsourced ? ' (Outsourced)' : ''}`;
        const unitStr = item.unit && item.unit !== '-' ? item.unit : item.testId.startsWith('cbc-pbs') ? '' : '-';

        const nameParagraphs = [
          new Paragraph({
            spacing: { before: 0, after: 0, line: tableLineTwips },
            children: [makeRun(dispName, { bold: isAdded })],
          }),
        ];
        if (pageConfig.showTestNotes && item.customNote?.trim() && !item.customNote.includes('ऑटो-कॅल्क्युलेटेड')) {
          nameParagraphs.push(
            new Paragraph({
              spacing: { before: 0, after: 0, line: tableLineTwips },
              children: [makeRun(`Note: ${capitalizeProperly(item.customNote.trim())}`, { size: halfPt - 2, color: '111827' })],
            })
          );
        }

        tableRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: colPcts[0], type: WidthType.PERCENTAGE },
                borders: rowHairlineBorders,
                margins: cellPad,
                children: nameParagraphs,
              }),
              new TableCell({
                width: { size: colPcts[1], type: WidthType.PERCENTAGE },
                borders: rowHairlineBorders,
                margins: cellPad,
                children: [
                  new Paragraph({
                    spacing: { before: 0, after: 0, line: tableLineTwips },
                    children: [
                      makeRun(
                        `${
                          item.result ? formatResultMatchingRange(item.result, displayRange) : '-'
                        }${flag ? `  ${flag}` : ''}`,
                        {
                          bold: isAbnormal || true,
                          color:
                            flag === 'H'
                              ? hColor(pal.highResult)
                              : flag === 'L'
                              ? hColor(pal.lowResult)
                              : hColor(pal.normalResult),
                        }
                      ),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: colPcts[2], type: WidthType.PERCENTAGE },
                borders: rowHairlineBorders,
                margins: cellPad,
                children: [new Paragraph({ spacing: { before: 0, after: 0, line: tableLineTwips }, children: [makeRun(unitStr, { color: '334155' })] })],
              }),
              new TableCell({
                width: { size: colPcts[3], type: WidthType.PERCENTAGE },
                borders: rowHairlineBorders,
                margins: cellPad,
                children: [
                  new Paragraph({
                    spacing: { before: 0, after: 0, line: tableLineTwips },
                    children: [
                      makeRun(item.normalRangeBlank || master?.normalRangeBlank ? '' : displayRange || '-', {
                        color: '334155',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          })
        );
      }

      // Per-profile clinical interpretation on last page showing this profile
      const isLastPageForCat = !resolvedPages.some(
        (otherPg) =>
          otherPg.pageNumber > pg.pageNumber &&
          otherPg.profiles.some((p) => p.category === grp.category)
      );
      if (isLastPageForCat) {
        const allCatTests = resolvedPages.flatMap((otherPg) =>
          otherPg.profiles
            .filter((p) => p.category === grp.category)
            .flatMap((p) => p.tests)
        );
        const interp = resolveProfileInterpretation(
          grp.category,
          settings,
          report.profileInterpretationOverrides,
          allCatTests
        );
        const combineThisPage = isPageInterpretationsCombined(
          pg.pageNumber,
          report.profileInterpretationOverrides
        );
        if (interp.enabled && interp.text.trim()) {
          if (combineThisPage) {
            if (interp.method) {
              tableRows.push(
                new TableRow({
                  cantSplit: true,
                  children: [
                    new TableCell({
                      columnSpan: 4,
                      borders: {
                        top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                        bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                      },
                      margins: { top: 8, bottom: 20, left: 48, right: 48 },
                      children: [
                        new Paragraph({
                          spacing: { before: 0, after: 0 },
                          children: [
                            makeRun(`Method: ${interp.method}`, {
                              italics: true,
                              size: 11,
                              color: '94A3B8',
                            }),
                          ],
                        }),
                      ],
                    }),
                  ],
                })
              );
            }
          } else {
            tableRows.push(
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    columnSpan: 4,
                    borders: {
                      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                      bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                    },
                    margins: { top: 84, bottom: 60, left: 0, right: 0 },
                    children: [
                      new Paragraph({
                        spacing: { before: 0, after: 14, line: 215 },
                        children: [
                          makeRun(interp.title, {
                            bold: true,
                            size: 14,
                            color: '0F172A',
                          }),
                          ...(interp.method
                            ? [
                                makeRun(`   •  Method: ${interp.method}`, {
                                  italics: true,
                                  size: 11,
                                  color: '94A3B8',
                                }),
                              ]
                            : []),
                        ],
                      }),
                      new Paragraph({
                        spacing: { before: 0, after: 0, line: 235 },
                        children: [
                          makeRun(interp.text.trim(), {
                            size: 14,
                            color: '1F2937',
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              })
            );
          }
        }
      }
    }

    if (isPageInterpretationsCombined(pg.pageNumber, report.profileInterpretationOverrides)) {
      const seenKeys = new Set<string>();
      const combinedList = pg.profiles
        .filter(
          (grp) =>
            !resolvedPages.some(
              (otherPg) =>
                otherPg.pageNumber > pg.pageNumber &&
                otherPg.profiles.some((p) => p.category === grp.category)
            )
        )
        .map((grp) => {
          const allCatTests = resolvedPages.flatMap((otherPg) =>
            otherPg.profiles
              .filter((p) => p.category === grp.category)
              .flatMap((p) => p.tests)
          );
          return resolveProfileInterpretation(
            grp.category,
            settings,
            report.profileInterpretationOverrides,
            allCatTests
          );
        })
        .filter((it) => {
          if (!it.enabled || !it.text.trim() || seenKeys.has(it.key)) return false;
          seenKeys.add(it.key);
          return true;
        });

      if (combinedList.length > 0) {
        tableRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                columnSpan: 4,
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                },
                margins: { top: 96, bottom: 52, left: 0, right: 0 },
                children: [
                  new Paragraph({
                    spacing: { before: 0, after: 20, line: 215 },
                    children: [
                      makeRun('Interpretation & Method', {
                        bold: true,
                        size: 14,
                        color: '0F172A',
                      }),
                    ],
                  }),
                  ...combinedList.flatMap((interp) => [
                    new Paragraph({
                      spacing: { before: 12, after: 8, line: 210 },
                      children: [
                        makeRun(interp.title.replace(/^(Clinical\s+)?Interpretation\s*/i, ''), {
                          bold: true,
                          size: 13,
                          color: '0F172A',
                        }),
                        ...(interp.method
                          ? [
                              makeRun(`   •  Method: ${interp.method}`, {
                                italics: true,
                                size: 11,
                                color: '94A3B8',
                              }),
                            ]
                          : []),
                      ],
                    }),
                    new Paragraph({
                      spacing: { before: 0, after: 14, line: 230 },
                      children: [
                        makeRun(interp.text.trim(), {
                          size: 13,
                          color: '1F2937',
                        }),
                      ],
                    }),
                  ]),
                ],
              }),
            ],
          })
        );
      }
    }

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        borders: NO_TABLE_BORDERS,
        rows: tableRows,
      })
    );

    if (isLast && (patient.clinicalHistory?.trim() || report.overallInterpretation?.trim())) {
      children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
      const noteParas: Paragraph[] = [];
      if (patient.clinicalHistory?.trim()) {
        noteParas.push(
          new Paragraph({
            spacing: { line: lineSpacingDocx },
            children: [
              makeRun('Clinical Notes / Patient History: ', { bold: true }),
              makeRun(capitalizeProperly(patient.clinicalHistory.trim())),
            ],
          })
        );
      }
      if (report.overallInterpretation?.trim()) {
        noteParas.push(
          new Paragraph({
            spacing: { line: lineSpacingDocx },
            children: [
              makeRun('Interpretation / Remarks: ', { bold: true }),
              makeRun(capitalizeProperly(report.overallInterpretation.trim()), { bold: true }),
            ],
          })
        );
      }
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  borders: makeDocxBorders('000000'),
                  children: noteParas,
                }),
              ],
            }),
          ],
        })
      );
    }

    children.push(
      new Paragraph({
        spacing: { before: 90, after: 30 },
        border:
          pageConfig.showFooterDivider === false
            ? undefined
            : { top: { style: BorderStyle.SINGLE, size: 6, color: hColor(pal.accentBorder) } },
        children: [],
      })
    );
    if (leftSig || rightSig) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          layout: TableLayoutType.FIXED,
          borders: NO_TABLE_BORDERS,
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  borders: NO_DOCX_BORDERS,
                  margins: { top: 20, bottom: 10, left: 0, right: 80 },
                  children: leftSig
                    ? [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          spacing: { before: leaveBlankSignature ? 900 : 120, after: 20 },
                          children: [makeRun(leaveBlankSignature ? '_____________________' : `[${leftSig.name}]`, { italics: !leaveBlankSignature })],
                        }),
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          spacing: { before: 0, after: 10 },
                          children: [makeRun(leftSig.name, { bold: true, color: '000000' })],
                        }),
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          spacing: { before: 0, after: 0 },
                          children: [
                            makeRun(`${leftSig.designation || ''} ${leftSig.qualification ? `(${leftSig.qualification})` : ''}`.trim(), {
                              size: halfPt - 3,
                              color: '000000',
                            }),
                          ],
                        }),
                      ]
                    : [new Paragraph({ spacing: { before: 0, after: 0 }, children: [] })],
                }),
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  borders: NO_DOCX_BORDERS,
                  margins: { top: 20, bottom: 10, left: 80, right: 0 },
                  children: rightSig
                    ? [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          spacing: { before: leaveBlankSignature ? 900 : 120, after: 20 },
                          children: [makeRun(leaveBlankSignature ? '_____________________' : `[${rightSig.name}]`, { italics: !leaveBlankSignature })],
                        }),
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          spacing: { before: 0, after: 10 },
                          children: [makeRun(rightSig.name, { bold: true, color: '000000' })],
                        }),
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          spacing: { before: 0, after: 0 },
                          children: [
                            makeRun(
                              `${rightSig.designation || ''} ${rightSig.qualification ? `(${rightSig.qualification})` : ''}`.trim(),
                              { size: halfPt - 3, color: '000000' }
                            ),
                          ],
                        }),
                      ]
                    : [new Paragraph({ spacing: { before: 0, after: 0 }, children: [] })],
                }),
              ],
            }),
          ],
        })
      );
    }
    // Match On-Screen order: Page X of Y ABOVE the QR card
    if (pageConfig.showPageNumbers !== false) {
      children.push(
        new Paragraph({
          alignment: pageConfig.pageNumberPosition === 'bottom-right' ? AlignmentType.RIGHT : AlignmentType.CENTER,
          spacing: { before: 50, after: 30 },
          children: [
            makeRun(`Page ${pageIdx + 1} of ${resolvedPages.length}`, { bold: true, size: halfPt - 2 }),
          ],
        })
      );
    }
    if (
      staticReportQrBytes &&
      pageConfig.reportPaymentQrEnabled &&
      (pageConfig.reportPaymentQrPages === 'every-page' || pageIdx === resolvedPages.length - 1)
    ) {
      const qrMm = Math.min(
        Math.max(pageConfig.reportPaymentQrSizeMm || 22, 16),
        pageConfig.reportPaymentQrAutoShrink !== false ? 22 : 36
      );
      const qrPx = Math.round(qrMm * 3.7795);
      const qrPosWord = pageConfig.reportPaymentQrPosition || 'left';
      const qrPayee = (pageConfig.reportPaymentQrPayeeName || '').trim() || settings.labName;
      const qrTitle = (pageConfig.reportPaymentQrTitle ?? 'Scan & Pay').trim();
      const qrUpi = (pageConfig.reportPaymentQrUpiId || '').trim();
      const qrSub = (pageConfig.reportPaymentQrSubtext || '').trim();
      const qrCardBorderColor = hColor(pal.qrBorder);
      const qrCardBorders =
        pageConfig.reportPaymentQrShowBorder !== false
          ? {
              top: { style: BorderStyle.SINGLE, size: 6, color: qrCardBorderColor },
              bottom: { style: BorderStyle.SINGLE, size: 6, color: qrCardBorderColor },
              left: { style: BorderStyle.SINGLE, size: 6, color: qrCardBorderColor },
              right: { style: BorderStyle.SINGLE, size: 6, color: qrCardBorderColor },
            }
          : NO_DOCX_BORDERS;
      const innerCardParas: Paragraph[] = [];
      if (qrTitle) {
        innerCardParas.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 18 },
            children: [makeRun(qrTitle.toUpperCase(), { bold: true, size: 15, color: hColor(pal.qrTitle) })],
          })
        );
      }
      innerCardParas.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 18 },
          children: [
            new ImageRun({
              type: 'png',
              data: staticReportQrBytes,
              transformation: { width: qrPx, height: qrPx },
            }),
          ],
        })
      );
      if (pageConfig.reportPaymentQrShowPayeeName !== false && qrPayee) {
        innerCardParas.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 6 },
            children: [makeRun(qrPayee, { bold: true, size: 11, color: '000000' })],
          })
        );
      }
      if (pageConfig.reportPaymentQrShowUpiText !== false && qrUpi) {
        innerCardParas.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 6 },
            children: [makeRun(qrUpi, { bold: false, size: 10, color: '000000' })],
          })
        );
      }
      if (qrSub) {
        innerCardParas.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 0 },
            children: [makeRun(qrSub, { size: 9, color: '000000' })],
          })
        );
      }
      // Compact fixed-width single-cell card positioned left / center / right matching Screen
      const cardWidthPct = Math.min(42, Math.max(22, Math.round(((qrMm + 16) / pageWidthMm) * 100)));
      const fillerPct = Math.max(0, 100 - cardWidthPct);
      const cardCell = new TableCell({
        width: { size: cardWidthPct, type: WidthType.PERCENTAGE },
        borders: qrCardBorders,
        shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
        margins: { top: 60, bottom: 60, left: 70, right: 70 },
        children: innerCardParas,
      });
      const qrRowCells =
        qrPosWord === 'center'
          ? [
              new TableCell({ width: { size: Math.floor(fillerPct / 2), type: WidthType.PERCENTAGE }, borders: NO_DOCX_BORDERS, children: [new Paragraph({ children: [] })] }),
              cardCell,
              new TableCell({ width: { size: Math.ceil(fillerPct / 2), type: WidthType.PERCENTAGE }, borders: NO_DOCX_BORDERS, children: [new Paragraph({ children: [] })] }),
            ]
          : qrPosWord === 'right'
          ? [
              new TableCell({ width: { size: fillerPct, type: WidthType.PERCENTAGE }, borders: NO_DOCX_BORDERS, children: [new Paragraph({ children: [] })] }),
              cardCell,
            ]
          : [
              cardCell,
              new TableCell({ width: { size: fillerPct, type: WidthType.PERCENTAGE }, borders: NO_DOCX_BORDERS, children: [new Paragraph({ children: [] })] }),
            ];
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          layout: TableLayoutType.FIXED,
          borders: NO_TABLE_BORDERS,
          rows: [new TableRow({ children: qrRowCells })],
        })
      );
    }
  });

  const footerOffsetTwip = Math.round(Math.max(0, Number(pageConfig.footerOffsetYmm) || 0) * 56.7);
  const disclaimerOffsetTwip = Math.round((Number(pageConfig.disclaimerOffsetYmm) || 0) * 56.7);
  const anchorFooterBottom = pageConfig.footerAnchorPosition !== 'below-tests';

  const disclaimerPara = pageConfig.showDisclaimer
    ? new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: {
          before: Math.max(0, 20 + disclaimerOffsetTwip),
          after: footerOffsetTwip > 0 && anchorFooterBottom ? Math.min(footerOffsetTwip, 600) : 0,
          line: 200,
        },
        children: [
          makeRun(
            pageConfig.disclaimerText?.trim() || DEFAULT_MEDICO_LEGAL_DISCLAIMER,
            { size: Math.max(12, halfPt - 5), color: '1E293B' }
          ),
        ],
      })
    : null;

  const footerChildren: Paragraph[] = [];
  if (disclaimerPara) {
    if (anchorFooterBottom) {
      footerChildren.push(disclaimerPara);
    } else {
      children.push(disclaimerPara);
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: Math.round(pageWidthMm * 56.7),
              height: Math.round(pageHeightMm * 56.7),
              ...(isLandscape ? { orientation: PageOrientation.LANDSCAPE } : {}),
            },
            margin: {
              top: Math.round(uWordLayout.marginTopMm * 56.7),
              bottom: Math.round(uWordLayout.marginBottomMm * 56.7),
              left: Math.round(uWordLayout.marginLeftMm * 56.7),
              right: Math.round(uWordLayout.marginRightMm * 56.7),
              footer: Math.max(0, Math.round(360 + (anchorFooterBottom ? footerOffsetTwip : 0))),
            },
          },
        },
        headers:
          pageConfig.showPageNumbers !== false && pageConfig.pageNumberPosition === 'top-right'
            ? {
                default: new Header({
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      children: [
                        makeRun('Page ', { bold: true, size: halfPt - 2 }),
                        new TextRun({ children: [PageNumber.CURRENT], bold: true, size: halfPt - 2, font: fontName }),
                        makeRun(' of ', { bold: true, size: halfPt - 2 }),
                        new TextRun({ children: [PageNumber.TOTAL_PAGES], bold: true, size: halfPt - 2, font: fontName }),
                      ],
                    }),
                  ],
                }),
              }
            : undefined,
        footers: footerChildren.length > 0 ? { default: new Footer({ children: footerChildren }) } : undefined,
        children,
      },
    ],
  });

  const bytes = new Uint8Array(await Packer.toArrayBuffer(doc));
  const filename = buildPatientDocumentFilename({
    patientName: patient.fullName,
    dateStr: patient.reportDate || patient.sampleCollectionDate,
    ext: 'docx',
  });
  return {
    bytes,
    blob: typeof Blob !== 'undefined' ? uint8ToDocxBlob(bytes) : (null as unknown as Blob),
    filename,
  };
}

export async function generateWordBillDocx(params: {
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
}): Promise<{ bytes: Uint8Array; blob: Blob; filename: string }> {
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

  const autoScale = computeBillAutoScale(billPageSetup, billRows.length);
  const pageWidthMm = autoScale.widthMm;
  const pageHeightMm = billPageSetup?.autoHeight
    ? Math.max(80, Math.round(92 + billRows.length * 7 + (billPageSetup.showPaymentQr ? autoScale.qrSizeMm + 10 : 0)))
    : autoScale.heightMm;

  const fontName = mapDocxFont(billPageSetup?.fontFamily || pageConfig?.fontFamily);
  const basePt = Math.max(4.5, autoScale.effectiveFontPt);
  const halfPt = Math.max(9, Math.round(basePt * 2));

  const borderMode = billPageSetup?.borderStyle || 'solid';
  const tableBorderColor = borderMode === 'minimal' ? '94A3B8' : '000000';
  const activeBorders = () =>
    borderMode === 'none'
      ? noCellBorders
      : makeDocxBorders(tableBorderColor);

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
  const showBillBarcode = billPageSetup?.showBarcode !== false && pageConfig?.showQRCode !== false;
  const showPatientId = billPageSetup?.showPatientId !== false;
  const showAgeSex = billPageSetup?.showAgeSex !== false;
  const showWords = billPageSetup?.showAmountInWords !== false;
  const showPayMode = billPageSetup?.showPaymentMode !== false;
  const showPayStatus = Boolean(billPageSetup?.showPaymentStatusBadge);
  const showTerms = billPageSetup?.showTerms !== false;
  const showThankYou = billPageSetup?.showThankYou !== false;
  const showSig = billPageSetup?.showSignature !== false;
  const sigPos = billPageSetup?.signatoryPosition || 'right';
  const sigLabel = billPageSetup?.signatoryLabel || 'Authorized Signatory';
  const thankYouMsg = billPageSetup?.thankYouText || 'Thank you for visiting!';
  const qrPos = billPageSetup?.paymentQrPosition || 'bottom-left';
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
  const qrBytes = qrResolved.dataUrl ? dataUrlToUint8Array(qrResolved.dataUrl) : null;
  const qrImgType: 'png' | 'jpg' = qrResolved.dataUrl.includes('image/jpeg') ? 'jpg' : 'png';
  const hasQr =
    Boolean(billPageSetup?.showPaymentQr) &&
    strictQrPolicy.allowQr &&
    Boolean(qrBytes && qrBytes.length > 0);
  const qrDocxPx = Math.max(46, Math.round(autoScale.qrSizeMm * 3.7795));
  const billBarcodeDataUrl = showBillBarcode
    ? renderCode128PngDataUrl({
        value: invoice.billNumber || pidDisplay || '1',
        orientation: 'horizontal',
        color: '#000000',
        barLengthPx: 300,
        barHeightPx: 34,
      })
    : null;
  const billBarcodeBytes = billBarcodeDataUrl ? dataUrlToUint8Array(billBarcodeDataUrl) : null;

  const noCellBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

  const totalsRows: Array<{ label: string; value: string; highlight?: boolean; strong?: boolean }> = [
    { label: 'Gross Amount:', value: `Rs. ${grossTotal}` },
    { label: 'Discount:', value: discountVal > 0 ? `- Rs. ${discountVal}` : 'Rs. 0' },
  ];
  if (gstVal > 0) {
    totalsRows.push({ label: `GST (${settings.gstRate || 0}%):`, value: `+ Rs. ${gstVal}` });
  }
  totalsRows.push({ label: 'Net Payable:', value: `Rs. ${netPayable}`, highlight: true, strong: true });
  if (concessionVal > 0) {
    totalsRows.push({ label: `Waived (${invoice.concessionBeneficiary || 'Concession'}):`, value: `Rs. ${concessionVal}` });
  }
  if (retainedVal > 0) {
    totalsRows.push({ label: 'Retained Extra:', value: `Rs. ${retainedVal}` });
  }
  totalsRows.push({ label: 'Paid Amount:', value: `Rs. ${totalPaid}`, strong: true });
  totalsRows.push({ label: 'Balance Due:', value: `Rs. ${balanceDue}`, strong: true });

  const billWordIsBw = settings.unifiedPrintControl
    ? isTargetBlackAndWhite(settings.unifiedPrintControl, 'word') ||
      isTargetBlackAndWhite(settings.unifiedPrintControl, 'bill')
    : pageConfig?.printColorMode !== 'color';
  const billPal = getPrintPalette(billWordIsBw ? 'bw' : 'color');
  const bh = (c: string) => c.replace('#', '').toUpperCase();

  const makeTotalsTable = () =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: totalsRows.map(
        (tr) =>
          new TableRow({
            children: [
              new TableCell({
                width: { size: 58, type: WidthType.PERCENTAGE },
                borders: activeBorders(),
                shading: tr.highlight && billPal.mode === 'color' ? { type: ShadingType.CLEAR, fill: bh(billPal.billNetBg) } : undefined,
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: tr.label,
                        bold: Boolean(tr.highlight || tr.strong),
                        color: tr.highlight ? bh(billPal.billNetText) : '000000',
                        size: tr.highlight ? halfPt + 1 : Math.max(8, halfPt - 1),
                        font: fontName,
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 42, type: WidthType.PERCENTAGE },
                borders: activeBorders(),
                shading: tr.highlight && billPal.mode === 'color' ? { type: ShadingType.CLEAR, fill: bh(billPal.billNetBg) } : undefined,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: tr.value,
                        bold: true,
                        color: tr.highlight ? bh(billPal.billNetText) : '000000',
                        size: tr.highlight ? halfPt + 1 : Math.max(8, halfPt - 1),
                        font: fontName,
                      }),
                    ],
                  }),
                ],
              }),
            ],
          })
      ),
    });

  const makeItemsTable = () =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            new TableCell({
              width: { size: 10, type: WidthType.PERCENTAGE },
              borders: activeBorders(),
              shading: billPal.mode === 'color' ? { type: ShadingType.CLEAR, fill: bh(billPal.billHeaderBg) } : undefined,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: 'Sr.', bold: true, color: bh(billPal.billHeaderText), size: halfPt, font: fontName })],
                }),
              ],
            }),
            new TableCell({
              width: { size: 66, type: WidthType.PERCENTAGE },
              borders: activeBorders(),
              shading: billPal.mode === 'color' ? { type: ShadingType.CLEAR, fill: bh(billPal.billHeaderBg) } : undefined,
              children: [
                new Paragraph({
                  children: [new TextRun({ text: 'Test Name', bold: true, color: bh(billPal.billHeaderText), size: halfPt, font: fontName })],
                }),
              ],
            }),
            new TableCell({
              width: { size: 24, type: WidthType.PERCENTAGE },
              borders: activeBorders(),
              shading: billPal.mode === 'color' ? { type: ShadingType.CLEAR, fill: bh(billPal.billHeaderBg) } : undefined,
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [new TextRun({ text: 'Amount', bold: true, color: bh(billPal.billHeaderText), size: halfPt, font: fontName })],
                }),
              ],
            }),
          ],
        }),
        ...billRows.map(
          (r) =>
            new TableRow({
              children: [
                new TableCell({
                  borders: activeBorders(),
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [new TextRun({ text: String(r.srNo), bold: true, size: halfPt, font: fontName })],
                    }),
                  ],
                }),
                new TableCell({
                  borders: activeBorders(),
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: normalizeBillItemName(r.name), size: halfPt, font: fontName })],
                    }),
                  ],
                }),
                new TableCell({
                  borders: activeBorders(),
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      children: [new TextRun({ text: `Rs. ${r.amount}`, bold: true, size: halfPt, font: fontName })],
                    }),
                  ],
                }),
              ],
            })
        ),
      ],
    });

  const makeQrCardTable = (align: (typeof AlignmentType)[keyof typeof AlignmentType]): Table[] => {
    if (!hasQr || !qrBytes) return [];
    const paras: Paragraph[] = [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 30 },
        children: [
          new TextRun({
            text: (billPageSetup?.paymentQrTitle || 'Scan & Pay via UPI').trim().toUpperCase(),
            bold: true,
            color: bh(billPal.qrTitle),
            size: Math.max(8, halfPt - 3),
            font: fontName,
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 28 },
        children: [
          new ImageRun({
            type: qrImgType,
            data: qrBytes,
            transformation: {
              width: qrDocxPx,
              height: qrDocxPx,
            },
          }),
        ],
      }),
    ];
    if (strictQrPolicy.allowQr && billPageSetup?.paymentQrShowAmountText !== false) {
      paras.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 10 },
          children: [
            new TextRun({
              text: `Pay: Rs. ${strictQrPolicy.amount} (${strictQrPolicy.label})`,
              bold: true,
              color: '000000',
              size: Math.max(8, halfPt - 5),
              font: fontName,
            }),
          ],
        })
      );
    }
    const qrPayeeDisplay = (billPageSetup?.paymentQrPayeeName || settings.labName || '').trim();
    if (billPageSetup?.paymentQrShowPayeeName !== false && qrPayeeDisplay) {
      paras.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 8 },
          children: [
            new TextRun({
              text: qrPayeeDisplay,
              bold: true,
              color: '000000',
              size: Math.max(8, halfPt - 6),
              font: fontName,
            }),
          ],
        })
      );
    }
    if (billPageSetup?.paymentQrShowUpiText !== false && billPageSetup?.paymentQrUpiId) {
      paras.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 8 },
          children: [
            new TextRun({
              text: billPageSetup.paymentQrUpiId,
              bold: false,
              color: '000000',
              size: Math.max(7, halfPt - 7),
              font: fontName,
            }),
          ],
        })
      );
    }
    if (billPageSetup?.paymentQrSubtext) {
      paras.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [
            new TextRun({
              text: billPageSetup.paymentQrSubtext,
              color: '000000',
              size: Math.max(7, halfPt - 8),
              font: fontName,
            }),
          ],
        })
      );
    }
    const showQrBorder = billPageSetup?.paymentQrShowBorder !== false;
    const qrBorderColor = bh(billPal.qrBorder);
    const cardBorders = showQrBorder
      ? {
          top: { style: BorderStyle.SINGLE, size: 8, color: qrBorderColor },
          bottom: { style: BorderStyle.SINGLE, size: 8, color: qrBorderColor },
          left: { style: BorderStyle.SINGLE, size: 8, color: qrBorderColor },
          right: { style: BorderStyle.SINGLE, size: 8, color: qrBorderColor },
        }
      : noCellBorders;
    const qrCardWidthDxa = Math.max(2200, Math.round((qrDocxPx + 42) * 18));
    return [
      new Table({
        alignment: align,
        width: { size: qrCardWidthDxa, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: NO_TABLE_BORDERS,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: qrCardWidthDxa, type: WidthType.DXA },
                borders: cardBorders,
                margins: { top: 80, bottom: 80, left: 100, right: 100 },
                children: paras,
              }),
            ],
          }),
        ],
      }),
    ];
  };

  const contactLine = [
    billPageSetup?.showLabAddress !== false ? settings.address || '' : '',
    billPageSetup?.showLabContact !== false && settings.phone ? `Tel: ${settings.phone}` : '',
    billPageSetup?.showLabEmail && settings.email ? settings.email : '',
  ]
    .filter(Boolean)
    .join(' • ');

  const statusText =
    invoice.status === 'Cancelled'
      ? 'CANCELLED'
      : balanceDue === 0
      ? 'PAID'
      : totalPaid > 0
      ? 'PARTIAL DUE'
      : 'UNPAID';

  const sigAlign =
    sigPos === 'left'
      ? AlignmentType.LEFT
      : sigPos === 'center'
      ? AlignmentType.CENTER
      : AlignmentType.RIGHT;

  const sigImgDataUrl =
    billPageSetup?.showSignatureImage && billPageSetup?.signatureImageDataUrl
      ? billPageSetup.signatureImageDataUrl
      : '';
  const sigImgBytes = sigImgDataUrl ? dataUrlToUint8Array(sigImgDataUrl) : null;
  const sigImgType: 'png' | 'jpg' = sigImgDataUrl.includes('image/jpeg') ? 'jpg' : 'png';
  const sigDocxH = Math.max(
    20,
    Math.round(
      Math.max(6, Math.min(32, billPageSetup?.signatureImageHeightMm || 14)) *
        3.7795 *
        Math.max(0.55, autoScale.scale)
    )
  );
  const sigDocxW = Math.round(sigDocxH * 2.4);

  const sigBlocks: (Paragraph | Table)[] = showSig
    ? [
        new Table({
          alignment: sigAlign,
          width: { size: 2800, type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          borders: NO_TABLE_BORDERS,
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 2800, type: WidthType.DXA },
                  borders: noCellBorders,
                  margins: { top: 0, bottom: 0, left: 40, right: 0 },
                  children: [
                    ...(sigImgBytes && sigImgBytes.length > 0
                      ? [
                          new Paragraph({
                            alignment: AlignmentType.CENTER,
                            spacing: { after: 30 },
                            children: [
                              new ImageRun({
                                type: sigImgType,
                                data: sigImgBytes,
                                transformation: { width: sigDocxW, height: sigDocxH },
                              }),
                            ],
                          }),
                        ]
                      : [
                          new Paragraph({
                            spacing: { before: Math.round(Math.max(autoScale.signatureSpaceMm || 0, 14) * 32) },
                            children: [],
                          }),
                        ]),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 40, after: 10 },
                      border: {
                        top: { style: BorderStyle.SINGLE, size: 6, color: '000000', space: 4 },
                      },
                      children: [
                        new TextRun({
                          text: sigLabel,
                          bold: true,
                          size: Math.max(8, halfPt - 1),
                          font: fontName,
                        }),
                      ],
                    }),
                    ...(signatoryDisplay
                      ? [
                          new Paragraph({
                            alignment: AlignmentType.CENTER,
                            spacing: { before: 0, after: 0 },
                            children: [
                              new TextRun({
                                text: signatoryDisplay,
                                size: Math.max(7, halfPt - 3),
                                font: fontName,
                              }),
                            ],
                          }),
                        ]
                      : []),
                  ],
                }),
              ],
            }),
          ],
        }),
      ]
    : [];

  // Unified consistent bill layout across ALL page sizes
  const children: (Paragraph | Table)[] = [
    ...(showHeader
      ? [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            borders: NO_TABLE_BORDERS,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: showBillBox ? 64 : 100, type: WidthType.PERCENTAGE },
                    borders: {
                      ...noCellBorders,
                      bottom:
                        borderMode === 'none'
                          ? { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
                          : { style: BorderStyle.SINGLE, size: 12, color: tableBorderColor },
                    },
                    children: [
                      new Paragraph({
                        spacing: { after: 20 },
                        children: [
                          new TextRun({
                            text: String(settings.labName || 'PATHOLOGY LABORATORY').toUpperCase(),
                            bold: true,
                            color: bh(billPal.headerTitle),
                            size: Math.max(12, halfPt + 5),
                            font: fontName,
                          }),
                        ],
                      }),
                      ...(billPageSetup?.showLabTagline !== false && settings.tagline
                        ? [
                            new Paragraph({
                              spacing: { after: 16 },
                              children: [new TextRun({ text: settings.tagline, bold: true, size: Math.max(8, halfPt - 1), font: fontName })],
                            }),
                          ]
                        : []),
                      ...(contactLine
                        ? [
                            new Paragraph({
                              spacing: { after: 16 },
                              children: [new TextRun({ text: contactLine, size: Math.max(7, halfPt - 2), font: fontName })],
                            }),
                          ]
                        : []),
                      ...(billPageSetup?.showRegGstin !== false
                        ? [
                            new Paragraph({
                              spacing: { after: 60 },
                              children: [
                                new TextRun({
                                  text: `Reg: ${settings.regNumber || '-'}${settings.enableGst && settings.gstin ? ` | GSTIN: ${settings.gstin}` : ''}`,
                                  size: Math.max(7, halfPt - 3),
                                  font: fontName,
                                }),
                              ],
                            }),
                          ]
                        : []),
                    ],
                  }),
                  ...(showBillBox
                    ? [
                        new TableCell({
                          width: { size: 36, type: WidthType.PERCENTAGE },
                          borders: {
                            ...noCellBorders,
                            bottom:
                              borderMode === 'none'
                                ? { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
                                : { style: BorderStyle.SINGLE, size: 12, color: tableBorderColor },
                          },
                          children: [
                            new Table({
                              width: { size: 100, type: WidthType.PERCENTAGE },
                              layout: TableLayoutType.FIXED,
                              borders: NO_TABLE_BORDERS,
                              rows: [
                                new TableRow({
                                  children: [
                                    new TableCell({
                                      borders: activeBorders(),
                                      shading: billPal.mode === 'color' ? { type: ShadingType.CLEAR, fill: bh(billPal.billHeaderBg) } : undefined,
                                      children: [
                                        new Paragraph({
                                          alignment: AlignmentType.CENTER,
                                          children: [
                                            new TextRun({
                                              text: settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT',
                                              bold: true,
                                              color: bh(billPal.billHeaderText),
                                              size: Math.max(7, halfPt - 2),
                                              font: fontName,
                                            }),
                                          ],
                                        }),
                                      ],
                                    }),
                                  ],
                                }),
                                new TableRow({
                                  children: [
                                    new TableCell({
                                      borders: activeBorders(),
                                      children: [
                                        new Paragraph({
                                          alignment: AlignmentType.RIGHT,
                                          children: [
                                            new TextRun({
                                              text: `Bill No: #${invoice.billNumber}`,
                                              bold: true,
                                              size: halfPt,
                                              font: fontName,
                                            }),
                                          ],
                                        }),
                                        new Paragraph({
                                          alignment: AlignmentType.RIGHT,
                                          children: [
                                            new TextRun({
                                              text: `Date: ${formatDisplayDate(invoice.billDate || patient.reportDate || '-', settings.dateFormat || 'DD-MM-YYYY')}`,
                                              size: Math.max(7, halfPt - 2),
                                              font: fontName,
                                            }),
                                          ],
                                        }),
                                      ],
                                    }),
                                  ],
                                }),
                              ],
                            }),
                            ...(billBarcodeBytes && billBarcodeBytes.length > 0
                              ? [
                                  new Paragraph({
                                    alignment: AlignmentType.RIGHT,
                                    spacing: { before: 50, after: 30 },
                                    children: [
                                      new ImageRun({
                                        type: 'png',
                                        data: billBarcodeBytes,
                                        transformation: { width: 155, height: 26 },
                                      }),
                                    ],
                                  }),
                                ]
                              : []),
                          ],
                        }),
                      ]
                    : []),
                ],
              }),
            ],
          }),
        ]
      : [
          new Paragraph({
            spacing: { before: Math.round(autoScale.headerReserveMm * 56.7), after: 40 },
            children: showBillBox
              ? [
                  new TextRun({
                    text: `${settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT'} — #${invoice.billNumber} (${formatDisplayDate(invoice.billDate || patient.reportDate || '-', settings.dateFormat || 'DD-MM-YYYY')})`,
                    bold: true,
                    size: halfPt,
                    font: fontName,
                  }),
                ]
              : [],
          }),
        ]),
    new Paragraph({ spacing: { after: 60 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_TABLE_BORDERS,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 58, type: WidthType.PERCENTAGE },
              borders: {
                ...activeBorders(),
                right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              },
              children: [
                new Paragraph({
                  spacing: { after: 28 },
                  children: [
                    new TextRun({ text: 'Patient: ', size: halfPt, font: { ascii: fontName, hAnsi: fontName, cs: 'Nirmala UI', eastAsia: fontName } }),
                    new TextRun({ text: patientDisplayName, bold: true, size: halfPt, font: { ascii: fontName, hAnsi: fontName, cs: 'Nirmala UI', eastAsia: fontName } }),
                  ],
                }),
                ...(showDoctor
                  ? [
                      new Paragraph({
                        children: [
                          new TextRun({ text: 'Ref. Doctor: ', size: halfPt, font: { ascii: fontName, hAnsi: fontName, cs: 'Nirmala UI', eastAsia: fontName } }),
                          new TextRun({ text: refDoctorText, bold: true, size: halfPt, font: { ascii: fontName, hAnsi: fontName, cs: 'Nirmala UI', eastAsia: fontName } }),
                        ],
                      }),
                    ]
                  : []),
              ],
            }),
            new TableCell({
              width: { size: 42, type: WidthType.PERCENTAGE },
              borders: {
                ...activeBorders(),
                left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              },
              margins: { top: 45, bottom: 45, left: 100, right: 60 },
              children: [
                ...(showPatientId
                  ? [
                      new Paragraph({
                        alignment: AlignmentType.LEFT,
                        spacing: { after: 28 },
                        children: [
                          new TextRun({ text: 'Patient ID: ', size: halfPt, font: { ascii: fontName, hAnsi: fontName, cs: 'Nirmala UI', eastAsia: fontName } }),
                          new TextRun({ text: `#${pidDisplay}`, bold: true, size: halfPt, font: { ascii: fontName, hAnsi: fontName, cs: 'Nirmala UI', eastAsia: fontName } }),
                          ...(formatNumericUhid(patient.uhid)
                            ? [
                                new TextRun({ text: ' | ', size: halfPt, color: '64748B', font: { ascii: fontName, hAnsi: fontName, cs: 'Nirmala UI', eastAsia: fontName } }),
                                new TextRun({ text: 'UHID: ', size: halfPt, font: { ascii: fontName, hAnsi: fontName, cs: 'Nirmala UI', eastAsia: fontName } }),
                                new TextRun({ text: formatNumericUhid(patient.uhid), bold: true, size: halfPt, font: { ascii: fontName, hAnsi: fontName, cs: 'Nirmala UI', eastAsia: fontName } }),
                              ]
                            : []),
                        ],
                      }),
                    ]
                  : []),
                ...(showAgeSex
                  ? [
                      new Paragraph({
                        alignment: AlignmentType.LEFT,
                        children: [
                          new TextRun({ text: 'Age / Sex: ', size: halfPt, font: { ascii: fontName, hAnsi: fontName, cs: 'Nirmala UI', eastAsia: fontName } }),
                          new TextRun({ text: ageGenderText, bold: true, size: halfPt, font: { ascii: fontName, hAnsi: fontName, cs: 'Nirmala UI', eastAsia: fontName } }),
                        ],
                      }),
                    ]
                  : []),
              ],
            }),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { after: 80 }, children: [] }),
    makeItemsTable(),
    new Paragraph({ spacing: { after: 80 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: NO_TABLE_BORDERS,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 54, type: WidthType.PERCENTAGE },
              borders: noCellBorders,
              margins: { top: 0, bottom: 0, left: 0, right: 80 },
              children: [
                ...(showWords
                  ? [
                      new Table({
                        width: { size: 100, type: WidthType.PERCENTAGE },
                        layout: TableLayoutType.FIXED,
                        borders: NO_TABLE_BORDERS,
                        rows: [
                          new TableRow({
                            children: [
                              new TableCell({
                                borders: activeBorders(),
                                margins: { top: 45, bottom: 45, left: 70, right: 70 },
                                children: [
                                  new Paragraph({
                                    spacing: { before: 0, after: 15 },
                                    children: [new TextRun({ text: 'AMOUNT IN WORDS:', bold: true, size: Math.max(7, halfPt - 3), font: fontName })],
                                  }),
                                  new Paragraph({
                                    spacing: { before: 0, after: 0 },
                                    children: [
                                      new TextRun({
                                        text: normalizeAmountInWords(amountInWords, netPayable),
                                        bold: true,
                                        size: Math.max(8, halfPt - 1),
                                        font: fontName,
                                      }),
                                    ],
                                  }),
                                ],
                              }),
                            ],
                          }),
                        ],
                      }),
                    ]
                  : []),
                ...(showPayMode || showPayStatus
                  ? [
                      new Paragraph({
                        spacing: { before: 60, after: 20 },
                        children: [
                          ...(showPayMode
                            ? [
                                new TextRun({ text: 'Payment Mode: ', bold: true, size: Math.max(8, halfPt - 1), font: fontName }),
                                new TextRun({ text: paymentMode, size: Math.max(8, halfPt - 1), font: fontName }),
                              ]
                            : []),
                          ...(showPayStatus
                            ? [
                                new TextRun({
                                  text: showPayMode ? `  [${statusText}]` : 'Status: ',
                                  bold: true,
                                  size: Math.max(7, halfPt - 2),
                                  font: fontName,
                                }),
                                ...(!showPayMode
                                  ? [
                                      new TextRun({
                                        text: `[${statusText}]`,
                                        bold: true,
                                        size: Math.max(7, halfPt - 2),
                                        font: fontName,
                                      }),
                                    ]
                                  : []),
                              ]
                            : []),
                        ],
                      }),
                    ]
                  : []),
                ...(showTerms && termsDisplay
                  ? [
                      new Paragraph({
                        children: [
                          new TextRun({ text: 'Terms: ', bold: true, size: Math.max(7, halfPt - 2), font: fontName }),
                          new TextRun({ text: termsDisplay, size: Math.max(7, halfPt - 2), font: fontName }),
                        ],
                      }),
                    ]
                  : []),
              ],
            }),
            new TableCell({
              width: { size: 46, type: WidthType.PERCENTAGE },
              borders: noCellBorders,
              children: [makeTotalsTable()],
            }),
          ],
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 120 },
      border:
        borderMode === 'none'
          ? undefined
          : { top: { style: BorderStyle.SINGLE, size: 8, color: tableBorderColor } },
      children: [],
    }),
    ...(hasQr && qrPos === 'bottom-center'
      ? [
          ...makeQrCardTable(AlignmentType.CENTER),
          ...sigBlocks,
        ]
      : [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            borders: NO_TABLE_BORDERS,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 52, type: WidthType.PERCENTAGE },
                    verticalAlign: VerticalAlign.BOTTOM,
                    borders: noCellBorders,
                    margins: { top: 60, bottom: 0, left: 0, right: 80 },
                    children: [
                      ...(hasQr && qrPos === 'bottom-left' ? makeQrCardTable(AlignmentType.LEFT) : []),
                      ...(sigPos === 'left' ? sigBlocks : []),
                    ],
                  }),
                  new TableCell({
                    width: { size: 48, type: WidthType.PERCENTAGE },
                    verticalAlign: VerticalAlign.BOTTOM,
                    borders: noCellBorders,
                    margins: { top: 60, bottom: 20, left: 80, right: 0 },
                    children: [
                      ...(hasQr && qrPos === 'bottom-right' ? makeQrCardTable(AlignmentType.RIGHT) : []),
                      ...(sigPos !== 'left' ? sigBlocks : []),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ]),
    ...(showThankYou
      ? [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 120, after: 0 },
            children: [
              new TextRun({
                text: thankYouMsg,
                bold: false,
                color: '000000',
                size: Math.max(8, halfPt - 1),
                font: fontName,
              }),
            ],
          }),
        ]
      : []),
    ...(autoScale.footerReserveMm > 0
      ? [new Paragraph({ spacing: { after: Math.round(autoScale.footerReserveMm * 56.7) }, children: [] })]
      : []),
  ];

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: Math.round(pageWidthMm * 56.7),
              height: Math.round(pageHeightMm * 56.7),
            },
            margin: {
              top: Math.round((billPageSetup?.marginTopMm ?? 6) * 56.7),
              bottom: Math.round((billPageSetup?.marginBottomMm ?? 6) * 56.7),
              left: Math.round((billPageSetup?.marginLeftMm ?? 6.5) * 56.7),
              right: Math.round((billPageSetup?.marginRightMm ?? 6.5) * 56.7),
            },
          },
        },
        children,
      },
    ],
  });

  const bytes = new Uint8Array(await Packer.toArrayBuffer(doc));
  const filename = buildPatientDocumentFilename({
    patientName: invoice.patientName || patient.fullName,
    dateStr: invoice.billDate || patient.reportDate || patient.sampleCollectionDate,
    ext: 'docx',
    isBill: true,
  });
  return {
    bytes,
    blob: typeof Blob !== 'undefined' ? uint8ToDocxBlob(bytes) : (null as unknown as Blob),
    filename,
  };
}
