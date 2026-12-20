import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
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
  getHematologySubSectionHeading,
  getPrintFlagSymbol,
  resolveBarcodeValue,
  resolveHistoricalReportRange,
} from './pdfReportGenerator';
import { getBillShortTestName, getDisplayTestName } from './testDisplay';
import { capitalizeProperly } from './textFormatting';
import { buildPatientDocumentFilename } from './documentFilename';
import { formatResultMatchingRange } from './numberFormat';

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

const HEADER_RULE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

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
  const lineSpacingDocx = Math.max(220, Math.round(Number(pageConfig.lineSpacingRatio || 1.28) * 240));
  const trackingTwips = Math.round(Number(pageConfig.letterSpacingPx || 0) * 20);
  const patientAgeYears = parsePatientAgeYears(patient.age, patient.ageUnit);
  const useShort = settings.useShortTestNames !== false;
  const wNameRaw = pageConfig.testNameColWidthPct || 27;
  const wResRaw = pageConfig.resultColWidthPct || 29;
  const wUnitRaw = pageConfig.unitColWidthPct || 11;
  const wRangeRaw = pageConfig.rangeColWidthPct || 33;
  const wSum = Math.max(1, wNameRaw + wResRaw + wUnitRaw + wRangeRaw);
  const pctName = Math.round((wNameRaw / wSum) * 100);
  const pctRes = Math.round((wResRaw / wSum) * 100);
  const pctUnit = Math.round((wUnitRaw / wSum) * 100);
  const pctRange = Math.max(12, 100 - pctName - pctRes - pctUnit);
  const colPcts = [pctName, pctRes, pctUnit, pctRange];
  const cellPad = { top: 28, bottom: 28, left: 45, right: 45 };

  const makeRun = (
    text: string,
    opts?: { bold?: boolean; italics?: boolean; size?: number; color?: string; font?: string; underline?: boolean }
  ) =>
    new TextRun({
      text,
      bold: opts?.bold,
      italics: opts?.italics,
      size: opts?.size ?? halfPt,
      color: opts?.color ?? '000000',
      font: opts?.font ?? fontName,
      characterSpacing: trackingTwips || undefined,
      underline: opts?.underline ? { type: UnderlineType.SINGLE } : undefined,
    });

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

  const bc = resolveBarcodeValue(patient, report.billing?.billNumber, pageConfig.barcodeValueSource || 'pid');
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
      const demoTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 62, type: WidthType.PERCENTAGE },
                borders: NO_DOCX_BORDERS,
                margins: { top: 30, bottom: 30, left: 0, right: 80 },
                children: [
                  new Paragraph({
                    spacing: { after: 35, line: lineSpacingDocx },
                    children: [
                      makeRun('Patient Name: ', { bold: false, color: '111827' }),
                      makeRun(capitalizeProperly(patient.fullName || '-'), { bold: true }),
                    ],
                  }),
                  new Paragraph({
                    spacing: { after: 20, line: lineSpacingDocx },
                    children: [
                      makeRun('Ref. Doctor: ', { bold: false, color: '111827' }),
                      makeRun(
                        capitalizeProperly((patient.referringDoctor || 'Self').replace('/ स्वतः', '').trim() || 'Self'),
                        { bold: true }
                      ),
                    ],
                  }),
                  ...(pageConfig.showQRCode !== false && pageConfig.showBarcodeLabel !== false
                    ? [
                        new Paragraph({
                          spacing: { before: 20, after: 10 },
                          children: [makeRun(`Tracking Ref: ${bc.labelPrefix}`, { bold: true, size: halfPt - 2 })],
                        }),
                      ]
                    : []),
                ],
              }),
              new TableCell({
                width: { size: 38, type: WidthType.PERCENTAGE },
                borders: NO_DOCX_BORDERS,
                margins: { top: 30, bottom: 30, left: 80, right: 0 },
                children: [
                  new Paragraph({
                    spacing: { after: 35, line: lineSpacingDocx },
                    children: [
                      makeRun('Patient ID: ', { bold: false, color: '111827' }),
                      makeRun(`#${patient.patientId || '1'}`, { bold: true }),
                    ],
                  }),
                  new Paragraph({
                    spacing: { after: 35, line: lineSpacingDocx },
                    children: [
                      makeRun('Date: ', { bold: false, color: '111827' }),
                      makeRun(patient.reportDate || patient.sampleCollectionDate || '-', { bold: true }),
                    ],
                  }),
                  new Paragraph({
                    spacing: { after: 20, line: lineSpacingDocx },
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
      children.push(new Paragraph({ spacing: { after: 55 }, children: [] }));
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
        children: ['Test Description', 'Result', 'Unit', 'Biological Reference Range'].map((hdr, idx) => (
          new TableCell({
            width: { size: colPcts[idx], type: WidthType.PERCENTAGE },
            borders: HEADER_RULE_BORDERS,
            margins: { top: 65, bottom: 65, left: 45, right: 45 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { before: 10, after: 10 },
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
            borders: NO_DOCX_BORDERS,
            margins: { top: 90, bottom: 50, left: 45, right: 45 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 40, after: 20 },
                children: [makeRun(reportBanner, { bold: true, size: halfPt + 1, underline: true })],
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
              borders: NO_DOCX_BORDERS,
              margins: { top: 75, bottom: 25, left: 45, right: 45 },
              children: [
                new Paragraph({
                  spacing: { before: 20, after: 10 },
                  children: [makeRun(cleanCat, { bold: true, size: halfPt, underline: true })],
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
                  margins: { top: 55, bottom: 20, left: 45, right: 45 },
                  children: [
                    new Paragraph({
                      spacing: { before: 15, after: 10 },
                      children: [makeRun(subHead, { bold: true, size: halfPt - 1, underline: true })],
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
            spacing: { line: lineSpacingDocx },
            children: [makeRun(dispName, { bold: isAdded })],
          }),
        ];
        if (pageConfig.showTestNotes && item.customNote?.trim() && !item.customNote.includes('ऑटो-कॅल्क्युलेटेड')) {
          nameParagraphs.push(
            new Paragraph({
              spacing: { line: lineSpacingDocx },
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
                borders: NO_DOCX_BORDERS,
                margins: cellPad,
                children: nameParagraphs,
              }),
              new TableCell({
                width: { size: colPcts[1], type: WidthType.PERCENTAGE },
                borders: NO_DOCX_BORDERS,
                margins: cellPad,
                children: [
                  new Paragraph({
                    spacing: { line: lineSpacingDocx },
                    children: [
                      makeRun(
                        `${
                          item.result ? formatResultMatchingRange(item.result, displayRange) : '-'
                        }${flag ? `  ${flag}` : ''}`,
                        {
                          bold: isAbnormal,
                          color: isAbnormal ? '000000' : '111827',
                        }
                      ),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: colPcts[2], type: WidthType.PERCENTAGE },
                borders: NO_DOCX_BORDERS,
                margins: cellPad,
                children: [new Paragraph({ spacing: { line: lineSpacingDocx }, children: [makeRun(unitStr, { color: '111827' })] })],
              }),
              new TableCell({
                width: { size: colPcts[3], type: WidthType.PERCENTAGE },
                borders: NO_DOCX_BORDERS,
                margins: cellPad,
                children: [
                  new Paragraph({
                    spacing: { line: lineSpacingDocx },
                    children: [
                      makeRun(item.normalRangeBlank || master?.normalRangeBlank ? '' : displayRange || '-'),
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
        spacing: { before: 220, after: 60 },
        border:
          pageConfig.showFooterDivider === false
            ? undefined
            : { top: { style: BorderStyle.SINGLE, size: 10, color: '000000' } },
        children: [],
      })
    );
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                borders: NO_DOCX_BORDERS,
                margins: { top: 40, bottom: 20, left: 0, right: 80 },
                children: leftSig
                  ? [
                      new Paragraph({
                        spacing: { after: 30 },
                        children: [makeRun(leaveBlankSignature ? '_____________________' : `[${leftSig.name}]`, { italics: true })],
                      }),
                      new Paragraph({ children: [makeRun(leftSig.name, { bold: true })] }),
                      new Paragraph({
                        children: [
                          makeRun(`${leftSig.designation || ''} ${leftSig.qualification ? `(${leftSig.qualification})` : ''}`.trim(), {
                            size: halfPt - 2,
                          }),
                        ],
                      }),
                    ]
                  : [new Paragraph({ children: [] })],
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                borders: NO_DOCX_BORDERS,
                margins: { top: 40, bottom: 20, left: 80, right: 0 },
                children: rightSig
                  ? [
                      new Paragraph({
                        alignment: AlignmentType.RIGHT,
                        spacing: { after: 30 },
                        children: [makeRun(leaveBlankSignature ? '_____________________' : `[${rightSig.name}]`, { italics: true })],
                      }),
                      new Paragraph({ alignment: AlignmentType.RIGHT, children: [makeRun(rightSig.name, { bold: true })] }),
                      new Paragraph({
                        alignment: AlignmentType.RIGHT,
                        children: [
                          makeRun(
                            `${rightSig.designation || ''} ${rightSig.qualification ? `(${rightSig.qualification})` : ''}`.trim(),
                            { size: halfPt - 2 }
                          ),
                        ],
                      }),
                    ]
                  : [new Paragraph({ children: [] })],
              }),
            ],
          }),
        ],
      })
    );
  });

  const footerChildren: Paragraph[] = [];
  if (pageConfig.showPageNumbers !== false) {
    footerChildren.push(
      new Paragraph({
        alignment: pageConfig.pageNumberPosition === 'bottom-right' ? AlignmentType.RIGHT : AlignmentType.CENTER,
        children: [
          makeRun('Page ', { bold: true, size: halfPt - 2 }),
          new TextRun({ children: [PageNumber.CURRENT], bold: true, size: halfPt - 2, font: fontName }),
          makeRun(' of ', { bold: true, size: halfPt - 2 }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], bold: true, size: halfPt - 2, font: fontName }),
        ],
      })
    );
  }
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
              top: Math.round((pageConfig.marginTopMm || 10) * 56.7),
              bottom: Math.round((pageConfig.marginBottomMm || 10) * 56.7),
              left: Math.round((pageConfig.marginLeftMm || 10) * 56.7),
              right: Math.round((pageConfig.marginRightMm || 10) * 56.7),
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

  const fmt = billPageSetup?.format || (pageConfig?.pageSize === 'A4' ? 'A4' : 'A5');
  const pageWidthMm = Math.max(
    50,
    Math.min(
      350,
      billPageSetup?.widthMm ||
        (fmt === '80mm' ? 80 : fmt === '58mm' ? 58 : fmt === 'A4' ? 210 : 148)
    )
  );
  const isThermalNarrow = pageWidthMm < 115;
  const pageHeightMm = billPageSetup?.autoHeight
    ? isThermalNarrow
      ? Math.max(130, 115 + billRows.length * 8)
      : Math.max(140, 130 + billRows.length * 9)
    : Math.max(
        80,
        Math.min(
          420,
          billPageSetup?.heightMm ||
            (fmt === '80mm' || fmt === '58mm'
              ? Math.max(130, 115 + billRows.length * 8)
              : fmt === 'A4'
              ? 297
              : 210)
        )
      );

  const fontName = mapDocxFont(pageConfig?.fontFamily);
  const basePt = Number(billPageSetup?.fontSizePt || (isThermalNarrow ? 8.5 : 9.5));
  const halfPt = Math.max(14, Math.round(basePt * 2));

  const normalizeBillItemName = (rawName: string): string => {
    const trimmed = String(rawName || '').trim();
    if (/complete blood count\s*\(cbc\s*profile\)/i.test(trimmed)) {
      return 'Complete Blood Count (CBC)';
    }
    return getBillShortTestName(undefined, trimmed) || trimmed;
  };

  const patientDisplayName = capitalizeProperly(invoice.patientName || patient.fullName || '-');
  const pidDisplay = invoice.patientId || patient.patientId || '1';
  const refDoctorText = invoice.hideDoctorOnBill
    ? '-'
    : capitalizeProperly(
        (invoice.doctorName || patient.referringDoctor || 'Self')
          .replace('/ स्वतः', '')
          .trim() || 'Self'
      );
  const ageGenderText =
    ageSexOverride ||
    invoice.ageSexDisplay ||
    `${patient.age || '-'} ${patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit} / ${patient.gender}`;

  const grossTotal = invoice.totalAmount ?? billRows.reduce((s, r) => s + r.amount, 0);
  const discountVal = invoice.discountAmount || 0;
  const gstVal = invoice.gstAmount || 0;
  const netPayable = invoice.netPayable ?? Math.max(0, grossTotal - discountVal + gstVal);
  const concessionVal = invoice.concessionAmount || 0;
  const retainedVal = invoice.overpaymentRetained || 0;
  const totalPaid = invoice.paidAmount || 0;
  const balanceDue = invoice.balanceAmount ?? Math.max(0, netPayable - concessionVal - totalPaid);
  const paymentMode =
    (invoice.paymentHistory && invoice.paymentHistory.length > 0
      ? invoice.paymentHistory[invoice.paymentHistory.length - 1].paymentMode
      : invoice.paymentMode || report.billing?.paymentMode) || 'Cash';
  const signatoryDisplay =
    signatoryNameOverride !== undefined
      ? signatoryNameOverride
      : invoice.signatoryName !== undefined
      ? invoice.signatoryName
      : settings.technicianName || '';
  const termsDisplay = termsText || invoice.termsText || 'Bring this bill / PID for report collection.';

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
                borders: makeDocxBorders('000000'),
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: tr.label,
                        bold: Boolean(tr.highlight || tr.strong),
                        size: tr.highlight ? halfPt + 1 : halfPt - 1,
                        font: fontName,
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 42, type: WidthType.PERCENTAGE },
                shading: tr.highlight ? { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' } : undefined,
                borders: makeDocxBorders('000000'),
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: tr.value,
                        bold: true,
                        size: tr.highlight ? halfPt + 1 : halfPt - 1,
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
              width: { size: 12, type: WidthType.PERCENTAGE },
              shading: { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' },
              borders: makeDocxBorders('000000'),
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: 'Sr.', bold: true, size: halfPt, font: fontName })],
                }),
              ],
            }),
            new TableCell({
              width: { size: 62, type: WidthType.PERCENTAGE },
              shading: { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' },
              borders: makeDocxBorders('000000'),
              children: [
                new Paragraph({
                  children: [new TextRun({ text: 'Test Name', bold: true, size: halfPt, font: fontName })],
                }),
              ],
            }),
            new TableCell({
              width: { size: 26, type: WidthType.PERCENTAGE },
              shading: { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' },
              borders: makeDocxBorders('000000'),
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
                  borders: makeDocxBorders('000000'),
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [new TextRun({ text: String(r.srNo), bold: true, size: halfPt, font: fontName })],
                    }),
                  ],
                }),
                new TableCell({
                  borders: makeDocxBorders('000000'),
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: normalizeBillItemName(r.name), size: halfPt, font: fontName })],
                    }),
                  ],
                }),
                new TableCell({
                  borders: makeDocxBorders('000000'),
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

  const children: (Paragraph | Table)[] = isThermalNarrow
    ? [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 20 },
          children: [
            new TextRun({
              text: String(settings.labName || 'PATHOLOGY LABORATORY').toUpperCase(),
              bold: true,
              size: halfPt + 4,
              font: fontName,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: `${settings.address || ''} • Tel: ${settings.phone || ''}`,
              size: halfPt - 2,
              font: fontName,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 30 },
          children: [
            new TextRun({
              text: `${settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT'} — #${invoice.billNumber} (${
                invoice.billDate || patient.reportDate || '-'
              })`,
              bold: true,
              size: halfPt,
              font: fontName,
            }),
          ],
        }),
        new Paragraph({
          spacing: { after: 20 },
          children: [
            new TextRun({ text: 'Patient: ', size: halfPt, font: fontName }),
            new TextRun({ text: patientDisplayName, bold: true, size: halfPt, font: fontName }),
          ],
        }),
        new Paragraph({
          spacing: { after: 20 },
          children: [
            new TextRun({ text: 'Ref. Doctor: ', size: halfPt, font: fontName }),
            new TextRun({ text: refDoctorText, bold: true, size: halfPt, font: fontName }),
          ],
        }),
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({ text: `PID: #${pidDisplay}  |  Age/Sex: ${ageGenderText}`, size: halfPt - 1, font: fontName }),
          ],
        }),
        makeItemsTable(),
        new Paragraph({ spacing: { after: 60 }, children: [] }),
        makeTotalsTable(),
        new Paragraph({
          spacing: { before: 60, after: 30 },
          children: [
            new TextRun({ text: 'AMOUNT IN WORDS: ', bold: true, size: halfPt - 2, font: fontName }),
            new TextRun({ text: amountInWords, bold: true, size: halfPt - 1, font: fontName }),
          ],
        }),
        new Paragraph({
          spacing: { after: 20 },
          children: [
            new TextRun({ text: 'Payment Mode: ', bold: true, size: halfPt - 1, font: fontName }),
            new TextRun({ text: paymentMode, size: halfPt - 1, font: fontName }),
          ],
        }),
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({ text: 'Terms: ', bold: true, size: halfPt - 2, font: fontName }),
            new TextRun({ text: termsDisplay, size: halfPt - 2, font: fontName }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          border: { top: { style: BorderStyle.SINGLE, size: 6, color: '000000' } },
          spacing: { before: 60 },
          children: [
            new TextRun({
              text: signatoryDisplay ? `Authorized Signatory: ${signatoryDisplay}` : 'Authorized Signatory',
              bold: true,
              size: halfPt - 1,
              font: fontName,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new TextRun({ text: 'Thank you for visiting!', size: halfPt - 1, font: fontName })],
        }),
      ]
    : [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 62, type: WidthType.PERCENTAGE },
                  borders: {
                    ...noCellBorders,
                    bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
                  },
                  children: [
                    new Paragraph({
                      spacing: { after: 30 },
                      children: [
                        new TextRun({
                          text: String(settings.labName || 'PATHOLOGY LABORATORY').toUpperCase(),
                          bold: true,
                          size: halfPt + 7,
                          font: fontName,
                        }),
                      ],
                    }),
                    ...(settings.tagline
                      ? [
                          new Paragraph({
                            spacing: { after: 20 },
                            children: [new TextRun({ text: settings.tagline, bold: true, size: halfPt - 1, font: fontName })],
                          }),
                        ]
                      : []),
                    new Paragraph({
                      spacing: { after: 20 },
                      children: [
                        new TextRun({
                          text: `${settings.address || ''} • Tel: ${settings.phone || ''}`,
                          size: halfPt - 2,
                          font: fontName,
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 80 },
                      children: [
                        new TextRun({
                          text: `Reg: ${settings.regNumber || '-'}${settings.enableGst && settings.gstin ? ` | GSTIN: ${settings.gstin}` : ''}`,
                          size: halfPt - 3,
                          font: fontName,
                        }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 38, type: WidthType.PERCENTAGE },
                  borders: {
                    ...noCellBorders,
                    bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
                  },
                  children: [
                    new Table({
                      width: { size: 100, type: WidthType.PERCENTAGE },
                      rows: [
                        new TableRow({
                          children: [
                            new TableCell({
                              shading: { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' },
                              borders: makeDocxBorders('000000'),
                              children: [
                                new Paragraph({
                                  alignment: AlignmentType.CENTER,
                                  children: [
                                    new TextRun({
                                      text: settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT',
                                      bold: true,
                                      size: halfPt - 2,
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
                              borders: makeDocxBorders('000000'),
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
                                      text: `Date: ${invoice.billDate || patient.reportDate || '-'}`,
                                      size: halfPt - 2,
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
                    new Paragraph({ spacing: { after: 60 }, children: [] }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ spacing: { after: 80 }, children: [] }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 54, type: WidthType.PERCENTAGE },
                  borders: makeDocxBorders('000000'),
                  children: [
                    new Paragraph({
                      spacing: { after: 40 },
                      children: [
                        new TextRun({ text: 'Patient: ', size: halfPt, font: fontName }),
                        new TextRun({ text: patientDisplayName, bold: true, size: halfPt, font: fontName }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({ text: 'Ref. Doctor: ', size: halfPt, font: fontName }),
                        new TextRun({ text: refDoctorText, bold: true, size: halfPt, font: fontName }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 46, type: WidthType.PERCENTAGE },
                  borders: makeDocxBorders('000000'),
                  children: [
                    new Paragraph({
                      spacing: { after: 40 },
                      children: [
                        new TextRun({ text: 'Patient ID: ', size: halfPt, font: fontName }),
                        new TextRun({ text: `#${pidDisplay}`, bold: true, size: halfPt, font: fontName }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({ text: 'Age / Sex: ', size: halfPt, font: fontName }),
                        new TextRun({ text: ageGenderText, bold: true, size: halfPt, font: fontName }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ spacing: { after: 100 }, children: [] }),
        makeItemsTable(),
        new Paragraph({ spacing: { after: 100 }, children: [] }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 54, type: WidthType.PERCENTAGE },
                  borders: noCellBorders,
                  children: [
                    new Table({
                      width: { size: 96, type: WidthType.PERCENTAGE },
                      rows: [
                        new TableRow({
                          children: [
                            new TableCell({
                              shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
                              borders: makeDocxBorders('000000'),
                              children: [
                                new Paragraph({
                                  children: [new TextRun({ text: 'AMOUNT IN WORDS:', bold: true, size: halfPt - 3, font: fontName })],
                                }),
                                new Paragraph({
                                  children: [new TextRun({ text: amountInWords, bold: true, size: halfPt - 1, font: fontName })],
                                }),
                              ],
                            }),
                          ],
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { before: 80, after: 30 },
                      children: [
                        new TextRun({ text: 'Payment Mode: ', bold: true, size: halfPt - 1, font: fontName }),
                        new TextRun({ text: paymentMode, size: halfPt - 1, font: fontName }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({ text: 'Terms: ', bold: true, size: halfPt - 2, font: fontName }),
                        new TextRun({ text: termsDisplay, size: halfPt - 2, font: fontName }),
                      ],
                    }),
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
          spacing: { before: 180 },
          border: { top: { style: BorderStyle.SINGLE, size: 8, color: '000000' } },
          children: [],
        }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 55, type: WidthType.PERCENTAGE },
                  borders: noCellBorders,
                  children: [
                    new Paragraph({
                      spacing: { before: 100 },
                      children: [new TextRun({ text: 'Thank you for visiting!', size: halfPt - 1, font: fontName })],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 45, type: WidthType.PERCENTAGE },
                  borders: noCellBorders,
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      spacing: { before: 100 },
                      children: [new TextRun({ text: 'Authorized Signatory', bold: true, size: halfPt - 1, font: fontName })],
                    }),
                    ...(signatoryDisplay
                      ? [
                          new Paragraph({
                            alignment: AlignmentType.RIGHT,
                            children: [new TextRun({ text: signatoryDisplay, size: halfPt - 3, font: fontName })],
                          }),
                        ]
                      : []),
                  ],
                }),
              ],
            }),
          ],
        }),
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
              top: Math.round((billPageSetup?.marginTopMm ?? (isThermalNarrow ? 3 : 6)) * 56.7),
              bottom: Math.round((billPageSetup?.marginBottomMm ?? (isThermalNarrow ? 3 : 6)) * 56.7),
              left: Math.round((billPageSetup?.marginLeftMm ?? (isThermalNarrow ? 3 : 7)) * 56.7),
              right: Math.round((billPageSetup?.marginRightMm ?? (isThermalNarrow ? 3 : 7)) * 56.7),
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
