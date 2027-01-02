import React, { useState, useEffect, useCallback } from 'react';
import {
  Menu,
  FlaskConical,
  Edit3,
  Type,
  RotateCcw,
  Minus,
  Plus,
  Save,
  MonitorDown,
  Minimize2,
  Maximize2,
  Settings,
  Download,
  ChevronDown,
  RefreshCw,
  Languages,
  X,
  Check,
  Lock,
  Search,
  ScanLine,
  Cloud,
  CloudOff,
} from 'lucide-react';
import { LabSettings } from '../types/pathology';
import { UserGuideModal } from './UserGuideModal';
import { WindowsInstallGuide } from './WindowsInstallGuide';
import { CloudSyncModal } from './CloudSyncModal';
import { PWAInstallButton } from './PWAInstallButton';
import { useCloudSync } from '../contexts/CloudSyncContext';
import { triggerSafeDownload, DownloadExpectedKind } from '../utils/downloadHelper';
import {
  exportFullBackup,
  createPreUpdateAutoSnapshot,
  setPendingUpdateNotice,
} from '../utils/storage';
import { APP_VERSION, DEFAULT_GITHUB_REPO, compareSemver, resolveOnlineApiBase, UpdateManifest } from '../utils/appVersion';
import { flushAllSettingsToPersistentVault } from '../utils/persistentVault';

interface HeaderProps {
  activeTab: string;
  setActiveTab: (tab: any) => void;
  language: 'mr' | 'en';
  setLanguage: (lang: 'mr' | 'en') => void;
  settings: LabSettings;
  onUpdateSettings?: (updated: LabSettings) => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  isDesktopView?: boolean;
  onToggleDesktopView?: () => void;
  onLockScreen?: () => void;
  onOpenBillSearch?: () => void;
  onOpenBarcodeStudio?: () => void;
}

interface DesktopUpdatePayload {
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error' | 'unpackaged';
  version?: string;
  currentVersion?: string;
  percent?: number;
  transferredBytes?: number;
  totalBytes?: number;
  attempt?: number;
  maxAttempts?: number;
  manual?: boolean;
  message?: string;
  downloadUrl?: string;
  releasePageUrl?: string;
  notes?: string;
  releasedAt?: string;
}

interface PatholabDesktopBridge {
  isElectron?: boolean;
  getAppVersion?: () => Promise<string>;
  getUpdateStatus?: () => Promise<DesktopUpdatePayload>;
  checkForUpdates?: () => Promise<DesktopUpdatePayload>;
  downloadUpdateNow?: () => Promise<{ ok: boolean; status?: string; error?: string }>;
  installUpdateNow?: () => Promise<boolean>;
  setAutoCheckUpdates?: (enabled: boolean) => Promise<{ ok: boolean; enabled: boolean }>;
  onUpdateStatus?: (cb: (payload: DesktopUpdatePayload) => void) => () => void;
}

