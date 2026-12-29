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
  commissionBase?: number;
  commissionRate?: number;
  labShare?: number;
  doctorBalanceAmount?: number;
  directCreditAmount?: number;
  doctorAccountMode?: 'normal' | 'free-no-charge' | 'free-deduct-doctor' | 'lump-sum-lab' | 'lump-sum-doctor';
  lossAmount?: number;
  isFullyRefunded?: boolean;
}

export interface DoctorMonthlySheetRow {
  day: number | '';
  isoDate: string;
  dmyDate: string;
  patientName: string;
  total: number;
  balance: number;
  discount: number;
  free: number;
  directCredit?: number;
  billNumber: string;
  statusNote: string;
  validCharge: number;
  lossAmount?: number;
}

export interface DoctorMonthlySheetSummary {
  monthStr: string; // YYYY-MM
  rangeLabel: string; // e.g. 01-12-2026 To 31-12-2026
  sheetTabName: string; // e.g. 01.12.2026
  rows: DoctorMonthlySheetRow[];
  totalSum: number;
  balanceSum: number;
  discountSum: number;
  freeSum: number;
  directCreditSum: number;
  commissionRate: number;
  doctorGrossCommission: number; // totalSum * (commissionRate / 100)
  netPayForDoctor: number; // doctorGrossCommission + directCreditSum - balanceSum
  labShareTotal: number; // totalSum - doctorGrossCommission - directCreditSum + balanceSum
  totalLossSum: number;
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
 * Keeps ONLY First Name + Last Name (removes middle name when 3+ words).
 * Matches user confirmed Doctor Sheet rule: no middle name, no patient ID, no bill number.
 */
export function formatFirstLastName(fullName?: string): string {
  const clean = String(fullName || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const parts = clean.split(' ');
  if (parts.length <= 2) return clean.toUpperCase();
  return `${parts[0]} ${parts[parts.length - 1]}`.toUpperCase();
}

/**
 * Builds the exact confirmed Doctor Sheet rows & bottom step-by-step summary:
 * DATE | PATIENT NAME | TOTAL | BALANCE | DISCOUNT | FREE
 *
 * Confirmed Formula (100% locked with user):
 * - TOTAL = Pure commission base (Gross - GST - Discount - Direct/Outsource/Extra Costs - Uncollected).
 *           Blank (0) on Free / Lump-Sum / Staff rows.
 * - BALANCE = Any amount to deduct from Doctor (Doctor collected directly, Lump-Sum paid to Doctor,
 *             Free deducted from Doctor, Direct Deduction).
 * - DISCOUNT = Information-only column (never deducted a second time).
 * - FREE = Free test amount for Patient / Staff / Doctor.
 * - Bottom step-by-step:
 *     TOTAL (BASE) = sum(TOTAL)
 *     DOCTOR SHARE (X%) = TOTAL * X%
 *     MINUS BALANCE = - sum(BALANCE)
 *     PAY FOR DOCTOR = DOCTOR SHARE - BALANCE
 *   (Plus info-only lines: TOTAL BALANCE, TOTAL DISCOUNT PATIENT, TOTAL FREE)
 */
export function buildDoctorMonthlySheetData(
  monthStr: string,
  monthEntries: DoctorLedgerEntryLike[],
  doctorCommissionRate?: number
): DoctorMonthlySheetSummary {
  const range = getMonthDateRange(monthStr);
  const patientEntries = monthEntries.filter(
    (e) =>
      (e.entryKind === 'patient' || (!e.entryKind && !e.patientName.startsWith('['))) &&
      !e.isCancelled &&
      !e.isFullyRefunded &&
      e.statusNote !== 'Cancelled'
  );

  const sorted = [...patientEntries].sort((a, b) =>
    normalizeLedgerDate(a.date).localeCompare(normalizeLedgerDate(b.date))
  );

  const detectedRate =
    doctorCommissionRate !== undefined
      ? Math.max(0, Math.min(100, Number(doctorCommissionRate) || 0))
      : sorted.find((e) => (e.commissionRate ?? 0) > 0)?.commissionRate ?? 0;

  const rows: DoctorMonthlySheetRow[] = sorted.map((e) => {
    const iso = normalizeLedgerDate(e.date);
    const dayMatch = iso.match(/^\d{4}-\d{2}-(\d{2})$/);
    const dayNum: number | '' = dayMatch ? parseInt(dayMatch[1], 10) : '';
    const gross = Math.max(0, Number(e.billAmount) || 0);
    const discount = Math.max(0, Number(e.discountAmount) || 0);
    const free = Math.max(0, Number(e.freeAmount) || 0);
    const mode = e.doctorAccountMode || 'normal';

    const isNonCommissionMode =
      mode === 'free-no-charge' ||
      mode === 'free-deduct-doctor' ||
      mode === 'lump-sum-lab' ||
      mode === 'lump-sum-doctor';

    const baseVal = isNonCommissionMode
      ? 0
      : e.commissionBase !== undefined && e.commissionBase !== null
      ? Math.max(0, Number(e.commissionBase) || 0)
      : (() => {
          const fallbackNet =
            e.netPayable !== undefined && e.netPayable !== null
              ? Math.max(0, Number(e.netPayable) || 0)
              : Math.max(0, gross - discount - free);
          const isFreeOnly = free > 0 && fallbackNet === 0;
          return isFreeOnly ? 0 : fallbackNet;
        })();

    const balance =
      e.doctorBalanceAmount !== undefined && e.doctorBalanceAmount !== null
        ? Math.max(0, Number(e.doctorBalanceAmount) || 0)
        : Math.max(0, Number(e.doctorCollectedAmount) || 0);

    return {
      day: dayNum,
      isoDate: iso,
      dmyDate: formatLedgerDateDMY(iso),
      patientName: formatFirstLastName(e.patientName),
      total: round2(baseVal),
      balance: round2(balance),
      discount: round2(discount),
      free: round2(free),
      directCredit: round2(Math.max(0, Number(e.directCreditAmount) || 0)),
      billNumber: e.billNumber || '',
      statusNote: e.statusNote || '',
      validCharge: round2(e.validCharge),
      lossAmount: round2(e.lossAmount || 0),
    };
  });

  const totalSum = round2(rows.reduce((s, r) => s + r.total, 0));
  const balanceSum = round2(rows.reduce((s, r) => s + r.balance, 0));
  const discountSum = round2(rows.reduce((s, r) => s + r.discount, 0));
  const freeSum = round2(rows.reduce((s, r) => s + r.free, 0));
  const directCreditSum = round2(rows.reduce((s, r) => s + (r.directCredit || 0), 0));
  const totalLossSum = round2(rows.reduce((s, r) => s + (r.lossAmount || 0), 0));
  const doctorGrossCommission = round2((totalSum * detectedRate) / 100);
  const netPayForDoctor = round2(doctorGrossCommission + directCreditSum - balanceSum);
  const labShareTotal = round2(totalSum - doctorGrossCommission - directCreditSum + balanceSum);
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
    discountSum,
    freeSum,
    directCreditSum,
    commissionRate: detectedRate,
    doctorGrossCommission,
    netPayForDoctor,
    labShareTotal,
    totalLossSum,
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

  // Row 2 (r=1): EXACT 6 confirmed columns ONLY — NO Bill No, NO Patient ID, NO extra columns!
  const headers = ['DATE', 'PATIENT NAME', 'TOTAL', 'BALANCE', 'DISCOUNT', 'FREE'];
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
    if (row.discount > 0) setCell(r, 4, { t: 'n', v: row.discount });
    if (row.free > 0) setCell(r, 5, { t: 'n', v: row.free });
  });

