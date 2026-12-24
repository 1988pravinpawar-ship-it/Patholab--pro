import QRCode from 'qrcode';
import { BillPageFormat, BillPageSetup } from '../types/pathology';
import {
  QR_PAYMENT_CORE_RULES,
  StrictBillQrPolicy,
  QrPolicyInput,
  evaluateCoreQrPaymentPolicy,
  sanitizeQrAmountForUpi,
  verifyCoreQrPaymentInvariants,
} from '../core/qrPaymentPolicy';

export {
  QR_PAYMENT_CORE_RULES,
  verifyCoreQrPaymentInvariants,
  sanitizeQrAmountForUpi,
};
export type { StrictBillQrPolicy, QrPolicyInput };

export interface BillPresetSpec {
  format: Exclude<BillPageFormat, 'Custom'>;
  label: string;
  widthMm: number;
  heightMm: number;
  autoHeight: boolean;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  fontSizePt: number;
  lineSpacingRatio: number;
  cellPaddingScale: number;
}

export const BILL_PAGE_PRESETS: Record<Exclude<BillPageFormat, 'Custom'>, BillPresetSpec> = {
  A4: {
    format: 'A4',
    label: 'A4 (210×297)',
    widthMm: 210,
    heightMm: 297,
    autoHeight: false,
    marginTopMm: 8,
    marginRightMm: 9,
    marginBottomMm: 8,
    marginLeftMm: 9,
    fontSizePt: 10.5,
    lineSpacingRatio: 1.3,
    cellPaddingScale: 1.05,
  },
  A5: {
    format: 'A5',
    label: 'A5 (148×210)',
    widthMm: 148,
    heightMm: 210,
    autoHeight: false,
    marginTopMm: 6,
    marginRightMm: 6.5,
    marginBottomMm: 6,
    marginLeftMm: 6.5,
    fontSizePt: 9.5,
    lineSpacingRatio: 1.26,
    cellPaddingScale: 0.96,
  },
  A6: {
    format: 'A6',
    label: 'A6 (105×148)',
    widthMm: 105,
    heightMm: 148,
    autoHeight: false,
    marginTopMm: 4,
    marginRightMm: 4,
    marginBottomMm: 4,
    marginLeftMm: 4,
    fontSizePt: 8,
    lineSpacingRatio: 1.2,
    cellPaddingScale: 0.78,
  },
  B5: {
    format: 'B5',
    label: 'B5 (176×250)',
    widthMm: 176,
    heightMm: 250,
    autoHeight: false,
    marginTopMm: 7,
    marginRightMm: 8,
    marginBottomMm: 7,
    marginLeftMm: 8,
    fontSizePt: 10,
    lineSpacingRatio: 1.28,
    cellPaddingScale: 1.0,
  },
  Letter: {
    format: 'Letter',
    label: 'Letter (216×279)',
    widthMm: 216,
    heightMm: 279,
    autoHeight: false,
    marginTopMm: 8,
    marginRightMm: 9,
    marginBottomMm: 8,
    marginLeftMm: 9,
    fontSizePt: 10.5,
    lineSpacingRatio: 1.3,
    cellPaddingScale: 1.05,
  },
  '80mm': {
    format: '80mm',
    label: '80mm Roll',
    widthMm: 80,
    heightMm: 145,
    autoHeight: true,
    marginTopMm: 3,
    marginRightMm: 3,
    marginBottomMm: 3,
    marginLeftMm: 3,
    fontSizePt: 7.5,
    lineSpacingRatio: 1.18,
    cellPaddingScale: 0.62,
  },
  '58mm': {
    format: '58mm',
    label: '58mm Roll',
    widthMm: 58,
    heightMm: 120,
    autoHeight: true,
    marginTopMm: 2,
    marginRightMm: 2,
    marginBottomMm: 2,
    marginLeftMm: 2,
    fontSizePt: 6.5,
    lineSpacingRatio: 1.14,
    cellPaddingScale: 0.5,
  },
};

