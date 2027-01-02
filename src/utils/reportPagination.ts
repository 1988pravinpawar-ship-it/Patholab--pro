import { PrintPageSettings, TestResultValue } from '../types/pathology';

export interface GroupedCategoryBlock {
  category: string;
  tests: TestResultValue[];
}

export interface PaginatedReportPage {
  pageNumber: number;
  profiles: GroupedCategoryBlock[];
  testCount: number;
  isTightened: boolean;
}

export function paginateReportResults(
  groupedProfiles: GroupedCategoryBlock[],
  pageConfig: PrintPageSettings,
  pageShifts?: Record<string, number>,
  resolvedHeights?: { headerHeightMm?: number; footerHeightMm?: number }
): PaginatedReportPage[] {
  const isA5 = pageConfig.pageSize === 'A5';
  const customTestsPerPage = Number(pageConfig.testsPerPage || 0);
  const headerH = Number(resolvedHeights?.headerHeightMm ?? pageConfig.headerHeightMm ?? 20);
  const footerH = Number(resolvedHeights?.footerHeightMm ?? pageConfig.footerHeightMm ?? 16);
  const heightDelta = Math.max(-16, Math.min(28, 28 - headerH + (24 - footerH)));
  const bonusRows = Math.floor(heightDelta / 6);

  const fontSizePt = Number(
    pageConfig.fontSizePt ||
      (pageConfig.fontSize === 'compact'
        ? 9.5
        : pageConfig.fontSize === 'small'
        ? 10
        : pageConfig.fontSize === 'large'
        ? 11.5
        : 10.5)
  );
  const lineRatio = Number(
    pageConfig.lineSpacingRatio ||
      (pageConfig.lineSpacing === 'tight'
        ? 1.15
        : pageConfig.lineSpacing === 'relaxed'
        ? 1.5
        : 1.28)
  );
  const trackingPx = Number(pageConfig.letterSpacingPx || 0);
  const trackingFactor = trackingPx > 0.8 ? 0.94 : 1;
  const scaleFactor = (10.5 / Math.max(8, fontSizePt)) * (1.28 / Math.max(1, lineRatio)) * trackingFactor;
  const baseRows = isA5
    ? pageConfig.orientation === 'Landscape'
      ? 8
      : 12
    : pageConfig.orientation === 'Landscape'
    ? 15
    : 23;

  const autoMaxRows = Math.max(6, Math.min(36, Math.round((baseRows + bonusRows) * scaleFactor)));
  const rowsLimit = customTestsPerPage > 0 ? customTestsPerPage : autoMaxRows;
  const headerOverhead = customTestsPerPage > 0 ? 0 : 2;

  const rawPages: Array<{ profiles: GroupedCategoryBlock[] }> = [];
  let currentProfiles: GroupedCategoryBlock[] = [];
  let usedRows = 0;
  const layoutMode = pageConfig.profileLayoutMode;

  if (layoutMode === 'start-new-page') {
    groupedProfiles.forEach((profile) => {
      if (profile.tests.length <= rowsLimit) {
        rawPages.push({ profiles: [profile] });
      } else {
        let remaining = [...profile.tests];
        while (remaining.length > 0) {
          const chunk = remaining.slice(0, rowsLimit);
          remaining = remaining.slice(rowsLimit);
          rawPages.push({ profiles: [{ category: profile.category, tests: chunk }] });
        }
      }
    });
  } else if (layoutMode === 'keep-together') {
    groupedProfiles.forEach((profile) => {
      const needed = headerOverhead + profile.tests.length;
      if (currentProfiles.length === 0) {
        currentProfiles.push(profile);
        usedRows = needed;
      } else if (usedRows + needed <= rowsLimit) {
        currentProfiles.push(profile);
        usedRows += needed;
      } else {
        rawPages.push({ profiles: currentProfiles });
        currentProfiles = [profile];
        usedRows = needed;
      }
    });
    if (currentProfiles.length > 0) {
      rawPages.push({ profiles: currentProfiles });
    }
  } else {
    groupedProfiles.forEach((profile) => {
      let remaining = [...profile.tests];
      while (remaining.length > 0) {
        const available = Math.max(0, rowsLimit - usedRows - headerOverhead);
        if (available >= 3 || usedRows === 0) {
          const takeCount = Math.min(remaining.length, available > 0 ? available : rowsLimit);
          const chunk = remaining.slice(0, takeCount);
          remaining = remaining.slice(takeCount);
          currentProfiles.push({ category: profile.category, tests: chunk });
          usedRows += headerOverhead + chunk.length;
          if (usedRows >= rowsLimit && remaining.length > 0) {
            rawPages.push({ profiles: currentProfiles });
            currentProfiles = [];
            usedRows = 0;
          }
        } else {
          rawPages.push({ profiles: currentProfiles });
          currentProfiles = [];
          usedRows = 0;
        }
      }
    });
    if (currentProfiles.length > 0) {
      rawPages.push({ profiles: currentProfiles });
    }
  }

  const flatTests: Array<{ category: string; test: TestResultValue; autoPageIndex: number }> = [];
  rawPages.forEach((page, pageIdx) => {
    page.profiles.forEach((prof) => {
      prof.tests.forEach((test) => {
        flatTests.push({ category: prof.category, test, autoPageIndex: pageIdx });
      });
    });
  });

  if (flatTests.length === 0) {
    return [{ pageNumber: 1, profiles: groupedProfiles, testCount: 0, isTightened: false }];
  }

  const shifts = pageShifts || {};
  const hasShifts = Object.values(shifts).some((v) => v !== 0);
  if (!hasShifts) {
    return rawPages.map((p, idx) => ({
      pageNumber: idx + 1,
      profiles: p.profiles,
      testCount: p.profiles.reduce((sum, prof) => sum + prof.tests.length, 0),
      isTightened: false,
    }));
  }

  const assignedPageIdx: number[] = [];
  for (let i = 0; i < flatTests.length; i++) {
    const item = flatTests[i];
    const delta = Number(shifts[item.test.testId] || 0);
    // Support explicit absolute page pin (<= -100 encodes exact 0-based page index via -(100 + targetIdx))
    // so users can move ANY profile/test directly to Page 1 in a single click regardless of middle pages.
    let targetPage: number;
    if (delta <= -100) {
      targetPage = Math.max(0, -(delta + 100));
    } else {
      targetPage = Math.max(0, item.autoPageIndex + delta);
    }
    assignedPageIdx.push(targetPage);
  }

  const byPage = new Map<number, Array<{ category: string; test: TestResultValue }>>();
  const tightenedPages = new Set<number>();
  assignedPageIdx.forEach((targetPage, idx) => {
    const item = flatTests[idx];
    if (targetPage < item.autoPageIndex) {
      tightenedPages.add(targetPage);
    }
    if (!byPage.has(targetPage)) byPage.set(targetPage, []);
    byPage.get(targetPage)!.push({ category: item.category, test: item.test });
  });

  // Also tighten any page manually packed beyond the automatic comfortable row limit
  byPage.forEach((items, pageKey) => {
    if (items.length > Math.max(autoMaxRows, 18)) {
      tightenedPages.add(pageKey);
    }
  });

  return Array.from(byPage.keys())
    .sort((a, b) => a - b)
    .map((pageKey, idx) => {
      const items = byPage.get(pageKey)!;
      const blocks: GroupedCategoryBlock[] = [];
      items.forEach((item) => {
        const last = blocks[blocks.length - 1];
        if (last && last.category === item.category) {
          last.tests.push(item.test);
        } else {
          blocks.push({ category: item.category, tests: [item.test] });
        }
      });
      return {
        pageNumber: idx + 1,
        profiles: blocks,
        testCount: items.length,
        isTightened: tightenedPages.has(pageKey),
      };
    });
}

