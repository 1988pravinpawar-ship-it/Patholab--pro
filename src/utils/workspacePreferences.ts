import { WORKSPACE_PREFS_KEY, putShadowKey } from './storageKeys';

export type WorkspaceExperienceMode = 'pro-pilot' | 'classic';
export type ScreenWidthPreset = 'compact' | 'medium' | 'full';
export type ScreenScalePct = 75 | 80 | 85 | 90 | 95 | 100 | 105;

export type WorkspaceScreenKey =
  | 'entry-billing'
  | 'stage-1'
  | 'stage-2'
  | 'stage-3'
  | 'dashboard'
  | 'patient-history'
  | 'accounts'
  | 'inventory'
  | 'outsource-tests'
  | 'test-master'
  | 'profile-builder'
  | 'settings';

export interface ScreenSizePreference {
  width: ScreenWidthPreset;
  scale: ScreenScalePct;
}

export interface WorkspacePreferencesState {
  experienceMode: WorkspaceExperienceMode;
  screens: Partial<Record<WorkspaceScreenKey, ScreenSizePreference>>;
  updatedAt: string;
}

export const ALLOWED_SCREEN_SCALES: readonly ScreenScalePct[] = [75, 80, 85, 90, 95, 100, 105];

const DEFAULT_SCREEN_PREFS: Record<WorkspaceScreenKey, ScreenSizePreference> = {
  'entry-billing': { width: 'full', scale: 100 },
  'stage-1': { width: 'medium', scale: 100 },
  'stage-2': { width: 'medium', scale: 100 },
  'stage-3': { width: 'medium', scale: 100 },
  dashboard: { width: 'medium', scale: 100 },
  'patient-history': { width: 'medium', scale: 100 },
  accounts: { width: 'medium', scale: 100 },
  inventory: { width: 'medium', scale: 100 },
  'outsource-tests': { width: 'medium', scale: 100 },
  'test-master': { width: 'medium', scale: 100 },
  'profile-builder': { width: 'medium', scale: 100 },
  settings: { width: 'compact', scale: 100 },
};

export const DEFAULT_WORKSPACE_PREFS: WorkspacePreferencesState = {
  experienceMode: 'pro-pilot',
  screens: { ...DEFAULT_SCREEN_PREFS },
  updatedAt: new Date(0).toISOString(),
};

export function loadWorkspacePreferences(): WorkspacePreferencesState {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_WORKSPACE_PREFS;
    const raw = localStorage.getItem(WORKSPACE_PREFS_KEY);
    if (!raw) return DEFAULT_WORKSPACE_PREFS;
    const parsed = JSON.parse(raw) as Partial<WorkspacePreferencesState>;
    const experienceMode: WorkspaceExperienceMode =
      parsed.experienceMode === 'classic' ? 'classic' : 'pro-pilot';
    const screens: Partial<Record<WorkspaceScreenKey, ScreenSizePreference>> = {
      ...DEFAULT_SCREEN_PREFS,
    };
    if (parsed.screens && typeof parsed.screens === 'object') {
      (Object.keys(DEFAULT_SCREEN_PREFS) as WorkspaceScreenKey[]).forEach((key) => {
        const entry = parsed.screens?.[key];
        if (entry && typeof entry === 'object') {
          const width: ScreenWidthPreset =
            entry.width === 'compact' || entry.width === 'medium' || entry.width === 'full'
              ? entry.width
              : DEFAULT_SCREEN_PREFS[key].width;
          const scale: ScreenScalePct = ALLOWED_SCREEN_SCALES.includes(entry.scale as ScreenScalePct)
            ? (entry.scale as ScreenScalePct)
            : 100;
          screens[key] = { width, scale };
        }
      });
    }
    return {
      experienceMode,
      screens,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return DEFAULT_WORKSPACE_PREFS;
  }
}

export function saveWorkspacePreferences(prefs: WorkspacePreferencesState): WorkspacePreferencesState {
  const normalized: WorkspacePreferencesState = {
    experienceMode: prefs.experienceMode === 'classic' ? 'classic' : 'pro-pilot',
    screens: { ...DEFAULT_SCREEN_PREFS, ...prefs.screens },
    updatedAt: new Date().toISOString(),
  };
  try {
    if (typeof localStorage !== 'undefined') {
      const serialized = JSON.stringify(normalized);
      localStorage.setItem(WORKSPACE_PREFS_KEY, serialized);
      void putShadowKey(WORKSPACE_PREFS_KEY, serialized);
    }
  } catch {
    // non-fatal preference save
  }
  return normalized;
}

export function resolveWorkspaceScreenKey(
  activeTab:
    | 'dashboard'
    | 'new-report'
    | 'patient-history'
    | 'accounts'
    | 'inventory'
    | 'outsource-tests'
    | 'test-master'
    | 'profile-builder'
    | 'settings',
  workflowStage: 1 | 2 | 3,
  experienceMode: WorkspaceExperienceMode
): WorkspaceScreenKey {
  if (activeTab !== 'new-report') return activeTab;
  if (experienceMode === 'pro-pilot') {
    return workflowStage === 3 ? 'stage-3' : 'entry-billing';
  }
  return workflowStage === 1 ? 'stage-1' : workflowStage === 2 ? 'stage-2' : 'stage-3';
}

export function getEffectiveScreenPreference(
  prefs: WorkspacePreferencesState,
  screenKey: WorkspaceScreenKey
): ScreenSizePreference {
  return prefs.screens[screenKey] || DEFAULT_SCREEN_PREFS[screenKey] || { width: 'full', scale: 100 };
}

export function getScreenWidthContainerClass(
  widthPreset: ScreenWidthPreset,
  screenKey: WorkspaceScreenKey,
  isSplitView: boolean
): string {
  if (isSplitView || widthPreset === 'full') {
    return 'max-w-none px-2 sm:px-3';
  }
  if (widthPreset === 'compact') {
    if (screenKey === 'entry-billing') return 'max-w-[780px] px-2';
    if (screenKey === 'settings' || screenKey === 'stage-1') return 'max-w-[700px] px-2.5';
    return 'max-w-[780px] px-2.5';
  }
  // medium
  if (screenKey === 'entry-billing') return 'max-w-[960px] px-2.5';
  if (screenKey === 'settings') return 'max-w-[880px] px-3';
  return 'max-w-[980px] px-3';
}
