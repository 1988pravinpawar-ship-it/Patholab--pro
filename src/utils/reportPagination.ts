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
  pageShifts?: Record<string, number>
): PaginatedReportPage[] {
  const isA5 = pageConfig.pageSize === 'A5';
  const customTestsPerPage = Number(pageConfig.testsPerPage || 0);
  const headerH = Number(pageConfig.headerHeightMm ?? 20);
  const footerH = Number(pageConfig.footerHeightMm ?? 16);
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
  let minAllowedPage = 0;
  for (let i = 0; i < flatTests.length; i++) {
    const item = flatTests[i];
    const delta = Number(shifts[item.test.testId] || 0);
    let targetPage = Math.max(0, item.autoPageIndex + delta);
    if (targetPage < minAllowedPage) targetPage = minAllowedPage;
    assignedPageIdx.push(targetPage);
    minAllowedPage = targetPage;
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

export function shiftTestPageAllocation(
  _currentPages: PaginatedReportPage[],
  testId: string,
  direction: 'up' | 'down',
  currentShifts: Record<string, number> = {}
): Record<string, number> {
  const next = { ...currentShifts };
  let val = Number(next[testId] || 0);
  val = direction === 'up' ? val - 1 : val + 1;
  val = Math.max(-3, Math.min(3, val));
  if (val === 0) {
    delete next[testId];
  } else {
    next[testId] = val;
  }
  return next;
}
