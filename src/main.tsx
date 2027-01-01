import { Component, ErrorInfo, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {
  hydrateLocalStorageFromDesktopVaultSync,
  installPersistentVaultAutoSync,
} from './utils/persistentVault';
import { installPermanentAutoCapitalizeRule } from './utils/autoCapitalize';
import {
  PERMANENT_NO_AUTO_DELETE_RULE_KEY,
  PERMANENT_NO_AUTO_DELETE_VALUE,
  requestPersistentBrowserStorage,
} from './utils/storageKeys';
import { runCoreSelfCheckAndRepair } from './core/coreSystemPolicy';
import {
  buildDiagnosticReportText,
  downloadDiagnosticReportFile,
  getErrorReportGuidance,
  installOfflineErrorListeners,
  recordOfflineError,
} from './core/offlineErrorQueue';
import { safeCopyText } from './utils/safeClipboard';
import { CloudSyncProvider } from './contexts/CloudSyncContext';
import { AppAccessGate } from './components/AppAccessGate';

// Hydrate 100% of settings, tests, profiles, shortcuts, doctors & reports BEFORE React reads localStorage
hydrateLocalStorageFromDesktopVaultSync();
installPersistentVaultAutoSync();
void requestPersistentBrowserStorage();
// Permanently enforce immutable core rule: NO report or bill is EVER auto-deleted
try {
  if (typeof localStorage !== 'undefined' && localStorage.getItem(PERMANENT_NO_AUTO_DELETE_RULE_KEY) !== PERMANENT_NO_AUTO_DELETE_VALUE) {
    localStorage.setItem(PERMANENT_NO_AUTO_DELETE_RULE_KEY, PERMANENT_NO_AUTO_DELETE_VALUE);
  }
} catch {
  // non-fatal
}
// Permanently capitalize the first letter of every word typed anywhere in the software
installPermanentAutoCapitalizeRule();
// Capture runtime errors 100% offline & auto-repair corrupted core configs safely (never touches patient data)
installOfflineErrorListeners();
runCoreSelfCheckAndRepair();

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('PathoLab Pro ErrorBoundary caught an error:', error, errorInfo);
    recordOfflineError('ErrorBoundary', error, errorInfo?.componentStack || undefined);
  }

  private handleReset = () => {
    try {
      // Clear potentially corrupt session data
      sessionStorage.clear();
    } catch (e) {}
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      let lang: 'mr' | 'en' = 'mr';
      try {
        if (typeof localStorage !== 'undefined' && localStorage.getItem('patholab_language_v1') === 'en') {
          lang = 'en';
        }
      } catch {}
      const guide = getErrorReportGuidance(lang);
      return (
        <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-4 sm:p-6 font-['Mukta']">
          <div className="max-w-lg w-full bg-slate-800 p-5 sm:p-6 rounded-2xl border border-slate-700 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 mx-auto rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center font-bold text-xl">
              !
            </div>
            <h2 className="text-lg font-bold">
              {lang === 'en'
                ? `${guide.versionLabel} - Unable to load app`
                : `${guide.versionLabel} - ॲप लोड करण्यात अडचण आली`}
            </h2>
            <p className="text-xs text-slate-300">
              {lang === 'en'
                ? 'Please refresh below. All existing patient, test & billing data remains 100% safe.'
                : 'कृपया खालील बटण दाबून ॲप रिफ्रेश करा. तुमचा आधीचा डेटा (रुग्ण, चाचण्या व बिले) १००% सुरक्षित राहील.'}
            </p>
            {this.state.error && (
              <pre className="text-[10px] bg-slate-950 p-2.5 rounded-lg text-rose-300 font-mono text-left overflow-x-auto max-h-28">
                {this.state.error.message}
              </pre>
            )}
            <div className="bg-slate-900/80 border border-teal-500/40 rounded-xl p-3 text-left space-y-1.5">
              <div className="text-xs font-extrabold text-teal-300">{guide.title}</div>
              <div className="space-y-1 text-[11px] text-slate-200 leading-relaxed">
                {guide.steps.map((s) => (
                  <div key={s}>{s}</div>
                ))}
              </div>
              <div className="text-[10px] text-emerald-300 pt-1">{guide.privacyNote}</div>
            </div>
            <div className="space-y-2 pt-1">
              <button
                onClick={this.handleReset}
                className="w-full py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs rounded-xl transition cursor-pointer shadow-md"
              >
                {lang === 'en' ? '🔄 Reload App' : '🔄 ॲप रिफ्रेश करा (Reload App)'}
              </button>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  onClick={async () => {
                    const ok = await safeCopyText(buildDiagnosticReportText());
                    if (!ok) downloadDiagnosticReportFile();
                  }}
                  className="w-full py-2 bg-slate-700 hover:bg-slate-600 text-white font-semibold text-xs rounded-xl transition cursor-pointer"
                >
                  {lang === 'en' ? '📋 Copy Error Report' : '📋 एरर रिपोर्ट कॉपी'}
                </button>
                <button
                  onClick={() => downloadDiagnosticReportFile()}
                  className="w-full py-2 bg-teal-700 hover:bg-teal-600 text-white font-semibold text-xs rounded-xl transition cursor-pointer"
                >
                  {lang === 'en' ? '📥 Download JSON' : '📥 JSON डाउनलोड'}
                </button>
              </div>
              <button
                onClick={() => {
                  try {
                    sessionStorage.clear();
                    if ('serviceWorker' in navigator) {
                      navigator.serviceWorker.getRegistrations().then((regs) => {
                        regs.forEach((r) => r.unregister());
                      });
                    }
                    if ('caches' in window && caches?.keys) {
                      caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)));
                    }
                  } catch (e) {}
                  window.location.reload();
                }}
                className="w-full py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold text-xs rounded-xl transition cursor-pointer"
              >
                🧹 कॅशे क्लिअर करून पुन्हा उघडा (डेटा सुरक्षित राहील)
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

try {
  (window as unknown as { __PATHOLAB_BOOTED__?: boolean }).__PATHOLAB_BOOTED__ = true;
} catch (e) {}

// VitePWA automatically injects /registerSW.js in dev & build (stripped in offline HTML)
const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <ErrorBoundary>
      <CloudSyncProvider>
        <AppAccessGate>
          <App />
        </AppAccessGate>
      </CloudSyncProvider>
    </ErrorBoundary>
  );
}
