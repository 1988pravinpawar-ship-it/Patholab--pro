/**
 * Offline Digital Letterhead Storage (IndexedDB-backed)
 * ======================================================
 * Keeps heavy logo, header, footer, machine/badge photos & background images safely
 * inside IndexedDB so localStorage stays tiny & ultra-fast forever.
 * Separate independent configs for Report Letterhead and Bill Letterhead.
 */

import { IDB_STORE, openShadowDb, resolveTenantStorageKey } from './storageKeys';

export type LetterheadMode = 'default' | 'manual' | 'images' | 'preprinted';
export type LetterheadScope = 'report' | 'bill';

export interface LetterheadTextLine {
  id: string;
  text: string;
  fontFamily: string;
  fontSizePt: number;
  bold: boolean;
  italic?: boolean;
  color: string;
  align: 'left' | 'center' | 'right';
}

export interface LetterheadFooterPhoto {
  id: string;
  label: string;
  dataUrl: string;
}

export interface LetterheadWatermarkConfig {
  enabled: boolean;
  type: 'text' | 'logo';
  text: string;
  sizePct: number; // 20..120
  opacityPct: number; // 5..30
  angleDeg: number; // -45..0
}

export interface DigitalLetterheadConfig {
  mode: LetterheadMode;
  colorMode: 'inherit' | 'color' | 'bw';
  /** Lab Logo (uniform max height mm; proportional width so never stretched) */
  logoDataUrl: string;
  logoPosition: 'left' | 'center' | 'right';
  logoHeightMm: number;
  /** Manual per-line Header & Footer Designer */
  headerLines: LetterheadTextLine[];
  footerLines: LetterheadTextLine[];
  /** Uploaded Image-based Header / Footer / Full A4-A5 Background */
  headerImageDataUrl: string;
  headerImageHeightMm: number;
  footerImageDataUrl: string;
  footerImageHeightMm: number;
  backgroundImageDataUrl: string;
  backgroundOpacityPct: number;
  /** Multiple Footer machine / ISO / NABL badge photos (all rendered at uniform height) */
  footerPhotos: LetterheadFooterPhoto[];
  footerPhotoHeightMm: number;
  /** Watermark */
  watermark: LetterheadWatermarkConfig;
  updatedAt?: string;
}

const IDB_LETTERHEAD_KEY_PREFIX = '__patholab_digital_letterhead_v1_';

export const LETTERHEAD_FONT_OPTIONS = [
  'Arial, sans-serif',
  'Calibri, Arial, sans-serif',
  'Georgia, serif',
  'Times New Roman, serif',
  'Verdana, sans-serif',
  'Trebuchet MS, sans-serif',
  'Noto Sans Devanagari, Arial, sans-serif',
] as const;

export function createDefaultDigitalLetterhead(scope: LetterheadScope): DigitalLetterheadConfig {
  return {
    mode: 'default',
    colorMode: 'inherit',
    logoDataUrl: '',
    logoPosition: 'left',
    logoHeightMm: scope === 'bill' ? 12 : 16,
    headerLines: [
      {
        id: 'h-1',
        text: '',
        fontFamily: 'Arial, sans-serif',
        fontSizePt: scope === 'bill' ? 13 : 16,
        bold: true,
        color: '#0F172A',
        align: 'left',
      },
      {
        id: 'h-2',
        text: '',
        fontFamily: 'Arial, sans-serif',
        fontSizePt: scope === 'bill' ? 8 : 9,
        bold: false,
        color: '#334155',
        align: 'left',
      },
      {
        id: 'h-3',
        text: '',
        fontFamily: 'Arial, sans-serif',
        fontSizePt: scope === 'bill' ? 7.5 : 8.5,
        bold: false,
        color: '#475569',
        align: 'left',
      },
    ],
    footerLines: [
      {
        id: 'f-1',
        text: '',
        fontFamily: 'Arial, sans-serif',
        fontSizePt: 7.5,
        bold: false,
        color: '#475569',
        align: 'center',
      },
    ],
    headerImageDataUrl: '',
    headerImageHeightMm: scope === 'bill' ? 18 : 26,
    footerImageDataUrl: '',
    footerImageHeightMm: scope === 'bill' ? 12 : 16,
    backgroundImageDataUrl: '',
    backgroundOpacityPct: 100,
    footerPhotos: [],
    footerPhotoHeightMm: scope === 'bill' ? 9 : 12,
    watermark: {
      enabled: false,
      type: 'text',
      text: '',
      sizePct: 65,
      opacityPct: 10,
      angleDeg: -35,
    },
  };
}