function getDesktopBridge(): PatholabDesktopBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { patholabDesktop?: PatholabDesktopBridge }).patholabDesktop;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  language,
  setLanguage,
  settings,
  onUpdateSettings,
  isSidebarCollapsed = true,
  onToggleSidebar,
  isDesktopView = true,
  onToggleDesktopView,
  onLockScreen,
  onOpenBillSearch,
  onOpenBarcodeStudio,
}) => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showDisplayMenu, setShowDisplayMenu] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadBanner, setDownloadBanner] = useState<{
    ok: boolean;
    text: string;
    actionUrl?: string;
    actionLabel?: string;
  } | null>(null);
  const [showEditLabModal, setShowEditLabModal] = useState(false);
  const [labEditSaved, setLabEditSaved] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateManifest | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [desktopUpdateState, setDesktopUpdateState] = useState<DesktopUpdatePayload | null>(null);
  const [showDesktopUpdateModal, setShowDesktopUpdateModal] = useState(false);
  const [isInstallingDesktopUpdate, setIsInstallingDesktopUpdate] = useState(false);
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(null);
  const [showCloudSyncModal, setShowCloudSyncModal] = useState(false);
  const { user: cloudUser, status: cloudStatus, accessPolicy } = useCloudSync();

  const isMr = language === 'mr';
  const zoomPct = Math.min(135, Math.max(65, Number(settings.uiZoomPct ?? 100)));
  const fontSizePx = Math.min(22, Math.max(12, Number(settings.uiFontSizePx ?? 15)));
  const lineHeight = Math.min(1.8, Math.max(1.1, Number(settings.uiLineHeight ?? 1.38)));
  const useShortTestNames = settings.useShortTestNames !== false;

  const patchDisplay = (patch: Partial<LabSettings>) => {
    onUpdateSettings?.({ ...settings, ...patch });
  };

  useEffect(() => {
    if (!showDisplayMenu && !showEditLabModal && !showInstallModal && !showDesktopUpdateModal && !showCloudSyncModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showCloudSyncModal) setShowCloudSyncModal(false);
      else if (showDisplayMenu) setShowDisplayMenu(false);
      else if (showEditLabModal) setShowEditLabModal(false);
      else if (showInstallModal) setShowInstallModal(false);
      else if (showDesktopUpdateModal) setShowDesktopUpdateModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showDisplayMenu, showEditLabModal, showInstallModal, showDesktopUpdateModal, showCloudSyncModal]);

  const isNoNewVersionError = useCallback((raw?: string) => {
    const lower = String(raw || '').toLowerCase();
    return (
      lower.includes('404') ||
      lower.includes('latest.yml') ||
      lower.includes('cannot find') ||
      lower.includes('authentication token') ||
      lower.includes('no published')
    );
  }, []);

  const parseUpdateNoteLines = useCallback(
    (rawNotes?: string, version?: string): string[] => {
      const cleaned = String(rawNotes || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line) => line.replace(/^[\s#*•\-–—]+/, '').replace(/\*\*/g, '').trim())
        .filter((line) => line.length > 0);
      if (cleaned.length > 0) {
        return cleaned.slice(0, 10);
      }
      return isMr
        ? [
            `नवीन व्हर्जन v${version || 'latest'} मध्ये कामगिरी सुधारणा, स्थिरता व बग दुरुस्ती समाविष्ट आहे.`,
            'तुमचे सर्व पेशंट रिपोर्ट्स, बिले, डॉक्टर माहिती व सेटिंग्ज सुरक्षित राहतील.',
          ]
        : [
            `Version v${version || 'latest'} includes performance improvements, stability, and bug fixes.`,
            'All patient reports, bills, doctor records, and settings remain safely preserved.',
          ];
    },
    [isMr]
  );

  const formatUpdateErrorMessage = useCallback(
    (raw?: string) => {
      const msg = String(raw || '').trim();
      const lower = msg.toLowerCase();
      if (
        lower.includes('404') ||
        lower.includes('latest.yml') ||
        lower.includes('cannot find') ||
        lower.includes('authentication token')
      ) {
        return isMr
          ? `नवीन व्हर्जन उपलब्ध नाही — तुमचे सध्याचे व्हर्जन (v${APP_VERSION}) अद्ययावत आहे.`
          : `New version not available — current version (v${APP_VERSION}) is up to date.`;
      }
      if (
        lower.includes('enotfound') ||
        lower.includes('err_internet_disconnected') ||
        lower.includes('econnrefused') ||
        lower.includes('etimedout') ||
        lower.includes('network')
      ) {
        return isMr
          ? 'इंटरनेट कनेक्शन नाही किंवा अपडेट सर्व्हरशी संपर्क होऊ शकला नाही.'
          : 'Could not reach update server. Please check your internet connection.';
      }
      if (
        lower.includes('err_cert_authority_invalid') ||
        lower.includes('err_cert_date_invalid') ||
        lower.includes('cert_has_expired') ||
        lower.includes('unable to verify') ||
        lower.includes('certificate')
      ) {
        return isMr
          ? 'Windows 7 चे जुने SSL प्रमाणपत्र किंवा संगणकाची चुकीची तारीख/वेळ यामुळे ऑटो-अपडेट अडले आहे. कृपया PC Date/Time तपासा.'
          : 'Windows 7 SSL certificate or wrong PC Date/Time blocked HTTPS auto-update. Please check Date/Time.';
      }
      if (lower.includes('403') || lower.includes('rate limit')) {
        return isMr
          ? 'अपडेट सर्व्हरकडून तात्पुरती मर्यादा आली आहे (403). काही मिनिटांनी पुन्हा प्रयत्न करा.'
          : 'Update server rate limit reached (403). Please try again in a few minutes.';
      }
      const singleLine = msg.replace(/\s+/g, ' ').split(/Headers:|"content-security-policy"/i)[0].trim();
      if (!singleLine) {
        return isMr ? 'अज्ञात अपडेट त्रुटी.' : 'Unknown update error.';
      }
      return singleLine.length > 140 ? `${singleLine.slice(0, 140)}…` : singleLine;
    },
    [isMr]
  );

  const checkForUpdate = useCallback(
    async (manual = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (manual) {
          setDownloadBanner({
            ok: false,
            text: isMr
              ? '⚠️ इंटरनेट बंद आहे; ऑफलाइन मोडमध्ये ॲप सुरक्षित चालू आहे.'
              : '⚠️ Offline mode: internet required to check updates.',
          });
        }
        return;
      }

      const desktop = getDesktopBridge();
      if (desktop?.isElectron && typeof desktop.checkForUpdates === 'function') {
        setIsCheckingUpdate(true);
        try {
          const res = await desktop.checkForUpdates();
          const curVer = res?.currentVersion || APP_VERSION;
          if (res?.status === 'downloaded') {
            setDesktopUpdateState({ ...res, status: 'downloaded', percent: 100 });
            setAvailableUpdate((prev) => ({
              version: res.version || prev?.version || 'latest',
              notes: res.notes || prev?.notes,
              releasedAt: res.releasedAt || prev?.releasedAt,
              releasePageUrl: res.releasePageUrl || prev?.releasePageUrl,
            }));
            setShowDesktopUpdateModal(true);
          } else if (res?.status === 'available') {
            setDesktopUpdateState(res);
            setAvailableUpdate({
              version: res.version || 'latest',
              notes: res.notes,
              releasedAt: res.releasedAt,
              releasePageUrl: res.releasePageUrl,
            });
            setShowDesktopUpdateModal(true);
            if (manual) {
              setDownloadBanner({
                ok: true,
                text: isMr
                  ? `🆕 नवीन अपडेट (v${res.version}) आले आहे! काय अपडेट होत आहे ते पॉपअपमध्ये पहा.`
                  : `🆕 Update (v${res.version}) is available! Review what's new in the popup.`,
              });
            }
          } else if (res?.status === 'up-to-date') {
            setAvailableUpdate(null);
            if (manual) {
              setDownloadBanner({
                ok: true,
                text: isMr
                  ? `✅ नवीन व्हर्जन उपलब्ध नाही — तुमचे सध्याचे व्हर्जन (v${curVer}) अद्ययावत आहे!`
                  : `✅ New version not available — current version (v${curVer}) is up to date!`,
              });
              setTimeout(() => setDownloadBanner(null), 5000);
            }
          } else if (res?.status === 'downloading') {
            setDesktopUpdateState(res);
            if (res.version) {
              setAvailableUpdate((prev) => ({
                version: res.version || prev?.version || 'latest',
                notes: res.notes || prev?.notes,
                releasedAt: res.releasedAt || prev?.releasedAt,
                releasePageUrl: res.releasePageUrl || prev?.releasePageUrl,
              }));
            }
            if (manual) {
              setDownloadBanner({
                ok: true,
                text: isMr
                  ? `⬇️ नवीन अपडेट (v${res.version || 'latest'}) डाउनलोड होत आहे... ${res.percent ?? 0}%`
                  : `⬇️ Downloading update (v${res.version || 'latest'})... ${res.percent ?? 0}%`,
              });
            }
          } else if (res?.status === 'unpackaged') {
            if (manual) {
              setDownloadBanner({
                ok: true,
                text: isMr
                  ? `✅ सध्याचे व्हर्जन v${curVer} चालू आहे. ऑटो-अपडेट फक्त इन्स्टॉल केलेल्या Windows Setup.exe मध्ये चालते.`
                  : `✅ Current version v${curVer} is running. Auto-update runs in the installed Windows Setup.exe build.`,
              });
            }
          } else if (manual) {
            if (isNoNewVersionError(res?.message)) {
              setAvailableUpdate(null);
              setDownloadBanner({
                ok: true,
                text: isMr
                  ? `✅ नवीन व्हर्जन उपलब्ध नाही — तुमचे सध्याचे व्हर्जन (v${curVer}) अद्ययावत आहे!`
                  : `✅ New version not available — current version (v${curVer}) is up to date!`,
              });
              setTimeout(() => setDownloadBanner(null), 5000);
            } else {
              const friendly = formatUpdateErrorMessage(res?.message);
              setDownloadBanner({
                ok: false,
                text: `⚠️ ${friendly}`,
              });
            }
          }
        } catch {
          if (manual) {
            setDownloadBanner({
              ok: false,
              text: isMr
                ? 'अपडेट सर्व्हरशी संपर्क होऊ शकला नाही. कृपया इंटरनेट तपासा.'
                : 'Could not reach update server. Please check your internet connection.',
            });
          }
        } finally {
          setIsCheckingUpdate(false);
        }
        return;
      }

      const apiBase = resolveOnlineApiBase(settings.onlineServerUrl);
      setIsCheckingUpdate(true);
      try {
        let bestManifest: UpdateManifest | null = null;
        let reachedAnySource = false;

        // 1. Check live server manifest (AI Studio / configured server)
        try {
          const res = await fetch(`${apiBase}/api/app-update/manifest.json?t=${Date.now()}`, {
            cache: 'no-store',
          });
          if (res.ok) {
            reachedAnySource = true;
            const manifest: UpdateManifest = await res.json();
            if (manifest?.version && compareSemver(manifest.version, APP_VERSION) > 0) {
              bestManifest = manifest;
            }
          }
        } catch {
          // continue to GitHub Releases fallback
        }

        // 2. Also check latest published GitHub Release directly so GitHub pushes appear everywhere
        try {
          const ghRes = await fetch(
            `https://api.github.com/repos/${DEFAULT_GITHUB_REPO}/releases/latest`,
            { cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } }
          );
          if (ghRes.ok) {
            reachedAnySource = true;
            const ghData = await ghRes.json();
            const ghVer = String(ghData?.tag_name || '').replace(/^v/i, '').trim();
            if (
              ghVer &&
              compareSemver(ghVer, APP_VERSION) > 0 &&
              (!bestManifest || compareSemver(ghVer, bestManifest.version) > 0)
            ) {
              const assets: Array<{ name?: string; browser_download_url?: string }> = Array.isArray(ghData?.assets)
                ? ghData.assets
                : [];
              const htmlAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.html'));
              const exeAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.exe'));
              bestManifest = {
                version: ghVer,
                releasedAt: String(ghData?.published_at || '').slice(0, 10) || undefined,
                notes: ghData?.body || ghData?.name || undefined,
                offlineBundleUrl: htmlAsset?.browser_download_url,
                setupExeUrl: exeAsset?.browser_download_url,
                releasePageUrl: ghData?.html_url,
              };
            }
          }
        } catch {
          // offline or rate-limited
        }

        if (!reachedAnySource) {
          if (manual) {
            setDownloadBanner({
              ok: false,
              text: isMr ? 'अपडेट सर्व्हर किंवा GitHub शी संपर्क होऊ शकला नाही.' : 'Could not reach update server or GitHub Releases.',
            });
          }
          return;
        }

        if (bestManifest) {
          setAvailableUpdate(bestManifest);
          let dismissedToday = false;
          try {
            const d = new Date();
            const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const raw = localStorage.getItem('patholab_update_dismissed_day');
            if (raw) {
              const parsed = JSON.parse(raw) as { date?: string; version?: string };
              dismissedToday = parsed.date === today && parsed.version === bestManifest.version;
            }
          } catch {
            // ignore storage read error
          }
          if (manual || !dismissedToday) {
            setShowDesktopUpdateModal(true);
          }
          if (manual) {
            setDownloadBanner({
              ok: true,
              text: isMr
                ? `🆕 नवीन व्हर्जन (${bestManifest.version}) उपलब्ध आहे! डाउनलोड करायचे का ते पॉपअपमध्ये निवडा.`
                : `🆕 New update (${bestManifest.version}) available! Choose Download in the popup when ready.`,
            });
          }
        } else {
          setAvailableUpdate(null);
          if (manual) {
            setDownloadBanner({
              ok: true,
              text: isMr
                ? `✅ नवीन व्हर्जन उपलब्ध नाही — तुमचे सध्याचे व्हर्जन (v${APP_VERSION}) अद्ययावत आहे!`
                : `✅ New version not available — current version (v${APP_VERSION}) is up to date!`,
            });
            setTimeout(() => setDownloadBanner(null), 5000);
          }
        }
      } catch {
        if (manual) {
          setDownloadBanner({
            ok: false,
            text: isMr ? 'अपडेट सर्व्हरशी संपर्क होऊ शकला नाही.' : 'Could not reach update manifest server.',
          });
        }
      } finally {
        setIsCheckingUpdate(false);
      }
    },
    [formatUpdateErrorMessage, isMr, isNoNewVersionError, settings.onlineServerUrl]
  );

  // Subscribe to background GitHub Releases auto-updater events inside Windows Desktop .exe
  useEffect(() => {
    const desktop = getDesktopBridge();
    if (!desktop?.isElectron || typeof desktop.onUpdateStatus !== 'function') return;

    const unsubscribe = desktop.onUpdateStatus((payload) => {
      setDesktopUpdateState(payload);
      if (payload.status === 'checking') {
        setIsCheckingUpdate(true);
      } else {
        setIsCheckingUpdate(false);
      }

      if (payload.status === 'available' || payload.status === 'downloading') {
        if (payload.version) {
          setAvailableUpdate((prev) => ({
            version: payload.version || prev?.version || 'latest',
            notes: payload.notes || prev?.notes,
            releasedAt: payload.releasedAt || prev?.releasedAt,
            releasePageUrl: payload.releasePageUrl || prev?.releasePageUrl,
          }));
        }
        if (payload.status === 'available') {
          let dismissedToday = false;
          try {
            const d = new Date();
            const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const raw = localStorage.getItem('patholab_update_dismissed_day');
            if (raw) {
              const parsed = JSON.parse(raw) as { date?: string; version?: string };
              dismissedToday = parsed.date === today && parsed.version === payload.version;
            }
          } catch {
            // ignore storage read error
          }
          if (payload.manual || !dismissedToday) {
            setShowDesktopUpdateModal(true);
          }
        }
      } else if (payload.status === 'downloaded') {
        setAvailableUpdate((prev) => ({
          version: payload.version || prev?.version || 'latest',
          notes: payload.notes || prev?.notes,
          releasedAt: payload.releasedAt || prev?.releasedAt,
          releasePageUrl: payload.releasePageUrl || prev?.releasePageUrl,
        }));
        setShowDesktopUpdateModal(true);
      } else if (payload.status === 'up-to-date') {
        setAvailableUpdate(null);
        if (payload.manual) {
          setDownloadBanner({
            ok: true,
            text: isMr
              ? `✅ नवीन व्हर्जन उपलब्ध नाही — तुमचे सध्याचे व्हर्जन (v${payload.currentVersion || APP_VERSION}) अद्ययावत आहे!`
              : `✅ New version not available — current version (v${payload.currentVersion || APP_VERSION}) is up to date!`,
          });
          setTimeout(() => setDownloadBanner(null), 5000);
        }
      } else if (payload.status === 'error' && payload.manual) {
        if (isNoNewVersionError(payload.message)) {
          setAvailableUpdate(null);
          setDownloadBanner({
            ok: true,
            text: isMr
              ? `✅ नवीन व्हर्जन उपलब्ध नाही — तुमचे सध्याचे व्हर्जन (v${payload.currentVersion || APP_VERSION}) अद्ययावत आहे!`
              : `✅ New version not available — current version (v${payload.currentVersion || APP_VERSION}) is up to date!`,
          });
          setTimeout(() => setDownloadBanner(null), 5000);
        } else {
          const friendly = formatUpdateErrorMessage(payload.message);
          setDownloadBanner({
            ok: false,
            text: `⚠️ ${friendly}`,
          });
        }
      }
    });

    if (typeof desktop.getUpdateStatus === 'function') {
      desktop.getUpdateStatus().then((initial) => {
        if (!initial) return;
        setDesktopUpdateState(initial);
        if (initial.status === 'downloaded') {
          setAvailableUpdate({
            version: initial.version || 'latest',
            notes: initial.notes,
            releasedAt: initial.releasedAt,
            releasePageUrl: initial.releasePageUrl,
          });
          setShowDesktopUpdateModal(true);
        }
      }).catch(() => {});
    }

    return () => {
      unsubscribe();
    };
  }, [formatUpdateErrorMessage, isMr, isNoNewVersionError]);

  // Keep Electron background polling toggle synchronized with Settings
  useEffect(() => {
    const desktop = getDesktopBridge();
    if (!desktop?.isElectron || typeof desktop.setAutoCheckUpdates !== 'function') return;
    desktop.setAutoCheckUpdates(settings.autoCheckUpdates !== false).catch(() => {});
  }, [settings.autoCheckUpdates]);

  useEffect(() => {
    const desktop = getDesktopBridge();
    // Electron main process handles the once-per-day morning startup check; no repeated 'online' polling!
    if (desktop?.isElectron) return;
    if (settings.autoCheckUpdates === false) return;
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const lastCheckKey = 'patholab_last_update_check_date';
    try {
      if (localStorage.getItem(lastCheckKey) === today) return;
      localStorage.setItem(lastCheckKey, today);
    } catch {
      // ignore storage error and allow single mount check
    }
    checkForUpdate(false);
  }, [checkForUpdate, settings.autoCheckUpdates]);

  const handleApplyUpdate = async () => {
    const desktop = getDesktopBridge();
    flushAllSettingsToPersistentVault({
      createBackup: true,
      backupLabel: `pre-update-v${APP_VERSION}`,
    });
    await createPreUpdateAutoSnapshot();
    setPendingUpdateNotice(APP_VERSION, availableUpdate?.version || desktopUpdateState?.version || 'latest');

    if (desktop?.isElectron && typeof desktop.installUpdateNow === 'function') {
      if (desktopUpdateState?.status === 'downloaded') {
        setIsInstallingDesktopUpdate(true);
        await desktop.installUpdateNow();
        return;
      }
      await checkForUpdate(true);
      return;
    }

    if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
      const apiBase = resolveOnlineApiBase(settings.onlineServerUrl);
      const bundleUrl =
        availableUpdate?.offlineBundleUrl || availableUpdate?.offlineHtmlUrl || '/api/app-update/offline-bundle';
      const result = await triggerSafeDownload(
        bundleUrl.startsWith('http') ? bundleUrl : `${apiBase}${bundleUrl}`,
        'PathoLab_Pro_Win7_Offline.html',
        'html'
      );
      if (result.ok) {
        setDownloadBanner({
          ok: true,
          text: isMr
            ? `✅ नवीन व्हर्जन (${availableUpdate?.version || 'latest'}) डाउनलोड झाले! तुमचा सर्व डेटा IndexedDB Vault मध्ये सुरक्षित आहे — नवीन HTML फाईल उघडा किंवा रिप्लेस करा.`
            : `✅ Updated bundle (${availableUpdate?.version || 'latest'}) downloaded! All lab data stays safe in IndexedDB — open or replace the offline HTML file.`,
        });
      } else {
        setDownloadBanner({
          ok: false,
          text: isMr
            ? `⚠️ थेट डाउनलोड झाले नाही (${result.error || 'Server unreachable'}). खालील GitHub Release लिंकवरून डाउनलोड करा.`
            : `⚠️ Direct download failed (${result.error || 'Server unreachable'}). Use the GitHub Release link to download.`,
        });
      }
    } else if (availableUpdate?.offlineBundleUrl || availableUpdate?.releasePageUrl) {
      // GitHub Release detected from web/mobile preview — don't endlessly reload the same preview version!
      const targetUrl =
        availableUpdate.offlineBundleUrl ||
        availableUpdate.setupExeUrl ||
        availableUpdate.releasePageUrl ||
        '';
      setDownloadBanner({
        ok: true,
        text: isMr
          ? `✅ बॅकअप Snapshot सेव्ह झाला! वेब/मोबाईल प्रिव्ह्यू रीलोड केल्याने GitHub Release (${availableUpdate.version}) आपोआप बदलत नाही — कृपया खालील "Download v${availableUpdate.version}" बटणावरून नवीन फाईल डाउनलोड करा.`
          : `✅ Safety snapshot saved! Reloading web preview cannot install GitHub Release (${availableUpdate.version}) directly — use the Download button to get the new file.`,
      });
      if (targetUrl) {
        try {
          const a = document.createElement('a');
          a.href = targetUrl;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          document.body.appendChild(a);
          a.click();
          a.remove();
        } catch {
          // link is also shown in banner below
        }
      }
    } else {
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
      } catch {}
      window.location.reload();
    }
  };

  const handleQuickDownload = async (
    e: React.MouseEvent,
    key: string,
    url: string,
    filename: string,
    kind: DownloadExpectedKind
  ) => {
    e.stopPropagation();
    setDownloadingKey(key);
    setDownloadBanner(null);
    const res = await triggerSafeDownload(url, filename, kind);
    setDownloadingKey(null);
    setShowDisplayMenu(false);
    if (res.ok) {
      setDownloadBanner({
        ok: true,
        text: isMr ? `✅ ${filename} डाऊनलोड झाले!` : `✅ Downloaded ${filename}`,
      });
      setTimeout(() => setDownloadBanner(null), 5000);
    } else {
      setDownloadBanner({
        ok: false,
        text: isMr
          ? `⚠️ ${res.error || 'डाऊनलोड अडवले'}`
          : `⚠️ ${res.error || 'Download blocked'}`,
      });
      setShowInstallModal(true);
    }
  };

  const [labDraft, setLabDraft] = useState({
    labName: settings.labName || '',
    labNameMarathi: settings.labNameMarathi || '',
    technicianName: settings.technicianName || '',
    pathologistName: settings.pathologistName || '',
    phone: settings.phone || '',
    address: settings.address || '',
    email: settings.email || '',
  });

  useEffect(() => {
    setLabDraft({
      labName: settings.labName || '',
      labNameMarathi: settings.labNameMarathi || '',
      technicianName: settings.technicianName || '',
      pathologistName: settings.pathologistName || '',
      phone: settings.phone || '',
      address: settings.address || '',
      email: settings.email || '',
    });
  }, [settings]);

  const handleSaveLabModal = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: LabSettings = {
      ...settings,
      labName: labDraft.labName.trim() || settings.labName,
      labNameMarathi: labDraft.labNameMarathi.trim() || labDraft.labName.trim() || settings.labNameMarathi,
      technicianName: labDraft.technicianName.trim(),
      pathologistName: labDraft.pathologistName.trim(),
      phone: labDraft.phone.trim(),
      address: labDraft.address.trim(),
      email: labDraft.email.trim(),
    };
    onUpdateSettings?.(updated);
    setLabEditSaved(true);
    setTimeout(() => {
      setLabEditSaved(false);
      setShowEditLabModal(false);
    }, 1000);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
        setIsFullscreen(false);
      }
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  return (
    <header className="no-print pl-chrome-bar border-b-2 shadow-xs sticky top-0 z-40">
      <div className="w-full px-3 py-1.5 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className="pl-btn-tactile min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-[#F1F5F9] text-[#152230] cursor-pointer border border-[#64748B] shrink-0 flex items-center justify-center"
              title={
                isSidebarCollapsed
                  ? isMr
                    ? 'डावा मेनू उघडा'
                    : 'Expand Menu'
                  : isMr
                  ? 'आयकॉन मेनू करा'
                  : 'Compact Icon Menu'
              }
            >
              <Menu className="w-4 h-4 text-[#0F766E]" />
            </button>
          )}
          <div className="w-8 h-8 rounded-lg bg-[#0F766E] flex items-center justify-center shadow-xs border border-[#0A4F49] shrink-0">
            <FlaskConical className="w-4 h-4 text-white" />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="font-extrabold text-sm sm:text-base tracking-tight text-[#152230] leading-tight truncate">
              {(isMr && settings.labNameMarathi) || settings.labName}
            </h1>
            <span className="hidden xl:inline text-xs font-bold text-[#334155] truncate max-w-[200px]">
              · {settings.phone}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenBillSearch && (
            <button
              type="button"
              onClick={onOpenBillSearch}
              className="pl-btn-tactile min-h-[36px] flex items-center gap-1.5 px-3 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-extrabold rounded-lg border border-[#0A4F49] cursor-pointer whitespace-nowrap"
              title={
                isMr
                  ? 'कोणत्याही तारखेचे किंवा नावाचे बिल शोधा (Alt+B)'
                  : 'Search Bills by Date, Bill No or Patient (Alt+B)'
              }
            >
              <Search className="w-4 h-4 text-teal-100" />
              <span>{isMr ? 'बिल शोधा' : 'Search Bills'}</span>
            </button>
          )}

          {/* Direct, clearly visible Update button (existing Tools menu copy kept intact) */}
          <button
            type="button"
            disabled={isCheckingUpdate}
            onClick={() => {
              if (desktopUpdateState?.status === 'downloaded') {
                setShowDesktopUpdateModal(true);
              } else {
                checkForUpdate(true);
              }
            }}
            className={`pl-btn-tactile min-h-[36px] flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs sm:text-sm font-extrabold rounded-lg border cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-70 ${
              desktopUpdateState?.status === 'downloaded'
                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 border-amber-600'
                : desktopUpdateState?.status === 'downloading'
                ? 'bg-[#1D4ED8] hover:bg-blue-700 text-white border-blue-800'
                : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
            }`}
            title={
              desktopUpdateState?.status === 'downloaded'
                ? isMr
                  ? 'नवीन अपडेट डाउनलोड झाले आहे — इन्स्टॉल करण्यासाठी क्लिक करा'
                  : 'Update ready to install — click to review and restart'
                : isMr
                ? `सॉफ्टवेअर अपडेट तपासा (सध्याचे व्हर्जन v${APP_VERSION})`
                : `Check for software updates (current v${APP_VERSION})`
            }
          >
            <RefreshCw
              className={`w-3.5 h-3.5 shrink-0 ${
                isCheckingUpdate || desktopUpdateState?.status === 'downloading'
                  ? 'animate-spin'
                  : ''
              } ${
                desktopUpdateState?.status === 'downloaded'
                  ? 'text-slate-900'
                  : desktopUpdateState?.status === 'downloading'
                  ? 'text-white'
                  : 'text-[#0F766E]'
              }`}
            />
            <span>
              {desktopUpdateState?.status === 'downloaded'
                ? isMr
                  ? 'अपडेट तयार'
                  : 'Update Ready'
                : desktopUpdateState?.status === 'downloading'
                ? `${desktopUpdateState.percent ?? 0}%`
                : isMr
                ? 'अपडेट'
                : 'Update'}
            </span>
          </button>

          {/* Live Multi-Device Cloud Sync (PC + Mobile) */}
          <button
            type="button"
            onClick={() => setShowCloudSyncModal(true)}
            className={`pl-btn-tactile min-h-[36px] flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs sm:text-sm font-extrabold rounded-lg border cursor-pointer whitespace-nowrap shrink-0 ${
              cloudUser && cloudStatus.phase === 'live'
                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border-emerald-500'
                : cloudUser && (cloudStatus.phase === 'syncing' || cloudStatus.phase === 'connecting')
                ? 'bg-sky-50 hover:bg-sky-100 text-sky-950 border-sky-400'
                : cloudUser && (cloudStatus.phase === 'error' || cloudStatus.phase === 'quota')
                ? 'bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-500'
                : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
            }`}
            title={
              cloudUser
                ? isMr
                  ? `ऑनलाइन सिंक चालू (${cloudUser.email}) — व्यवस्थापित करण्यासाठी क्लिक करा`
                  : `Cloud Sync active (${cloudUser.email}) — click to manage`
                : isMr
                ? 'मोबाईल + कॉम्प्युटर लाइव्ह ऑनलाइन सिंक सुरू करा'
                : 'Enable live Mobile + PC cloud sync'
            }
          >
            {cloudUser ? (
              <Cloud
                className={`w-3.5 h-3.5 shrink-0 ${
                  cloudStatus.phase === 'live'
                    ? 'text-emerald-700'
                    : cloudStatus.phase === 'syncing' || cloudStatus.phase === 'connecting'
                    ? 'text-sky-700 animate-pulse'
                    : 'text-amber-700'
                }`}
              />
            ) : (
              <CloudOff className="w-3.5 h-3.5 shrink-0 text-[#0F766E]" />
            )}
            <span>
              {cloudUser
                ? cloudStatus.phase === 'live'
                  ? isMr
                    ? 'लाइव्ह'
                    : 'Live'
                  : cloudStatus.phase === 'syncing'
                  ? isMr
                    ? 'सिंक...'
                    : 'Syncing...'
                  : isMr
                  ? 'सिंक'
                  : 'Sync'
                : isMr
                ? 'ऑनलाइन सिंक'
                : 'Cloud Sync'}
            </span>
            {accessPolicy.lockEnabled && (
              <Lock
                className="w-3 h-3 shrink-0 text-[#0F766E] opacity-85"
                aria-label={isMr ? 'ईमेल लॉक चालू' : 'Email lock enabled'}
              />
            )}
          </button>

          <PWAInstallButton language={language} variant="header" />

          {/* Single Unified Tools, Display & Setup Dropdown (zero features deleted, much slimmer header) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowDisplayMenu((p) => !p)}
              className={`pl-btn-tactile min-h-[36px] flex items-center gap-1.5 px-3 py-1 text-xs sm:text-sm font-extrabold rounded-lg border cursor-pointer whitespace-nowrap ${
                showDisplayMenu
                  ? 'bg-[#17324D] text-white border-[#0F172A]'
                  : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
              }`}
              title={
                isMr
                  ? 'लॅब एडिट, बारकोड, झूम, बॅकअप, यूझर गाईड आणि Windows Setup'
                  : 'Edit Lab, Barcode, Display Zoom, Backup, Guide & Setup'
              }
            >
              <Type className={`w-4 h-4 ${showDisplayMenu ? 'text-teal-200' : 'text-[#0F766E]'}`} />
              <span>{isMr ? 'टूल्स व सेटअप' : 'Tools'}</span>
              <span
                className={`hidden sm:inline text-[11px] font-mono px-1.5 py-0.5 rounded font-extrabold ${
                  showDisplayMenu
                    ? 'bg-[#0A4F49] text-teal-100'
                    : 'bg-[#E2E8F0] text-[#152230] border border-[#94A3B8]'
                }`}
              >
                {zoomPct}%
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-80" />
            </button>

            {showDisplayMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowDisplayMenu(false)} />
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 mt-2 w-80 sm:w-96 max-h-[82vh] overflow-y-auto bg-[#17324D] border-2 border-[#0F766E] rounded-2xl shadow-2xl p-4 z-50 space-y-3.5 text-white text-sm"
                >
                  {/* Quick Secondary Tools Grid */}
                  <div className="space-y-1.5 pb-3 border-b border-white/15">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-teal-200">
                      {isMr ? 'जलद साधने' : 'Quick Tools'}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowDisplayMenu(false);
                          setShowEditLabModal(true);
                        }}
                        title={isMr ? 'लॅबचे नाव, पत्ता, फोन आणि डॉक्टर माहिती बदला' : 'Edit lab name, address, phone, and doctor info'}
                        className="min-h-[36px] flex items-center gap-1.5 px-2.5 py-1.5 bg-[#1E3F60] hover:bg-[#264F77] rounded-xl text-xs font-bold border border-[#35618C] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                        <span className="truncate">{isMr ? 'लॅब माहिती बदला' : 'Edit Lab Info'}</span>
                      </button>

                      {onOpenBarcodeStudio && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowDisplayMenu(false);
                            onOpenBarcodeStudio();
                          }}
                          title={isMr ? 'सॅम्पल ट्यूबसाठी बारकोड स्टिकर्स तयार व प्रिंट करा' : 'Generate and print barcode labels for sample tubes'}
                          className="min-h-[36px] flex items-center gap-1.5 px-2.5 py-1.5 bg-[#1E3F60] hover:bg-[#264F77] rounded-xl text-xs font-bold border border-[#35618C] cursor-pointer"
                        >
                          <ScanLine className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                          <span className="truncate">{isMr ? 'बारकोड स्टुडिओ' : 'Barcode Studio'}</span>
                        </button>
                      )}

                      <PWAInstallButton
                        language={language}
                        variant="menu"
                        onActionDone={() => setShowDisplayMenu(false)}
                      />

                      <UserGuideModal
                        language={language}
                        triggerLabel={isMr ? 'वापरकर्ता मार्गदर्शिका' : 'User Guide'}
                        triggerClassName="min-h-[36px] flex items-center gap-1.5 px-2.5 py-1.5 bg-[#1E3F60] hover:bg-[#264F77] rounded-xl text-xs font-bold border border-[#35618C] cursor-pointer text-white w-full"
                      />

                      <button
                        type="button"
                        onClick={() => {
                          setShowDisplayMenu(false);
                          exportFullBackup();
                        }}
                        title={isMr ? 'सर्व रुग्ण, बिल व रिपोर्ट्सचा सुरक्षित बॅकअप डाउनलोड करा' : 'Download a full backup file of all lab data'}
                        className="min-h-[36px] flex items-center gap-1.5 px-2.5 py-1.5 bg-[#1E3F60] hover:bg-[#264F77] rounded-xl text-xs font-bold border border-[#35618C] cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                        <span className="truncate">{isMr ? 'डेटा बॅकअप' : 'JSON Backup'}</span>
                      </button>

                      {onToggleDesktopView && (
                        <button
                          type="button"
                          onClick={() => {
                            onToggleDesktopView();
                            setShowDisplayMenu(false);
                          }}
                          title={isMr ? 'संगणक किंवा मोबाईल स्क्रीनप्रमाणे मांडणी बदला' : 'Toggle desktop or compact screen layout'}
                          className={`min-h-[36px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                            isDesktopView ? 'bg-[#0F766E] border-teal-300' : 'bg-[#1E3F60] border-[#35618C]'
                          }`}
                        >
                          <MonitorDown className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{isMr ? 'संगणक दृश्य' : 'Desktop View'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          toggleFullscreen();
                          setShowDisplayMenu(false);
                        }}
                        title={isMr ? 'सॉफ्टवेअर पूर्ण स्क्रीनवर उघडा किंवा बंद करा' : 'Toggle fullscreen mode'}
                        className="min-h-[36px] flex items-center gap-1.5 px-2.5 py-1.5 bg-[#1E3F60] hover:bg-[#264F77] rounded-xl text-xs font-bold border border-[#35618C] cursor-pointer"
                      >
                        {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 shrink-0" /> : <Maximize2 className="w-3.5 h-3.5 shrink-0" />}
                        <span className="truncate">
                          {isFullscreen
                            ? isMr
                              ? 'लहान स्क्रीन'
                              : 'Exit Full'
                            : isMr
                            ? 'पूर्ण स्क्रीन'
                            : 'Fullscreen'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Screen Scale & Typography */}
                  <div className="flex items-center justify-between border-b border-white/15 pb-1.5">
                    <span className="font-extrabold text-teal-200 flex items-center gap-1.5 text-xs">
                      <Type className="w-3.5 h-3.5" />
                      <span>{isMr ? 'स्क्रीन साईज व अक्षर नियंत्रण' : 'Screen Scale & Typography'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        patchDisplay({
                          uiZoomPct: 100,
                          uiFontSizePx: 15,
                          uiLineHeight: 1.38,
                          uiFontSize: 'normal',
                        })
                      }
                      className="text-xs px-2 py-0.5 rounded bg-[#102438] hover:bg-white/15 text-teal-200 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{isMr ? 'मूळ आकार' : 'Reset'}</span>
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>{isMr ? 'स्क्रीन आकार / झूम:' : 'Screen Size / Zoom:'}</span>
                      <span className="font-mono text-teal-300">{zoomPct}%</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => patchDisplay({ uiZoomPct: Math.max(65, zoomPct - 5) })}
                        className="p-1.5 rounded-lg bg-[#102438] hover:bg-white/15 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="range"
                        min={65}
                        max={135}
                        step={1}
                        value={zoomPct}
                        onChange={(e) => patchDisplay({ uiZoomPct: Number(e.target.value) })}
                        className="flex-1 accent-teal-400 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => patchDisplay({ uiZoomPct: Math.min(135, zoomPct + 5) })}
                        className="p-1.5 rounded-lg bg-[#102438] hover:bg-white/15 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>{isMr ? 'अक्षरांचा आकार:' : 'Text Font Size (px):'}</span>
                      <span className="font-mono text-teal-300">{fontSizePx}px</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => patchDisplay({ uiFontSizePx: Math.max(12, fontSizePx - 1) })}
                        className="p-1.5 rounded-lg bg-[#102438] hover:bg-white/15 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="range"
                        min={12}
                        max={22}
                        step={0.5}
                        value={fontSizePx}
                        onChange={(e) => patchDisplay({ uiFontSizePx: Number(e.target.value) })}
                        className="flex-1 accent-teal-400 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => patchDisplay({ uiFontSizePx: Math.min(22, fontSizePx + 1) })}
                        className="p-1.5 rounded-lg bg-[#102438] hover:bg-white/15 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>{isMr ? 'ओळींमधील अंतर:' : 'Line Spacing:'}</span>
                      <span className="font-mono text-teal-300">{lineHeight.toFixed(2)}x</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          patchDisplay({
                            uiLineHeight: Math.max(1.1, Number((lineHeight - 0.05).toFixed(2))),
                          })
                        }
                        className="p-1.5 rounded-lg bg-[#102438] hover:bg-white/15 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="range"
                        min={1.1}
                        max={1.8}
                        step={0.05}
                        value={lineHeight}
                        onChange={(e) => patchDisplay({ uiLineHeight: Number(e.target.value) })}
                        className="flex-1 accent-teal-400 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          patchDisplay({
                            uiLineHeight: Math.min(1.8, Number((lineHeight + 0.05).toFixed(2))),
                          })
                        }
                        className="p-1.5 rounded-lg bg-[#102438] hover:bg-white/15 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-2 bg-[#102438] px-3 py-2 rounded-xl border border-white/15 cursor-pointer">
                    <span className="text-xs font-bold">
                      {isMr ? 'लहान सुटसुटीत चाचणी नावे' : 'Short Test Names (Hb, RBC, WBC...)'}
                    </span>
                    <input
                      type="checkbox"
                      checked={useShortTestNames}
                      onChange={(e) => patchDisplay({ useShortTestNames: e.target.checked })}
                      className="w-4 h-4 accent-teal-400"
                    />
                  </label>

                  {/* Windows Setup & Updates Section (merged here so header stays clean) */}
                  <div className="pt-2.5 border-t border-white/15 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-teal-200">
                      <span>{isMr ? 'संगणक इन्स्टॉल व अपडेट्स' : 'Windows Setup & Updates'}</span>
                      <span className="font-mono text-white/80">v{APP_VERSION}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={downloadingKey !== null}
                        onClick={(e) =>
                          handleQuickDownload(
                            e,
                            'exe',
                            `/PathoLab_Pro_Setup.exe?v=${encodeURIComponent(APP_VERSION)}`,
                            'PathoLab_Pro_Setup.exe',
                            'exe'
                          )
                        }
                        title={isMr ? 'संगणकासाठी इन्स्टॉल फाईल डाउनलोड करा' : 'Download Windows installer (Setup.exe)'}
                        className="min-h-[36px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        <MonitorDown className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{isMr ? 'सेटअप फाईल' : 'Setup.exe'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={downloadingKey !== null}
                        onClick={(e) =>
                          handleQuickDownload(
                            e,
                            'zip',
                            `/PathoLab_Pro_Windows7_Setup.zip?v=${encodeURIComponent(APP_VERSION)}`,
                            'PathoLab_Pro_Windows7_Setup.zip',
                            'zip'
                          )
                        }
                        title={isMr ? 'जुन्या संगणकासाठी संकलित सेटअप फाईल डाउनलोड करा' : 'Download packaged Windows 7 Setup ZIP'}
                        className="min-h-[36px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-[#1E3F60] hover:bg-[#264F77] disabled:opacity-60 rounded-xl text-xs font-bold border border-[#35618C] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                        <span className="truncate">{isMr ? 'सेटअप झिप' : 'Setup ZIP'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isCheckingUpdate}
                        onClick={() => {
                          setShowDisplayMenu(false);
                          checkForUpdate(true);
                        }}
                        title={isMr ? 'नवीन आवृत्ती उपलब्ध आहे का ते तपासा' : 'Check if a newer software version is available'}
                        className="min-h-[36px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-[#1E3F60] hover:bg-[#264F77] text-teal-200 rounded-xl text-xs font-bold border border-[#35618C] cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
                        <span className="truncate">{isMr ? 'अपडेट तपासा' : 'Check Updates'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowDisplayMenu(false);
                          setShowInstallModal(true);
                        }}
                        title={isMr ? 'संगणकावर सॉफ्टवेअर इन्स्टॉल करण्याची माहिती पहा' : 'View step-by-step installation guide'}
                        className="min-h-[36px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-[#1D4ED8] hover:bg-blue-700 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        <span className="truncate">{isMr ? 'इन्स्टॉल माहिती' : 'Install Guide'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          <button
            onClick={() => setLanguage(language === 'mr' ? 'en' : 'mr')}
            type="button"
            title={isMr ? 'संपूर्ण सॉफ्टवेअर इंग्रजी भाषेत बदला' : 'Switch full app language to Marathi'}
            className="pl-btn-tactile min-h-[36px] flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-[#F1F5F9] text-[#152230] text-xs font-extrabold rounded-lg border border-[#64748B] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Languages className="w-4 h-4 text-[#0F766E]" />
            <span>{language === 'mr' ? 'English' : 'मराठी'}</span>
          </button>

          {onLockScreen && settings.enableLoginLock && (
            <button
              onClick={onLockScreen}
              type="button"
              className="pl-btn-tactile min-h-[36px] px-3 rounded-lg border border-[#B45309] bg-[#FEF3C7] hover:bg-amber-200 text-[#78350F] cursor-pointer flex items-center gap-1 text-xs font-extrabold"
              title={isMr ? 'स्क्रीन लॉक करा / वापरकर्ता बदला' : 'Lock Screen / Switch User'}
            >
              <Lock className="w-4 h-4" />
              <span className="hidden lg:inline">{isMr ? 'लॉक' : 'Lock'}</span>
            </button>
          )}

          <button
            onClick={() => setActiveTab('settings')}
            type="button"
            className={`pl-btn-tactile min-h-[36px] px-3 rounded-lg border cursor-pointer flex items-center justify-center ${
              activeTab === 'settings'
                ? 'bg-[#0F766E] text-white border-[#0A4F49]'
                : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
            }`}
            title={isMr ? 'लॅब व बिलिंग सेटिंग्ज' : 'Lab Settings'}
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {downloadBanner && (
        <div
          className={`px-4 py-1.5 text-xs font-bold flex items-start justify-center gap-2 border-t max-h-24 overflow-y-auto ${
            downloadBanner.ok
              ? 'bg-emerald-950/90 text-emerald-200 border-emerald-700'
              : 'bg-rose-950/90 text-rose-200 border-rose-700'
          }`}
        >
          <span className="break-words text-center">{downloadBanner.text}</span>
          {downloadBanner.actionUrl && (
            <a
              href={downloadBanner.actionUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 px-2.5 py-0.5 rounded bg-white text-slate-900 hover:bg-slate-100 text-[11px] font-extrabold whitespace-nowrap"
            >
              {downloadBanner.actionLabel || (isMr ? 'अपडेट फाईल डाउनलोड करा' : 'Download Update')}
            </a>
          )}
          <button
            type="button"
            onClick={() => setDownloadBanner(null)}
            className="shrink-0 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {availableUpdate && dismissedUpdateVersion !== availableUpdate.version && (
        <div className="px-3 sm:px-4 py-2 bg-amber-500 text-slate-950 text-xs font-extrabold flex flex-wrap items-center justify-center gap-2 sm:gap-3 border-t border-amber-600">
          {desktopUpdateState?.status === 'downloading' ? (
            <div className="flex flex-wrap items-center justify-center gap-2 text-center">
              <span>
                {(() => {
                  const gotMb =
                    desktopUpdateState.transferredBytes && desktopUpdateState.transferredBytes > 0
                      ? (desktopUpdateState.transferredBytes / (1024 * 1024)).toFixed(1)
                      : null;
                  const totMb =
                    desktopUpdateState.totalBytes && desktopUpdateState.totalBytes > 0
                      ? (desktopUpdateState.totalBytes / (1024 * 1024)).toFixed(1)
                      : null;
                  const mbPart = gotMb && totMb ? ` (${gotMb} / ${totMb} MB)` : gotMb ? ` (${gotMb} MB)` : '';
                  const retryPart =
                    desktopUpdateState.attempt && desktopUpdateState.attempt > 1
                      ? isMr
                        ? ` · पुन्हा प्रयत्न ${desktopUpdateState.attempt}/${desktopUpdateState.maxAttempts || 3}`
                        : ` · Retry ${desktopUpdateState.attempt}/${desktopUpdateState.maxAttempts || 3}`
                      : '';
                  return isMr
                    ? `⬇️ अपडेट होत आहे: v${APP_VERSION} → v${availableUpdate.version} (${desktopUpdateState.percent ?? 0}%${mbPart}${retryPart})`
                    : `⬇️ Updating: v${APP_VERSION} → v${availableUpdate.version} (${desktopUpdateState.percent ?? 0}%${mbPart}${retryPart})`;
                })()}
              </span>
              <button
                type="button"
                onClick={() => setShowDesktopUpdateModal(true)}
                className="px-2.5 py-0.5 bg-slate-900 text-white rounded-md text-[11px] font-bold cursor-pointer"
              >
                {isMr ? 'अपडेट तपशील पहा' : 'View Changes'}
              </button>
            </div>
          ) : (
            <>
              <span className="text-center">
                {isMr
                  ? desktopUpdateState?.status === 'downloaded'
                    ? `✅ नवीन अपडेट v${availableUpdate.version} तयार आहे!`
                    : `🆕 नवीन अपडेट v${availableUpdate.version} उपलब्ध (सध्याचे: v${APP_VERSION})`
                  : desktopUpdateState?.status === 'downloaded'
                  ? `✅ Update v${availableUpdate.version} is ready!`
                  : `🆕 Update v${availableUpdate.version} available (Current: v${APP_VERSION})`}
                {availableUpdate.notes ? (
                  <span className="font-semibold opacity-90">
                    {' — '}
                    {parseUpdateNoteLines(availableUpdate.notes, availableUpdate.version)[0]}
                  </span>
                ) : null}
              </span>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowDesktopUpdateModal(true)}
                  className="px-2.5 py-1 bg-white/90 hover:bg-white text-slate-900 rounded-lg text-[11px] font-bold border border-slate-900/20 cursor-pointer"
                >
                  {isMr ? 'काय अपडेट होत आहे?' : "What's New"}
                </button>
                <button
                  type="button"
                  disabled={isInstallingDesktopUpdate}
                  onClick={handleApplyUpdate}
                  className="px-3 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3 h-3 ${isInstallingDesktopUpdate ? 'animate-spin' : ''}`} />
                  <span>
                    {desktopUpdateState?.status === 'downloaded'
                      ? isMr
                        ? 'आता अपडेट व रीस्टार्ट करा'
                        : 'Update & Restart Now'
                      : isMr
                      ? 'Snapshot जतन करून अपडेट करा'
                      : 'Save Snapshot & Update Now'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedUpdateVersion(availableUpdate.version)}
                  className="px-2 py-1 rounded-lg bg-slate-900/15 hover:bg-slate-900/25 text-slate-950 text-[11px] font-bold cursor-pointer"
                  title={isMr ? 'सध्या बंद करा' : 'Dismiss'}
                >
                  ✕
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <WindowsInstallGuide
        language={language}
        externalOpen={showInstallModal}
        onExternalClose={() => setShowInstallModal(false)}
        hideTriggerButton
      />

      {showEditLabModal && (
        <div
          onClick={() => setShowEditLabModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-[#D4DEE6] overflow-hidden text-[#263746]"
          >
            <div className="bg-[#17324D] p-4 sm:p-5 text-white flex items-center justify-between border-b border-[#102438]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                  <Edit3 className="w-5 h-5 text-teal-200" />
                </div>
                <div>
                  <h3 className="font-extrabold text-lg sm:text-xl leading-tight">
                    {isMr ? 'लॅब नाव व संपर्क माहिती बदला' : 'Edit Laboratory Details'}
                  </h3>
                  <p className="text-sm text-slate-200">
                    {isMr ? 'ही माहिती रिपोर्ट व बिलाच्या लेटरहेडवर लगेच लागू होईल' : 'Instantly updates reports and invoices'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEditLabModal(false)}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#B91C1C] hover:bg-red-700 text-white font-bold text-sm transition cursor-pointer flex items-center gap-1.5"
              >
                <X className="w-4 h-4" />
                <span>{isMr ? 'बंद करा' : 'Close'}</span>
              </button>
            </div>

            <form onSubmit={handleSaveLabModal} className="p-5 sm:p-6 space-y-4 text-base">
              <div>
                <label className="block font-bold text-[#263746] text-[15px] mb-1.5">
                  {isMr ? 'लॅबोरेटरीचे नाव (मराठी):' : 'Laboratory Name (Marathi):'}
                </label>
                <input
                  type="text"
                  value={labDraft.labNameMarathi}
                  onChange={(e) => setLabDraft({ ...labDraft, labNameMarathi: e.target.value })}
                  placeholder={isMr ? 'उदा. पवार पॅथॉलॉजी लॅबोरेटरी व डायग्नोस्टिक सेंटर' : 'e.g. Pawar Pathology Laboratory (in Marathi)'}
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base font-semibold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-[#263746] text-[15px] mb-1.5">
                  Laboratory Name (English):
                </label>
                <input
                  type="text"
                  value={labDraft.labName}
                  onChange={(e) => setLabDraft({ ...labDraft, labName: e.target.value })}
                  placeholder="e.g. Pawar Pathology Laboratory"
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base font-semibold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-[#263746] text-[15px] mb-1.5">
                    {isMr ? 'तंत्रज्ञ / ऑपरेटर नाव:' : 'Technician Name:'}
                  </label>
                  <input
                    type="text"
                    value={labDraft.technicianName}
                    onChange={(e) => setLabDraft({ ...labDraft, technicianName: e.target.value })}
                    placeholder={isMr ? 'उदा. प्रवीण पवार (DMLT, B.Sc.)' : 'e.g. Pravin Pawar (DMLT, B.Sc.)'}
                    className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#263746] text-[15px] mb-1.5">
                    {isMr ? 'पॅथॉलॉजिस्ट / डॉक्टर:' : 'Pathologist / Doctor:'}
                  </label>
                  <input
                    type="text"
                    value={labDraft.pathologistName}
                    onChange={(e) => setLabDraft({ ...labDraft, pathologistName: e.target.value })}
                    placeholder={isMr ? 'उदा. डॉ. प्रवीण पवार / कन्सल्टंट' : 'e.g. Dr. Pravin Pawar / Consultant'}
                    className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-[#263746] text-[15px] mb-1.5">
                    {isMr ? 'फोन / मोबाईल नंबर:' : 'Phone / Mobile:'}
                  </label>
                  <input
                    type="text"
                    value={labDraft.phone}
                    onChange={(e) => setLabDraft({ ...labDraft, phone: e.target.value })}
                    placeholder={isMr ? 'उदा. +91 98765 43210' : 'e.g. +91 98765 43210'}
                    className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#263746] text-[15px] mb-1.5">
                    {isMr ? 'ईमेल पत्ता:' : 'Email Address:'}
                  </label>
                  <input
                    type="email"
                    value={labDraft.email}
                    onChange={(e) => setLabDraft({ ...labDraft, email: e.target.value })}
                    placeholder="1988pravinpawar@gmail.com"
                    className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#263746] text-[15px] mb-1.5">
                  {isMr ? 'लॅबोरेटरीचा पत्ता:' : 'Laboratory Address:'}
                </label>
                <input
                  type="text"
                  value={labDraft.address}
                  onChange={(e) => setLabDraft({ ...labDraft, address: e.target.value })}
                  placeholder={isMr ? 'उदा. पवार हॉस्पिटल समोर, मेन रोड, महाराष्ट्र' : 'e.g. Opp. Pawar Hospital, Main Road, Maharashtra'}
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-[#E9EEF2]">
                <button
                  type="button"
                  onClick={() => setShowEditLabModal(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] font-bold text-base text-[#263746] transition cursor-pointer"
                >
                  {isMr ? 'रद्द करा' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="min-h-[46px] flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-black text-base shadow-md transition cursor-pointer"
                >
                  {labEditSaved ? (
                    <>
                      <Check className="w-4 h-4 text-white" />
                      <span>{isMr ? 'जतन झाले!' : 'Saved!'}</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 text-white" />
                      <span>{isMr ? 'माहिती सेव्ह करा' : 'Save Details'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {showDesktopUpdateModal && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
          onClick={() => setShowDesktopUpdateModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#D4DEE6] overflow-hidden text-[#263746]"
          >
            {(() => {
              const upStatus = desktopUpdateState?.status;
              const isReadyToInstall = upStatus === 'downloaded';
              const isDownloadingNow = upStatus === 'downloading';
              const pct = Math.min(100, Math.max(0, Math.round(desktopUpdateState?.percent ?? 0)));
              const targetVer = desktopUpdateState?.version || availableUpdate?.version || 'latest';
              const dismissForToday = () => {
                try {
                  const d = new Date();
                  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                  localStorage.setItem(
                    'patholab_update_dismissed_day',
                    JSON.stringify({ date: today, version: targetVer })
                  );
                } catch {
                  // ignore storage error
                }
                setShowDesktopUpdateModal(false);
              };
              const handleDownloadOrInstall = async () => {
                const desktop = getDesktopBridge();
                if (isReadyToInstall) {
                  await handleApplyUpdate();
                  return;
                }
                if (desktop?.isElectron && typeof desktop.downloadUpdateNow === 'function') {
                  setDesktopUpdateState((prev) => ({ ...(prev || { status: 'downloading' }), status: 'downloading', percent: 0 }));
                  await desktop.downloadUpdateNow();
                  return;
                }
                setShowDesktopUpdateModal(false);
                await handleApplyUpdate();
              };

              return (
                <>
                  <div className="bg-[#17324D] px-5 py-4 text-white flex items-center gap-3 border-b border-[#102438]">
                    <div className="w-10 h-10 rounded-xl bg-teal-500/20 border border-teal-400/40 flex items-center justify-center shrink-0">
                      <RefreshCw className={`w-5 h-5 text-teal-200 ${isDownloadingNow ? 'animate-spin' : ''}`} />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-lg leading-tight">
                        {isReadyToInstall
                          ? isMr ? 'नवीन अपडेट तयार आहे!' : 'New Update Ready to Install'
                          : isDownloadingNow
                          ? isMr ? `अपडेट डाउनलोड होत आहे (${pct}%)` : `Downloading Update (${pct}%)`
                          : isMr ? 'नवीन अपडेट आले आहे!' : 'New Update Available!'}
                      </h3>
                      <p className="text-xs text-teal-200 font-semibold mt-0.5">
                        {isMr
                          ? `सध्याचे: v${APP_VERSION}  →  नवीन: v${targetVer}`
                          : `Current: v${APP_VERSION}  →  New: v${targetVer}`}
                        {availableUpdate?.releasedAt ? ` (${availableUpdate.releasedAt})` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="p-5 space-y-3.5">
                    <p className="text-sm text-[#334155] leading-relaxed font-medium">
                      {isReadyToInstall
                        ? isMr
                          ? 'नवीन अपडेट सुरक्षितपणे डाउनलोड झाले आहे. खालील बदल लागू करण्यासाठी रीस्टार्ट करा.'
                          : 'The new update has been downloaded. Restart to apply the changes below.'
                        : isDownloadingNow
                        ? isMr
                          ? 'नवीन अपडेट डाउनलोड होत आहे. तोपर्यंत तुम्ही तुमचे काम सुरक्षितपणे चालू ठेवू शकता.'
                          : 'The new update is downloading. You can safely continue working.'
                        : isMr
                        ? `नवीन अपडेट (v${targetVer}) उपलब्ध आहे. डाउनलोड करण्यापूर्वी यात काय बदल होत आहेत ते खाली पहा:`
                        : `New update (v${targetVer}) is available. Review what is being updated below before downloading:`}
                    </p>

                    <div className="bg-[#F0F9FF] border border-[#BAE6FD] rounded-xl p-3 space-y-1.5 max-h-40 overflow-y-auto">
                      <div className="text-xs font-extrabold text-[#0C4A6E]">
                        {isDownloadingNow
                          ? isMr ? '📋 या अपडेटमध्ये काय अपडेट होत आहे:' : '📋 Currently Updating:'
                          : isMr ? '📋 या अपडेटमधील नवीन बदल / माहिती:' : "📋 What's New in This Update:"}
                      </div>
                      <ul className="space-y-1 text-xs text-[#1E3A5F] font-semibold list-disc pl-4">
                        {parseUpdateNoteLines(
                          desktopUpdateState?.notes || availableUpdate?.notes,
                          targetVer
                        ).map((line, idx) => (
                          <li key={idx} className="leading-snug">{line}</li>
                        ))}
                      </ul>
                    </div>

                    {isDownloadingNow && (
                      <div className="w-full h-2.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0F766E] transition-all duration-200"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}

                    <div className="bg-[#F0FDF4] border border-[#86EFAC] rounded-xl px-3.5 py-2.5 text-xs font-bold text-[#166534]">
                      {isMr
                        ? '🛡️ अपडेट करण्यापूर्वी सर्व सेटिंग्ज, टेस्ट बदल, प्रोफाईल व रिपोर्ट्स कायमस्वरूपी Disk Vault (PathoLabProVault) मध्ये आपोआप सेव्ह केले जातात.'
                        : '🛡️ All settings, edited tests, profiles, and reports are auto-saved to the permanent Disk Vault (PathoLabProVault) before updating.'}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={dismissForToday}
                        className="min-h-[42px] px-4 py-2 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] font-bold text-sm text-[#263746] cursor-pointer"
                      >
                        {isReadyToInstall
                          ? isMr ? 'नंतर (काम चालू ठेवा)' : 'Later (Keep Working)'
                          : isDownloadingNow
                          ? isMr ? 'लपवा (डाउनलोड चालू राहील)' : 'Hide (Keep Downloading)'
                          : isMr ? 'नंतर (डेटा वाचवा)' : 'Later (Save Data)'}
                      </button>
                      {!isDownloadingNow && (
                        <button
                          type="button"
                          disabled={isInstallingDesktopUpdate}
                          onClick={handleDownloadOrInstall}
                          className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-extrabold text-sm shadow-md cursor-pointer flex items-center gap-2 disabled:opacity-60"
                        >
                          <RefreshCw className={`w-4 h-4 ${isInstallingDesktopUpdate ? 'animate-spin' : ''}`} />
                          <span>
                            {isReadyToInstall
                              ? isInstallingDesktopUpdate
                                ? isMr ? 'रीस्टार्ट होत आहे...' : 'Restarting...'
                                : isMr ? 'आता अपडेट व रीस्टार्ट करा' : 'Update & Restart Now'
                              : isMr
                              ? 'हो, डाउनलोड करा'
                              : 'Yes, Download Now'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      <CloudSyncModal
        isOpen={showCloudSyncModal}
        onClose={() => setShowCloudSyncModal(false)}
        language={language}
      />
    </header>
  );
};
