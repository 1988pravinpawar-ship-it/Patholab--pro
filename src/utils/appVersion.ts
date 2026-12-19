export const APP_VERSION = '4.1.0';
export const PREVIOUS_STABLE_VERSION = '4.0.0';
export const LEGACY_BASELINE_VERSION = '3.4.0';

export const DEFAULT_ONLINE_ORIGIN =
  'https://ais-pre-m4kvrp52clvqga3xdtqvma-751381105889.asia-east1.run.app';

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
}
