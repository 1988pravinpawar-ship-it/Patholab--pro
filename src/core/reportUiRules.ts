/**
 * CORE FOUNDATION MODULE — LOCKED REPORT UI & SHIFT-ARROW RULES
 * =============================================================
 * Permanent standing rules for the on-screen test-shifting controls
 * (Blue ↑ and Yellow ↓ buttons) in PrintableReport.
 *
 * PERMANENT RULES (DO NOT weaken, hide on screen, or move inside text columns):
 * 1. Blue ↑ (previous page) and Yellow ↓ (next page) shift buttons MUST always
 *    remain visible on screen whenever a report contains more than 1 test row.
 * 2. They are strictly user controls for shifting tests across pages and MUST
 *    NEVER appear on Print, PDF, or Word (.docx) exports (no-print print:hidden).
 * 3. They MUST be rendered in a dedicated separate lane OUTSIDE the right edge
 *    of the A4/A5 paper sheet so they consume 0px of printable table width and
 *    NEVER shift, wrap, overlap, or clip any character in the report.
 */

export const REPORT_UI_CORE_RULES = Object.freeze({
  SHIFT_ARROWS_ALWAYS_VISIBLE_ON_SCREEN: true,
  SHIFT_ARROWS_SCREEN_ONLY: true,
  SHIFT_ARROWS_OUTSIDE_PAPER_BOUNDARY: true,
  ZERO_TEXT_WIDTH_IMPACT: true,
  BLUE_UP_LABEL: '↑',
  YELLOW_DOWN_LABEL: '↓',
  UP_COLORS: Object.freeze({
    bg: '#E0F2FE',
    text: '#0369A1',
    border: '#7DD3FC',
  }),
  DOWN_COLORS: Object.freeze({
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FCD34D',
  }),
});

export function verifyCoreReportUiRules(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!REPORT_UI_CORE_RULES.SHIFT_ARROWS_ALWAYS_VISIBLE_ON_SCREEN) {
    errors.push('SHIFT_ARROWS_ALWAYS_VISIBLE_ON_SCREEN must stay true');
  }
  if (!REPORT_UI_CORE_RULES.SHIFT_ARROWS_SCREEN_ONLY) {
    errors.push('SHIFT_ARROWS_SCREEN_ONLY must stay true');
  }
  if (!REPORT_UI_CORE_RULES.SHIFT_ARROWS_OUTSIDE_PAPER_BOUNDARY) {
    errors.push('SHIFT_ARROWS_OUTSIDE_PAPER_BOUNDARY must stay true');
  }
  if (!REPORT_UI_CORE_RULES.ZERO_TEXT_WIDTH_IMPACT) {
    errors.push('ZERO_TEXT_WIDTH_IMPACT must stay true');
  }
  return { ok: errors.length === 0, errors };
}