  const lastDataRowIdx = Math.max(firstDataRowIdx, firstDataRowIdx + sheet.rows.length - 1);
  const firstDataExcelRow = firstDataRowIdx + 1;
  const lastDataExcelRow = lastDataRowIdx + 1;
  const hasData = sheet.rows.length > 0;

  // Separator blank row + Totals row with live Excel =SUM() formulas (100% unlocked & editable!)
  const totRowIdx = firstDataRowIdx + Math.max(sheet.rows.length, 1) + 1;
  const totExcelRow = totRowIdx + 1;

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
    ? { t: 'n', f: `SUM(E${firstDataExcelRow}:E${lastDataExcelRow})`, v: sheet.discountSum }
    : { t: 'n', v: 0 });
  setCell(totRowIdx, 5, hasData
    ? { t: 'n', f: `SUM(F${firstDataExcelRow}:F${lastDataExcelRow})`, v: sheet.freeSum }
    : { t: 'n', v: 0 });

  // Confirmed Step-by-Step Plus/Minus Calculation Block (live editable Excel formulas!)
  const hasCredit = sheet.directCreditSum > 0;
  const rShare = totRowIdx + 2;
  const rCredit = hasCredit ? rShare + 1 : -1;
  const rMinus = hasCredit ? rShare + 2 : rShare + 1;
  const rPay = rMinus + 1;
  const rInfoBal = rPay + 2;
  const rInfoDisc = rInfoBal + 1;
  const rInfoFree = rInfoDisc + 1;

  const rate = sheet.commissionRate || 0;
  setCell(rShare, 1, { t: 's', v: `DOCTOR SHARE (${rate}%)` });
  setCell(rShare, 2, {
    t: 'n',
    f: `ROUND(C${totExcelRow}*${rate}/100,2)`,
    v: sheet.doctorGrossCommission,
  });

  if (hasCredit) {
    setCell(rCredit, 1, { t: 's', v: 'PLUS DIRECT CREDIT / BONUS' });
    setCell(rCredit, 2, {
      t: 'n',
      v: sheet.directCreditSum,
    });
  }

  setCell(rMinus, 1, { t: 's', v: 'MINUS BALANCE (FROM DOCTOR)' });
  setCell(rMinus, 2, {
    t: 'n',
    f: `-D${totExcelRow}`,
    v: sheet.balanceSum > 0 ? -sheet.balanceSum : 0,
  });

  setCell(rPay, 1, { t: 's', v: 'PAY FOR DOCTOR' });
  setCell(rPay, 2, {
    t: 'n',
    f: hasCredit ? `C${rShare + 1}+C${rCredit + 1}+C${rMinus + 1}` : `C${rShare + 1}+C${rMinus + 1}`,
    v: sheet.netPayForDoctor,
  });

  // Info-only summary lines (never deducted twice!)
  setCell(rInfoBal, 1, { t: 's', v: 'TOTAL BALANCE' });
  setCell(rInfoBal, 2, { t: 'n', f: `D${totExcelRow}`, v: sheet.balanceSum });

  setCell(rInfoDisc, 1, { t: 's', v: 'TOTAL DISCOUNT PATIENT' });
  setCell(rInfoDisc, 2, { t: 'n', f: `E${totExcelRow}`, v: sheet.discountSum });

  setCell(rInfoFree, 1, { t: 's', v: 'TOTAL FREE' });
  setCell(rInfoFree, 2, { t: 'n', f: `F${totExcelRow}`, v: sheet.freeSum });

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rInfoFree, c: 5 } });
  ws['!cols'] = [
    { wch: 10 }, // DATE
    { wch: 30 }, // PATIENT NAME (First Last)
    { wch: 14 }, // TOTAL
    { wch: 14 }, // BALANCE
    { wch: 14 }, // DISCOUNT
    { wch: 14 }, // FREE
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
  // Explicitly NO !protect so the entire sheet stays 100% unlocked, editable & copy-pasteable!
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

  // Sheet 1: Exact Confirmed 6-Column Monthly Sheet ("01.MM.YYYY")
  const sheetData = buildDoctorMonthlySheetData(monthStr, ledger.monthEntries, doctor?.commissionPercentage);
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

/**
 * Builds an Annual Unlocked Excel Workbook (12 monthly sheet tabs: 01.01.YYYY .. 01.12.YYYY)
 * Matching the user's confirmed clean 6-column format:
 *   DATE | PATIENT NAME (First Last) | TOTAL | BALANCE | DISCOUNT | FREE
 */
export function buildDoctorAnnualWorkbook(params: {
  doctor: DoctorProfile;
  year: number;
  monthlyEntriesByMonth: Record<string, DoctorLedgerEntryLike[]>;
  settings: LabSettings;
  onlyNonEmptyMonths?: boolean;
}): XLSX.WorkBook {
  const { doctor, year, monthlyEntriesByMonth, settings, onlyNonEmptyMonths } = params;
  const wb = XLSX.utils.book_new();
  let added = 0;

  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    const monthStr = `${year}-${mm}`;
    const entries = monthlyEntriesByMonth[monthStr] || [];
    const sheetData = buildDoctorMonthlySheetData(monthStr, entries, doctor.commissionPercentage);
    if (onlyNonEmptyMonths && sheetData.rows.length === 0) continue;
    const ws = buildPhotoMatchedWorksheet(sheetData, doctor.name, settings.labName);
    XLSX.utils.book_append_sheet(wb, ws, sheetData.sheetTabName);
    added++;
  }

  if (added === 0) {
    const fallbackMonth = `${year}-01`;
    const sheetData = buildDoctorMonthlySheetData(fallbackMonth, [], doctor.commissionPercentage);
    const ws = buildPhotoMatchedWorksheet(sheetData, doctor.name, settings.labName);
    XLSX.utils.book_append_sheet(wb, ws, sheetData.sheetTabName);
  }

  return wb;
}

