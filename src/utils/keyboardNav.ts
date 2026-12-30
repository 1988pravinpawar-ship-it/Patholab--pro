import type React from 'react';

const FIELD_SELECTOR =
  'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled])';

const ROW_ACTION_SELECTOR = '[data-kbd-row-action="true"]:not([disabled])';

function isVisibleElement(el: HTMLElement): boolean {
  return el.offsetParent !== null && !el.hidden;
}

/**
 * Moves focus smoothly between fields inside a form/card:
 * - Enter / Shift+Enter on single-line inputs moves forward/backward
 * - ArrowDown / ArrowUp (or Alt+ArrowDown / Alt+ArrowUp on number/select/textarea) moves forward/backward
 * Never interferes with multi-line textarea typing, native select arrow selection, or open popovers.
 */
export function handleFormKeyboardNav(e: React.KeyboardEvent<HTMLElement>): void {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey) return;
  const target = e.target as HTMLElement | null;
  if (!target) return;
  const tag = target.tagName;
  if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') return;

  const isInput = tag === 'INPUT';
  const inputType = isInput ? ((target as HTMLInputElement).type || 'text').toLowerCase() : '';
  const isNumberLike = inputType === 'number' || inputType === 'date' || inputType === 'range';

  let direction: 1 | -1 | 0 = 0;

  if (e.key === 'Enter' && isInput && inputType !== 'submit' && inputType !== 'button' && inputType !== 'file') {
    direction = e.shiftKey ? -1 : 1;
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const wantsNav = e.altKey || (isInput && !isNumberLike);
    if (!wantsNav) return;
    direction = e.key === 'ArrowDown' ? 1 : -1;
  } else {
    return;
  }

  const container = e.currentTarget;
  const fields = Array.from(container.querySelectorAll<HTMLElement>(FIELD_SELECTOR)).filter(isVisibleElement);
  const idx = fields.indexOf(target);
  if (idx < 0) return;
  const next = fields[idx + direction];
  if (!next) return;

  e.preventDefault();
  next.focus();
  if (next instanceof HTMLInputElement && next.type !== 'number' && next.type !== 'date') {
    try {
      next.select();
    } catch {
      // ignore non-selectable inputs
    }
  }
}

/**
 * Allows ArrowDown / ArrowUp to move smoothly between primary row action buttons
 * (e.g. Edit buttons in Patient History and Bill Search) without breaking typing inside search inputs.
 */
export function handleRowArrowNav(e: React.KeyboardEvent<HTMLElement>): void {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;

  const target = e.target as HTMLElement | null;
  if (!target) return;
  const tag = target.tagName;
  const isSearchInput = tag === 'INPUT' && ((target as HTMLInputElement).type || 'text').toLowerCase() === 'text';

  const container = e.currentTarget;
  const rows = Array.from(container.querySelectorAll<HTMLElement>(ROW_ACTION_SELECTOR)).filter(isVisibleElement);
  if (rows.length === 0) return;

  if (isSearchInput && e.key === 'ArrowDown') {
    e.preventDefault();
    rows[0].focus();
    return;
  }
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  const idx = rows.indexOf(target);
  if (idx < 0) return;
  const nextIdx = e.key === 'ArrowDown' ? Math.min(rows.length - 1, idx + 1) : Math.max(0, idx - 1);
  if (nextIdx === idx) return;

  e.preventDefault();
  rows[nextIdx].focus();
}
