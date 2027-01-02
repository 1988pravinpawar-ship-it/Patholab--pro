export const APP_VERSION = '4.1.21';
export const PREVIOUS_STABLE_VERSION = '4.0.0';
export const LEGACY_BASELINE_VERSION = '3.4.0';
export const DEFAULT_GITHUB_REPO = '1988pravinpawar-ship-it/Patholab--pro';

export const DEFAULT_ONLINE_ORIGIN =
  'https://ais-pre-m4kvrp52clvqga3xdtqvma-751381105889.asia-east1.run.app';

export function compareSemver(a?: string, b?: string): number {
  const parse = (v?: string) =>
    String(v || '')
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export function resolveOnlineApiBase(configuredOrigin?: string): string {
  const desktopOrigin =
    typeof window !== 'undefined'
      ? (window as unknown as { patholabDesktop?: { apiOrigin?: string } }).patholabDesktop?.apiOrigin
      : undefined;

  const raw = (configuredOrigin || desktopOrigin || '').trim();
  if (raw && /^https?:\/\//i.test(raw)) {
    return raw.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined' && /^https?:$/i.test(window.location.protocol)) {
    return window.location.origin.replace(/\/+$/, '');
  }

  return DEFAULT_ONLINE_ORIGIN;
}

export interface UpdateManifest {
  version: string;
  releasedAt?: string;
  notes?: string;
  offlineBundleUrl?: string;
  offlineHtmlUrl?: string;
  setupExeUrl?: string;
  releasePageUrl?: string;
}
