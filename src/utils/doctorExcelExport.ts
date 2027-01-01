import * as XLSX from 'xlsx-js-style';
import { DoctorProfile, LabSettings } from '../types/pathology';
import { formatLedgerDateDMY, normalizeLedgerDate } from './storage';
import { toEnglishText } from './englishText';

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

export interface AnnualMonthMeta {
  openingBalance: number;
  totalPaymentsMade: number;
  closingBalance: number;
}

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

const MONTH_SHORT_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---------- Crisp Black & White Excel Palette (100% Unlocked, Editable & Copy-Pasteable) ----------
const THIN_BORDER = (color = 'A6A6A6') => ({
  style: 'thin' as const,
  color: { rgb: color },
});

const MED_BORDER = (color = '000000') => ({
  style: 'medium' as const,
  color: { rgb: color },
});

const DOUBLE_BORDER = (color = '000000') => ({
  style: 'double' as const,
  color: { rgb: color },
});

const GRID_BORDER = {
  top: THIN_BORDER('BFBFBF'),
  bottom: THIN_BORDER('BFBFBF'),
  left: THIN_BORDER('BFBFBF'),
  right: THIN_BORDER('BFBFBF'),
};

const TITLE_STYLE = {
  font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: '000000' } },
  fill: { fgColor: { rgb: 'F2F2F2' } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border: { top: MED_BORDER('000000'), bottom: MED_BORDER('000000'), left: MED_BORDER('000000'), right: MED_BORDER('000000') },
};

const SUB_TITLE_STYLE = {
  font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: '000000' } },
  fill: { fgColor: { rgb: 'FFFFFF' } },
  alignment: { horizontal: 'left', vertical: 'center', wrapText: true, indent: 1 },
  border: { top: THIN_BORDER('000000'), bottom: THIN_BORDER('000000'), left: MED_BORDER('000000'), right: THIN_BORDER('808080') },
};

const SUB_TITLE_RIGHT_STYLE = {
  font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: '000000' } },
  fill: { fgColor: { rgb: 'FFFFFF' } },
  alignment: { horizontal: 'right', vertical: 'center', wrapText: true },
  border: { top: THIN_BORDER('000000'), bottom: THIN_BORDER('000000'), left: THIN_BORDER('808080'), right: MED_BORDER('000000') },
};

const TH_CENTER = {
  font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: '000000' } },
  fill: { fgColor: { rgb: 'E6E6E6' } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border: { top: MED_BORDER('000000'), bottom: MED_BORDER('000000'), left: THIN_BORDER('808080'), right: THIN_BORDER('808080') },
};

const TH_LEFT = { ...TH_CENTER, alignment: { horizontal: 'left', vertical: 'center', wrapText: true } };
const TH_RIGHT = { ...TH_CENTER, alignment: { horizontal: 'right', vertical: 'center', wrapText: true } };

const makeDataStyle = (opts: {
  alt?: boolean;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
  color?: string;
  numFmt?: string;
}) => ({
  font: { name: 'Calibri', sz: 10.5, bold: Boolean(opts.bold), color: { rgb: opts.color || '000000' } },
  fill: { fgColor: { rgb: opts.alt ? 'F7F7F7' : 'FFFFFF' } },
  alignment: { horizontal: opts.align || 'left', vertical: 'center', wrapText: true },
  border: GRID_BORDER,
  ...(opts.numFmt ? { numFmt: opts.numFmt } : {}),
});

const TOTAL_LABEL_STYLE = {
  font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: '000000' } },
  fill: { fgColor: { rgb: 'E6E6E6' } },
  alignment: { horizontal: 'left', vertical: 'center' },
  border: { top: MED_BORDER('000000'), bottom: DOUBLE_BORDER('000000'), left: THIN_BORDER('808080'), right: THIN_BORDER('808080') },
};

const TOTAL_NUM_STYLE = {
  font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: '000000' } },
  fill: { fgColor: { rgb: 'E6E6E6' } },
  alignment: { horizontal: 'right', vertical: 'center' },
  border: { top: MED_BORDER('000000'), bottom: DOUBLE_BORDER('000000'), left: THIN_BORDER('808080'), right: THIN_BORDER('808080') },
  numFmt: '#,##0.00;-#,##0.00;"-"',
};

const CALC_LABEL_STYLE = {
  font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: '000000' } },
  fill: { fgColor: { rgb: 'FFFFFF' } },
  alignment: { horizontal: 'left', vertical: 'center' },
  border: { top: THIN_BORDER('808080'), bottom: THIN_BORDER('808080'), left: THIN_BORDER('808080'), right: THIN_BORDER('808080') },
};

const CALC_VAL_STYLE = (color = '000000') => ({
  font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: color } },
  fill: { fgColor: { rgb: 'FFFFFF' } },
  alignment: { horizontal: 'right', vertical: 'center' },
  border: { top: THIN_BORDER('808080'), bottom: THIN_BORDER('808080'), left: THIN_BORDER('808080'), right: THIN_BORDER('808080') },
  numFmt: '#,##0.00;-#,##0.00;"0.00"',
});

const PAY_LABEL_STYLE = {
  font: { name: 'Calibri', sz: 11.5, bold: true, color: { rgb: '000000' } },
  fill: { fgColor: { rgb: 'D9D9D9' } },
  alignment: { horizontal: 'left', vertical: 'center' },
  border: { top: MED_BORDER('000000'), bottom: MED_BORDER('000000'), left: MED_BORDER('000000'), right: THIN_BORDER('000000') },
};

