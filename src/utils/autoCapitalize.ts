export const AUTO_CAPITALIZE_RULE_KEY = 'patholab_autocap_rule_v1';

let isInstalled = false;
let isInternalPatch = false;

const SKIPPED_INPUT_TYPES = new Set([
  'password',
  'email',
  'url',
  'number',
  'date',
  'time',
  'datetime-local',
  'month',
  'week',
  'tel',
  'color',
  'file',
  'checkbox',
  'radio',
  'hidden',
  'range',
]);

const SKIPPED_INPUT_MODES = new Set(['decimal', 'numeric', 'email', 'url', 'tel']);

const UNIT_LIKE_HINT_RE = /\b(unit|mg\/dl|g\/dl|\/cumm|miu\/l|iu\/l|email|url|website|password|pin|code)\b/i;

function shouldSkipElement(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (el.readOnly || el.disabled) return true;
  if (el.hasAttribute('data-no-autocap')) return true;

  if (el instanceof HTMLInputElement) {
    const type = (el.type || 'text').toLowerCase();
    if (SKIPPED_INPUT_TYPES.has(type)) return true;
  }

  const inputMode = (el.getAttribute('inputmode') || '').toLowerCase();
  if (SKIPPED_INPUT_MODES.has(inputMode)) return true;

  const placeholder = el.placeholder || '';
  const name = el.name || '';
  const id = el.id || '';
  if (UNIT_LIKE_HINT_RE.test(placeholder) || UNIT_LIKE_HINT_RE.test(name) || /unit-input|email|password|pin|url/i.test(id)) {
    return true;
  }

  const val = el.value || '';
  if (val.includes('@') || /^https?:\/\//i.test(val.trim()) || /^www\./i.test(val.trim())) {
    return true;
  }
  return false;
}

/**
 * Capitalizes only the first letter of each word (ASCII a-z) immediately preceded by start-of-string or whitespace.
 * Leaves already-uppercase acronyms (CBC, WBC, HbA1c, M.D.) and mid-word letters untouched.
 */
export function autoCapitalizeWordStarts(value: string): string {
  if (!value) return value;
  return value.replace(/(^|[\s\n])([a-z])/g, (_match, prefix: string, ch: string) => {
    return `${prefix}${ch.toUpperCase()}`;
  });
}

function applyNativeControlledValue(el: HTMLInputElement | HTMLTextAreaElement, nextValue: string, selStart: number | null, selEnd: number | null): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  isInternalPatch = true;
  try {
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, nextValue);
    } else {
      el.value = nextValue;
    }
    if (selStart !== null && selEnd !== null) {
      try {
        el.setSelectionRange(selStart, selEnd);
      } catch {
        // some input types disallow selectionRange
      }
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  } finally {
    isInternalPatch = false;
  }
}

/**
 * Permanent global rule: automatically capitalizes the first letter of every word typed anywhere in PathoLab Pro.
 * Stored permanently under `patholab_autocap_rule_v1 = '1'` and enforced capture-phase across all screens & modals.
 */
export function installPermanentAutoCapitalizeRule(): void {
  if (isInstalled || typeof document === 'undefined') return;
  isInstalled = true;

  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(AUTO_CAPITALIZE_RULE_KEY) !== '1') {
      localStorage.setItem(AUTO_CAPITALIZE_RULE_KEY, '1');
    }
  } catch {
    // non-fatal
  }

  document.addEventListener(
    'input',
    (event: Event) => {
      if (isInternalPatch) return;
      const target = event.target;
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
      if (shouldSkipElement(target)) return;

      const current = target.value;
      if (!current) return;

      // Skip scientific units being edited directly (e.g. "mg/dL", "g/dL", "mm/1st hr", "mIU/L")
      if (/^(mg|g|mcg|ug|ng|pg|mmol|umol|m?iu|meq|mm|fl|cumm|\/|%)\b/i.test(current.trim()) && current.includes('/')) {
        return;
      }

      const selStart = target.selectionStart;
      const selEnd = target.selectionEnd;

      // Only transform the character just typed at word start so editing mid-word never disturbs acronyms
      if (selStart !== null && selStart > 0 && selStart === selEnd) {
        const idx = selStart - 1;
        const ch = current[idx];
        const prev = idx === 0 ? '' : current[idx - 1];
        if (ch >= 'a' && ch <= 'z' && (idx === 0 || /\s/.test(prev))) {
          const next = current.slice(0, idx) + ch.toUpperCase() + current.slice(idx + 1);
          if (next !== current) {
            applyNativeControlledValue(target, next, selStart, selEnd);
          }
          return;
        }
      }

      // Fallback for pasted text / autofill: capitalize word starts cleanly
      const inputEvent = event as InputEvent;
      if (inputEvent?.inputType && inputEvent.inputType.includes('Paste')) {
        const next = autoCapitalizeWordStarts(current);
        if (next !== current) {
          applyNativeControlledValue(target, next, selStart, selEnd);
        }
      }
    },
    true
  );
}