export const BILL_PRESET_ORDER: Array<Exclude<BillPageFormat, 'Custom'>> = [
  'A4',
  'A5',
  'A6',
  'B5',
  'Letter',
  '80mm',
  '58mm',
];

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function getEffectiveBillDimensions(setup?: Partial<BillPageSetup>): {
  widthMm: number;
  heightMm: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  contentWidthMm: number;
  contentHeightMm: number;
  orientation: 'Portrait' | 'Landscape';
} {
  const rawFmt = setup?.format || 'A5';
  const preset = rawFmt !== 'Custom' ? BILL_PAGE_PRESETS[rawFmt] : BILL_PAGE_PRESETS.A5;
  const orientation: 'Portrait' | 'Landscape' = setup?.orientation === 'Landscape' ? 'Landscape' : 'Portrait';

  const baseW = clamp(Number(setup?.widthMm) || preset.widthMm, 38, 420);
  const baseH = clamp(Number(setup?.heightMm) || preset.heightMm, 50, 594);

  // Swap only for non-autoHeight standard/custom sheets when user toggles orientation
  const shouldSwap = orientation === 'Landscape' && !setup?.autoHeight && baseW < baseH;
  const widthMm = shouldSwap ? baseH : baseW;
  const heightMm = shouldSwap ? baseW : baseH;

  // Keep margins proportional so tiny sheets never eat all printable space
  const maxSideMargin = Math.max(1, Math.min(30, widthMm * 0.14));
  const maxVertMargin = Math.max(1, Math.min(30, heightMm * 0.14));

  const marginLeftMm = clamp(Number(setup?.marginLeftMm ?? preset.marginLeftMm), 1, maxSideMargin);
  const marginRightMm = clamp(Number(setup?.marginRightMm ?? preset.marginRightMm), 1, maxSideMargin);
  const marginTopMm = clamp(Number(setup?.marginTopMm ?? preset.marginTopMm), 1, maxVertMargin);
  const marginBottomMm = clamp(Number(setup?.marginBottomMm ?? preset.marginBottomMm), 1, maxVertMargin);

  return {
    widthMm: Number(widthMm.toFixed(1)),
    heightMm: Number(heightMm.toFixed(1)),
    marginTopMm: Number(marginTopMm.toFixed(1)),
    marginRightMm: Number(marginRightMm.toFixed(1)),
    marginBottomMm: Number(marginBottomMm.toFixed(1)),
    marginLeftMm: Number(marginLeftMm.toFixed(1)),
    contentWidthMm: Number(Math.max(24, widthMm - marginLeftMm - marginRightMm).toFixed(1)),
    contentHeightMm: Number(Math.max(32, heightMm - marginTopMm - marginBottomMm).toFixed(1)),
    orientation,
  };
}

/**
 * Computes appropriate "Default" page settings ONLY for the selected page size/format
 * without deleting or touching QR code, global visibility toggles, bills, or lab data.
 */
export function getDefaultBillPageSetupForFormat(
  format: BillPageFormat,
  current?: Partial<BillPageSetup>,
  orientationOverride?: 'Portrait' | 'Landscape'
): BillPageSetup {
  const orientation: 'Portrait' | 'Landscape' =
    orientationOverride || (current?.orientation === 'Landscape' ? 'Landscape' : 'Portrait');

  const safeBase: BillPageSetup = {
    format,
    orientation,
    widthMm: current?.widthMm || 148,
    heightMm: current?.heightMm || 210,
    autoHeight: current?.autoHeight ?? false,
    marginTopMm: current?.marginTopMm ?? 6,
    marginRightMm: current?.marginRightMm ?? 6.5,
    marginBottomMm: current?.marginBottomMm ?? 6,
    marginLeftMm: current?.marginLeftMm ?? 6.5,
    fontSizePt: current?.fontSizePt ?? 9.5,
    autoSaveWordOnPrint: current?.autoSaveWordOnPrint ?? true,
    ...current,
  };

  if (format === 'Custom') {
    const w = clamp(Number(current?.widthMm) || 120, 38, 420);
    const h = clamp(Number(current?.heightMm) || 170, 50, 594);
    const autoMargin = Number(clamp(w * 0.04, 1.5, 9).toFixed(1));
    const scaleRatio = clamp(w / 148, 0.42, 1.18);
    return {
      ...safeBase,
      format: 'Custom',
      orientation,
      widthMm: w,
      heightMm: h,
      autoHeight: false,
      marginTopMm: autoMargin,
      marginRightMm: autoMargin,
      marginBottomMm: autoMargin,
      marginLeftMm: autoMargin,
      fontSizePt: Number(clamp(9.5 * scaleRatio, 4.8, 12).toFixed(1)),
      lineSpacingRatio: Number(clamp(1.12 + 0.16 * scaleRatio, 1.08, 1.32).toFixed(2)),
      cellPaddingScale: Number(clamp(scaleRatio, 0.38, 1.1).toFixed(2)),
      autoScaleToFit: true,
    };
  }

  const preset = BILL_PAGE_PRESETS[format];
  const isRoll = format === '80mm' || format === '58mm';
  const effectiveOrientation = isRoll ? 'Portrait' : orientation;
  const widthMm = effectiveOrientation === 'Landscape' ? preset.heightMm : preset.widthMm;
  const heightMm = effectiveOrientation === 'Landscape' ? preset.widthMm : preset.heightMm;

  return {
    ...safeBase,
    format: preset.format,
    orientation: effectiveOrientation,
    widthMm,
    heightMm,
    autoHeight: preset.autoHeight,
    marginTopMm: preset.marginTopMm,
    marginRightMm: preset.marginRightMm,
    marginBottomMm: preset.marginBottomMm,
    marginLeftMm: preset.marginLeftMm,
    fontSizePt: preset.fontSizePt,
    lineSpacingRatio: preset.lineSpacingRatio,
    cellPaddingScale: preset.cellPaddingScale,
    autoScaleToFit: true,
  };
}