const PAY_VAL_STYLE = {
  font: { name: 'Calibri', sz: 12, bold: true, color: { rgb: '000000' } },
  fill: { fgColor: { rgb: 'D9D9D9' } },
  alignment: { horizontal: 'right', vertical: 'center' },
  border: { top: MED_BORDER('000000'), bottom: MED_BORDER('000000'), left: THIN_BORDER('000000'), right: MED_BORDER('000000') },
  numFmt: '#,##0.00;-#,##0.00;"0.00"',
};

const INFO_LABEL_STYLE = {
  font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '333333' } },
  fill: { fgColor: { rgb: 'FFFFFF' } },
  alignment: { horizontal: 'left', vertical: 'center' },
  border: GRID_BORDER,
};

const INFO_VAL_STYLE = (color = '333333') => ({
  font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: color } },
  fill: { fgColor: { rgb: 'FFFFFF' } },
  alignment: { horizontal: 'right', vertical: 'center' },
  border: GRID_BORDER,
  numFmt: '#,##0.00;-#,##0.00;"0.00"',
});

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
    rangeLabel: `${startDMY} To ${endDMY}`,
    sheetTabName: `01.${mm}.${year}`,
  };
}

/**
 * Keeps ONLY First Name + Last Name (removes middle name when 3+ words).
 */
