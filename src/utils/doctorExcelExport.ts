import * as XLSX from 'xlsx';
import { DoctorProfile, LabSettings } from '../types/pathology';
import { formatLedgerDateDMY, normalizeLedgerDate } from './storage';

export interface DoctorLedgerEntryLike {
  date: string;
  patientName: string;
  billNumber: string;
  billAmount: number;
  validCharge: number;
  paidToDoctor: number;
  balance: number;
  entryKind?: 'patient' | 'payment' | 'deduction' | 'credit';
  statusNote?: string;
  balanceDue?: number;
  freeAmount?: number;
  discountAmount?: number;
  netPayable?: number;
  paidAmount?: number;
  doctorCollectedAmount?: number;
  overpaymentAmount?: number;
  isCancelled?: boolean;
}

export interface DoctorMonthlySheetRow {
  day: number | '';
  isoDate: string;
  dmyDate: string;
  patientName: string;
  total: number;
  balance: number;
  free: number;
  discount: number;
  billNumber: string;
  statusNote: string;
  validCharge: number;
}

export interface DoctorMonthlySheetSummary {
  monthStr: string; // YYYY-MM
  rangeLabel: string; // e.g. 01-12-2026 To 31-12-2026
  sheetTabName: string; // e.g. 01.12.2026
  rows: DoctorMonthlySheetRow[];
  totalSum: number;
  balanceSum: number;
  freeSum: number;
  discountSum: number;
  netPayForDoctor: number; // totalSum - balanceSum
  doctorCollectedSum: number;
  overpaymentSum: number;
  netCommissionSum: number;
}

export interface AllDoctorsSummaryItemLike {
  doctor: DoctorProfile;
  openingBalance: number;
  totalValidCharges: number;
  totalPaymentsMade: number;
  closingBalance: number;
  patientCount: number;
}

export interface LedgerSummaryLike {
  openingBalance: number;
  monthEntries: DoctorLedgerEntryLike[];
  totalValidCharges: number;
  totalPaymentsMade: number;
  closingBalance: number;
}

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export function getMonthDateRange(monthStr: string): {
  year: number;
  month: number;
  lastDay: number;
  startDMY: string;
  endDMY: string;
  rangeLabel: string;
  sheetTabName: string;
} {
  const clean = (monthStr || '').trim().slice(0, 7);
  const m = clean.match(/^(\d{4})-(\d{2})$/);
  const now = new Date();
  const year = m ? Number(m[1]) : now.getFullYear();
  const month = m ? Math.min(12, Math.max(1, Number(m[2]))) : now.getMonth() + 1;
  const lastDay = new Date(year, month, 0).getDate();
  const mm = String(month).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  const startDMY = `01-${mm}-${year}`;
  const endDMY = `${dd}-${mm}-${year}`;
  return {
    year,
    month,
    lastDay,
    startDMY,
    endDMY,
    rangeLabel: `${startDMY}   To   ${endDMY}`,
    // Exact sheet tab style from user photo: 01.07.2025, 01.08.2025, 01.09.2025
    sheetTabName: `01.${mm}.${year}`,
  };
}

/**
 * Builds the exact photo-matched monthly sheet rows & bottom summary:
 * DATE | PATIENT NAME | TOTAL | BALANCE | FREE | DISCOUNT
 * Bottom:
 *   TOTAL = totalSum - balanceSum = netPayForDoctor
 *   TOTAL = netPayForDoctor PAY FOR DOCTOR
 *   TOTAL BALANCE = balanceSum
 *   TOTAL FREE = freeSum
 *   TOTAL DISCOUNT = discountSum
 *
 * Math guarantee:
 * - Free-only (100% concession / zero payable): TOTAL is blank, FREE = concession (or gross).
 * - Normal / Partial / Unpaid bill: TOTAL = billAmount - concession - discount (= net payable),
 *   BALANCE = balanceDue, so TOTAL - BALANCE ALWAYS equals exact collected amount.
 * - Cancelled bills are excluded from monetary column sums.
 */
