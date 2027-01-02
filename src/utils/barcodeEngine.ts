import { parseDateParts } from './dateFormat';

/**
 * ISO/IEC 15417 CODE 128B — Real Scannable Barcode Engine (100% Offline)
 * =====================================================================
 * Standard module width table for values 0..106 (6 alternating bar/space widths;
 * Stop code 106 has 7 elements). Compatible with ALL real USB/Bluetooth/2D
 * barcode scanners (Honeywell, Zebra, TVS, Symbol, Posiflex, Phone Cameras).
 */
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

export function sanitizeCode128Text(raw: string): string {
  // Code 128B supports printable ASCII 32..126
  const cleaned = String(raw || '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
  return cleaned || '1';
}

export interface Code128Bars {
  bars: Array<{ x: number; w: number }>;
  totalModules: number;
  encodedText: string;
}

export function encodeCode128B(rawText: string, quietZoneModules = 8): Code128Bars {
  const encodedText = sanitizeCode128Text(rawText);
  const values: number[] = [104]; // Start Code B
  let checksum = 104;

  for (let i = 0; i < encodedText.length; i++) {
    const code = encodedText.charCodeAt(i) - 32;
    const safeCode = code >= 0 && code <= 94 ? code : 0;
    values.push(safeCode);
    checksum += safeCode * (i + 1);
  }
  values.push(checksum % 103);
  values.push(106); // Stop pattern

  const bars: Array<{ x: number; w: number }> = [];
  let cursor = Math.max(0, quietZoneModules);
  for (const val of values) {
    const pattern = CODE128_PATTERNS[val] || CODE128_PATTERNS[0];
    for (let i = 0; i < pattern.length; i++) {
      const width = Number(pattern[i]);
      if (i % 2 === 0) {
        bars.push({ x: cursor, w: width });
      }
      cursor += width;
    }
  }
  const totalModules = cursor + Math.max(0, quietZoneModules);
  return { bars, totalModules, encodedText };
}

export type BarcodeOrientation = 'vertical' | 'horizontal';
export type BarcodePlacementPreset =
  | 'right-margin-vertical'
  | 'left-margin-vertical'
  | 'top-right'
  | 'below-doctor'
  | 'bottom-left'
  | 'bottom-right'
  | 'custom';
export type BarcodeShapeStyle = 'classic' | 'compact' | 'tall' | 'framed';
export type BarcodeStickerPreset = '50x25' | '38x25' | '50x30' | '75x50' | 'a4-grid' | 'custom';
export type BarcodeResetMode = 'calendar' | 'financial' | 'custom';

export interface BarcodeSystemConfig {
  enabled: boolean;
  includeLabPrefix: boolean;
  labPrefix: string; // Empty => auto initials from settings.labName
  includeYearMonth: boolean; // YYMM (Year + Month)
  separator: '-' | '' | '/';
  pidPadding: number; // 1..6 digits (default 3 => 004)
  yearResetMode: BarcodeResetMode;
  customResetDate?: string; // YYYY-MM-DD
  sequenceStartNumber: number; // Starts at 1 on reset
  orientation: BarcodeOrientation;
  reportPlacement: BarcodePlacementPreset;
  customPosXMm: number; // 0..205
  customPosYMm: number; // 0..285
  pagesMode: 'every-page' | 'first-page';
  scale: number; // 0.6..2.0
  barHeightMm: number; // 6..24
  barColor: string; // #000000 default
  shapeStyle: BarcodeShapeStyle;
  quietZoneModules: number; // 4..14
  showTextLabel: boolean;
  showCopyNumberOnSticker: boolean;
  stickerPreset: BarcodeStickerPreset;
  stickerWidthMm: number;
  stickerHeightMm: number;
  printerProfile: 'thermal-label' | 'a4-sheet' | 'system-default';
  scannerAutoListenEnabled: boolean;
  scannerSoundEnabled: boolean;
  defaultTubeLabels: string[];
}

export interface BarcodePrintLogEntry {
  id: string;
  code: string;
  copyNumber: number;
  patientId?: string;
  patientName?: string;
  tubeLabel?: string;
  printedAt: string;
  source: 'sticker' | 'batch' | 'manual' | 'report';
}

export const BARCODE_CONFIG_STORAGE_KEY = 'patholab_barcode_system_config_v1';
export const BARCODE_PRINT_LOG_STORAGE_KEY = 'patholab_barcode_print_log_v1';
export const BARCODE_CONFIG_UPDATED_EVENT = 'patholab:barcode-config-updated';

export const STICKER_PRESET_DIMENSIONS: Record<Exclude<BarcodeStickerPreset, 'custom' | 'a4-grid'>, { w: number; h: number; label: string }> = {
  '50x25': { w: 50, h: 25, label: '50 × 25 mm (Standard Vial)' },
  '38x25': { w: 38, h: 25, label: '38 × 25 mm (Compact Tube)' },
  '50x30': { w: 50, h: 30, label: '50 × 30 mm (Wide Thermal)' },
  '75x50': { w: 75, h: 50, label: '75 × 50 mm (Large Sample)' },
};

export const DEFAULT_BARCODE_CONFIG: BarcodeSystemConfig = {
  enabled: true,
  includeLabPrefix: true,
  labPrefix: '',
  includeYearMonth: true,
  separator: '-',
  pidPadding: 3,
  yearResetMode: 'calendar',
  customResetDate: '',
  sequenceStartNumber: 1,
  orientation: 'vertical',
  reportPlacement: 'right-margin-vertical',
  customPosXMm: 199,
  customPosYMm: 44,
  pagesMode: 'every-page',
  scale: 1.0,
  barHeightMm: 9,
  barColor: '#000000',
  shapeStyle: 'classic',
  quietZoneModules: 8,
  showTextLabel: true,
  showCopyNumberOnSticker: true,
  stickerPreset: '50x25',
  stickerWidthMm: 50,
  stickerHeightMm: 25,
  printerProfile: 'thermal-label',
  scannerAutoListenEnabled: true,
  scannerSoundEnabled: true,
  defaultTubeLabels: ['EDTA', 'Plain / Serum', 'Fluoride', 'Citrate', 'Urine', 'Slide'],
};

export function getStoredBarcodeConfig(): BarcodeSystemConfig {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_BARCODE_CONFIG };
    const raw = localStorage.getItem(BARCODE_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BARCODE_CONFIG };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_BARCODE_CONFIG,
      ...parsed,
      defaultTubeLabels: Array.isArray(parsed?.defaultTubeLabels) && parsed.defaultTubeLabels.length > 0
        ? parsed.defaultTubeLabels
        : DEFAULT_BARCODE_CONFIG.defaultTubeLabels,
    };
  } catch {
    return { ...DEFAULT_BARCODE_CONFIG };
  }
}