export interface BillAutoScaleMetrics {
  widthMm: number;
  heightMm: number;
  contentWidthMm: number;
  contentHeightMm: number;
  scale: number;
  widthScale: number;
  heightScale: number;
  effectiveFontPt: number;
  lineHeight: number;
  cellPadYpx: number;
  cellPadXpx: number;
  sectionGapPx: number;
  boxPadPx: number;
  borderPx: number;
  billBoxWidthPct: number;
  totalsBoxWidthPct: number;
  srColWidthPct: number;
  amtColWidthPct: number;
  qrSizeMm: number;
  barcodeWidthPx: number;
  barcodeHeightPx: number;
  signatureMinWidthPx: number;
  signatureSpaceMm: number;
  headerReserveMm: number;
  footerReserveMm: number;
}

/**
 * Single unified scaling engine so ANY paper size (A4, A5, A6, 80mm, 58mm, or tiny Custom)
 * keeps the exact same bill structure with zero clipped text, totals, barcode, or QR code.
 */
export function computeBillAutoScale(
  setup?: Partial<BillPageSetup>,
  itemCount = 4
): BillAutoScaleMetrics {
  const dims = getEffectiveBillDimensions(setup);
  const refContentW = 135; // A5 printable content width (~148 - 13)
  const widthScale = clamp(dims.contentWidthMm / refContentW, 0.28, 1.45);

  const autoScaleEnabled = setup?.autoScaleToFit !== false;

  // Estimate real vertical height for fixed-height pages (A5, A4, custom) including full QR card text
  const rawQrMm = clamp(Number(setup?.paymentQrSizeMm) || 24, 10, 55);
  const clampedQrMm = Math.min(rawQrMm, Math.max(10, dims.contentWidthMm * 0.34));
  const qrCardExtraTextMm =
    (setup?.paymentQrTitle !== '' ? 4 : 0) +
    (setup?.paymentQrShowAmountText !== false ? 4.2 : 0) +
    (setup?.paymentQrShowPayeeName !== false ? 6.5 : 0) +
    (setup?.paymentQrShowUpiText !== false && setup?.paymentQrUpiId ? 4 : 0) +
    (setup?.paymentQrSubtext ? 3.8 : 0) +
    7;
  const realQrCardHeightMm = setup?.showPaymentQr ? clampedQrMm + qrCardExtraTextMm : 0;
  const baseSigHeightMm =
    setup?.showSignature !== false
      ? (setup?.showSignatureImage ? clamp(Number(setup?.signatureImageHeightMm) || 14, 8, 28) : 0) +
        (setup?.leaveBlankSignatureSpace ? clamp(Number(setup?.signatureSpaceMm) || 12, 4, 24) : 0) +
        12
      : 0;
  const isQrCentered = setup?.paymentQrPosition === 'bottom-center';
  const footerHeightEstimateMm =
    (isQrCentered
      ? realQrCardHeightMm + baseSigHeightMm
      : Math.max(realQrCardHeightMm, baseSigHeightMm)) +
    (setup?.showThankYou !== false ? 6 : 0) +
    4;
  const headerReserveMm = setup?.showLabHeader === false ? clamp(Number(setup?.headerHeightMm) || 0, 0, 70) : 0;
  const footerReserveMm = clamp(Number(setup?.footerHeightMm) || 0, 0, 50);
  const estimatedNeededMm =
    (setup?.showLabHeader === false ? headerReserveMm : 34 * clamp(widthScale, 0.45, 1.15)) +
    17 * clamp(widthScale, 0.45, 1.1) +
    7.5 +
    Math.max(1, itemCount) * 6.8 * clamp(widthScale, 0.42, 1.05) +
    36 * clamp(widthScale, 0.42, 1.1) +
    footerHeightEstimateMm * clamp(widthScale, 0.5, 1.05) +
    footerReserveMm;

  const availableH = Math.max(24, dims.contentHeightMm);
  const heightScale = setup?.autoHeight
    ? 1
    : clamp(availableH / Math.max(estimatedNeededMm, 1), 0.36, 1.05);

  const combinedScale = autoScaleEnabled
    ? clamp(Math.min(widthScale, heightScale * widthScale < widthScale ? Math.sqrt(widthScale * heightScale) : widthScale), 0.3, 1.25)
    : clamp(widthScale, 0.55, 1.25);

  // If fixed page is still vertically tight, gently tighten further so nothing clips
  const strictVertScale =
    !setup?.autoHeight && autoScaleEnabled && heightScale < 0.92
      ? clamp(combinedScale * clamp(heightScale / 0.92, 0.62, 1), 0.28, 1.25)
      : combinedScale;

  const baseUserPt = clamp(Number(setup?.fontSizePt) || 9.5, 4, 18);
  const effectiveFontPt = autoScaleEnabled
    ? Number(clamp(Math.min(baseUserPt, 9.8 * strictVertScale + 1.05), 3.6, 14).toFixed(2))
    : Number(baseUserPt.toFixed(2));

  // If page is very narrow, scale font smoothly to match width so columns never overflow
  const widthSafeFontPt = autoScaleEnabled
    ? Number(clamp(Math.min(effectiveFontPt, dims.contentWidthMm * 0.088 + 0.8), 3.4, 14).toFixed(2))
    : effectiveFontPt;

  const padFactor = clamp(Number(setup?.cellPaddingScale) || 1, 0.3, 1.6);
  const lineHeight = Number(
    clamp(
      (Number(setup?.lineSpacingRatio) || 1.24) * (strictVertScale < 0.62 ? 0.92 : 1),
      1.04,
      1.65
    ).toFixed(2)
  );

  const cellPadYpx = Number(clamp(4.5 * strictVertScale * padFactor, 1.2, 8).toFixed(1));
  const cellPadXpx = Number(clamp(7 * strictVertScale * padFactor, 2, 12).toFixed(1));
  const boxPadPx = Number(clamp(7.5 * strictVertScale * padFactor, 2.2, 12).toFixed(1));
  const sectionGapPx = Number(clamp(8.5 * strictVertScale, 2.5, 14).toFixed(1));
  const borderPx = setup?.borderStyle === 'none' ? 0 : strictVertScale < 0.55 ? 0.75 : 1;

  // Keep consistent column proportions across ALL page sizes
  // QR auto-scales down gently when vertical height is tight, never below 16 mm scannable floor (12 mm on ultra-narrow thermal rolls < 52mm)
  const minScannableQrMm = dims.contentWidthMm < 52 ? 12 : 16;
  const maxQrByWidth = Math.max(minScannableQrMm, dims.contentWidthMm * 0.34);
  const requestedQrMm = clamp(Number(setup?.paymentQrSizeMm) || 24, minScannableQrMm, 55);
  const vertQrFactor =
    !setup?.autoHeight && autoScaleEnabled && heightScale < 0.96
      ? clamp(heightScale / 0.96, 0.72, 1)
      : 1;
  const autoSizedQrMm = requestedQrMm * vertQrFactor;
  const qrSizeMm = Number(clamp(Math.min(autoSizedQrMm, maxQrByWidth), minScannableQrMm, 55).toFixed(1));

  // Barcode proportional to right header column (~34% of printable width)
  const rightColPx = dims.contentWidthMm * 3.7795 * 0.35;
  const barcodeWidthPx = Math.round(clamp(rightColPx * 0.92, 54, 168));
  const barcodeHeightPx = Math.round(clamp(barcodeWidthPx * 0.2, 12, 30));

  const sigSpaceMm =
    setup?.leaveBlankSignatureSpace
      ? Number(clamp((Number(setup?.signatureSpaceMm) || 12) * clamp(strictVertScale, 0.4, 1.1), 4, 24).toFixed(1))
      : 0;

  return {
    widthMm: dims.widthMm,
    heightMm: dims.heightMm,
    contentWidthMm: dims.contentWidthMm,
    contentHeightMm: dims.contentHeightMm,
    scale: Number(strictVertScale.toFixed(3)),
    widthScale: Number(widthScale.toFixed(3)),
    heightScale: Number(heightScale.toFixed(3)),
    effectiveFontPt: widthSafeFontPt,
    lineHeight,
    cellPadYpx,
    cellPadXpx,
    sectionGapPx,
    boxPadPx,
    borderPx,
    billBoxWidthPct: dims.contentWidthMm < 72 ? 46 : 44,
    totalsBoxWidthPct: dims.contentWidthMm < 72 ? 47 : 42,
    srColWidthPct: 10,
    amtColWidthPct: dims.contentWidthMm < 72 ? 26 : 22,
    qrSizeMm,
    barcodeWidthPx,
    barcodeHeightPx,
    signatureMinWidthPx: Math.round(clamp(135 * strictVertScale, 52, 165)),
    signatureSpaceMm: sigSpaceMm,
    headerReserveMm: Number(headerReserveMm.toFixed(1)),
    footerReserveMm: Number(footerReserveMm.toFixed(1)),
  };
}