export function buildDoctorMonthlySheetData(
  monthStr: string,
  monthEntries: DoctorLedgerEntryLike[]
): DoctorMonthlySheetSummary {
  const range = getMonthDateRange(monthStr);
  const patientEntries = monthEntries.filter(
    (e) =>
      (e.entryKind === 'patient' || (!e.entryKind && !e.patientName.startsWith('['))) &&
      !e.isCancelled &&
      e.statusNote !== 'Cancelled'
  );

  const sorted = [...patientEntries].sort((a, b) =>
    normalizeLedgerDate(a.date).localeCompare(normalizeLedgerDate(b.date))
  );

  const rows: DoctorMonthlySheetRow[] = sorted.map((e) => {
    const iso = normalizeLedgerDate(e.date);
    const dayMatch = iso.match(/^\d{4}-\d{2}-(\d{2})$/);
    const dayNum: number | '' = dayMatch ? parseInt(dayMatch[1], 10) : '';
    const gross = Math.max(0, Number(e.billAmount) || 0);
    const discount = Math.max(0, Number(e.discountAmount) || 0);
    const free = Math.max(0, Number(e.freeAmount) || 0);
    const balance = Math.max(0, Number(e.balanceDue) || 0);
    const computedNetPayable =
      e.netPayable !== undefined && e.netPayable !== null
        ? Math.max(0, Number(e.netPayable) || 0)
        : Math.max(0, gross - discount - free);

    // Free-only patient (100% waived): TOTAL stays blank and full waived amount appears in FREE
    const isFreeOnly = free > 0 && computedNetPayable === 0 && balance === 0;
    const total = isFreeOnly ? 0 : round2(computedNetPayable);

    return {
      day: dayNum,
      isoDate: iso,
      dmyDate: formatLedgerDateDMY(iso),
      patientName: (e.patientName || '').trim().toUpperCase(),
      total,
      balance: round2(balance),
      free: round2(free),
      discount: round2(discount),
      billNumber: e.billNumber || '',
      statusNote: e.statusNote || '',
      validCharge: round2(e.validCharge),
    };
  });

  const totalSum = round2(rows.reduce((s, r) => s + r.total, 0));
  const balanceSum = round2(rows.reduce((s, r) => s + r.balance, 0));
  const freeSum = round2(rows.reduce((s, r) => s + r.free, 0));
  const discountSum = round2(rows.reduce((s, r) => s + r.discount, 0));
  const netPayForDoctor = round2(totalSum - balanceSum);
  const doctorCollectedSum = round2(
    sorted.reduce((s, e) => s + Math.max(0, Number(e.doctorCollectedAmount) || 0), 0)
  );
  const overpaymentSum = round2(
    sorted.reduce((s, e) => s + Math.max(0, Number(e.overpaymentAmount) || 0), 0)
  );
  const netCommissionSum = round2(
    sorted.reduce((s, e) => s + (Number(e.validCharge) || 0), 0)
  );

  return {
    monthStr: (monthStr || '').trim().slice(0, 7),
    rangeLabel: range.rangeLabel,
    sheetTabName: range.sheetTabName,
    rows,
    totalSum,
    balanceSum,
    freeSum,
    discountSum,
    netPayForDoctor,
    doctorCollectedSum,
    overpaymentSum,
    netCommissionSum,
  };
}

