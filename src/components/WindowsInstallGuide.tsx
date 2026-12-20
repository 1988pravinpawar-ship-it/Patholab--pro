import React, { useState } from 'react';
import {
  X,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Download,
  MonitorDown,
  Save,
} from 'lucide-react';
import { triggerSafeDownload, DownloadExpectedKind } from '../utils/downloadHelper';
import { exportFullBackup } from '../utils/storage';
import { APP_VERSION } from '../utils/appVersion';

interface WindowsInstallGuideProps {
  language: 'mr' | 'en';
  externalOpen?: boolean;
  onExternalClose?: () => void;
  hideTriggerButton?: boolean;
}

export const WindowsInstallGuide: React.FC<WindowsInstallGuideProps> = ({
  language,
  externalOpen,
  onExternalClose,
  hideTriggerButton = false,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [showExtra, setShowExtra] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
    fallbackUrl?: string;
    fallbackFilename?: string;
  } | null>(null);

  const isMr = language === 'mr';
  const isOpen = externalOpen === undefined ? internalOpen : externalOpen;

  const closeModal = () => {
    setStatusMessage(null);
    onExternalClose?.();
    setInternalOpen(false);
  };

  React.useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    if (isOpen) window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen]);

  const handleDownload = async (
    key: string,
    url: string,
    filename: string,
    expectedKind: DownloadExpectedKind
  ) => {
    setDownloadingKey(key);
    setStatusMessage(null);
    const res = await triggerSafeDownload(url, filename, expectedKind);
    setDownloadingKey(null);
    if (res.ok) {
      const kb = res.sizeBytes ? `${Math.round(res.sizeBytes / 1024)} KB` : '';
      setStatusMessage({
        type: 'ok',
        text: isMr
          ? `✅ "${filename}" (${kb}) डाऊनलोड झाले! आता या फाईलवर फक्त डबल-क्लिक करा — सेटअप आपोआप पूर्ण होऊन Desktop आयकॉन बनेल व ॲप उघडेल.`
          : `✅ Downloaded "${filename}" (${kb})! Double-click to complete 1-click install and launch PathoLab Pro.`,
      });
    } else {
      setStatusMessage({
        type: 'err',
        text: isMr
          ? `⚠️ ${res.error || 'डाऊनलोड अडवले.'} कृपया खालील थेट बटणाने किंवा "Setup ZIP" डाऊनलोड करा.`
          : `⚠️ ${res.error || 'Download blocked.'} Use the direct link or Setup ZIP below.`,
        fallbackUrl: url,
        fallbackFilename: filename,
      });
    }
  };

  return (
    <>
      {!hideTriggerButton && (
        <button
          type="button"
          onClick={() => setInternalOpen(true)}
          title={isMr ? '१-क्लिक Windows Setup.exe डाऊनलोड करा' : 'Download 1-Click Windows Setup.exe'}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow-sm transition border border-emerald-400/40 cursor-pointer"
        >
          <MonitorDown className="w-4 h-4 text-emerald-100" />
          <span>{isMr ? '1-Click Setup.exe डाऊनलोड' : '1-Click Setup.exe'}</span>
        </button>
      )}

      {isOpen && (
        <div
          onClick={closeModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden text-slate-800 my-auto"
          >
            <div className="bg-gradient-to-r from-slate-900 via-emerald-900 to-sky-900 p-4 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/15 rounded-xl">
                  <MonitorDown className="w-6 h-6 text-emerald-300" />
                </div>
                <div>
                  <h3 className="font-bold text-base leading-tight">
                    {isMr
                      ? 'PathoLab Pro — १-क्लिक Windows Setup (.EXE)'
                      : 'PathoLab Pro — 1-Click Windows Setup (.EXE)'}
                  </h3>
                  <p className="text-xs text-emerald-200">
                    {isMr
                      ? 'Windows 7 / 8 / 10 / 11 • ब्राउझर किंवा मल्टी-विंडो शिवाय थेट डेस्कटॉप ॲप'
                      : 'Windows 7 / 8 / 10 / 11 • Self-extracting native desktop installer'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="flex items-center gap-1 px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
                <span>{isMr ? 'बंद करा' : 'Close'}</span>
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 text-sm max-h-[82vh] overflow-y-auto">
              {statusMessage && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold flex flex-col gap-2 border ${
                    statusMessage.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                      : 'bg-rose-50 border-rose-300 text-rose-950'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {statusMessage.type === 'err' ? (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    )}
                    <span>{statusMessage.text}</span>
                  </div>
                  {statusMessage.fallbackUrl && (
                    <a
                      href={statusMessage.fallbackUrl}
                      download={statusMessage.fallbackFilename || 'PathoLab_Pro_Setup.exe'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-bold w-fit no-underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isMr ? 'नवीन टॅबमधून थेट डाऊनलोड करा' : 'Direct Download in New Tab'}</span>
                    </a>
                  )}
                </div>
              )}

              <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-emerald-950 text-sm">
                    {isMr ? '१-क्लिक पूर्ण सेटअप (सर्वात सोपे व खात्रीशीर)' : '1-Click Complete Setup (Recommended)'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-bold">
                    v{APP_VERSION} • WIN 7–11
                  </span>
                </div>

                <button
                  type="button"
                  disabled={downloadingKey !== null}
                  onClick={() =>
                    handleDownload('setup-exe', '/PathoLab_Pro_Setup.exe', 'PathoLab_Pro_Setup.exe', 'exe')
                  }
                  className="w-full py-3.5 px-4 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-black rounded-xl text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition"
                >
                  {downloadingKey === 'setup-exe' ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Download className="w-5 h-5" />
                  )}
                  <span>
                    {downloadingKey === 'setup-exe'
                      ? isMr
                        ? 'PathoLab_Pro_Setup.exe डाऊनलोड होत आहे...'
                        : 'Downloading PathoLab_Pro_Setup.exe...'
                      : isMr
                      ? 'PathoLab_Pro_Setup.exe डाऊनलोड करा (१-क्लिक Setup)'
                      : 'Download PathoLab_Pro_Setup.exe (1-Click Setup)'}
                  </span>
                </button>

                <ol className="list-decimal list-inside space-y-1.5 text-xs text-emerald-950 bg-white/85 p-3 rounded-xl border border-emerald-200">
                  <li>
                    {isMr
                      ? 'वरच्या हिरव्या बटणावर क्लिक करून PathoLab_Pro_Setup.exe डाऊनलोड करा.'
                      : 'Click the green button above to download PathoLab_Pro_Setup.exe.'}
                  </li>
                  <li>
                    {isMr
                      ? 'डाऊनलोड झालेल्या PathoLab_Pro_Setup.exe वर डबल-क्लिक करा — कोणतीही Next/Extract प्रोसेस न करता आपोआप इन्स्टॉल होईल.'
                      : 'Double-click PathoLab_Pro_Setup.exe — installs automatically with zero extra prompts or CMD windows.'}
                  </li>
                  <li>
                    {isMr
                      ? 'Desktop व Start Menu मध्ये "PathoLab Pro" आयकॉन तयार होईल व लगेच एकच स्वच्छ स्वतंत्र विंडो उघडेल (तुमचा जुना डेटा कधीही डिलीट होणार नाही).'
                      : 'Desktop & Start Menu shortcuts are created and a single clean PathoLab Pro window opens immediately (existing data stays safe).'}
                  </li>
                </ol>
              </div>

              <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-sky-950">
                  {isMr
                    ? 'जर Chrome ने थेट .EXE फाईल अडवली (किंवा पेन-ड्राईव्हवर ठेवायची असेल), तर हे Setup ZIP वापरा:'
                    : 'If Chrome warns on direct .EXE download (or for Pen-Drive storage), use Setup ZIP:'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() =>
                      handleDownload(
                        'setup-zip',
                        '/PathoLab_Pro_Windows7_Setup.zip',
                        'PathoLab_Pro_Windows7_Setup.zip',
                        'zip'
                      )
                    }
                    className="py-2.5 px-3 bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    {downloadingKey === 'setup-zip' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>{isMr ? 'Setup.exe ZIP डाऊनलोड (.ZIP)' : 'Download Setup ZIP'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      exportFullBackup();
                      setStatusMessage({
                        type: 'ok',
                        text: isMr
                          ? '✅ संपूर्ण लॅब डेटा बॅकअप (.json) डाऊनलोड झाला! इन्स्टॉल केलेल्या ॲपमध्ये Settings / Governance → Restore मधून परत घेता येईल.'
                          : '✅ Full data backup (.json) downloaded! Restore it inside the installed desktop app.',
                      });
                    }}
                    className="py-2.5 px-3 bg-white hover:bg-sky-100 border border-sky-400 text-sky-900 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-4 h-4 text-sky-700" />
                    <span>{isMr ? 'संपूर्ण डेटा बॅकअप (.JSON)' : 'Backup Lab Data (.JSON)'}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <a
                  href="/PathoLab_Pro_Setup.exe"
                  download="PathoLab_Pro_Setup.exe"
                  className="text-emerald-700 hover:underline font-bold"
                >
                  {isMr ? 'थेट .EXE लिंक (Direct Link)' : 'Direct .EXE Link'}
                </a>
                <button
                  type="button"
                  onClick={() => setShowExtra((p) => !p)}
                  className="text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                >
                  {showExtra
                    ? isMr
                      ? 'इतर फाईल्स लपवा ▲'
                      : 'Hide extra files ▲'
                    : isMr
                    ? 'सिंगल HTML / पोर्टेबल फाईल्स ▼'
                    : 'Single HTML / Portable files ▼'}
                </button>
              </div>

              {showExtra && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap gap-2 text-xs">
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() =>
                      handleDownload(
                        'single-html',
                        '/PathoLab_Pro_Win7_Offline.html',
                        'PathoLab_Pro_Win7_Offline.html',
                        'html'
                      )
                    }
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PathoLab_Pro_Win7_Offline.html</span>
                  </button>
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() =>
                      handleDownload(
                        'portable-zip',
                        '/PathoLab_Pro_ProgramFiles_Portable.zip',
                        'PathoLab_Pro_ProgramFiles_Portable.zip',
                        'zip'
                      )
                    }
                    className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-lg font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PathoLab_Pro_ProgramFiles_Portable.zip</span>
                  </button>
                </div>
              )}
            </div>

            <div className="p-3 bg-slate-100 border-t border-slate-200 flex items-center justify-end">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-lg transition cursor-pointer"
              >
                {isMr ? 'बंद करा (Close)' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