export interface BillPageSlice<T extends { name: string; amount: number }> {
  pageNumber: number;
  totalPages: number;
  rows: T[];
  isFirstPage: boolean;
  isLastPage: boolean;
  broughtForwardAmount: number;
  carriedForwardAmount: number;
}

export interface PaginatedBillResult<T extends { name: string; amount: number }> {
  metrics: BillAutoScaleMetrics;
  pages: BillPageSlice<T>[];
  isMultiPage: boolean;
}

const PX_TO_MM = 0.264583;
const PT_TO_MM = 0.352778;

function estimateQrFooterHeightMm(
  setup: Partial<BillPageSetup> | undefined,
  dims: { contentWidthMm: number },
  scale: number
): number {
  const minScannableQrMm = dims.contentWidthMm < 52 ? 12 : 16;
  const rawQrMm = clamp(Number(setup?.paymentQrSizeMm) || 24, minScannableQrMm, 55);
  const clampedQrMm = Math.min(rawQrMm, Math.max(minScannableQrMm, dims.contentWidthMm * 0.34));
  const qrCardExtraTextMm =
    (setup?.paymentQrTitle !== '' ? 4 : 0) +
    (setup?.paymentQrShowAmountText !== false ? 4.2 : 0) +
    (setup?.paymentQrShowPayeeName !== false ? 6.5 : 0) +
    (setup?.paymentQrShowUpiText !== false && setup?.paymentQrUpiId ? 4 : 0) +
    (setup?.paymentQrSubtext ? 3.8 : 0) +
    7;
  const realQrCardHeightMm = setup?.showPaymentQr ? clampedQrMm + qrCardExtraTextMm : 0;
  const baseSigHeightMm =
    setup?.showSignature !== false
      ? (setup?.showSignatureImage ? clamp(Number(setup?.signatureImageHeightMm) || 14, 8, 28) : 0) +
        (setup?.leaveBlankSignatureSpace ? clamp(Number(setup?.signatureSpaceMm) || 12, 4, 24) : 0) +
        12
      : 0;
  const isQrCentered = setup?.paymentQrPosition === 'bottom-center';
  const footerH =
    (isQrCentered
      ? realQrCardHeightMm + baseSigHeightMm
      : Math.max(realQrCardHeightMm, baseSigHeightMm)) +
    (setup?.showThankYou !== false ? 6 : 0) +
    5;
  return footerH * clamp(scale, 0.5, 1.08);
}