export function formatFirstLastName(fullName?: string): string {
  const clean = String(fullName || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const parts = clean.split(' ');
  if (parts.length <= 2) return clean.toUpperCase();
  return `${parts[0]} ${parts[parts.length - 1]}`.toUpperCase();
}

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

interface BuiltMonthlyRefs {
  ws: XLSX.WorkSheet;
  lastDataRow: number;
  totExcelRow: number;
  shareExcelRow: number;
  minusExcelRow: number;
  payExcelRow: number;
  discExcelRow: number;
  freeExcelRow: number;
  balExcelRow: number;
}

function buildPhotoMatchedWorksheet(
  sheet: DoctorMonthlySheetSummary,
  doctorName?: string,
  labName?: string
): BuiltMonthlyRefs {
  const ws: XLSX.WorkSheet = {};
  const setCell = (r: number, c: number, cell: XLSX.CellObject) => {
    ws[XLSX.utils.encode_cell({ r, c })] = cell;
  };
  const rowHeights: Array<{ hpt: number }> = [];
  const cleanLab = toEnglishText(labName, labName || 'Pathology Laboratory').toUpperCase();
  const cleanDoc = toEnglishText(doctorName, doctorName || 'Doctor');
  const rate = sheet.commissionRate || 0;

  // Row 1 (r=0): Branded Title Banner
  setCell(0, 0, { t: 's', v: `${cleanLab} — DOCTOR ACCOUNT SHEET`, s: TITLE_STYLE });
  for (let c = 1; c <= 5; c++) setCell(0, c, { t: 's', v: '', s: TITLE_STYLE });
  rowHeights[0] = { hpt: 28 };

  // Row 2 (r=1): Doctor Name & Date Range Band
  setCell(1, 0, { t: 's', v: `Doctor: ${cleanDoc}`, s: SUB_TITLE_STYLE });
  setCell(1, 1, { t: 's', v: '', s: SUB_TITLE_STYLE });
  setCell(1, 2, { t: 's', v: '', s: SUB_TITLE_STYLE });
  setCell(1, 3, { t: 's', v: `Period: ${sheet.rangeLabel}`, s: SUB_TITLE_RIGHT_STYLE });
  setCell(1, 4, { t: 's', v: '', s: SUB_TITLE_RIGHT_STYLE });
  setCell(1, 5, { t: 's', v: '', s: SUB_TITLE_RIGHT_STYLE });
  rowHeights[1] = { hpt: 22 };

  // Row 3 (r=2): Exact 6 clean columns (NO Bill No, NO Patient ID)
  const headers = ['DATE', 'PATIENT NAME', 'TOTAL (BASE)', 'BALANCE', 'DISCOUNT', 'FREE'];
  headers.forEach((h, c) => {
    setCell(2, c, {
      t: 's',
      v: h,
      s: c === 0 ? TH_CENTER : c === 1 ? TH_LEFT : TH_RIGHT,
    });
  });
  rowHeights[2] = { hpt: 24 };

  // Rows 4+ (r=3..): Patient entries (blank cell when 0 for crisp readability)
  const firstDataRowIdx = 3; // Excel row 4
  if (sheet.rows.length === 0) {
    setCell(firstDataRowIdx, 0, { t: 's', v: '', s: makeDataStyle({ align: 'center' }) });
    setCell(firstDataRowIdx, 1, {
      t: 's',
      v: 'No patient entries recorded for this month',
      s: makeDataStyle({ align: 'left', color: '595959' }),
    });
    for (let c = 2; c <= 5; c++) {
      setCell(firstDataRowIdx, c, { t: 's', v: '', s: makeDataStyle({ align: 'right' }) });
    }
    rowHeights[firstDataRowIdx] = { hpt: 20 };
  } else {
    sheet.rows.forEach((row, i) => {
      const r = firstDataRowIdx + i;
      const alt = i % 2 === 1;
      setCell(r, 0, row.day !== ''
        ? { t: 'n', v: row.day, s: makeDataStyle({ alt, align: 'center', bold: true }) }
        : { t: 's', v: '', s: makeDataStyle({ alt, align: 'center' }) });
      setCell(r, 1, { t: 's', v: row.patientName, s: makeDataStyle({ alt, align: 'left', bold: true }) });
      setCell(r, 2, row.total > 0
        ? { t: 'n', v: row.total, s: makeDataStyle({ alt, align: 'right', bold: true, numFmt: '#,##0.00' }) }
        : { t: 's', v: '', s: makeDataStyle({ alt, align: 'right' }) });
      setCell(r, 3, row.balance > 0
        ? { t: 'n', v: row.balance, s: makeDataStyle({ alt, align: 'right', bold: true, color: '000000', numFmt: '#,##0.00' }) }
        : { t: 's', v: '', s: makeDataStyle({ alt, align: 'right' }) });
      setCell(r, 4, row.discount > 0
        ? { t: 'n', v: row.discount, s: makeDataStyle({ alt, align: 'right', color: '000000', numFmt: '#,##0.00' }) }
        : { t: 's', v: '', s: makeDataStyle({ alt, align: 'right' }) });
      setCell(r, 5, row.free > 0
        ? { t: 'n', v: row.free, s: makeDataStyle({ alt, align: 'right', color: '000000', numFmt: '#,##0.00' }) }
        : { t: 's', v: '', s: makeDataStyle({ alt, align: 'right' }) });
      rowHeights[r] = { hpt: 20 };
    });
  }

  const lastDataRowIdx = firstDataRowIdx + Math.max(sheet.rows.length, 1) - 1;
  const firstDataExcelRow = firstDataRowIdx + 1;
  const lastDataExcelRow = lastDataRowIdx + 1;
  const hasData = sheet.rows.length > 0;

  // Totals row directly below data — clean real Excel borders (NO literal underscore text!)
  const totRowIdx = lastDataRowIdx + 1;
  const totExcelRow = totRowIdx + 1;
  rowHeights[totRowIdx] = { hpt: 23 };

  setCell(totRowIdx, 0, { t: 's', v: '', s: TOTAL_LABEL_STYLE });
  setCell(totRowIdx, 1, { t: 's', v: 'TOTAL', s: TOTAL_LABEL_STYLE });
  setCell(totRowIdx, 2, hasData
    ? { t: 'n', f: `SUM(C${firstDataExcelRow}:C${lastDataExcelRow})`, v: sheet.totalSum, s: TOTAL_NUM_STYLE }
    : { t: 'n', v: 0, s: TOTAL_NUM_STYLE });
  setCell(totRowIdx, 3, hasData
    ? { t: 'n', f: `SUM(D${firstDataExcelRow}:D${lastDataExcelRow})`, v: sheet.balanceSum, s: TOTAL_NUM_STYLE }
    : { t: 'n', v: 0, s: TOTAL_NUM_STYLE });
  setCell(totRowIdx, 4, hasData
    ? { t: 'n', f: `SUM(E${firstDataExcelRow}:E${lastDataExcelRow})`, v: sheet.discountSum, s: TOTAL_NUM_STYLE }
    : { t: 'n', v: 0, s: TOTAL_NUM_STYLE });
  setCell(totRowIdx, 5, hasData
    ? { t: 'n', f: `SUM(F${firstDataExcelRow}:F${lastDataExcelRow})`, v: sheet.freeSum, s: TOTAL_NUM_STYLE }
    : { t: 'n', v: 0, s: TOTAL_NUM_STYLE });

  // Clean Step-by-Step Calculation Box (100% live editable formulas)
  const hasCredit = sheet.directCreditSum > 0;
  const rShare = totRowIdx + 2;
  const rCredit = hasCredit ? rShare + 1 : -1;
  const rMinus = hasCredit ? rShare + 2 : rShare + 1;
  const rPay = rMinus + 1;
  const rInfoBal = rPay + 2;
  const rInfoDisc = rInfoBal + 1;
  const rInfoFree = rInfoDisc + 1;

  rowHeights[rShare] = { hpt: 20 };
  setCell(rShare, 1, { t: 's', v: 'DOCTOR SHARE', s: CALC_LABEL_STYLE });
  setCell(rShare, 2, {
    t: 'n',
    f: `ROUND(C${totExcelRow}*${rate}/100,2)`,
    v: sheet.doctorGrossCommission,
    s: CALC_VAL_STYLE('000000'),
  });

  if (hasCredit) {
    rowHeights[rCredit] = { hpt: 20 };
    setCell(rCredit, 1, { t: 's', v: 'PLUS DIRECT CREDIT / BONUS', s: CALC_LABEL_STYLE });
    setCell(rCredit, 2, { t: 'n', v: sheet.directCreditSum, s: CALC_VAL_STYLE('000000') });
  }

  rowHeights[rMinus] = { hpt: 20 };
  setCell(rMinus, 1, { t: 's', v: 'MINUS BALANCE (FROM DOCTOR)', s: CALC_LABEL_STYLE });
  setCell(rMinus, 2, {
    t: 'n',
    f: `-D${totExcelRow}`,
    v: sheet.balanceSum > 0 ? -sheet.balanceSum : 0,
    s: CALC_VAL_STYLE('000000'),
  });

  rowHeights[rPay] = { hpt: 24 };
  setCell(rPay, 1, { t: 's', v: 'PAY FOR DOCTOR (NET)', s: PAY_LABEL_STYLE });
  setCell(rPay, 2, {
    t: 'n',
    f: hasCredit ? `C${rShare + 1}+C${rCredit + 1}+C${rMinus + 1}` : `C${rShare + 1}+C${rMinus + 1}`,
    v: sheet.netPayForDoctor,
    s: PAY_VAL_STYLE,
  });

  // Info-only summary lines (never deducted twice!)
  rowHeights[rInfoBal] = { hpt: 19 };
  setCell(rInfoBal, 1, { t: 's', v: 'INFO: TOTAL BALANCE', s: INFO_LABEL_STYLE });
  setCell(rInfoBal, 2, { t: 'n', f: `D${totExcelRow}`, v: sheet.balanceSum, s: INFO_VAL_STYLE('333333') });

  rowHeights[rInfoDisc] = { hpt: 19 };
  setCell(rInfoDisc, 1, { t: 's', v: 'INFO: TOTAL DISCOUNT PATIENT', s: INFO_LABEL_STYLE });
  setCell(rInfoDisc, 2, { t: 'n', f: `E${totExcelRow}`, v: sheet.discountSum, s: INFO_VAL_STYLE('333333') });

  rowHeights[rInfoFree] = { hpt: 19 };
  setCell(rInfoFree, 1, { t: 's', v: 'INFO: TOTAL FREE', s: INFO_LABEL_STYLE });
  setCell(rInfoFree, 2, { t: 'n', f: `F${totExcelRow}`, v: sheet.freeSum, s: INFO_VAL_STYLE('333333') });

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rInfoFree, c: 5 } });
  ws['!cols'] = [
    { wch: 10 }, // DATE
    { wch: 32 }, // PATIENT NAME
    { wch: 17 }, // TOTAL (BASE)
    { wch: 14 }, // BALANCE
    { wch: 15 }, // DISCOUNT
    { wch: 18 }, // FREE (extra padding prevents right-edge clipping of Period date on mobile)
  ];
  ws['!rows'] = rowHeights;
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 2 } },
    { s: { r: 1, c: 3 }, e: { r: 1, c: 5 } },
  ];
  (ws as Record<string, unknown>)['!pageSetup'] = {
    paperSize: 9,
    orientation: 'portrait',
    fitToWidth: 1,
    fitToHeight: 0,
  };
  // Explicitly unlocked — 100% editable & copy-pasteable!
  return {
    ws,
    lastDataRow: lastDataExcelRow,
    totExcelRow,
    shareExcelRow: rShare + 1,
    minusExcelRow: rMinus + 1,
    payExcelRow: rPay + 1,
    balExcelRow: rInfoBal + 1,
    discExcelRow: rInfoDisc + 1,
    freeExcelRow: rInfoFree + 1,
  };
}