function buildPhotoMatchedWorksheet(
  sheet: DoctorMonthlySheetSummary,
  doctorName?: string,
  labName?: string
): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const setCell = (r: number, c: number, cell: XLSX.CellObject) => {
    ws[XLSX.utils.encode_cell({ r, c })] = cell;
  };

  // Row 1 (r=0): Date range header matching photo: "01-09-2025   To   30-09-2025"
  setCell(0, 0, { t: 's', v: sheet.rangeLabel });
  if (doctorName) {
    setCell(0, 3, { t: 's', v: doctorName });
  }
  if (labName) {
    setCell(0, 5, { t: 's', v: labName });
  }

  // Row 2 (r=1): Exact column headers from user photo
  const headers = ['DATE', 'PATIENT NAME', 'TOTAL', 'BALANCE', 'FREE', 'DISCOUNT'];
  headers.forEach((h, c) => {
    setCell(1, c, { t: 's', v: h });
  });

  // Rows 3+ (r=2..): Patient entries (blank cells when 0 for clean printable match)
  const firstDataRowIdx = 2; // Excel row 3
  sheet.rows.forEach((row, i) => {
    const r = firstDataRowIdx + i;
    if (row.day !== '') {
      setCell(r, 0, { t: 'n', v: row.day });
    }
    setCell(r, 1, { t: 's', v: row.patientName });
    if (row.total > 0) setCell(r, 2, { t: 'n', v: row.total });
    if (row.balance > 0) setCell(r, 3, { t: 'n', v: row.balance });
    if (row.free > 0) setCell(r, 4, { t: 'n', v: row.free });
    if (row.discount > 0) setCell(r, 5, { t: 'n', v: row.discount });
  });

  const lastDataRowIdx = Math.max(firstDataRowIdx, firstDataRowIdx + sheet.rows.length - 1);
  const firstDataExcelRow = firstDataRowIdx + 1;
  const lastDataExcelRow = lastDataRowIdx + 1;
  const hasData = sheet.rows.length > 0;

  // Separator blank row + Totals row with live Excel =SUM() formulas
  const totRowIdx = firstDataRowIdx + Math.max(sheet.rows.length, 1) + 1;
  const totExcelRow = totRowIdx + 1;

  // Visual underscore divider row immediately above totals (visible in Excel/LibreOffice/SheetJS CE)
  const sepRowIdx = totRowIdx - 1;
  [2, 3, 4, 5].forEach((c) => {
    setCell(sepRowIdx, c, { t: 's', v: '________' });
  });

  setCell(totRowIdx, 1, { t: 's', v: 'TOTAL' });
  setCell(totRowIdx, 2, hasData
    ? { t: 'n', f: `SUM(C${firstDataExcelRow}:C${lastDataExcelRow})`, v: sheet.totalSum }
    : { t: 'n', v: 0 });
  setCell(totRowIdx, 3, hasData
    ? { t: 'n', f: `SUM(D${firstDataExcelRow}:D${lastDataExcelRow})`, v: sheet.balanceSum }
    : { t: 'n', v: 0 });
  setCell(totRowIdx, 4, hasData
    ? { t: 'n', f: `SUM(E${firstDataExcelRow}:E${lastDataExcelRow})`, v: sheet.freeSum }
    : { t: 'n', v: 0 });
  setCell(totRowIdx, 5, hasData
    ? { t: 'n', f: `SUM(F${firstDataExcelRow}:F${lastDataExcelRow})`, v: sheet.discountSum }
    : { t: 'n', v: 0 });

  // Bottom Calculation Block matching user photo exactly (with live Excel formulas!)
  const calcRow1 = totRowIdx + 2;
  const calcRow2 = totRowIdx + 3;
  const calcRow3 = totRowIdx + 5;
  const calcRow4 = totRowIdx + 6;
  const calcRow5 = totRowIdx + 7;

  // Row: "TOTAL = 9800 - 300 = 9500"
  setCell(calcRow1, 1, {
    t: 's',
    f: `"TOTAL = "&C${totExcelRow}&" - "&D${totExcelRow}&" = "&(C${totExcelRow}-D${totExcelRow})`,
    v: `TOTAL = ${sheet.totalSum} - ${sheet.balanceSum} = ${sheet.netPayForDoctor}`,
  });

  // Row: "TOTAL = 9500 PAY FOR DOCTOR"
  setCell(calcRow2, 1, {
    t: 's',
    f: `"TOTAL = "&(C${totExcelRow}-D${totExcelRow})&" PAY FOR DOCTOR"`,
    v: `TOTAL = ${sheet.netPayForDoctor} PAY FOR DOCTOR`,
  });
  setCell(calcRow2, 2, {
    t: 'n',
    f: `C${totExcelRow}-D${totExcelRow}`,
    v: sheet.netPayForDoctor,
  });

  // Row: "TOTAL BALANCE = 300"
  setCell(calcRow3, 1, {
    t: 's',
    f: `"TOTAL BALANCE = "&D${totExcelRow}`,
    v: `TOTAL BALANCE = ${sheet.balanceSum}`,
  });
  setCell(calcRow3, 2, { t: 'n', f: `D${totExcelRow}`, v: sheet.balanceSum });

  // Row: "TOTAL FREE = 2200"
  setCell(calcRow4, 1, {
    t: 's',
    f: `"TOTAL FREE = "&E${totExcelRow}`,
    v: `TOTAL FREE = ${sheet.freeSum}`,
  });
  setCell(calcRow4, 2, { t: 'n', f: `E${totExcelRow}`, v: sheet.freeSum });

  // Row: "TOTAL DISCOUNT = 200"
  setCell(calcRow5, 1, {
    t: 's',
    f: `"TOTAL DISCOUNT = "&F${totExcelRow}`,
    v: `TOTAL DISCOUNT = ${sheet.discountSum}`,
  });
  setCell(calcRow5, 2, { t: 'n', f: `F${totExcelRow}`, v: sheet.discountSum });

  // Clean reconciliation note rows below the exact photo block
  let lastRowIdx = calcRow5;
  if (sheet.doctorCollectedSum > 0) {
    lastRowIdx += 2;
    setCell(lastRowIdx, 1, { t: 's', v: `DOCTOR COLLECTED DIRECTLY = ${sheet.doctorCollectedSum}` });
    setCell(lastRowIdx, 2, { t: 'n', v: sheet.doctorCollectedSum });
  }
  if (sheet.overpaymentSum > 0) {
    lastRowIdx += 1;
    setCell(lastRowIdx, 1, { t: 's', v: `OVERPAYMENT (EXTRA / REFUND) = ${sheet.overpaymentSum}` });
    setCell(lastRowIdx, 2, { t: 'n', v: sheet.overpaymentSum });
  }
  lastRowIdx += 1;
  setCell(lastRowIdx, 1, { t: 's', v: `NET COMMISSION PAYABLE = ${sheet.netCommissionSum}` });
  setCell(lastRowIdx, 2, { t: 'n', v: sheet.netCommissionSum });

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: lastRowIdx, c: 5 } });
  ws['!cols'] = [
    { wch: 10 }, // DATE
    { wch: 34 }, // PATIENT NAME
    { wch: 14 }, // TOTAL
    { wch: 14 }, // BALANCE
    { wch: 14 }, // FREE
    { wch: 14 }, // DISCOUNT
  ];
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 2 } },
    { s: { r: 0, c: 3 }, e: { r: 0, c: 4 } },
  ];
  (ws as Record<string, unknown>)['!pageSetup'] = {
    paperSize: 9,
    orientation: 'portrait',
    fitToWidth: 1,
    fitToHeight: 0,
  };
  return ws;
}