function estimateSingleRowHeightMm(
  name: string,
  metrics: BillAutoScaleMetrics
): number {
  const nameColPct = Math.max(30, 100 - metrics.srColWidthPct - metrics.amtColWidthPct);
  const nameColWidthMm = Math.max(
    18,
    metrics.contentWidthMm * (nameColPct / 100) - metrics.cellPadXpx * 2 * PX_TO_MM
  );
  const fontMm = metrics.effectiveFontPt * PT_TO_MM * 0.92;
  const charsPerLine = Math.max(12, Math.floor(nameColWidthMm / Math.max(1, fontMm * 0.56)));
  const cleanName = String(name || '');
  const lineCount = Math.max(1, Math.ceil(cleanName.length / charsPerLine));
  return (
    lineCount * (fontMm * metrics.lineHeight * 1.15) +
    metrics.cellPadYpx * 2 * PX_TO_MM +
    1.1
  );
}

/**
 * Splits long bills cleanly across multiple fixed-size pages (A5, A4, A6, Custom)
 * so text stays comfortably readable, tables close cleanly on every page with zero
 * half-cut borders, and Totals + QR + Signature always stay together on the final page.
 * Single-page bills and thermal roll formats (80mm/58mm/autoHeight) stay on 1 page.
 */
export function computePaginatedBill<T extends { name: string; amount: number }>(
  setup: Partial<BillPageSetup> | undefined,
  rows: T[]
): PaginatedBillResult<T> {
  const safeRows = Array.isArray(rows) ? rows : [];
  const totalAmount = Math.round(safeRows.reduce((s, r) => s + (Number(r.amount) || 0), 0) * 100) / 100;
  const isRollOrAuto =
    Boolean(setup?.autoHeight) || setup?.format === '80mm' || setup?.format === '58mm';

  // First check whether the whole bill comfortably fits on 1 page without shrinking or clipping
  const singleMetrics = computeBillAutoScale(setup, Math.max(1, safeRows.length));
  if (isRollOrAuto || safeRows.length <= 3 || singleMetrics.heightScale >= 0.98) {
    return {
      metrics: singleMetrics,
      isMultiPage: false,
      pages: [
        {
          pageNumber: 1,
          totalPages: 1,
          rows: safeRows,
          isFirstPage: true,
          isLastPage: true,
          broughtForwardAmount: 0,
          carriedForwardAmount: totalAmount,
        },
      ],
    };
  }

  // Multi-page readable sizing: lock comfortable font/padding similar to a crisp 4-row bill
  const pageMetrics = computeBillAutoScale(setup, 4);
  const dims = getEffectiveBillDimensions(setup);
  const safeAvailableH = Math.max(40, dims.contentHeightMm - 6); // 6mm safety guard vs driver drift
  const s = clamp(pageMetrics.scale, 0.45, 1.15);

  const firstHeaderH =
    (setup?.showLabHeader === false
      ? clamp(Number(setup?.headerHeightMm) || 0, 0, 70)
      : 34 * s) +
    17 * clamp(s, 0.45, 1.1) +
    pageMetrics.sectionGapPx * PX_TO_MM * 2;
  const contHeaderH =
    (setup?.showLabHeader === false
      ? clamp(Number(setup?.headerHeightMm) || 0, 0, 70) * 0.45
      : 16 * s) +
    10 * s +
    pageMetrics.sectionGapPx * PX_TO_MM;
  const tableHeaderH = 7.8 * clamp(s, 0.5, 1.1);
  const contFooterH = 12.5; // Closed divider + Carried Forward + Continued on Page X + Page k of N
  const broughtForwardBarH = 7.2; // Slim Brought Forward summary bar above continuation table
  const summaryAndTotalsH = 38 * clamp(s, 0.48, 1.12);
  const finalQrFooterH =
    estimateQrFooterHeightMm(setup, dims, s) +
    clamp(Number(setup?.footerHeightMm) || 0, 0, 50) +
    4; // page number line
  const finalTailH = summaryAndTotalsH + finalQrFooterH;

  const rowHeights = safeRows.map((r) => estimateSingleRowHeightMm(r.name, pageMetrics));
  const sumHeights = (start: number, end: number) => {
    let total = 0;
    for (let i = start; i < end; i++) total += rowHeights[i];
    return total;
  };

  // Double-check with real wrapped row heights: if everything truly fits on 1 page, keep 1 page!
  if (firstHeaderH + tableHeaderH + sumHeights(0, safeRows.length) + finalTailH <= safeAvailableH) {
    return {
      metrics: pageMetrics,
      isMultiPage: false,
      pages: [
        {
          pageNumber: 1,
          totalPages: 1,
          rows: safeRows,
          isFirstPage: true,
          isLastPage: true,
          broughtForwardAmount: 0,
          carriedForwardAmount: totalAmount,
        },
      ],
    };
  }

  // Slice rows across pages cleanly
  const chunks: T[][] = [];
  let cursor = 0;
  let pageIdx = 0;
  const maxPages = 30;

  while (cursor < safeRows.length && pageIdx < maxPages) {
    const isFirst = pageIdx === 0;
    const overheadTop = (isFirst ? firstHeaderH : contHeaderH + broughtForwardBarH) + tableHeaderH;
    const remainingH = sumHeights(cursor, safeRows.length);

    // If ALL remaining rows + Totals + QR fit cleanly on this page, finish!
    if (overheadTop + remainingH + finalTailH <= safeAvailableH) {
      chunks.push(safeRows.slice(cursor));
      cursor = safeRows.length;
      break;
    }

    // Otherwise fill this page leaving room for a clean continuation footer bar
    const rowBudget = Math.max(12, safeAvailableH - overheadTop - contFooterH);
    let used = 0;
    let end = cursor;
    while (end < safeRows.length) {
      const h = rowHeights[end];
      if (end > cursor && used + h > rowBudget) break;
      used += h;
      end += 1;
    }

    // Prevent orphan empty final page (always move at least 1–2 rows to accompany Totals + QR)
    if (end >= safeRows.length && safeRows.length - cursor >= 2) {
      end = Math.max(cursor + 1, safeRows.length - Math.min(2, safeRows.length - cursor - 1));
    }

    // Guard against infinite loop if a single row exceeds page height
    if (end === cursor) end = cursor + 1;

    chunks.push(safeRows.slice(cursor, end));
    cursor = end;
    pageIdx += 1;
  }

  // If the last non-final page accidentally exhausted rows while finalTailH didn't fit,
  // rebalance by shifting the last 1-2 rows onto a clean final page with Totals + QR.
  const lastChunk = chunks[chunks.length - 1];
  const lastIsFirst = chunks.length === 1;
  const lastOverhead =
    (lastIsFirst ? firstHeaderH : contHeaderH + broughtForwardBarH) + tableHeaderH;
  const lastRowsH = lastChunk.reduce((acc, r) => acc + estimateSingleRowHeightMm(r.name, pageMetrics), 0);
  if (lastOverhead + lastRowsH + finalTailH > safeAvailableH && lastChunk.length >= 2) {
    const moveCount = lastChunk.length >= 4 ? 2 : 1;
    const moved = lastChunk.splice(lastChunk.length - moveCount, moveCount);
    chunks.push(moved);
  } else if (lastOverhead + lastRowsH + finalTailH > safeAvailableH && lastChunk.length === 1) {
    // Extremely tall single row: still keep Totals + QR cleanly on an attached final summary page
    // rather than cutting the box half-way through print!
    chunks.push([]);
  }

  const totalPages = chunks.length;
  let runningTotal = 0;
  const pages: BillPageSlice<T>[] = chunks.map((slice, idx) => {
    const bf = Math.round(runningTotal * 100) / 100;
    const sliceSum = slice.reduce((acc, r) => acc + (Number(r.amount) || 0), 0);
    runningTotal = Math.round((runningTotal + sliceSum) * 100) / 100;
    return {
      pageNumber: idx + 1,
      totalPages,
      rows: slice,
      isFirstPage: idx === 0,
      isLastPage: idx === totalPages - 1,
      broughtForwardAmount: bf,
      carriedForwardAmount: runningTotal,
    };
  });

  return {
    metrics: pageMetrics,
    isMultiPage: totalPages > 1,
    pages,
  };
}

