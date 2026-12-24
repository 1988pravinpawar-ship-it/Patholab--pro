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
import { parsePatientAgeYears } from './calculator';
import { PaginatedReportPage } from './reportPagination';
import {
  drawCanvasBarcode,
  getHematologySubSectionHeading,
  getPrintFlagSymbol,
  resolveBarcodeValue,
  resolveHistoricalReportRange,
} from './pdfReportGenerator';
import { getBillShortTestName, getDisplayTestName } from './testDisplay';
import { capitalizeProperly } from './textFormatting';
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
import {
  getStoredBarcodeConfig,
  renderCode128PngDataUrl,
} from './barcodeEngine';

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
  const rowHairlineBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.SINGLE, size: 2, color: 'E5E7EB' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };
  const catBandBorders = {
    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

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
    (pageConfig.showTechnician ? { name: technicianName, designation: 'Lab Technologist', qualification: '' } : null);
  const rightSig =
    activeSigs[1] ||
    (pageConfig.showPathologist ? { name: pathologistName, designation: pathologistDegree, qualification: '' } : null);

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

    if (pageConfig.showLabHeader) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { after: 40, line: lineSpacingDocx },
          children: [makeRun(String(settings.labName || 'PATHOLOGY LABORATORY').toUpperCase(), { bold: true, size: halfPt + 8 })],
        })
      );
      if (settings.tagline) {
        children.push(
          new Paragraph({
            spacing: { after: 30 },
            children: [makeRun(settings.tagline, { bold: true, size: halfPt - 1, color: '111827' })],
          })
        );
      }
      children.push(
        new Paragraph({
          spacing: { after: 30 },
          children: [
            makeRun(`${settings.address || ''} • Contact: ${settings.phone || ''}`, { size: halfPt - 2, color: '111827' }),
          ],
        })
      );
      children.push(
        new Paragraph({
          spacing: { after: 100 },
          border:
            pageConfig.showHeaderDivider === false
              ? undefined
              : { bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000' } },
          children: [
            makeRun(
              `Reg: ${settings.regNumber || '-'} ${settings.gstin ? `| GSTIN: ${settings.gstin}` : ''} | Email: ${settings.email || '-'}`,
              { size: halfPt - 3, color: '111827' }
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
      const demoLeftPct = Math.min(68, Math.max(48, pctName + pctRes));
      const demoRightPct = 100 - demoLeftPct;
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
                margins: { top: 12, bottom: 12, left: 0, right: 60 },
                children: [
                  new Paragraph({
                    spacing: { before: 0, after: 18, line: tableLineTwips },
                    children: [
                      makeRun('Patient Name: ', { bold: false, color: '111827' }),
                      makeRun(capitalizeProperly(patient.fullName || '-'), { bold: true }),
                    ],
                  }),
                  new Paragraph({
                    spacing: { before: 0, after: 14, line: tableLineTwips },
                    children: [
                      makeRun('Ref. Doctor: ', { bold: false, color: '111827' }),
                      makeRun(
                        capitalizeProperly((patient.referringDoctor || 'Self').replace('/ स्वतः', '').trim() || 'Self'),
                        { bold: true }
                      ),
                    ],
                  }),
                  ...(pageConfig.showQRCode !== false && barcodeCfg.enabled !== false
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
                margins: { top: 12, bottom: 12, left: 12, right: 0 },
                children: [
                  new Paragraph({
                    spacing: { before: 0, after: 18, line: tableLineTwips },
                    children: [
                      makeRun('Patient ID: ', { bold: false, color: '111827' }),
                      makeRun(`#${patient.patientId || '1'}`, { bold: true }),
                    ],
                  }),
                  new Paragraph({
                    spacing: { before: 0, after: 18, line: tableLineTwips },
                    children: [
                      makeRun('Date: ', { bold: false, color: '111827' }),
                      makeRun(
                        formatDisplayDate(patient.reportDate || patient.sampleCollectionDate || '-', settings.dateFormat || 'DD-MM-YYYY'),
                        { bold: true }
                      ),
                    ],
                  }),
                  new Paragraph({
                    spacing: { before: 0, after: 10, line: tableLineTwips },
                    children: [
                      makeRun('Age / Sex: ', { bold: false, color: '111827' }),
                      makeRun(`${patient.age || '-'} ${patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit} / ${patient.gender}`, {
                        bold: true,
                      }),
                    ],
                  }),
                ],
              }),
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

    const tableRows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: ['Test Description', 'Result', 'Unit', 'Reference Range'].map((hdr, idx) => (
          new TableCell({
            width: { size: colPcts[idx], type: WidthType.PERCENTAGE },
            borders: HEADER_RULE_BORDERS,
            margins: { top: 38, bottom: 38, left: 22, right: 22 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { before: 0, after: 0, line: tableLineTwips },
                children: [makeRun(hdr, { bold: true, size: halfPt })],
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
            margins: { top: 24, bottom: 14, left: 22, right: 22 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0, line: tableLineTwips },
                children: [makeRun(reportBanner, { bold: true, size: halfPt + 1, color: '0F172A' })],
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
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F5F9' },
              margins: { top: 20, bottom: 12, left: 26, right: 26 },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 0, line: tableLineTwips },
                  children: [makeRun(cleanCat, { bold: true, size: Math.max(15, halfPt - 1), color: '0F172A' })],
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
                  borders: {
                    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                    bottom: { style: BorderStyle.SINGLE, size: 3, color: 'CBD5E1' },
                    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                  },
                  margins: { top: 18, bottom: 6, left: 26, right: 26 },
                  children: [
                    new Paragraph({
                      spacing: { before: 0, after: 0, line: tableLineTwips },
                      children: [makeRun(subHead, { bold: true, size: Math.max(14, halfPt - 2), color: '334155' })],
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
                          bold: true,
                          color: isAbnormal ? '000000' : '0F172A',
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
            : { top: { style: BorderStyle.SINGLE, size: 10, color: '000000' } },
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
                          spacing: { before: 0, after: 20 },
                          children: [makeRun(leaveBlankSignature ? '_____________________' : `[${leftSig.name}]`, { italics: true })],
                        }),
                        new Paragraph({ spacing: { before: 0, after: 0 }, children: [makeRun(leftSig.name, { bold: true })] }),
                        new Paragraph({
                          spacing: { before: 0, after: 0 },
                          children: [
                            makeRun(`${leftSig.designation || ''} ${leftSig.qualification ? `(${leftSig.qualification})` : ''}`.trim(), {
                              size: halfPt - 2,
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
                          alignment: AlignmentType.RIGHT,
                          spacing: { before: 0, after: 20 },
                          children: [makeRun(leaveBlankSignature ? '_____________________' : `[${rightSig.name}]`, { italics: true })],
                        }),
                        new Paragraph({
                          alignment: AlignmentType.RIGHT,
                          spacing: { before: 0, after: 0 },
                          children: [makeRun(rightSig.name, { bold: true })],
                        }),
                        new Paragraph({
                          alignment: AlignmentType.RIGHT,
                          spacing: { before: 0, after: 0 },
                          children: [
                            makeRun(
                              `${rightSig.designation || ''} ${rightSig.qualification ? `(${rightSig.qualification})` : ''}`.trim(),
                              { size: halfPt - 2 }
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
      const qrAlign =
        pageConfig.reportPaymentQrPosition === 'center'
          ? AlignmentType.CENTER
          : pageConfig.reportPaymentQrPosition === 'right'
          ? AlignmentType.RIGHT
          : AlignmentType.LEFT;
      const qrPayee = (pageConfig.reportPaymentQrPayeeName || '').trim() || settings.labName;
      const qrTitle = (pageConfig.reportPaymentQrTitle ?? 'Scan & Pay').trim();
      const qrUpi = (pageConfig.reportPaymentQrUpiId || '').trim();
      const qrSub = (pageConfig.reportPaymentQrSubtext || '').trim();
      if (qrTitle) {
        children.push(
          new Paragraph({
            alignment: qrAlign,
            spacing: { before: 80, after: 10 },
            children: [makeRun(qrTitle.toUpperCase(), { bold: true, size: 15 })],
          })
        );
      }
      children.push(
        new Paragraph({
          alignment: qrAlign,
          spacing: { before: 0, after: 10 },
          children: [
            new ImageRun({
              type: 'png',
              data: staticReportQrBytes,
              transformation: { width: qrPx, height: qrPx },
            }),
          ],
        })
      );
      const infoLines: TextRun[] = [];
      if (pageConfig.reportPaymentQrShowPayeeName !== false && qrPayee) {
        infoLines.push(makeRun(qrPayee, { bold: true, size: 15 }));
      }
      if (pageConfig.reportPaymentQrShowUpiText !== false && qrUpi) {
        infoLines.push(makeRun(infoLines.length ? `  |  ${qrUpi}` : qrUpi, { bold: true, size: 14 }));
      }
      if (infoLines.length > 0) {
        children.push(
          new Paragraph({
            alignment: qrAlign,
            spacing: { before: 0, after: 10 },
            children: infoLines,
          })
        );
      }
      if (qrSub) {
        children.push(
          new Paragraph({
            alignment: qrAlign,
            spacing: { before: 0, after: 20 },
            children: [makeRun(qrSub, { size: 12, color: '111827' })],
          })
        );
      }
    }
    if (pageConfig.showPageNumbers !== false) {
      children.push(
        new Paragraph({
          alignment: pageConfig.pageNumberPosition === 'bottom-right' ? AlignmentType.RIGHT : AlignmentType.CENTER,
          spacing: { before: 50, after: 0 },
          children: [
            makeRun(`Page ${pageIdx + 1} of ${resolvedPages.length}`, { bold: true, size: halfPt - 2 }),
          ],
        })
      );
    }
  });

  const footerChildren: Paragraph[] = [];
  if (pageConfig.showDisclaimer) {
    footerChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          makeRun(
            pageConfig.disclaimerText?.trim() ||
              'Laboratory results should be correlated clinically. • Authorized Computer Generated Report',
            { size: halfPt - 3, color: '111827' }
          ),
        ],
      })
    );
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
              top: Math.round(Math.max(9, pageConfig.marginTopMm || 10) * 56.7),
              bottom: Math.round(Math.max(9, pageConfig.marginBottomMm || 10) * 56.7),
              left: Math.round(Math.max(12, pageConfig.marginLeftMm || 12) * 56.7),
              right: Math.round(Math.max(12, pageConfig.marginRightMm || 12) * 56.7),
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
    return getBillShortTestName(undefined, trimmed) || trimmed;
  };

  const patientDisplayName = capitalizeProperly(invoice.patientName || patient.fullName || '-');
  const pidDisplay = invoice.patientId || patient.patientId || '1';
  const showDoctor = billPageSetup?.showDoctorName !== false && !invoice.hideDoctorOnBill;
  const refDoctorText = capitalizeProperly(
    (invoice.doctorName || patient.referringDoctor || 'Self').replace('/ स्वतः', '').trim() || 'Self'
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

  const makeTotalsTable = () =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: totalsRows.map(
        (tr) =>
          new TableRow({
            children: [
              new TableCell({
                width: { size: 58, type: WidthType.PERCENTAGE },
                shading: tr.highlight ? { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' } : undefined,
                borders: activeBorders(),
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: tr.label,
                        bold: Boolean(tr.highlight || tr.strong),
                        size: tr.highlight ? halfPt + 1 : Math.max(8, halfPt - 1),
                        font: fontName,
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 42, type: WidthType.PERCENTAGE },
                shading: tr.highlight ? { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' } : undefined,
                borders: activeBorders(),
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: tr.value,
                        bold: true,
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
              shading: { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' },
              borders: activeBorders(),
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: 'Sr.', bold: true, size: halfPt, font: fontName })],
                }),
              ],
            }),
            new TableCell({
              width: { size: 66, type: WidthType.PERCENTAGE },
              shading: { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' },
              borders: activeBorders(),
              children: [
                new Paragraph({
                  children: [new TextRun({ text: 'Test Name', bold: true, size: halfPt, font: fontName })],
                }),
              ],
            }),
            new TableCell({
              width: { size: 24, type: WidthType.PERCENTAGE },
              shading: { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' },
              borders: activeBorders(),
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [new TextRun({ text: 'Amount', bold: true, size: halfPt, font: fontName })],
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

  const makeQrParagraphs = (align: (typeof AlignmentType)[keyof typeof AlignmentType]): Paragraph[] => {
    if (!hasQr || !qrBytes) return [];
    const paras: Paragraph[] = [
      new Paragraph({
        alignment: align,
        spacing: { after: 20 },
        children: [
          new TextRun({
            text: (billPageSetup?.paymentQrTitle || 'Scan & Pay via UPI').toUpperCase(),
            bold: true,
            size: Math.max(8, halfPt - 3),
            font: fontName,
          }),
        ],
      }),
      new Paragraph({
        alignment: align,
        spacing: { after: 16 },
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
          alignment: align,
          children: [
            new TextRun({
              text: `Pay: Rs. ${strictQrPolicy.amount} (${strictQrPolicy.label})`,
              bold: true,
              color: '000000',
              size: Math.max(8, halfPt - 3),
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
          alignment: align,
          children: [
            new TextRun({
              text: qrPayeeDisplay,
              bold: true,
              size: Math.max(7.5, halfPt - 3.5),
              font: fontName,
            }),
          ],
        })
      );
    }
    if (billPageSetup?.paymentQrShowUpiText !== false && billPageSetup?.paymentQrUpiId) {
      paras.push(
        new Paragraph({
          alignment: align,
          children: [
            new TextRun({
              text: billPageSetup.paymentQrUpiId,
              bold: true,
              size: Math.max(7, halfPt - 4),
              font: fontName,
            }),
          ],
        })
      );
    }
    if (billPageSetup?.paymentQrSubtext) {
      paras.push(
        new Paragraph({
          alignment: align,
          children: [
            new TextRun({
              text: billPageSetup.paymentQrSubtext,
              size: Math.max(7, halfPt - 4),
              font: fontName,
            }),
          ],
        })
      );
    }
    return paras;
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

  const sigParagraphs: Paragraph[] = showSig
    ? [
        ...(sigImgBytes && sigImgBytes.length > 0
          ? [
              new Paragraph({
                alignment: sigAlign,
                spacing: { after: 20 },
                children: [
                  new ImageRun({
                    type: sigImgType,
                    data: sigImgBytes,
                    transformation: { width: sigDocxW, height: sigDocxH },
                  }),
                ],
              }),
            ]
          : autoScale.signatureSpaceMm > 0
          ? [new Paragraph({ spacing: { before: Math.round(autoScale.signatureSpaceMm * 56.7) }, children: [] })]
          : []),
        new Paragraph({
          alignment: sigAlign,
          spacing: { before: 80 },
          children: [new TextRun({ text: sigLabel, bold: true, size: Math.max(8, halfPt - 1), font: fontName })],
        }),
        ...(signatoryDisplay
          ? [
              new Paragraph({
                alignment: sigAlign,
                children: [new TextRun({ text: signatoryDisplay, size: Math.max(7, halfPt - 3), font: fontName })],
              }),
            ]
          : []),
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
                                      shading: { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' },
                                      borders: activeBorders(),
                                      children: [
                                        new Paragraph({
                                          alignment: AlignmentType.CENTER,
                                          children: [
                                            new TextRun({
                                              text: settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT',
                                              bold: true,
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
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 54, type: WidthType.PERCENTAGE },
              borders: activeBorders(),
              children: [
                new Paragraph({
                  spacing: { after: 28 },
                  children: [
                    new TextRun({ text: 'Patient: ', size: halfPt, font: fontName }),
                    new TextRun({ text: patientDisplayName, bold: true, size: halfPt, font: fontName }),
                  ],
                }),
                ...(showDoctor
                  ? [
                      new Paragraph({
                        children: [
                          new TextRun({ text: 'Ref. Doctor: ', size: halfPt, font: fontName }),
                          new TextRun({ text: refDoctorText, bold: true, size: halfPt, font: fontName }),
                        ],
                      }),
                    ]
                  : []),
              ],
            }),
            new TableCell({
              width: { size: 46, type: WidthType.PERCENTAGE },
              borders: activeBorders(),
              children: [
                ...(showPatientId
                  ? [
                      new Paragraph({
                        spacing: { after: 28 },
                        children: [
                          new TextRun({ text: 'Patient ID: ', size: halfPt, font: fontName }),
                          new TextRun({ text: `#${pidDisplay}`, bold: true, size: halfPt, font: fontName }),
                        ],
                      }),
                    ]
                  : []),
                ...(showAgeSex
                  ? [
                      new Paragraph({
                        children: [
                          new TextRun({ text: 'Age / Sex: ', size: halfPt, font: fontName }),
                          new TextRun({ text: ageGenderText, bold: true, size: halfPt, font: fontName }),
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
                                shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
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
                                new TextRun({ text: `  [${statusText}]`, bold: true, size: Math.max(7, halfPt - 2), font: fontName }),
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
          ...makeQrParagraphs(AlignmentType.CENTER),
          ...(showThankYou
            ? [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: thankYouMsg, size: Math.max(7, halfPt - 2), font: fontName })],
                }),
              ]
            : []),
          ...sigParagraphs,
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
                    borders: noCellBorders,
                    children: [
                      ...(hasQr && qrPos === 'bottom-left' ? makeQrParagraphs(AlignmentType.LEFT) : []),
                      ...(sigPos === 'left' ? sigParagraphs : []),
                      ...(showThankYou && (!hasQr || qrPos !== 'bottom-left') && sigPos !== 'left'
                        ? [
                            new Paragraph({
                              spacing: { before: 80 },
                              children: [new TextRun({ text: thankYouMsg, size: Math.max(8, halfPt - 1), font: fontName })],
                            }),
                          ]
                        : []),
                    ],
                  }),
                  new TableCell({
                    width: { size: 48, type: WidthType.PERCENTAGE },
                    borders: noCellBorders,
                    children: [
                      ...(hasQr && qrPos === 'bottom-right' ? makeQrParagraphs(AlignmentType.RIGHT) : []),
                      ...(sigPos !== 'left' ? sigParagraphs : []),
                      ...(showThankYou && sigPos === 'left' && (!hasQr || qrPos !== 'bottom-right')
                        ? [
                            new Paragraph({
                              alignment: AlignmentType.RIGHT,
                              spacing: { before: 80 },
                              children: [new TextRun({ text: thankYouMsg, size: Math.max(8, halfPt - 1), font: fontName })],
                            }),
                          ]
                        : []),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ]),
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
