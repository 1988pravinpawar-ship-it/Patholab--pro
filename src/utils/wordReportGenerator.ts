import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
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
import { getDisplayTestName } from './testDisplay';
import { capitalizeFirstLetter, capitalizeProperly } from './textFormatting';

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
  const fontName = mapDocxFont(pageConfig.fontFamily);
  const basePt = Number(pageConfig.fontSizePt || 10.5);
  const halfPt = Math.max(16, Math.round(basePt * 2));
  const lineSpacingDocx = Math.max(220, Math.round(Number(pageConfig.lineSpacingRatio || 1.28) * 240));
  const trackingTwips = Math.round(Number(pageConfig.letterSpacingPx || 0) * 20);
  const patientAgeYears = parsePatientAgeYears(patient.age, patient.ageUnit);
  const useShort = settings.useShortTestNames !== false;

  const makeRun = (
    text: string,
    opts?: { bold?: boolean; italics?: boolean; size?: number; color?: string; font?: string }
  ) =>
    new TextRun({
      text,
      bold: opts?.bold,
      italics: opts?.italics,
      size: opts?.size ?? halfPt,
      color: opts?.color ?? '000000',
      font: opts?.font ?? fontName,
      characterSpacing: trackingTwips || undefined,
    });

  const blocks =
    pages && pages.length > 0
      ? pages.flatMap((p) => p.profiles)
      : (() => {
          const map = new Map<string, TestResultValue[]>();
          (report.results || [])
            .filter((r) => r.printIncluded !== false && r.result && r.result.trim() !== '' && r.result.trim() !== '-')
            .forEach((r) => {
              const cat = r.category || 'Clinical Investigations';
              if (!map.has(cat)) map.set(cat, []);
              map.get(cat)!.push(r);
            });
          return Array.from(map.entries()).map(([category, tests]) => ({ category, tests }));
        })();

  const children: (Paragraph | Table)[] = [];

  if (pageConfig.showLabHeader) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { after: 60, line: lineSpacingDocx },
        children: [makeRun(String(settings.labName || 'PATHOLOGY LABORATORY').toUpperCase(), { bold: true, size: halfPt + 8 })],
      })
    );
    if (settings.tagline) {
      children.push(
        new Paragraph({
          spacing: { after: 40 },
          children: [makeRun(settings.tagline, { bold: true, size: halfPt - 1, color: '334155' })],
        })
      );
    }
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        border:
          pageConfig.showHeaderDivider === false
            ? undefined
            : { bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000' } },
        children: [
          makeRun(
            `${settings.address || ''} • Contact: ${settings.phone || ''} | Reg: ${settings.regNumber || '-'}`,
            { size: halfPt - 3, color: '334155' }
          ),
        ],
      })
    );
  }

  if (reportStatus === 'Cancelled' || reportStatus === 'Revised' || isDuplicateCopy) {
    const labels: string[] = [];
    if (reportStatus === 'Cancelled') labels.push('CANCELLED REPORT');
    else if (reportStatus === 'Revised') labels.push('REVISED REPORT');
    if (isDuplicateCopy) labels.push('DUPLICATE COPY');
    children.push(
      new Paragraph({
        spacing: { after: 100 },
        children: [makeRun(labels.join('   •   '), { bold: true, size: halfPt, color: 'B91C1C' })],
      })
    );
  }

  const bc = resolveBarcodeValue(patient, report.billing?.billNumber, pageConfig.barcodeValueSource || 'pid');
  const demoTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 55, type: WidthType.PERCENTAGE },
            borders: makeDocxBorders('E2E8F0'),
            children: [
              new Paragraph({
                spacing: { line: lineSpacingDocx },
                children: [
                  makeRun('Patient Name: ', { bold: true }),
                  makeRun(capitalizeProperly(patient.fullName || '-'), { bold: true }),
                ],
              }),
              new Paragraph({
                spacing: { line: lineSpacingDocx },
                children: [
                  makeRun('Ref. Doctor: ', { bold: true }),
                  makeRun(capitalizeProperly((patient.referringDoctor || 'Self').replace('/ स्वतः', '').trim() || 'Self')),
                ],
              }),
              ...(pageConfig.showQRCode !== false && pageConfig.showBarcodeLabel !== false
                ? [
                    new Paragraph({
                      children: [makeRun(`Tracking Ref: ${bc.labelPrefix}`, { bold: true, size: halfPt - 2 })],
                    }),
                  ]
                : []),
            ],
          }),
          new TableCell({
            width: { size: 45, type: WidthType.PERCENTAGE },
            borders: makeDocxBorders('E2E8F0'),
            children: [
              new Paragraph({
                spacing: { line: lineSpacingDocx },
                children: [makeRun('Patient ID: ', { bold: true }), makeRun(`#${patient.patientId || '1'}`, { bold: true })],
              }),
              new Paragraph({
                spacing: { line: lineSpacingDocx },
                children: [
                  makeRun('Date: ', { bold: true }),
                  makeRun(patient.reportDate || patient.sampleCollectionDate || '-'),
                ],
              }),
              new Paragraph({
                spacing: { line: lineSpacingDocx },
                children: [
                  makeRun('Age / Sex: ', { bold: true }),
                  makeRun(`${patient.age || '-'} ${patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit} / ${patient.gender}`),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
  children.push(demoTable);
  children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));

  const tableRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: ['Test Description', 'Result', 'Unit', 'Biological Reference Range'].map((hdr, idx) => {
        const widths = [
          pageConfig.testNameColWidthPct || 42,
          pageConfig.resultColWidthPct || 16,
          pageConfig.unitColWidthPct || 15,
          pageConfig.rangeColWidthPct || 27,
        ];
        return new TableCell({
          width: { size: widths[idx], type: WidthType.PERCENTAGE },
          shading: { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' },
          borders: makeDocxBorders('000000'),
          children: [
            new Paragraph({
              spacing: { before: 40, after: 40 },
              children: [makeRun(hdr, { bold: true, size: halfPt })],
            }),
          ],
        });
      }),
    }),
  ];

  for (const grp of blocks) {
    const cleanCat = String(grp.category || '').replace(/\s*\(CBC\)\s*/i, '').trim().toUpperCase();
    tableRows.push(
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 4,
            shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
            borders: makeDocxBorders('CBD5E1'),
            children: [
              new Paragraph({
                spacing: { before: 50, after: 30 },
                children: [makeRun(cleanCat, { bold: true, size: halfPt })],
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
                borders: makeDocxBorders('E2E8F0'),
                children: [
                  new Paragraph({
                    spacing: { before: 30, after: 20 },
                    children: [makeRun(subHead, { bold: true, size: halfPt - 1 })],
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
      const dispName = `${capitalizeProperly(getDisplayTestName(item.testId, item.testName, useShort))}${isAdded ? ' *' : ''}`;
      const unitStr = item.unit && item.unit !== '-' ? item.unit : item.testId.startsWith('cbc-pbs') ? '' : '-';

      const nameParagraphs = [
        new Paragraph({
          spacing: { line: lineSpacingDocx },
          children: [makeRun(dispName, { bold: isAdded })],
        }),
      ];
      if (pageConfig.showTestNotes && item.customNote?.trim()) {
        nameParagraphs.push(
          new Paragraph({
            spacing: { line: lineSpacingDocx },
            children: [makeRun(`Note: ${capitalizeFirstLetter(item.customNote.trim())}`, { size: halfPt - 2, color: '334155' })],
          })
        );
      }

      tableRows.push(
        new TableRow({
          children: [
            new TableCell({ borders: makeDocxBorders('E2E8F0'), children: nameParagraphs }),
            new TableCell({
              borders: makeDocxBorders('E2E8F0'),
              children: [
                new Paragraph({
                  spacing: { line: lineSpacingDocx },
                  children: [makeRun(`${item.result || '-'}${flag ? `  [${flag}]` : ''}`, { bold: isAbnormal })],
                }),
              ],
            }),
            new TableCell({
              borders: makeDocxBorders('E2E8F0'),
              children: [new Paragraph({ spacing: { line: lineSpacingDocx }, children: [makeRun(unitStr)] })],
            }),
            new TableCell({
              borders: makeDocxBorders('E2E8F0'),
              children: [
                new Paragraph({
                  spacing: { line: lineSpacingDocx },
                  children: [makeRun(displayRange || '-')],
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
      rows: tableRows,
    })
  );

  if (patient.clinicalHistory?.trim() || report.overallInterpretation?.trim()) {
    children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
    if (patient.clinicalHistory?.trim()) {
      children.push(
        new Paragraph({
          spacing: { line: lineSpacingDocx },
          children: [
            makeRun('Clinical Notes / Patient History: ', { bold: true }),
            makeRun(capitalizeFirstLetter(patient.clinicalHistory.trim())),
          ],
        })
      );
    }
    if (report.overallInterpretation?.trim()) {
      children.push(
        new Paragraph({
          spacing: { line: lineSpacingDocx },
          children: [
            makeRun('Interpretation / Remarks: ', { bold: true }),
            makeRun(capitalizeFirstLetter(report.overallInterpretation.trim()), { bold: true }),
          ],
        })
      );
    }
  }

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

  children.push(new Paragraph({ spacing: { before: 240 }, children: [] }));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              borders: makeDocxBorders('FFFFFF'),
              children: leftSig
                ? [
                    new Paragraph({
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
              borders: makeDocxBorders('FFFFFF'),
              children: rightSig
                ? [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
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
            { size: halfPt - 3, color: '475569' }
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
  const safeName = (patient.fullName || 'Patient').replace(/[^a-zA-Z0-9\u0900-\u097F_-]+/g, '_');
  const filename = `PathoLab_Report_PID${patient.patientId || '1'}_${safeName}.docx`;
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
}): Promise<{ bytes: Uint8Array; blob: Blob; filename: string }> {
  const { report, invoice, settings, billRows, amountInWords } = params;
  const { patient } = report;

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: String(settings.labName || 'PATHOLOGY LABORATORY').toUpperCase(),
                bold: true,
                size: 28,
                font: 'Arial',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 120 },
            border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000' } },
            children: [
              new TextRun({
                text: `${settings.address || ''} • Tel: ${settings.phone || ''} | Reg: ${settings.regNumber || '-'}`,
                size: 18,
                font: 'Arial',
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 120, after: 100 },
            children: [
              new TextRun({
                text: `${settings.enableGst ? 'TAX BILL / RECEIPT' : 'OFFICIAL BILL / RECEIPT'}   •   Bill No: #${invoice.billNumber}   •   Date: ${invoice.billDate || patient.reportDate}`,
                bold: true,
                size: 22,
                font: 'Arial',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: `Patient: ${capitalizeProperly(patient.fullName || '-')} (PID #${patient.patientId || '1'})   |   Age/Sex: ${patient.age || '-'} ${patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit} / ${patient.gender}`,
                size: 20,
                font: 'Arial',
              }),
            ],
          }),
          ...(!invoice.hideDoctorOnBill
            ? [
                new Paragraph({
                  spacing: { after: 120 },
                  children: [
                    new TextRun({
                      text: `Ref. Doctor: ${capitalizeProperly((invoice.doctorName || patient.referringDoctor || 'Self').replace('/ स्वतः', '').trim() || 'Self')}`,
                      size: 20,
                      font: 'Arial',
                    }),
                  ],
                }),
              ]
            : []),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                tableHeader: true,
                children: ['Sr.', 'Investigation / Profile Particulars', 'Rate', 'Qty', 'Amount'].map((hdr) =>
                  new TableCell({
                    shading: { fill: 'F1F5F9', type: ShadingType.CLEAR, color: 'auto' },
                    borders: makeDocxBorders('000000'),
                    children: [new Paragraph({ children: [new TextRun({ text: hdr, bold: true, size: 20, font: 'Arial' })] })],
                  })
                ),
              }),
              ...billRows.map(
                (r) =>
                  new TableRow({
                    children: [
                      new TableCell({
                        borders: makeDocxBorders('CBD5E1'),
                        children: [new Paragraph({ children: [new TextRun({ text: String(r.srNo), size: 20, font: 'Arial' })] })],
                      }),
                      new TableCell({
                        borders: makeDocxBorders('CBD5E1'),
                        children: [
                          new Paragraph({ children: [new TextRun({ text: r.name, bold: true, size: 20, font: 'Arial' })] }),
                          ...(r.subtext
                            ? [new Paragraph({ children: [new TextRun({ text: r.subtext, size: 18, font: 'Arial' })] })]
                            : []),
                        ],
                      }),
                      new TableCell({
                        borders: makeDocxBorders('CBD5E1'),
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.RIGHT,
                            children: [new TextRun({ text: `Rs.${r.rate}`, size: 20, font: 'Arial' })],
                          }),
                        ],
                      }),
                      new TableCell({
                        borders: makeDocxBorders('CBD5E1'),
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.CENTER,
                            children: [new TextRun({ text: String(r.qty), size: 20, font: 'Arial' })],
                          }),
                        ],
                      }),
                      new TableCell({
                        borders: makeDocxBorders('CBD5E1'),
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.RIGHT,
                            children: [new TextRun({ text: `Rs.${r.amount}`, bold: true, size: 20, font: 'Arial' })],
                          }),
                        ],
                      }),
                    ],
                  })
              ),
            ],
          }),
          new Paragraph({
            spacing: { before: 140, after: 60 },
            children: [
              new TextRun({
                text: `Gross: Rs.${invoice.totalAmount}   |   Discount: Rs.${invoice.discountAmount || 0}   |   Net Payable: Rs.${invoice.netPayable}`,
                bold: true,
                size: 21,
                font: 'Arial',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: `Paid: Rs.${invoice.paidAmount}   |   Balance Due: Rs.${invoice.balanceAmount}`,
                bold: true,
                size: 21,
                font: 'Arial',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 140 },
            children: [
              new TextRun({
                text: `Amount in Words: ${amountInWords}`,
                bold: true,
                size: 20,
                font: 'Arial',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { before: 180 },
            children: [
              new TextRun({
                text: `Authorized Signatory: ${settings.technicianName || 'Authorized Cashier'}`,
                bold: true,
                size: 20,
                font: 'Arial',
              }),
            ],
          }),
        ],
      },
    ],
  });

  const bytes = new Uint8Array(await Packer.toArrayBuffer(doc));
  const safeBill = (invoice.billNumber || patient.patientId || 'Bill').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeName = (patient.fullName || 'Patient').replace(/[^a-zA-Z0-9\u0900-\u097F_-]+/g, '_');
  const filename = `PathoLab_Bill_${safeBill}_${safeName}.docx`;
  return {
    bytes,
    blob: typeof Blob !== 'undefined' ? uint8ToDocxBlob(bytes) : (null as unknown as Blob),
    filename,
  };
}
