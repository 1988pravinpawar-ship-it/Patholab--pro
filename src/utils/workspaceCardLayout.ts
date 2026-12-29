import type React from 'react';

export type WorkspaceCardId =
  | 'patientDetails'
  | 'profiles'
  | 'singleTests'
  | 'selectedTests'
  | 'billingPayment';

export interface WorkspaceCardConfig {
  column: 'left' | 'right';
  order: number;
  /** Width percentage inside its column (50–100%). Default 100%. */
  widthPct: number;
  /** Optional minimum height in pixels (0 = natural auto height). */
  minHeightPx: number;
  /** Optional max height in pixels (0 = natural auto height / default cap). */
  maxHeightPx: number;
}

export type WorkspaceCardsLayoutMap = Record<WorkspaceCardId, WorkspaceCardConfig>;

export const WORKSPACE_CARDS_LAYOUT_KEY = 'patholab_workspace_cards_layout_v1';

export const DEFAULT_WORKSPACE_CARDS_LAYOUT: WorkspaceCardsLayoutMap = {
  patientDetails: { column: 'left', order: 0, widthPct: 100, minHeightPx: 0, maxHeightPx: 0 },
  profiles: { column: 'right', order: 0, widthPct: 100, minHeightPx: 0, maxHeightPx: 0 },
  singleTests: { column: 'right', order: 1, widthPct: 100, minHeightPx: 0, maxHeightPx: 0 },
  selectedTests: { column: 'right', order: 2, widthPct: 100, minHeightPx: 0, maxHeightPx: 0 },
  billingPayment: { column: 'right', order: 3, widthPct: 100, minHeightPx: 0, maxHeightPx: 0 },
};

const ALL_IDS: WorkspaceCardId[] = [
  'patientDetails',
  'profiles',
  'singleTests',
  'selectedTests',
  'billingPayment',
];

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function cloneWorkspaceCardsLayout(
  src: WorkspaceCardsLayoutMap
): WorkspaceCardsLayoutMap {
  const out = {} as WorkspaceCardsLayoutMap;
  for (const id of ALL_IDS) {
    out[id] = { ...src[id] };
  }
  return out;
}

export function loadWorkspaceCardsLayout(): WorkspaceCardsLayoutMap {
  const fallback = cloneWorkspaceCardsLayout(DEFAULT_WORKSPACE_CARDS_LAYOUT);
  try {
    const raw = window.localStorage.getItem(WORKSPACE_CARDS_LAYOUT_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Record<WorkspaceCardId, Partial<WorkspaceCardConfig>>>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    for (const id of ALL_IDS) {
      const entry = parsed[id];
      if (!entry || typeof entry !== 'object') continue;
      fallback[id] = {
        column: entry.column === 'left' || entry.column === 'right' ? entry.column : fallback[id].column,
        order: clampNum(entry.order, 0, 20, fallback[id].order),
        widthPct: clampNum(entry.widthPct, 50, 100, fallback[id].widthPct),
        minHeightPx: clampNum(entry.minHeightPx, 0, 900, fallback[id].minHeightPx),
        maxHeightPx: clampNum(entry.maxHeightPx, 0, 1100, fallback[id].maxHeightPx),
      };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function saveWorkspaceCardsLayout(layout: WorkspaceCardsLayoutMap): void {
  try {
    window.localStorage.setItem(WORKSPACE_CARDS_LAYOUT_KEY, JSON.stringify(layout));
  } catch (e) {
    console.warn('Could not save workspace cards layout:', e);
  }
}

export function resetWorkspaceCardsLayout(): WorkspaceCardsLayoutMap {
  try {
    window.localStorage.removeItem(WORKSPACE_CARDS_LAYOUT_KEY);
  } catch {
    // Ignore storage error
  }
  return cloneWorkspaceCardsLayout(DEFAULT_WORKSPACE_CARDS_LAYOUT);
}

export function areWorkspaceLayoutsEqual(
  a: WorkspaceCardsLayoutMap,
  b: WorkspaceCardsLayoutMap
): boolean {
  for (const id of ALL_IDS) {
    const x = a[id];
    const y = b[id];
    if (
      x.column !== y.column ||
      x.order !== y.order ||
      x.widthPct !== y.widthPct ||
      x.minHeightPx !== y.minHeightPx ||
      x.maxHeightPx !== y.maxHeightPx
    ) {
      return false;
    }
  }
  return true;
}

export function getCardStyleFromLayout(
  cfg?: WorkspaceCardConfig
): React.CSSProperties | undefined {
  if (!cfg) return undefined;
  const style: React.CSSProperties = {};
  if (cfg.widthPct < 100) {
    style.width = `${cfg.widthPct}%`;
  }
  if (cfg.minHeightPx > 0) {
    style.minHeight = `${cfg.minHeightPx}px`;
  }
  if (cfg.maxHeightPx > 0) {
    style.maxHeight = `${cfg.maxHeightPx}px`;
    style.overflowY = 'auto';
  }
  return Object.keys(style).length > 0 ? style : undefined;
}