export function buildDoctorMonthlyWorkbook(params: {
  doctor?: DoctorProfile;
  monthStr: string;
  ledger: LedgerSummaryLike;
  settings: LabSettings;
  allDoctorsSummary?: AllDoctorsSummaryItemLike[];
  includeAllDoctorsOnly?: boolean;
  printedOnDMY: string;
}): XLSX.WorkBook {
  const { doctor, monthStr, ledger, settings, allDoctorsSummary, includeAllDoctorsOnly, printedOnDMY } = params;
  const wb = XLSX.utils.book_new();

  if (includeAllDoctorsOnly && allDoctorsSummary) {
    const aoa: Array<Array<string | number>> = [
      [`${settings.labName} - All Doctors Monthly Summary`],
      [`Month: ${monthStr}`, '', '', `Printed: ${printedOnDMY}`],
      [],
      ['Doctor Name', 'Clinic / Hospital', 'Rate (%)', 'Patients', 'Opening Balance (INR)', 'Charges (INR)', 'Paid (INR)', 'Closing Balance (INR)'],
      ...allDoctorsSummary.map((d) => [
        d.doctor.name,
        d.doctor.clinicName || '-',
        d.doctor.commissionPercentage ?? 0,
        d.patientCount,
        d.openingBalance,
        d.totalValidCharges,
        d.totalPaymentsMade,
        d.closingBalance,
      ]),
      [],
      [
        'TOTAL',
        '',
        '',
        allDoctorsSummary.reduce((s, d) => s + d.patientCount, 0),
        round2(allDoctorsSummary.reduce((s, d) => s + d.openingBalance, 0)),
        round2(allDoctorsSummary.reduce((s, d) => s + d.totalValidCharges, 0)),
        round2(allDoctorsSummary.reduce((s, d) => s + d.totalPaymentsMade, 0)),
        round2(allDoctorsSummary.reduce((s, d) => s + d.closingBalance, 0)),
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 28 },
      { wch: 22 },
      { wch: 10 },
      { wch: 10 },
      { wch: 18 },
      { wch: 16 },
      { wch: 14 },
      { wch: 18 },
    ];
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }];
    (ws as Record<string, unknown>)['!pageSetup'] = { paperSize: 9, orientation: 'landscape', fitToWidth: 1, fitToHeight: 0 };
    XLSX.utils.book_append_sheet(wb, ws, 'All Doctors');
    return wb;
  }

  // Sheet 1: Exact Photo-Matched Monthly Sheet ("01.MM.YYYY")
  const sheetData = buildDoctorMonthlySheetData(monthStr, ledger.monthEntries);
  const photoWs = buildPhotoMatchedWorksheet(sheetData, doctor?.name || 'Doctor', settings.labName);
  XLSX.utils.book_append_sheet(wb, photoWs, sheetData.sheetTabName);

  // Sheet 2: Full Commission & Payment Ledger (100% non-destructive preservation)
  const docName = doctor?.name || 'Doctor';
  const rate = doctor?.commissionPercentage ?? 0;
  const ledgerAoa: Array<Array<string | number>> = [
    [`${settings.labName} - Doctor Monthly Statement / Ledger`],
    [`Doctor: ${docName}`, '', `Clinic: ${doctor?.clinicName || '-'}`, '', `Rate: ${rate}%`, `Month: ${monthStr}`],
    [`Printed On: ${printedOnDMY}`, '', '', '', `Opening Balance: INR ${ledger.openingBalance}`],
    [],
    ['Date', 'Particulars / Patient Reference', 'Bill / Ref No', 'Status', 'Bill Amount (INR)', 'Charges (INR)', 'Paid to Doctor (INR)', 'Running Balance (INR)'],
    [
      formatLedgerDateDMY(`${monthStr}-01`),
      'Opening Balance Brought Forward',
      'B/F',
      '',
      '',
      '',
      '',
      ledger.openingBalance,
    ],
    ...ledger.monthEntries.map((e) => [
      formatLedgerDateDMY(e.date),
      e.patientName,
      e.billNumber,
      e.statusNote || '',
      e.billAmount > 0 ? e.billAmount : '',
      e.validCharge !== 0 ? e.validCharge : '',
      e.paidToDoctor > 0 ? e.paidToDoctor : '',
      e.balance,
    ]),
    [],
    ['', 'SUMMARY (TOTALS)', '', '', '', ledger.totalValidCharges, ledger.totalPaymentsMade, ledger.closingBalance],
    ['', 'Opening Balance (INR)', ledger.openingBalance],
    ['', 'Total Charges / Adjustments (INR)', ledger.totalValidCharges],
    ['', 'Total Payments Made (INR)', ledger.totalPaymentsMade],
    ['', 'Closing Balance (INR)', ledger.closingBalance],
  ];
  const ledgerWs = XLSX.utils.aoa_to_sheet(ledgerAoa);
  ledgerWs['!cols'] = [
    { wch: 13 },
    { wch: 32 },
    { wch: 16 },
    { wch: 13 },
    { wch: 15 },
    { wch: 14 },
    { wch: 16 },
    { wch: 18 },
  ];
  ledgerWs['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }];
  (ledgerWs as Record<string, unknown>)['!pageSetup'] = { paperSize: 9, orientation: 'portrait', fitToWidth: 1, fitToHeight: 0 };
  XLSX.utils.book_append_sheet(wb, ledgerWs, 'Ledger Details');

  return wb;
}

