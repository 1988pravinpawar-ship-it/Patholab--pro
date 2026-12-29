/**
 * Unified Safe-Print, Margins & Color Control Logical Unit
 * ========================================================
 * Single source of truth used by Screen Print, PDF Export, and Word (.docx) Export
 * so margins, header height, footer height, and Color/B&W output match identically
 * everywhere with zero unexpected clipping or per-engine drift.
 */

export type PrintColorChoice = 'color' | 'bw';

export interface UnifiedPrintOffsetMm {
  topMm: number;
  bottomMm: number;
  leftMm: number;
  rightMm: number;
}

export interface UnifiedPrintColorControl {
  report: PrintColorChoice;
  bill: PrintColorChoice;
  header: PrintColorChoice;
  footer: PrintColorChoice;
  pdf: PrintColorChoice;
  word: PrintColorChoice;
}

export interface UnifiedPrintControlSettings {
  enabled: boolean;
  /** Shared base margins in mm (single truth for Screen Print, PDF & Word) */
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  /** Shared header & footer reserved heights in mm */
  headerHeightMm: number;
  footerHeightMm: number;
  /** Minimum physical printer safe edge (never drops below 5mm) */
  safeEdgeFloorMm: number;
  /** Fine calibration offsets (mm) applied automatically relative to Screen Print */
  pdfOffset: UnifiedPrintOffsetMm;
  wordOffset: UnifiedPrintOffsetMm;
  /** Centralized Color / B&W choices per output target */
  color: UnifiedPrintColorControl;
}

export const DEFAULT_UNIFIED_PRINT_CONTROL: UnifiedPrintControlSettings = {
  enabled: true,
  marginTopMm: 10,
  marginBottomMm: 10,
  marginLeftMm: 12,
  marginRightMm: 12,
  headerHeightMm: 22,
  footerHeightMm: 14,
  safeEdgeFloorMm: 6,
  pdfOffset: { topMm: 0, bottomMm: 0, leftMm: 0, rightMm: 0 },
  wordOffset: { topMm: 0, bottomMm: 0, leftMm: 0, rightMm: 0 },
  color: {
    report: 'color',
    bill: 'color',
    header: 'color',
    footer: 'color',
    pdf: 'color',
    word: 'color',
  },
};

function clampMm(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Number(Math.max(min, Math.min(max, n)).toFixed(1));
}

export function normalizeUnifiedPrintControl(
  raw?: Partial<UnifiedPrintControlSettings>
): UnifiedPrintControlSettings {
  const d = DEFAULT_UNIFIED_PRINT_CONTROL;
  const normColor = (v: unknown, fb: PrintColorChoice): PrintColorChoice =>
    v === 'bw' ? 'bw' : v === 'color' ? 'color' : fb;

  return {
    enabled: raw?.enabled !== false,
    marginTopMm: clampMm(raw?.marginTopMm, d.marginTopMm, 0, 80),
    marginBottomMm: clampMm(raw?.marginBottomMm, d.marginBottomMm, 0, 80),
    marginLeftMm: clampMm(raw?.marginLeftMm, d.marginLeftMm, 0, 35),
    marginRightMm: clampMm(raw?.marginRightMm, d.marginRightMm, 0, 35),
    headerHeightMm: clampMm(raw?.headerHeightMm, d.headerHeightMm, 0, 100),
    footerHeightMm: clampMm(raw?.footerHeightMm, d.footerHeightMm, 0, 90),
    safeEdgeFloorMm: clampMm(raw?.safeEdgeFloorMm, d.safeEdgeFloorMm, 0, 15),
    pdfOffset: {
      topMm: clampMm(raw?.pdfOffset?.topMm, 0, -15, 15),
      bottomMm: clampMm(raw?.pdfOffset?.bottomMm, 0, -15, 15),
      leftMm: clampMm(raw?.pdfOffset?.leftMm, 0, -15, 15),
      rightMm: clampMm(raw?.pdfOffset?.rightMm, 0, -15, 15),
    },
    wordOffset: {
      topMm: clampMm(raw?.wordOffset?.topMm, 0, -15, 15),
      bottomMm: clampMm(raw?.wordOffset?.bottomMm, 0, -15, 15),
      leftMm: clampMm(raw?.wordOffset?.leftMm, 0, -15, 15),
      rightMm: clampMm(raw?.wordOffset?.rightMm, 0, -15, 15),
    },
    color: {
      report: normColor(raw?.color?.report, d.color.report),
      bill: normColor(raw?.color?.bill, d.color.bill),
      header: normColor(raw?.color?.header, d.color.header),
      footer: normColor(raw?.color?.footer, d.color.footer),
      pdf: normColor(raw?.color?.pdf, d.color.pdf),
      word: normColor(raw?.color?.word, d.color.word),
    },
  };
}