function resolveKey(scope: LetterheadScope): string {
  return resolveTenantStorageKey(`${IDB_LETTERHEAD_KEY_PREFIX}${scope}`);
}

const memoryCache: Partial<Record<LetterheadScope, DigitalLetterheadConfig>> = {};
const listeners = new Set<(scope: LetterheadScope, cfg: DigitalLetterheadConfig) => void>();

export function subscribeLetterheadChanges(
  fn: (scope: LetterheadScope, cfg: DigitalLetterheadConfig) => void
): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export async function loadDigitalLetterhead(
  scope: LetterheadScope
): Promise<DigitalLetterheadConfig> {
  if (memoryCache[scope]) {
    return memoryCache[scope]!;
  }
  const fallback = createDefaultDigitalLetterhead(scope);
  try {
    const db = await openShadowDb();
    if (!db) return fallback;
    const raw = await new Promise<unknown>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(resolveKey(scope));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (typeof raw === 'string' && raw.trim()) {
      const parsed = JSON.parse(raw) as Partial<DigitalLetterheadConfig>;
      const merged: DigitalLetterheadConfig = {
        ...fallback,
        ...parsed,
        watermark: { ...fallback.watermark, ...(parsed.watermark || {}) },
        headerLines: Array.isArray(parsed.headerLines) && parsed.headerLines.length > 0
          ? parsed.headerLines
          : fallback.headerLines,
        footerLines: Array.isArray(parsed.footerLines) && parsed.footerLines.length > 0
          ? parsed.footerLines
          : fallback.footerLines,
        footerPhotos: Array.isArray(parsed.footerPhotos) ? parsed.footerPhotos : [],
      };
      memoryCache[scope] = merged;
      return merged;
    }
  } catch {
    // non-fatal
  }
  memoryCache[scope] = fallback;
  return fallback;
}

export async function saveDigitalLetterhead(
  scope: LetterheadScope,
  config: DigitalLetterheadConfig
): Promise<void> {
  const stamped: DigitalLetterheadConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
  };
  memoryCache[scope] = stamped;
  try {
    const db = await openShadowDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(JSON.stringify(stamped), resolveKey(scope));
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  } catch {
    // non-fatal
  }
  listeners.forEach((fn) => {
    try {
      fn(scope, stamped);
    } catch {
      // ignore
    }
  });
}

export async function copyReportLetterheadToBill(): Promise<DigitalLetterheadConfig> {
  const rep = await loadDigitalLetterhead('report');
  const nextBill: DigitalLetterheadConfig = {
    ...rep,
    logoHeightMm: Math.min(rep.logoHeightMm, 14),
    headerImageHeightMm: Math.min(rep.headerImageHeightMm, 22),
    footerImageHeightMm: Math.min(rep.footerImageHeightMm, 14),
    footerPhotoHeightMm: Math.min(rep.footerPhotoHeightMm, 10),
    // Keep watermark & extra footer photos optional on bills so A5/thermal bills stay clean
    watermark: { ...rep.watermark, enabled: false },
    updatedAt: new Date().toISOString(),
  };
  await saveDigitalLetterhead('bill', nextBill);
  return nextBill;
}

/**
 * Compresses an uploaded PNG/JPG/WebP letterhead/logo/machine photo cleanly while
 * keeping transparent logos crisp and preventing bloated IndexedDB entries.
 */
export async function compressLetterheadImageFile(
  file: File,
  options?: { maxWidth?: number; maxHeight?: number; keepPng?: boolean }
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('INVALID_IMAGE_TYPE');
  }
  const maxW = options?.maxWidth || 1600;
  const maxH = options?.maxHeight || 1600;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('READ_FAILED'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('DECODE_FAILED'));
      img.onload = () => {
        try {
          const natW = img.naturalWidth || img.width;
          const natH = img.naturalHeight || img.height;
          if (!natW || !natH) {
            reject(new Error('INVALID_DIMS'));
            return;
          }
          const scale = Math.min(1, maxW / natW, maxH / natH);
          const w = Math.max(40, Math.round(natW * scale));
          const h = Math.max(40, Math.round(natH * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(String(reader.result || ''));
            return;
          }
          if (!options?.keepPng) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, w, h);
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          let out = options?.keepPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.92);
          if (options?.keepPng && out.length > 900_000) {
            out = canvas.toDataURL('image/jpeg', 0.9);
          }
          resolve(out);
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