export function exportDoctorExcelFile(params: {
  doctor?: DoctorProfile;
  monthStr: string;
  ledger: LedgerSummaryLike;
  settings: LabSettings;
  allDoctorsSummary?: AllDoctorsSummaryItemLike[];
  includeAllDoctorsOnly?: boolean;
  printedOnDMY: string;
}): string {
  const wb = buildDoctorMonthlyWorkbook(params);
  const safeDoc = (params.doctor?.name || 'Doctor').replace(/[^a-zA-Z0-9]/g, '_');
  const fileName = params.includeAllDoctorsOnly
    ? `All_Doctors_Summary_${params.monthStr}.xlsx`
    : `Doctor_Sheet_${safeDoc}_${params.monthStr}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

export function buildDoctorMonthlyCSV(params: {
  doctor?: DoctorProfile;
  monthStr: string;
  ledger: LedgerSummaryLike;
  settings: LabSettings;
  allDoctorsSummary?: AllDoctorsSummaryItemLike[];
  includeAllDoctorsOnly?: boolean;
}): string {
  const { doctor, monthStr, ledger, settings, allDoctorsSummary, includeAllDoctorsOnly } = params;
  const BOM = '\uFEFF';
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  if (includeAllDoctorsOnly && allDoctorsSummary) {
    const lines = [
      esc(`${settings.labName} - All Doctors Monthly Summary (${monthStr})`),
      '',
      ['Doctor Name', 'Clinic', 'Patient Count', 'Opening Balance', 'Valid Charges', 'Payments Made', 'Closing Balance'].map(esc).join(','),
      ...allDoctorsSummary.map((d) =>
        [
          esc(d.doctor.name),
          esc(d.doctor.clinicName || '-'),
          d.patientCount,
          d.openingBalance,
          d.totalValidCharges,
          d.totalPaymentsMade,
          d.closingBalance,
        ].join(',')
      ),
    ];
    return BOM + lines.join('\r\n');
  }

  const sheet = buildDoctorMonthlySheetData(monthStr, ledger.monthEntries);
  const lines: string[] = [
    [esc(sheet.rangeLabel), esc(''), esc(''), esc(doctor?.name || ''), esc(''), esc(settings.labName)].join(','),
    ['DATE', 'PATIENT NAME', 'TOTAL', 'BALANCE', 'FREE', 'DISCOUNT'].map(esc).join(','),
    ...sheet.rows.map((r) =>
      [
        r.day,
        esc(r.patientName),
        r.total > 0 ? r.total : '',
        r.balance > 0 ? r.balance : '',
        r.free > 0 ? r.free : '',
        r.discount > 0 ? r.discount : '',
      ].join(',')
    ),
    '',
    ['', esc('TOTAL'), sheet.totalSum, sheet.balanceSum, sheet.freeSum, sheet.discountSum].join(','),
    '',
    ['', esc(`TOTAL = ${sheet.totalSum} - ${sheet.balanceSum} = ${sheet.netPayForDoctor}`)].join(','),
    ['', esc(`TOTAL = ${sheet.netPayForDoctor} PAY FOR DOCTOR`)].join(','),
    '',
    ['', esc(`TOTAL BALANCE = ${sheet.balanceSum}`)].join(','),
    ['', esc(`TOTAL FREE = ${sheet.freeSum}`)].join(','),
    ['', esc(`TOTAL DISCOUNT = ${sheet.discountSum}`)].join(','),
    ...(sheet.doctorCollectedSum > 0
      ? [['', esc(`DOCTOR COLLECTED DIRECTLY = ${sheet.doctorCollectedSum}`)].join(',')]
      : []),
    ...(sheet.overpaymentSum > 0
      ? [['', esc(`OVERPAYMENT (EXTRA / REFUND) = ${sheet.overpaymentSum}`)].join(',')]
      : []),
    ['', esc(`NET COMMISSION PAYABLE = ${sheet.netCommissionSum}`)].join(','),
    '',
    esc('--- COMMISSION & PAYMENT LEDGER ---'),
    ['Opening Balance', 'Valid Charges', 'Payments Made', 'Closing Balance'].map(esc).join(','),
    [ledger.openingBalance, ledger.totalValidCharges, ledger.totalPaymentsMade, ledger.closingBalance].join(','),
  ];

  return BOM + lines.join('\r\n');
}