function buildStyledLedgerWorksheet(
  doctor: DoctorProfile | undefined,
  monthStr: string,
  ledger: LedgerSummaryLike,
  settings: LabSettings,
  printedOnDMY: string
): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const setCell = (r: number, c: number, cell: XLSX.CellObject) => {
    ws[XLSX.utils.encode_cell({ r, c })] = cell;
  };
  const cleanLab = toEnglishText(settings.labName, settings.labName || 'Pathology Laboratory').toUpperCase();
  const docName = toEnglishText(doctor?.name, doctor?.name || 'Doctor');
  const rate = doctor?.commissionPercentage ?? 0;
  const rowHeights: Array<{ hpt: number }> = [];

  setCell(0, 0, { t: 's', v: `${cleanLab} — DETAILED DOCTOR LEDGER`, s: TITLE_STYLE });
  for (let c = 1; c <= 7; c++) setCell(0, c, { t: 's', v: '', s: TITLE_STYLE });
  rowHeights[0] = { hpt: 28 };

  setCell(1, 0, { t: 's', v: `Doctor: ${docName}  |  Month: ${monthStr}`, s: SUB_TITLE_STYLE });
  for (let c = 1; c <= 4; c++) setCell(1, c, { t: 's', v: '', s: SUB_TITLE_STYLE });
  setCell(1, 5, { t: 's', v: `Printed: ${printedOnDMY}`, s: SUB_TITLE_RIGHT_STYLE });
  for (let c = 6; c <= 7; c++) setCell(1, c, { t: 's', v: '', s: SUB_TITLE_RIGHT_STYLE });
  rowHeights[1] = { hpt: 21 };

  const headers = ['Date', 'Particulars / Patient', 'Bill / Ref No', 'Status', 'Bill Amt (Rs)', 'Charges (Rs)', 'Paid (Rs)', 'Balance (Rs)'];
  headers.forEach((h, c) => {
    setCell(2, c, { t: 's', v: h, s: c >= 4 ? TH_RIGHT : c === 0 || c === 2 || c === 3 ? TH_CENTER : TH_LEFT });
  });
  rowHeights[2] = { hpt: 24 };

  // Opening balance row
  setCell(3, 0, { t: 's', v: formatLedgerDateDMY(`${monthStr}-01`), s: makeDataStyle({ alt: true, align: 'center' }) });
  setCell(3, 1, { t: 's', v: 'Opening Balance Brought Forward', s: makeDataStyle({ alt: true, bold: true }) });
  setCell(3, 2, { t: 's', v: 'B/F', s: makeDataStyle({ alt: true, align: 'center' }) });
  setCell(3, 3, { t: 's', v: '', s: makeDataStyle({ alt: true, align: 'center' }) });
  setCell(3, 4, { t: 's', v: '', s: makeDataStyle({ alt: true, align: 'right' }) });
  setCell(3, 5, { t: 's', v: '', s: makeDataStyle({ alt: true, align: 'right' }) });
  setCell(3, 6, { t: 's', v: '', s: makeDataStyle({ alt: true, align: 'right' }) });
  setCell(3, 7, { t: 'n', v: ledger.openingBalance, s: makeDataStyle({ alt: true, align: 'right', bold: true, numFmt: '#,##0.00' }) });
  rowHeights[3] = { hpt: 20 };

  let r = 4;
  ledger.monthEntries.forEach((e, idx) => {
    const alt = idx % 2 === 1;
    setCell(r, 0, { t: 's', v: formatLedgerDateDMY(e.date), s: makeDataStyle({ alt, align: 'center' }) });
    setCell(r, 1, { t: 's', v: e.patientName, s: makeDataStyle({ alt, align: 'left' }) });
    setCell(r, 2, { t: 's', v: e.billNumber || '', s: makeDataStyle({ alt, align: 'center' }) });
    setCell(r, 3, { t: 's', v: e.statusNote || '', s: makeDataStyle({ alt, align: 'center' }) });
    setCell(r, 4, e.billAmount > 0
      ? { t: 'n', v: e.billAmount, s: makeDataStyle({ alt, align: 'right', numFmt: '#,##0.00' }) }
      : { t: 's', v: '', s: makeDataStyle({ alt, align: 'right' }) });
    setCell(r, 5, e.validCharge !== 0
      ? { t: 'n', v: e.validCharge, s: makeDataStyle({ alt, align: 'right', bold: true, color: '000000', numFmt: '#,##0.00' }) }
      : { t: 's', v: '', s: makeDataStyle({ alt, align: 'right' }) });
    setCell(r, 6, e.paidToDoctor > 0
      ? { t: 'n', v: e.paidToDoctor, s: makeDataStyle({ alt, align: 'right', bold: true, color: '000000', numFmt: '#,##0.00' }) }
      : { t: 's', v: '', s: makeDataStyle({ alt, align: 'right' }) });
    setCell(r, 7, { t: 'n', v: e.balance, s: makeDataStyle({ alt, align: 'right', bold: true, numFmt: '#,##0.00' }) });
    rowHeights[r] = { hpt: 20 };
    r++;
  });

  // Summary total row
  setCell(r, 0, { t: 's', v: '', s: TOTAL_LABEL_STYLE });
  setCell(r, 1, { t: 's', v: 'MONTH TOTAL & CLOSING BALANCE', s: TOTAL_LABEL_STYLE });
  setCell(r, 2, { t: 's', v: '', s: TOTAL_LABEL_STYLE });
  setCell(r, 3, { t: 's', v: '', s: TOTAL_LABEL_STYLE });
  setCell(r, 4, { t: 's', v: '', s: TOTAL_LABEL_STYLE });
  setCell(r, 5, { t: 'n', v: ledger.totalValidCharges, s: TOTAL_NUM_STYLE });
  setCell(r, 6, { t: 'n', v: ledger.totalPaymentsMade, s: TOTAL_NUM_STYLE });
  setCell(r, 7, { t: 'n', v: ledger.closingBalance, s: TOTAL_NUM_STYLE });
  rowHeights[r] = { hpt: 23 };

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r, c: 7 } });
  ws['!cols'] = [
    { wch: 13 },
    { wch: 30 },
    { wch: 15 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
  ];
  ws['!rows'] = rowHeights;
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } },
    { s: { r: 1, c: 5 }, e: { r: 1, c: 7 } },
  ];
  (ws as Record<string, unknown>)['!pageSetup'] = { paperSize: 9, orientation: 'landscape', fitToWidth: 1, fitToHeight: 0 };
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
  const cleanLab = toEnglishText(settings.labName, settings.labName || 'Pathology Laboratory').toUpperCase();

  if (includeAllDoctorsOnly && allDoctorsSummary) {
    const ws: XLSX.WorkSheet = {};
    const setCell = (r: number, c: number, cell: XLSX.CellObject) => {
      ws[XLSX.utils.encode_cell({ r, c })] = cell;
    };
    const rowHeights: Array<{ hpt: number }> = [];
    setCell(0, 0, { t: 's', v: `${cleanLab} — ALL DOCTORS SUMMARY (${monthStr})`, s: TITLE_STYLE });
    for (let c = 1; c <= 7; c++) setCell(0, c, { t: 's', v: '', s: TITLE_STYLE });
    rowHeights[0] = { hpt: 28 };

    setCell(1, 0, { t: 's', v: `Printed On: ${printedOnDMY}`, s: SUB_TITLE_STYLE });
    for (let c = 1; c <= 7; c++) setCell(1, c, { t: 's', v: '', s: SUB_TITLE_STYLE });
    rowHeights[1] = { hpt: 20 };

    const headers = ['Doctor Name', 'Clinic / Hospital', 'Rate (%)', 'Patients', 'Opening (Rs)', 'Charges (Rs)', 'Paid (Rs)', 'Closing (Rs)'];
    headers.forEach((h, c) => setCell(2, c, { t: 's', v: h, s: c >= 2 ? TH_RIGHT : TH_LEFT }));
    rowHeights[2] = { hpt: 24 };

    allDoctorsSummary.forEach((d, idx) => {
      const r = 3 + idx;
      const alt = idx % 2 === 1;
      setCell(r, 0, { t: 's', v: toEnglishText(d.doctor.name, d.doctor.name), s: makeDataStyle({ alt, bold: true }) });
      setCell(r, 1, { t: 's', v: toEnglishText(d.doctor.clinicName || '-', '-'), s: makeDataStyle({ alt }) });
      setCell(r, 2, { t: 'n', v: d.doctor.commissionPercentage ?? 0, s: makeDataStyle({ alt, align: 'right' }) });
      setCell(r, 3, { t: 'n', v: d.patientCount, s: makeDataStyle({ alt, align: 'right' }) });
      setCell(r, 4, { t: 'n', v: d.openingBalance, s: makeDataStyle({ alt, align: 'right', numFmt: '#,##0.00' }) });
      setCell(r, 5, { t: 'n', v: d.totalValidCharges, s: makeDataStyle({ alt, align: 'right', bold: true, color: '000000', numFmt: '#,##0.00' }) });
      setCell(r, 6, { t: 'n', v: d.totalPaymentsMade, s: makeDataStyle({ alt, align: 'right', color: '000000', numFmt: '#,##0.00' }) });
      setCell(r, 7, { t: 'n', v: d.closingBalance, s: makeDataStyle({ alt, align: 'right', bold: true, numFmt: '#,##0.00' }) });
      rowHeights[r] = { hpt: 20 };
    });

    const totR = 3 + allDoctorsSummary.length;
    setCell(totR, 0, { t: 's', v: 'TOTAL', s: TOTAL_LABEL_STYLE });
    setCell(totR, 1, { t: 's', v: '', s: TOTAL_LABEL_STYLE });
    setCell(totR, 2, { t: 's', v: '', s: TOTAL_LABEL_STYLE });
    setCell(totR, 3, { t: 'n', f: `SUM(D4:D${totR})`, v: allDoctorsSummary.reduce((s, d) => s + d.patientCount, 0), s: TOTAL_NUM_STYLE });
    setCell(totR, 4, { t: 'n', f: `SUM(E4:E${totR})`, v: round2(allDoctorsSummary.reduce((s, d) => s + d.openingBalance, 0)), s: TOTAL_NUM_STYLE });
    setCell(totR, 5, { t: 'n', f: `SUM(F4:F${totR})`, v: round2(allDoctorsSummary.reduce((s, d) => s + d.totalValidCharges, 0)), s: TOTAL_NUM_STYLE });
    setCell(totR, 6, { t: 'n', f: `SUM(G4:G${totR})`, v: round2(allDoctorsSummary.reduce((s, d) => s + d.totalPaymentsMade, 0)), s: TOTAL_NUM_STYLE });
    setCell(totR, 7, { t: 'n', f: `SUM(H4:H${totR})`, v: round2(allDoctorsSummary.reduce((s, d) => s + d.closingBalance, 0)), s: TOTAL_NUM_STYLE });
    rowHeights[totR] = { hpt: 23 };

    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: totR, c: 7 } });
    ws['!cols'] = [{ wch: 28 }, { wch: 24 }, { wch: 10 }, { wch: 10 }, { wch: 15 }, { wch: 15 }, { wch: 14 }, { wch: 15 }];
    ws['!rows'] = rowHeights;
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } },
    ];
    (ws as Record<string, unknown>)['!pageSetup'] = { paperSize: 9, orientation: 'landscape', fitToWidth: 1, fitToHeight: 0 };
    XLSX.utils.book_append_sheet(wb, ws, 'All Doctors');
    return wb;
  }

  // Sheet 1: Clean Styled 6-Column Monthly Sheet ("01.MM.YYYY")
  const sheetData = buildDoctorMonthlySheetData(monthStr, ledger.monthEntries, doctor?.commissionPercentage);
  const built = buildPhotoMatchedWorksheet(sheetData, doctor?.name || 'Doctor', settings.labName);
  XLSX.utils.book_append_sheet(wb, built.ws, sheetData.sheetTabName);

  // Sheet 2: Detailed Commission & Payment Ledger
  const ledgerWs = buildStyledLedgerWorksheet(doctor, monthStr, ledger, settings, printedOnDMY);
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
  const safeDoc = toEnglishText(params.doctor?.name, 'Doctor').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const fileName = params.includeAllDoctorsOnly
    ? `All_Doctors_Summary_${params.monthStr}.xlsx`
    : `Doctor_Sheet_${safeDoc || 'Doctor'}_${params.monthStr}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

/**
 * Builds an Annual Unlocked Excel Workbook:
 * - Sheet 1: "Summary YYYY" (12-Month live-linked Doctor Account Summary!)
 * - Sheets 2..13: Unlocked styled monthly tabs (01.01.YYYY .. 01.12.YYYY)
 */
export function buildDoctorAnnualWorkbook(params: {
  doctor: DoctorProfile;
  year: number;
  monthlyEntriesByMonth: Record<string, DoctorLedgerEntryLike[]>;
  monthlyLedgerMeta?: Record<string, AnnualMonthMeta>;
  settings: LabSettings;
  onlyNonEmptyMonths?: boolean;
}): XLSX.WorkBook {
  const { doctor, year, monthlyEntriesByMonth, monthlyLedgerMeta, settings } = params;
  const wb = XLSX.utils.book_new();
  const cleanLab = toEnglishText(settings.labName, settings.labName || 'Pathology Laboratory').toUpperCase();
  const cleanDoc = toEnglishText(doctor.name, doctor.name || 'Doctor');
  const rate = doctor.commissionPercentage ?? 0;

  const builtMonths: Array<{
    monthIndex: number;
    monthStr: string;
    sheetData: DoctorMonthlySheetSummary;
    refs: BuiltMonthlyRefs;
    meta: AnnualMonthMeta;
  }> = [];

  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    const monthStr = `${year}-${mm}`;
    const entries = monthlyEntriesByMonth[monthStr] || [];
    const sheetData = buildDoctorMonthlySheetData(monthStr, entries, doctor.commissionPercentage);
    const refs = buildPhotoMatchedWorksheet(sheetData, doctor.name, settings.labName);
    const meta = monthlyLedgerMeta?.[monthStr] || {
      openingBalance: 0,
      totalPaymentsMade: 0,
      closingBalance: sheetData.netPayForDoctor,
    };
    builtMonths.push({ monthIndex: m, monthStr, sheetData, refs, meta });
  }

  // Sheet 1: Annual Summary YYYY with LIVE cross-sheet links!
  const sumWs: XLSX.WorkSheet = {};
  const setS = (r: number, c: number, cell: XLSX.CellObject) => {
    sumWs[XLSX.utils.encode_cell({ r, c })] = cell;
  };
  const sHeights: Array<{ hpt: number }> = [];

  setS(0, 0, { t: 's', v: `${cleanLab} — ANNUAL DOCTOR ACCOUNT (${year})`, s: TITLE_STYLE });
  for (let c = 1; c <= 10; c++) setS(0, c, { t: 's', v: '', s: TITLE_STYLE });
  sHeights[0] = { hpt: 28 };

  setS(1, 0, { t: 's', v: `Doctor: ${cleanDoc}  |  12-Month Live-Linked Account Summary`, s: SUB_TITLE_STYLE });
  for (let c = 1; c <= 10; c++) setS(1, c, { t: 's', v: '', s: SUB_TITLE_STYLE });
  sHeights[1] = { hpt: 22 };

  const sumHeaders = [
    'Month',
    'Sheet Tab',
    'Patients',
    'Total (Base)',
    'Doctor Share',
    'Minus Balance',
    'Pay For Doctor',
    'Discount',
    'Free',
    'Paid To Dr',
    'Closing Due',
  ];
  sumHeaders.forEach((h, c) => setS(2, c, { t: 's', v: h, s: c <= 1 ? TH_LEFT : TH_RIGHT }));
  sHeights[2] = { hpt: 24 };

  let totPatients = 0;
  let totBase = 0;
  let totShare = 0;
  let totMinus = 0;
  let totPay = 0;
  let totDisc = 0;
  let totFree = 0;
  let totPaid = 0;

  builtMonths.forEach((bm, idx) => {
    const r = 3 + idx;
    const alt = idx % 2 === 1;
    const hasActivity = bm.sheetData.rows.length > 0 || bm.meta.totalPaymentsMade > 0;
    const tabRef = `'${bm.sheetData.sheetTabName}'`;

    totPatients += bm.sheetData.rows.length;
    totBase += bm.sheetData.totalSum;
    totShare += bm.sheetData.doctorGrossCommission;
    totMinus += bm.sheetData.balanceSum;
    totPay += bm.sheetData.netPayForDoctor;
    totDisc += bm.sheetData.discountSum;
    totFree += bm.sheetData.freeSum;
    totPaid += bm.meta.totalPaymentsMade;

    setS(r, 0, { t: 's', v: `${MONTH_SHORT_NAMES[idx]} ${year}`, s: makeDataStyle({ alt, bold: hasActivity }) });
    setS(r, 1, { t: 's', v: bm.sheetData.sheetTabName, s: makeDataStyle({ alt, align: 'center', color: '333333' }) });
    setS(r, 2, { t: 'n', v: bm.sheetData.rows.length, s: makeDataStyle({ alt, align: 'right', bold: hasActivity }) });
    setS(r, 3, {
      t: 'n',
      f: `${tabRef}!C${bm.refs.totExcelRow}`,
      v: bm.sheetData.totalSum,
      s: makeDataStyle({ alt, align: 'right', bold: hasActivity, numFmt: '#,##0.00;-#,##0.00;"-"' }),
    });
    setS(r, 4, {
      t: 'n',
      f: `${tabRef}!C${bm.refs.shareExcelRow}`,
      v: bm.sheetData.doctorGrossCommission,
      s: makeDataStyle({ alt, align: 'right', bold: hasActivity, color: '000000', numFmt: '#,##0.00;-#,##0.00;"-"' }),
    });
    setS(r, 5, {
      t: 'n',
      f: `${tabRef}!C${bm.refs.minusExcelRow}`,
      v: bm.sheetData.balanceSum > 0 ? -bm.sheetData.balanceSum : 0,
      s: makeDataStyle({ alt, align: 'right', color: '000000', numFmt: '#,##0.00;-#,##0.00;"-"' }),
    });
    setS(r, 6, {
      t: 'n',
      f: `${tabRef}!C${bm.refs.payExcelRow}`,
      v: bm.sheetData.netPayForDoctor,
      s: makeDataStyle({ alt, align: 'right', bold: hasActivity, color: '000000', numFmt: '#,##0.00;-#,##0.00;"-"' }),
    });
    setS(r, 7, {
      t: 'n',
      f: `${tabRef}!C${bm.refs.discExcelRow}`,
      v: bm.sheetData.discountSum,
      s: makeDataStyle({ alt, align: 'right', color: '333333', numFmt: '#,##0.00;-#,##0.00;"-"' }),
    });
    setS(r, 8, {
      t: 'n',
      f: `${tabRef}!C${bm.refs.freeExcelRow}`,
      v: bm.sheetData.freeSum,
      s: makeDataStyle({ alt, align: 'right', color: '333333', numFmt: '#,##0.00;-#,##0.00;"-"' }),
    });
    setS(r, 9, {
      t: 'n',
      v: bm.meta.totalPaymentsMade,
      s: makeDataStyle({ alt, align: 'right', color: '000000', numFmt: '#,##0.00;-#,##0.00;"-"' }),
    });
    setS(r, 10, {
      t: 'n',
      v: bm.meta.closingBalance,
      s: makeDataStyle({ alt, align: 'right', bold: hasActivity, numFmt: '#,##0.00;-#,##0.00;"-"' }),
    });
    sHeights[r] = { hpt: 20 };
  });

  const totR = 15;
  const lastMonthClosing = builtMonths[builtMonths.length - 1]?.meta.closingBalance ?? 0;
  setS(totR, 0, { t: 's', v: `YEAR TOTAL (${year})`, s: TOTAL_LABEL_STYLE });
  setS(totR, 1, { t: 's', v: '12 Months', s: TOTAL_LABEL_STYLE });
  setS(totR, 2, { t: 'n', f: 'SUM(C4:C15)', v: totPatients, s: TOTAL_NUM_STYLE });
  setS(totR, 3, { t: 'n', f: 'SUM(D4:D15)', v: round2(totBase), s: TOTAL_NUM_STYLE });
  setS(totR, 4, { t: 'n', f: 'SUM(E4:E15)', v: round2(totShare), s: TOTAL_NUM_STYLE });
  setS(totR, 5, { t: 'n', f: 'SUM(F4:F15)', v: totMinus > 0 ? -round2(totMinus) : 0, s: TOTAL_NUM_STYLE });
  setS(totR, 6, { t: 'n', f: 'SUM(G4:G15)', v: round2(totPay), s: PAY_VAL_STYLE });
  setS(totR, 7, { t: 'n', f: 'SUM(H4:H15)', v: round2(totDisc), s: TOTAL_NUM_STYLE });
  setS(totR, 8, { t: 'n', f: 'SUM(I4:I15)', v: round2(totFree), s: TOTAL_NUM_STYLE });
  setS(totR, 9, { t: 'n', f: 'SUM(J4:J15)', v: round2(totPaid), s: TOTAL_NUM_STYLE });
  setS(totR, 10, { t: 'n', v: round2(lastMonthClosing), s: TOTAL_NUM_STYLE });
  sHeights[totR] = { hpt: 24 };

  sumWs['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: totR, c: 10 } });
  sumWs['!cols'] = [
    { wch: 16 },
    { wch: 13 },
    { wch: 10 },
    { wch: 14 },
    { wch: 13 },
    { wch: 14 },
    { wch: 15 },
    { wch: 12 },
    { wch: 11 },
    { wch: 13 },
    { wch: 14 },
  ];
  sumWs['!rows'] = sHeights;
  sumWs['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 10 } },
  ];
  (sumWs as Record<string, unknown>)['!pageSetup'] = { paperSize: 9, orientation: 'landscape', fitToWidth: 1, fitToHeight: 0 };

  XLSX.utils.book_append_sheet(wb, sumWs, `Summary ${year}`);

  // Append all 12 unlocked monthly sheets right after Summary
  builtMonths.forEach((bm) => {
    XLSX.utils.book_append_sheet(wb, bm.refs.ws, bm.sheetData.sheetTabName);
  });

  return wb;
}

export function exportDoctorAnnualExcelFile(params: {
  doctor: DoctorProfile;
  year: number;
  monthlyEntriesByMonth: Record<string, DoctorLedgerEntryLike[]>;
  monthlyLedgerMeta?: Record<string, AnnualMonthMeta>;
  settings: LabSettings;
  customFilePrefix?: string;
}): string {
  const wb = buildDoctorAnnualWorkbook(params);
  const safePrefix = toEnglishText(params.customFilePrefix || params.settings.labName, 'PathoLab')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const safeDoc = toEnglishText(params.doctor.name, 'Doctor')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const fileName = `${safePrefix || 'PathoLab'}_${safeDoc || 'Doctor'}_${params.year}_12M.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