/**
 * Absolute page-pin encoder: delta <= -100 means "pin directly to 0-based page index".
 */
function encodePinnedPage(zeroBasedPageIdx: number): number {
  return -(100 + Math.max(0, Math.floor(zeroBasedPageIdx)));
}

export function shiftTestPageAllocation(
  currentPages: PaginatedReportPage[],
  testId: string,
  direction: 'up' | 'down',
  currentShifts: Record<string, number> = {}
): Record<string, number> {
  const next = { ...currentShifts };
  let currPageIdx = -1;
  for (let i = 0; i < currentPages.length; i++) {
    const found = currentPages[i].profiles.some((p) => p.tests.some((t) => t.testId === testId));
    if (found) {
      currPageIdx = i;
      break;
    }
  }
  if (currPageIdx >= 0) {
    const targetIdx = direction === 'up' ? Math.max(0, currPageIdx - 1) : currPageIdx + 1;
    next[testId] = encodePinnedPage(targetIdx);
    return next;
  }
  let val = Number(next[testId] || 0);
  if (val <= -100) {
    const pinned = Math.max(0, -(val + 100));
    next[testId] = encodePinnedPage(direction === 'up' ? Math.max(0, pinned - 1) : pinned + 1);
    return next;
  }
  val = direction === 'up' ? val - 1 : val + 1;
  val = Math.max(-5, Math.min(5, val));
  if (val === 0) {
    delete next[testId];
  } else {
    next[testId] = val;
  }
  return next;
}