export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName?: string;
  amount?: number;
  note?: string;
}): string {
  const upi = String(params.upiId || '').trim();
  if (!upi) return '';
  // Use strict RFC 3986 encoding (%20 for spaces, NOT URLSearchParams '+') so GPay, PhonePe,
  // Paytm & BHIM always display the full Payee / Bank Account Name properly on scan.
  const parts: string[] = [`pa=${encodeURIComponent(upi)}`];
  const cleanName = String(params.payeeName || '').replace(/\s+/g, ' ').trim().slice(0, 50);
  if (cleanName) {
    parts.push(`pn=${encodeURIComponent(cleanName)}`);
  }
  const cleanAmount = sanitizeQrAmountForUpi(params.amount);
  if (cleanAmount) {
    parts.push(`am=${encodeURIComponent(cleanAmount)}`);
  }
  parts.push('cu=INR');
  const cleanNote = String(params.note || '')
    .replace(/[#/?&=+%]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  if (cleanNote) {
    parts.push(`tn=${encodeURIComponent(cleanNote)}`);
  }
  return `upi://pay?${parts.join('&')}`;
}

export async function generateUpiQrDataUrl(
  uri: string,
  options?: { highContrast?: boolean; sizePx?: number }
): Promise<string> {
  if (!uri) return '';
  const sizePx = clamp(options?.sizePx || 360, 180, 640);
  try {
    return await QRCode.toDataURL(uri, {
      errorCorrectionLevel: options?.highContrast !== false ? 'H' : 'M',
      margin: 2,
      width: sizePx,
      color: {
        dark: '#000000',
        light: '#FFFFFF',
      },
    });
  } catch (err) {
    console.error('Failed to generate UPI QR:', err);
    return '';
  }
}

/**
 * Compresses an uploaded GPay / PhonePe / Paytm / UPI QR image cleanly while keeping
 * module edges sharp & scannable and safe for localStorage / IndexedDB / Disk Vault.
 */
export async function compressQrImageFile(
  file: File,
  options?: { maxDim?: number; highContrast?: boolean }
): Promise<string> {
  const maxDim = clamp(options?.maxDim || 460, 220, 720);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected QR image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        try {
          const naturalW = img.naturalWidth || img.width;
          const naturalH = img.naturalHeight || img.height;
          if (!naturalW || !naturalH) {
            reject(new Error('Invalid QR image dimensions.'));
            return;
          }
          const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
          const targetW = Math.max(120, Math.round(naturalW * scale));
          const targetH = Math.max(120, Math.round(naturalH * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(String(reader.result || ''));
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.imageSmoothingEnabled = scale < 0.7;
          ctx.drawImage(img, 0, 0, targetW, targetH);

          // Optional crisp contrast enhancement so scanned screenshots print bold black-and-white
          if (options?.highContrast !== false) {
            try {
              const imgData = ctx.getImageData(0, 0, targetW, targetH);
              const d = imgData.data;
              for (let i = 0; i < d.length; i += 4) {
                const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
                // Keep subtle anti-aliasing for colored logos inside QR while boosting contrast
                if (lum < 95) {
                  d[i] = 0;
                  d[i + 1] = 0;
                  d[i + 2] = 0;
                } else if (lum > 185) {
                  d[i] = 255;
                  d[i + 1] = 255;
                  d[i + 2] = 255;
                }
              }
              ctx.putImageData(imgData, 0, 0);
            } catch {
              // ignore tainted canvas
            }
          }

          // Prefer crisp PNG if small enough; fallback to high-quality JPEG
          let dataUrl = canvas.toDataURL('image/png');
          if (dataUrl.length > 180_000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.88);
          }
          resolve(dataUrl);
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function computeStrictBillQrPolicy(params: QrPolicyInput): StrictBillQrPolicy {
  return evaluateCoreQrPaymentPolicy(params);
}

export async function resolveBillPaymentQrDataUrl(
  setup?: Partial<BillPageSetup>,
  options?: { payeeName?: string; amount?: number; note?: string }
): Promise<{ dataUrl: string; source: 'image' | 'upi' | 'none'; upiUri: string }> {
  if (!setup?.showPaymentQr) {
    return { dataUrl: '', source: 'none', upiUri: '' };
  }
  const mode = setup.paymentQrMode || 'auto';
  const hasImage = Boolean(setup.paymentQrImageDataUrl && setup.paymentQrImageDataUrl.startsWith('data:image/'));
  const hasUpi = Boolean(setup.paymentQrUpiId && setup.paymentQrUpiId.trim().includes('@'));

  if ((mode === 'image' || mode === 'auto') && hasImage) {
    return {
      dataUrl: setup.paymentQrImageDataUrl!,
      source: 'image',
      upiUri: hasUpi
        ? buildUpiPaymentUri({
            upiId: setup.paymentQrUpiId!,
            payeeName: setup.paymentQrPayeeName || options?.payeeName,
            amount: setup.paymentQrIncludeAmount !== false ? options?.amount : undefined,
            note: options?.note,
          })
        : '',
    };
  }

  if ((mode === 'upi' || mode === 'auto') && hasUpi) {
    const uri = buildUpiPaymentUri({
      upiId: setup.paymentQrUpiId!,
      payeeName: setup.paymentQrPayeeName || options?.payeeName,
      amount: setup.paymentQrIncludeAmount !== false ? options?.amount : undefined,
      note: options?.note,
    });
    const dataUrl = await generateUpiQrDataUrl(uri, {
      highContrast: setup.paymentQrHighContrast !== false,
      sizePx: 360,
    });
    return { dataUrl, source: dataUrl ? 'upi' : 'none', upiUri: uri };
  }

  return { dataUrl: '', source: 'none', upiUri: '' };
}

/**
 * Resolves a regular/static Payment QR code for Pathology Reports (NO amount lock — `am=` is
 * strictly omitted so patients scan and enter the payment amount themselves). Completely
 * independent of the locked Bill QR payment policy.
 */
export async function resolveStaticReportQrDataUrl(params: {
  mode?: 'auto' | 'image' | 'upi';
  imageDataUrl?: string;
  upiId?: string;
  payeeName?: string;
  highContrast?: boolean;
}): Promise<{ dataUrl: string; source: 'image' | 'upi' | 'none'; upiUri: string }> {
  const mode = params.mode || 'auto';
  const hasImage = Boolean(params.imageDataUrl && params.imageDataUrl.startsWith('data:image/'));
  const hasUpi = Boolean(params.upiId && params.upiId.trim().includes('@'));

  if ((mode === 'image' || mode === 'auto') && hasImage) {
    return { dataUrl: params.imageDataUrl!, source: 'image', upiUri: '' };
  }

  if ((mode === 'upi' || mode === 'auto') && hasUpi) {
    const uri = buildUpiPaymentUri({
      upiId: params.upiId!,
      payeeName: params.payeeName,
      amount: undefined, // Always static (no amount) on Reports
    });
    const dataUrl = await generateUpiQrDataUrl(uri, {
      highContrast: params.highContrast !== false,
      sizePx: 360,
    });
    return { dataUrl, source: dataUrl ? 'upi' : 'none', upiUri: uri };
  }

  return { dataUrl: '', source: 'none', upiUri: '' };
}

export function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const base64 = parts[1];
    if (typeof atob === 'function') {
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(base64, 'base64'));
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Compresses an uploaded Signature or Stamp image cleanly while preserving
 * blue/violet/black ink colors and turning light paper backgrounds pure white.
 */
export async function compressSignatureImageFile(
  file: File,
  options?: { maxWidth?: number; maxHeight?: number; cleanWhiteBg?: boolean }
): Promise<string> {
  const maxW = clamp(options?.maxWidth || 420, 160, 720);
  const maxH = clamp(options?.maxHeight || 200, 80, 360);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected signature/stamp image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        try {
          const natW = img.naturalWidth || img.width;
          const natH = img.naturalHeight || img.height;
          if (!natW || !natH) {
            reject(new Error('Invalid signature/stamp dimensions.'));
            return;
          }
          const scale = Math.min(1, maxW / natW, maxH / natH);
          const targetW = Math.max(40, Math.round(natW * scale));
          const targetH = Math.max(20, Math.round(natH * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(String(reader.result || ''));
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(img, 0, 0, targetW, targetH);

          if (options?.cleanWhiteBg !== false) {
            try {
              const imgData = ctx.getImageData(0, 0, targetW, targetH);
              const d = imgData.data;
              for (let i = 0; i < d.length; i += 4) {
                const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
                const maxC = Math.max(d[i], d[i + 1], d[i + 2]);
                const minC = Math.min(d[i], d[i + 1], d[i + 2]);
                const sat = maxC - minC;
                // Only whiten bright low-saturation paper pixels (keeps blue/red/purple stamps intact!)
                if (lum > 205 && sat < 28) {
                  d[i] = 255;
                  d[i + 1] = 255;
                  d[i + 2] = 255;
                }
              }
              ctx.putImageData(imgData, 0, 0);
            } catch {
              // ignore tainted canvas
            }
          }

          let dataUrl = canvas.toDataURL('image/png');
          if (dataUrl.length > 160_000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.88);
          }
          resolve(dataUrl);
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