/**
 * Generates clean tab-separated text (TSV) for 1-click Copy & Paste directly into
 * Excel, Google Sheets, or WhatsApp WITHOUT creating any duplicate downloaded files.
 */
export function buildDoctorCopyPasteTSV(params: {
  doctor?: DoctorProfile;
  sheet: DoctorMonthlySheetSummary;
  settings: LabSettings;
}): string {
  const { doctor, sheet, settings } = params;
  const cleanLab = toEnglishText(settings.labName, settings.labName || 'Pathology Laboratory').toUpperCase();
  const cleanDoc = toEnglishText(doctor?.name, doctor?.name || 'Doctor');
  const lines: string[] = [
    `${cleanLab}\t${cleanDoc}\t${sheet.rangeLabel}`,
    ['DATE', 'PATIENT NAME', 'TOTAL (BASE)', 'BALANCE', 'DISCOUNT', 'FREE'].join('\t'),
    ...sheet.rows.map((r) =>
      [
        r.day,
        r.patientName,
        r.total > 0 ? r.total : '',
        r.balance > 0 ? r.balance : '',
        r.discount > 0 ? r.discount : '',
        r.free > 0 ? r.free : '',
      ].join('\t')
    ),
    ['', 'TOTAL', sheet.totalSum, sheet.balanceSum, sheet.discountSum, sheet.freeSum].join('\t'),
    '',
    ['', 'DOCTOR SHARE', sheet.doctorGrossCommission].join('\t'),
    ...(sheet.directCreditSum > 0
      ? [['', 'PLUS DIRECT CREDIT / BONUS', sheet.directCreditSum].join('\t')]
      : []),
    ['', 'MINUS BALANCE (FROM DOCTOR)', sheet.balanceSum > 0 ? -sheet.balanceSum : 0].join('\t'),
    ['', 'PAY FOR DOCTOR', sheet.netPayForDoctor].join('\t'),
    ['', 'INFO: TOTAL BALANCE', sheet.balanceSum].join('\t'),
    ['', 'INFO: TOTAL DISCOUNT PATIENT', sheet.discountSum].join('\t'),
    ['', 'INFO: TOTAL FREE', sheet.freeSum].join('\t'),
  ];
  return lines.join('\n');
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
  const cleanLab = toEnglishText(settings.labName, settings.labName || 'Pathology Laboratory');

  if (includeAllDoctorsOnly && allDoctorsSummary) {
    const lines = [
      esc(`${cleanLab} - All Doctors Monthly Summary (${monthStr})`),
      '',
      ['Doctor Name', 'Clinic', 'Patient Count', 'Opening Balance', 'Valid Charges', 'Payments Made', 'Closing Balance'].map(esc).join(','),
      ...allDoctorsSummary.map((d) =>
        [
          esc(toEnglishText(d.doctor.name, d.doctor.name)),
          esc(toEnglishText(d.doctor.clinicName || '-', '-')),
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
    [esc(sheet.rangeLabel), esc(''), esc(''), esc(toEnglishText(doctor?.name, '')), esc(''), esc(cleanLab)].join(','),
    ['DATE', 'PATIENT NAME', 'TOTAL (BASE)', 'BALANCE', 'DISCOUNT', 'FREE'].map(esc).join(','),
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
    ['', esc('DOCTOR SHARE'), sheet.doctorGrossCommission].join(','),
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
