import { TestParameter } from '../types/pathology';

export type ShortcutCategoryId =
  | 'all'
  | 'hematology'
  | 'profiles'
  | 'serology'
  | 'urine'
  | 'diabetes'
  | 'lft'
  | 'kft'
  | 'cultures'
  | 'rapid';

export interface ShortcutCategoryMeta {
  id: ShortcutCategoryId;
  labelEn: string;
  labelMr: string;
  editable: boolean;
}

export const SHORTCUT_CATEGORIES: ShortcutCategoryMeta[] = [
  { id: 'all', labelEn: 'All', labelMr: 'सर्व', editable: false },
  { id: 'hematology', labelEn: 'Hematology', labelMr: 'हिमॅटॉलॉजी', editable: true },
  { id: 'profiles', labelEn: 'Profiles', labelMr: 'प्रोफाइल्स', editable: false },
  { id: 'serology', labelEn: 'Serology', labelMr: 'सेरोलॉजी', editable: true },
  { id: 'urine', labelEn: 'Urine', labelMr: 'युरीन टेस्ट', editable: true },
  { id: 'diabetes', labelEn: 'Diabetes', labelMr: 'डायबिटीस', editable: true },
  { id: 'lft', labelEn: 'LFT', labelMr: 'LFT', editable: true },
  { id: 'kft', labelEn: 'KFT', labelMr: 'KFT', editable: true },
  { id: 'cultures', labelEn: 'Cultures', labelMr: 'कल्चर्स', editable: true },
  { id: 'rapid', labelEn: 'Rapid Test', labelMr: 'रॅपिड टेस्ट', editable: true },
];

const CUSTOM_MAP_KEY = 'patholab_custom_shortcut_categories_v1';

export type CustomShortcutMap = Partial<Record<ShortcutCategoryId, string[]>>;

export function getCustomShortcutMap(): CustomShortcutMap {
  try {
    const raw = localStorage.getItem(CUSTOM_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveCustomShortcutMap(map: CustomShortcutMap): void {
  try {
    localStorage.setItem(CUSTOM_MAP_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function testMatchesDefaultShortcut(test: TestParameter, cat: ShortcutCategoryId): boolean {
  const id = (test.id || '').toLowerCase();
  const category = (test.category || '').toLowerCase();
  const name = (test.name || '').toLowerCase();
  const marathi = (test.marathiName || '').toLowerCase();
  const blob = `${id} ${category} ${name} ${marathi}`;

  switch (cat) {
    case 'all':
      return true;
    case 'profiles':
      return false;
    case 'hematology':
      return (
        id.startsWith('cbc-') ||
        id.startsWith('coag-') ||
        id === 'blood-group' ||
        category.includes('complete blood') ||
        category.includes('hematology') ||
        category.includes('haematology') ||
        category.includes('coagulation') ||
        category.includes('cbc') ||
        name.includes('esr') ||
        name.includes('blood group')
      );
    case 'serology':
      return (
        id.startsWith('sero-') ||
        category.includes('serology') ||
        category.includes('immunology') ||
        blob.includes('widal') ||
        blob.includes('ra factor') ||
        blob.includes('aso') ||
        blob.includes('crp') ||
        blob.includes('vdrl')
      );
    case 'urine':
      return id.startsWith('urine-') || category.includes('urine') || name.includes('urine');
    case 'diabetes':
      return (
        id.startsWith('diab-') ||
        category.includes('diabet') ||
        category.includes('sugar') ||
        category.includes('glucose') ||
        blob.includes('hba1c') ||
        blob.includes('glucose') ||
        blob.includes('fbs') ||
        blob.includes('ppbs') ||
        blob.includes('rbs')
      );
    case 'lft':
      return id.startsWith('lft-') || category.includes('liver') || category.includes('lft');
    case 'kft':
      return (
        id.startsWith('kft-') ||
        id.startsWith('rft-') ||
        category.includes('kidney') ||
        category.includes('renal') ||
        category.includes('kft') ||
        category.includes('rft')
      );
    case 'cultures':
      return (
        id.startsWith('cult-') ||
        category.includes('culture') ||
        category.includes('microbiology') ||
        blob.includes('culture') ||
        blob.includes('c/s') ||
        blob.includes('afb') ||
        blob.includes('sputum') ||
        blob.includes('stool')
      );
    case 'rapid':
      return (
        id.startsWith('rapid-') ||
        category.includes('rapid') ||
        blob.includes('rapid') ||
        blob.includes('card') ||
        blob.includes('dengue') ||
        blob.includes('malaria') ||
        blob.includes('mp ') ||
        blob.includes('hiv') ||
        blob.includes('hbsag') ||
        blob.includes('hcv') ||
        blob.includes('upt') ||
        blob.includes('pregnancy') ||
        blob.includes('typhidot')
      );
    default:
      return false;
  }
}

export function getTestIdsForShortcut(
  tests: TestParameter[],
  cat: ShortcutCategoryId,
  customMap: CustomShortcutMap
): string[] {
  if (cat === 'all') return tests.map((t) => t.id);
  if (cat === 'profiles') return [];
  const custom = customMap[cat];
  if (Array.isArray(custom)) {
    const valid = new Set(tests.map((t) => t.id));
    return custom.filter((id) => valid.has(id));
  }
  return tests.filter((t) => testMatchesDefaultShortcut(t, cat)).map((t) => t.id);
}

/**
 * Computes profile search score for number (#1 / 1), initials (CBC, LFT), or incremental prefix/substring match.
 */
export function matchProfileSearch(
  prof: { name: string; marathiName?: string; code?: string; description?: string },
  displayNumber: number,
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const numQuery = q.replace(/^#/, '');
  if (/^\d+$/.test(numQuery)) {
    if (String(displayNumber) === numQuery || String(displayNumber).startsWith(numQuery)) {
      return true;
    }
  }
  const name = (prof.name || '').toLowerCase();
  const mr = (prof.marathiName || '').toLowerCase();
  const code = (prof.code || '').toLowerCase();
  const desc = (prof.description || '').toLowerCase();
  const initials = name
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('');

  return (
    name.includes(q) ||
    mr.includes(q) ||
    code.includes(q) ||
    desc.includes(q) ||
    initials.startsWith(q)
  );
}