/**
 * Assigns an entire profile/category directly to a chosen 1-based page number in 1 click.
 */
export function assignProfileToPage(
  currentPages: PaginatedReportPage[],
  category: string,
  targetPageNumber: number,
  currentShifts: Record<string, number> = {}
): Record<string, number> {
  const next: Record<string, number> = { ...currentShifts };
  const targetIdx = Math.max(0, targetPageNumber - 1);
  // Pin all currently rendered tests so moving one profile doesn't cause unrelated pages to drift
  currentPages.forEach((pg, pgIdx) => {
    pg.profiles.forEach((prof) => {
      prof.tests.forEach((t) => {
        next[t.testId] = encodePinnedPage(prof.category === category ? targetIdx : pgIdx);
      });
    });
  });
  return next;
}

/**
 * Assigns a single test directly to a chosen 1-based page number in 1 click.
 */
export function assignTestToPage(
  currentPages: PaginatedReportPage[],
  testId: string,
  targetPageNumber: number,
  currentShifts: Record<string, number> = {}
): Record<string, number> {
  const next: Record<string, number> = { ...currentShifts };
  const targetIdx = Math.max(0, targetPageNumber - 1);
  currentPages.forEach((pg, pgIdx) => {
    pg.profiles.forEach((prof) => {
      prof.tests.forEach((t) => {
        next[t.testId] = encodePinnedPage(t.testId === testId ? targetIdx : pgIdx);
      });
    });
  });
  return next;
}

/**
 * Merges every test on `targetPageNumber` (>= 2) onto the previous page in 1 click.
 */
export function mergePageIntoPrevious(
  currentPages: PaginatedReportPage[],
  targetPageNumber: number,
  currentShifts: Record<string, number> = {}
): Record<string, number> {
  if (targetPageNumber <= 1) return { ...currentShifts };
  const next: Record<string, number> = { ...currentShifts };
  const targetZeroIdx = targetPageNumber - 1;
  currentPages.forEach((pg, pgIdx) => {
    const destIdx = pgIdx === targetZeroIdx ? targetZeroIdx - 1 : pgIdx > targetZeroIdx ? pgIdx - 1 : pgIdx;
    pg.profiles.forEach((prof) => {
      prof.tests.forEach((t) => {
        next[t.testId] = encodePinnedPage(destIdx);
      });
    });
  });
  return next;
}

/**
 * Packs ALL tests from 2, 3, or more pages onto Page 1 in a single click.
 */
export function packAllOntoSinglePage(
  currentPages: PaginatedReportPage[]
): Record<string, number> {
  const next: Record<string, number> = {};
  currentPages.forEach((pg) => {
    pg.profiles.forEach((prof) => {
      prof.tests.forEach((t) => {
        next[t.testId] = encodePinnedPage(0);
      });
    });
  });
  return next;
}