export function saveStoredBarcodeConfig(config: BarcodeSystemConfig): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(BARCODE_CONFIG_STORAGE_KEY, JSON.stringify(config));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BARCODE_CONFIG_UPDATED_EVENT, { detail: config }));
    }
  } catch (e) {
    console.error('Failed to save barcode config:', e);
  }
}

export function getBarcodePrintLog(): BarcodePrintLogEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(BARCODE_PRINT_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveBarcodePrintLog(entries: BarcodePrintLogEntry[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(BARCODE_PRINT_LOG_STORAGE_KEY, JSON.stringify(entries.slice(0, 2500)));
  } catch (e) {
    console.error('Failed to save barcode print log:', e);
  }
}

export function getTotalPrintsForCode(code: string): number {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return 0;
  return getBarcodePrintLog().filter((e) => e.code.toUpperCase() === clean).length;
}

export function recordBarcodePrints(params: {
  code: string;
  copies: number;
  patientId?: string;
  patientName?: string;
  tubeLabel?: string;
  source?: BarcodePrintLogEntry['source'];
}): BarcodePrintLogEntry[] {
  const clean = String(params.code || '').trim();
  if (!clean) return [];
  const existing = getBarcodePrintLog();
  let currentCount = existing.filter((e) => e.code.toUpperCase() === clean.toUpperCase()).length;
  const now = new Date().toISOString();
  const added: BarcodePrintLogEntry[] = [];
  const count = Math.max(1, Math.min(100, Math.floor(params.copies || 1)));

  for (let i = 0; i < count; i++) {
    currentCount += 1;
    added.push({
      id: `bcl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${i}`,
      code: clean,
      copyNumber: currentCount,
      patientId: params.patientId,
      patientName: params.patientName,
      tubeLabel: params.tubeLabel,
      printedAt: now,
      source: params.source || 'sticker',
    });
  }
  saveBarcodePrintLog([...added, ...existing]);
  return added;
}

export function deleteBarcodePrintEntry(entryId: string): BarcodePrintLogEntry[] {
  const next = getBarcodePrintLog().filter((e) => e.id !== entryId);
  saveBarcodePrintLog(next);
  return next;
}

export function resetBarcodePrintCountForCode(code: string): BarcodePrintLogEntry[] {
  const clean = String(code || '').trim().toUpperCase();
  const next = getBarcodePrintLog().filter((e) => e.code.toUpperCase() !== clean);
  saveBarcodePrintLog(next);
  return next;
}

export function clearAllBarcodePrintLogs(): void {
  saveBarcodePrintLog([]);
}

/**
 * Derives clean 2–4 letter uppercase initials from the lab name.
 * Example: "Pawar Pathology Laboratory" -> "PPL"
 */
export function deriveLabInitials(labName?: string): string {
  const clean = String(labName || '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();
  if (!clean) return 'LAB';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .map((w) => w[0])
    .join('')
    .slice(0, 4)
    .toUpperCase();
}

export function computeYearMonthCode(dateStr?: string, mode: BarcodeResetMode = 'calendar'): string {
  const parts = parseDateParts(dateStr);
  const now = new Date();
  const year = parts ? parts.year : now.getFullYear();
  const month = parts ? parts.month : now.getMonth() + 1;
  // Financial year starts April 1: label still uses YYMM (e.g. 2612) so date stays clear
  // while FY tag resets sequence each April.
  const yy = String(year % 100).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  if (mode === 'financial') {
    const fyStart = month >= 4 ? year % 100 : (year - 1) % 100;
    const fyEnd = (fyStart + 1) % 100;
    return `${String(fyStart).padStart(2, '0')}${String(fyEnd).padStart(2, '0')}${mm}`;
  }
  return `${yy}${mm}`;
}

export interface FormattedBarcodeResult {
  value: string;
  labelPrefix: string;
  prefix: string;
  yearMonth: string;
  pidPart: string;
}

export function formatPatientBarcode(params: {
  patientId?: string;
  dateStr?: string;
  labName?: string;
  customBarcode?: string;
  billNumber?: string;
  source?: 'pid' | 'bill' | 'sample';
  config?: BarcodeSystemConfig;
  copyNumber?: number;
}): FormattedBarcodeResult {
  const cfg = params.config || getStoredBarcodeConfig();
  const rawPid = String(params.patientId || '1').replace(/[^a-zA-Z0-9]/g, '') || '1';
  const pidPart = /^\d+$/.test(rawPid)
    ? rawPid.padStart(Math.max(1, Math.min(6, cfg.pidPadding || 3)), '0')
    : rawPid.toUpperCase();

  // Manual per-patient override ALWAYS wins when user explicitly edited a barcode
  if (params.customBarcode && params.customBarcode.trim()) {
    const val = sanitizeCode128Text(params.customBarcode.trim());
    return {
      value: val,
      labelPrefix: params.copyNumber && cfg.showCopyNumberOnSticker ? `${val} #${params.copyNumber}` : val,
      prefix: '',
      yearMonth: '',
      pidPart,
    };
  }

  if (params.source === 'bill' && params.billNumber) {
    const val = sanitizeCode128Text(`BL-${params.billNumber}`);
    return {
      value: val,
      labelPrefix: `BILL #${params.billNumber}`,
      prefix: 'BL',
      yearMonth: '',
      pidPart,
    };
  }

  const sep = cfg.separator ?? '-';
  const prefix = cfg.includeLabPrefix
    ? sanitizeCode128Text((cfg.labPrefix || deriveLabInitials(params.labName)).toUpperCase()).replace(/[^A-Z0-9]/g, '').slice(0, 6)
    : '';
  const yearMonth = cfg.includeYearMonth ? computeYearMonthCode(params.dateStr, cfg.yearResetMode) : '';
  const sampleTag = params.source === 'sample' ? 'S' : '';
  const segments = [prefix, yearMonth, `${sampleTag}${pidPart}`].filter(Boolean);
  const value = sanitizeCode128Text(segments.join(sep));
  const labelPrefix =
    params.copyNumber && cfg.showCopyNumberOnSticker ? `${value}  #${params.copyNumber}` : value;

  return {
    value,
    labelPrefix,
    prefix,
    yearMonth,
    pidPart,
  };
}

export interface ParsedScannedBarcode {
  raw: string;
  normalized: string;
  pidCandidate?: string;
  yearMonth?: string;
  prefix?: string;
  copyNumber?: number;
}

/**
 * Parses any scanned barcode string (new Prefix-YYMM-PID, legacy PID-only, SMP-PID, or custom)
 * so universal USB/Bluetooth scanners always find the right patient report.
 */
export function parseScannedBarcode(rawInput: string): ParsedScannedBarcode {
  const raw = String(rawInput || '').trim();
  const normalized = raw.toUpperCase().replace(/\s+/g, ' ');
  let copyNumber: number | undefined;
  let core = normalized;
  const copyMatch = core.match(/\s+#(\d+)$/);
  if (copyMatch) {
    copyNumber = parseInt(copyMatch[1], 10);
    core = core.slice(0, copyMatch.index).trim();
  }

  // Exact numeric PID (e.g. "4" or "004")
  if (/^\d+$/.test(core)) {
    return { raw, normalized: core, pidCandidate: String(parseInt(core, 10)), copyNumber };
  }

  // SMP-4 or BILL #...
  const smpMatch = core.match(/^SMP[-/\s#]*(\d+)$/);
  if (smpMatch) {
    return { raw, normalized: core, pidCandidate: String(parseInt(smpMatch[1], 10)), copyNumber };
  }

  // Prefix-YYMM-PID or YYMM-PID or Prefix-FYMM-PID
  const tokens = core.split(/[-/]/).filter(Boolean);
  if (tokens.length >= 2) {
    const last = tokens[tokens.length - 1].replace(/^S(?=\d+$)/, '');
    const pidCandidate = /^\d+$/.test(last) ? String(parseInt(last, 10)) : undefined;
    const mid = tokens.length >= 3 ? tokens[tokens.length - 2] : tokens[0];
    const yearMonth = /^\d{4,6}$/.test(mid) ? mid : undefined;
    const prefix = tokens.length >= 3 ? tokens[0] : /^[A-Z]+$/.test(tokens[0]) ? tokens[0] : undefined;
    return { raw, normalized: core, pidCandidate, yearMonth, prefix, copyNumber };
  }

  // Compact numeric without separator: e.g. PPL2612004 or 2612004
  const compactMatch = core.match(/^([A-Z]*)(\d{4})(\d{1,6})$/);
  if (compactMatch) {
    return {
      raw,
      normalized: core,
      prefix: compactMatch[1] || undefined,
      yearMonth: compactMatch[2],
      pidCandidate: String(parseInt(compactMatch[3], 10)),
      copyNumber,
    };
  }

  return { raw, normalized: core, copyNumber };
}

/**
 * Resolves exact A4/A5 coordinates (mm) for any placement preset or manual X/Y setting.
 */
export function resolveBarcodeCoordsMm(params: {
  pageWidthMm: number;
  pageHeightMm: number;
  config: BarcodeSystemConfig;
  headerHeightMm?: number;
}): { xMm: number; yMm: number; orientation: BarcodeOrientation; widthMm: number; heightMm: number } {
  const { pageWidthMm, pageHeightMm, config, headerHeightMm } = params;
  const scale = Math.max(0.6, Math.min(2.0, config.scale || 1));
  const barThicknessMm = Math.max(6, Math.min(24, (config.barHeightMm || 9) * scale));
  const barLengthMm = Math.max(24, Math.min(68, 36 * scale));
  const isVertical = config.orientation === 'vertical';
  const widthMm = isVertical ? barThicknessMm + (config.showTextLabel ? 4.5 : 1) : barLengthMm;
  const heightMm = isVertical ? barLengthMm : barThicknessMm + (config.showTextLabel ? 4.5 : 1);
  // Keep vertical margin barcode cleanly below any pre-printed / digital letterhead header band
  const safeVerticalTopMm = Math.min(
    pageHeightMm - barLengthMm - 10,
    Math.max(44, Math.round(Number(headerHeightMm || 0) + 18))
  );

  switch (config.reportPlacement) {
    case 'left-margin-vertical':
      return {
        xMm: 2.5,
        yMm: safeVerticalTopMm,
        orientation: 'vertical',
        widthMm: barThicknessMm + (config.showTextLabel ? 4.5 : 1),
        heightMm: barLengthMm,
      };
    case 'top-right':
      return {
        xMm: Math.max(4, pageWidthMm - Math.max(widthMm, barLengthMm) - 10),
        yMm: 6,
        orientation: config.orientation,
        widthMm,
        heightMm,
      };
    case 'below-doctor':
      return {
        xMm: 12,
        yMm: Math.max(50, Math.round(Number(headerHeightMm || 0) + 28)),
        orientation: config.orientation,
        widthMm,
        heightMm,
      };
    case 'bottom-left':
      return {
        xMm: 12,
        yMm: Math.max(10, pageHeightMm - heightMm - 10),
        orientation: config.orientation,
        widthMm,
        heightMm,
      };
    case 'bottom-right':
      return {
        xMm: Math.max(4, pageWidthMm - widthMm - 12),
        yMm: Math.max(10, pageHeightMm - heightMm - 10),
        orientation: config.orientation,
        widthMm,
        heightMm,
      };
    case 'custom':
      return {
        xMm: Math.max(1, Math.min(pageWidthMm - 6, Number(config.customPosXMm) || 195)),
        yMm: Math.max(1, Math.min(pageHeightMm - 6, Number(config.customPosYMm) || safeVerticalTopMm)),
        orientation: config.orientation,
        widthMm,
        heightMm,
      };
    case 'right-margin-vertical':
    default:
      return {
        xMm: Math.max(4, pageWidthMm - (barThicknessMm + (config.showTextLabel ? 4.5 : 1)) - 2),
        yMm: safeVerticalTopMm,
        orientation: 'vertical',
        widthMm: barThicknessMm + (config.showTextLabel ? 4.5 : 1),
        heightMm: barLengthMm,
      };
  }
}

/**
 * Draws a REAL scannable ISO Code 128B barcode onto a 2D Canvas (supports horizontal & 90°-vertical!).
 */
export function drawRealCode128Canvas(
  ctx: CanvasRenderingContext2D,
  options: {
    value: string;
    label?: string;
    x: number;
    y: number;
    barLengthPx: number;
    barHeightPx: number;
    orientation?: BarcodeOrientation;
    color?: string;
    quietZoneModules?: number;
    shapeStyle?: BarcodeShapeStyle;
    fontPx?: number;
  }
): void {
  const {
    value,
    label,
    x,
    y,
    barLengthPx,
    barHeightPx,
    orientation = 'horizontal',
    color = '#000000',
    quietZoneModules = 8,
    shapeStyle = 'classic',
    fontPx = 14,
  } = options;

  const { bars, totalModules } = encodeCode128B(value, quietZoneModules);
  const scale = barLengthPx / Math.max(24, totalModules);
  const effectiveBarH =
    shapeStyle === 'tall'
      ? Math.round(barHeightPx * 1.2)
      : shapeStyle === 'compact'
      ? Math.max(18, Math.round(barHeightPx * 0.78))
      : barHeightPx;
  const labelReserve = label ? Math.round(fontPx + 6) : 0;

  ctx.save();
  if (orientation === 'vertical') {
    // Rotate 90° clockwise around top-right of slot so barcode runs cleanly top-to-bottom
    ctx.translate(x + effectiveBarH + labelReserve, y);
    ctx.rotate(Math.PI / 2);
  } else {
    ctx.translate(x, y);
  }

  // Crisp white quiet-zone background so barcode scans even over subtle lines
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, barLengthPx, effectiveBarH + labelReserve);

  if (shapeStyle === 'framed') {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, 0, barLengthPx, effectiveBarH + labelReserve);
  }

  const barTop = shapeStyle === 'framed' ? 3 : 0;
  const drawH = shapeStyle === 'framed' ? Math.max(10, effectiveBarH - 6) : effectiveBarH;

  ctx.fillStyle = color;
  for (const bar of bars) {
    const bx = bar.x * scale;
    const bw = Math.max(1, bar.w * scale);
    ctx.fillRect(bx, barTop, bw, drawH);
  }

  if (label) {
    ctx.fillStyle = color;
    ctx.font = `700 ${fontPx}px Arial, Helvetica, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(label, barLengthPx / 2, effectiveBarH + 2);
  }
  ctx.restore();
}

export function playScannerBeep(ok = true): void {
  try {
    const AudioCtx = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = ok ? 1050 : 280;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.09 : 0.22));
    setTimeout(() => void ctx.close(), 320);
  } catch {
    // ignore audio block errors
  }
}

export function renderCode128PngDataUrl(options: {
  value: string;
  label?: string;
  orientation?: BarcodeOrientation;
  color?: string;
  barLengthPx?: number;
  barHeightPx?: number;
  shapeStyle?: BarcodeShapeStyle;
  quietZoneModules?: number;
}): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const barLengthPx = options.barLengthPx || 260;
    const barHeightPx = options.barHeightPx || 44;
    const effectiveH =
      options.shapeStyle === 'tall'
        ? Math.round(barHeightPx * 1.2)
        : options.shapeStyle === 'compact'
        ? Math.max(18, Math.round(barHeightPx * 0.78))
        : barHeightPx;
    const labelReserve = options.label ? 20 : 0;
    const isVert = options.orientation === 'vertical';

    const canvas = document.createElement('canvas');
    canvas.width = isVert ? effectiveH + labelReserve : barLengthPx;
    canvas.height = isVert ? barLengthPx : effectiveH + labelReserve;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    drawRealCode128Canvas(ctx, {
      value: options.value,
      label: options.label,
      x: 0,
      y: 0,
      barLengthPx,
      barHeightPx,
      orientation: options.orientation || 'horizontal',
      color: options.color || '#000000',
      quietZoneModules: options.quietZoneModules ?? 8,
      shapeStyle: options.shapeStyle || 'classic',
      fontPx: 14,
    });
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}