export function exportDoctorAnnualExcelFile(params: {
  doctor: DoctorProfile;
  year: number;
  monthlyEntriesByMonth: Record<string, DoctorLedgerEntryLike[]>;
  settings: LabSettings;
  customFilePrefix?: string;
}): string {
  const wb = buildDoctorAnnualWorkbook(params);
  const safePrefix = (params.customFilePrefix || params.settings.labName || 'PathoLab').replace(/[^a-zA-Z0-9]/g, '_');
  const safeDoc = (params.doctor.name || 'Doctor').replace(/[^a-zA-Z0-9]/g, '_');
  const fileName = `${safePrefix}_${safeDoc}_${params.year}.xlsx`;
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

  const sheet = buildDoctorMonthlySheetData(monthStr, ledger.monthEntries, doctor?.commissionPercentage);
  const lines: string[] = [
    [esc(sheet.rangeLabel), esc(''), esc(''), esc(doctor?.name || ''), esc(''), esc(settings.labName)].join(','),
    ['DATE', 'PATIENT NAME', 'TOTAL', 'BALANCE', 'DISCOUNT', 'FREE'].map(esc).join(','),
    ...sheet.rows.map((r) =>
      [
        r.day,
        esc(r.patientName),
        r.total > 0 ? r.total : '',
        r.balance > 0 ? r.balance : '',
        r.discount > 0 ? r.discount : '',
        r.free > 0 ? r.free : '',
      ].join(',')
    ),
    '',
    ['', esc('TOTAL'), sheet.totalSum, sheet.balanceSum, sheet.discountSum, sheet.freeSum].join(','),
    '',
    ['', esc(`DOCTOR SHARE (${sheet.commissionRate}%)`), sheet.doctorGrossCommission].join(','),
    ...(sheet.directCreditSum > 0
      ? [['', esc('PLUS DIRECT CREDIT / BONUS'), sheet.directCreditSum].join(',')]
      : []),
    ['', esc('MINUS BALANCE (FROM DOCTOR)'), sheet.balanceSum > 0 ? -sheet.balanceSum : 0].join(','),
    ['', esc('PAY FOR DOCTOR'), sheet.netPayForDoctor].join(','),
    '',
    ['', esc('TOTAL BALANCE'), sheet.balanceSum].join(','),
    ['', esc('TOTAL DISCOUNT PATIENT'), sheet.discountSum].join(','),
    ['', esc('TOTAL FREE'), sheet.freeSum].join(','),
  ];

  return BOM + lines.join('\r\n');
}