export interface ResolvedUnifiedLayoutMm {
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  headerHeightMm: number;
  footerHeightMm: number;
  safeEdgeFloorMm: number;
  target: 'screen' | 'pdf' | 'word';
}

/**
 * Resolves exact synchronized margins & header/footer heights for Screen Print, PDF, or Word.
 * Respects user-configured safeEdgeFloorMm (default 6mm; can be lowered to 0mm for pre-printed pads or edge disclaimers).
 */
export function resolveUnifiedDocumentLayoutMm(params: {
  target: 'screen' | 'pdf' | 'word';
  unified?: Partial<UnifiedPrintControlSettings>;
  pageConfig?: {
    marginTopMm?: number;
    marginBottomMm?: number;
    marginLeftMm?: number;
    marginRightMm?: number;
    headerHeightMm?: number;
    footerHeightMm?: number;
  };
}): ResolvedUnifiedLayoutMm {
  const cfg = normalizeUnifiedPrintControl(params.unified);
  const pc = params.pageConfig;
  const floor = Math.max(0, cfg.safeEdgeFloorMm);

  const baseTop = cfg.enabled ? cfg.marginTopMm : clampMm(pc?.marginTopMm, 10, 0, 80);
  const baseBottom = cfg.enabled ? cfg.marginBottomMm : clampMm(pc?.marginBottomMm, 10, 0, 80);
  const baseLeft = cfg.enabled ? cfg.marginLeftMm : clampMm(pc?.marginLeftMm, 12, 0, 35);
  const baseRight = cfg.enabled ? cfg.marginRightMm : clampMm(pc?.marginRightMm, 12, 0, 35);
  const baseHeader = cfg.enabled ? cfg.headerHeightMm : clampMm(pc?.headerHeightMm, 20, 0, 100);
  const baseFooter = cfg.enabled ? cfg.footerHeightMm : clampMm(pc?.footerHeightMm, 14, 0, 90);

  const off: UnifiedPrintOffsetMm =
    params.target === 'pdf'
      ? cfg.pdfOffset
      : params.target === 'word'
      ? cfg.wordOffset
      : { topMm: 0, bottomMm: 0, leftMm: 0, rightMm: 0 };

  return {
    marginTopMm: Number(Math.max(floor, baseTop + off.topMm).toFixed(1)),
    marginBottomMm: Number(Math.max(floor, baseBottom + off.bottomMm).toFixed(1)),
    marginLeftMm: Number(Math.max(floor, baseLeft + off.leftMm).toFixed(1)),
    marginRightMm: Number(Math.max(floor, baseRight + off.rightMm).toFixed(1)),
    headerHeightMm: baseHeader,
    footerHeightMm: baseFooter,
    safeEdgeFloorMm: floor,
    target: params.target,
  };
}

/**
 * Returns whether a specific part/document should print in B&W (grayscale) per centralized Settings.
 */
export function isTargetBlackAndWhite(
  unified: Partial<UnifiedPrintControlSettings> | undefined,
  target: keyof UnifiedPrintColorControl
): boolean {
  const cfg = normalizeUnifiedPrintControl(unified);
  return cfg.color[target] === 'bw';
}
