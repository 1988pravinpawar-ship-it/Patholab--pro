import React, { useState } from 'react';
import { Lock, ShieldAlert, LogOut, RefreshCw, FlaskConical, Languages } from 'lucide-react';
import { useCloudSync } from '../contexts/CloudSyncContext';

interface AppAccessGateProps {
  children: React.ReactNode;
}

// Google email login lock is currently paused per user request so regular software opens directly.
// Set to false whenever you want to re-enable the Google email lock screen.
const EMAIL_LOCK_PAUSED = true;

export const AppAccessGate: React.FC<AppAccessGateProps> = ({ children }) => {
  if (EMAIL_LOCK_PAUSED) {
    return <>{children}</>;
  }
  return <AppAccessGateInner>{children}</AppAccessGateInner>;
};

const AppAccessGateInner: React.FC<AppAccessGateProps> = ({ children }) => {
  const {
    authReady,
    user,
    status,
    accessPolicy,
    isAccessAllowed,
    isAccessChecking,
    signInWithGoogle,
    signInWithRedirectGoogle,
    switchGoogleAccount,
    signOutCloud,
  } = useCloudSync();

  const [lang, setLang] = useState<'mr' | 'en'>(() => {
    try {
      return localStorage.getItem('patholab_language_v1') === 'mr' ? 'mr' : 'en';
    } catch {
      return 'en';
    }
  });
  const isMr = lang === 'mr';

  const toggleLanguage = () => {
    const next = isMr ? 'en' : 'mr';
    setLang(next);
    try {
      localStorage.setItem('patholab_language_v1', next);
    } catch {
      // ignore
    }
  };

  // If the owner turned OFF the email lock, open the app directly with zero login prompt.
  if (!accessPolicy.lockEnabled) {
    return <>{children}</>;
  }

  // While Firebase verifies persisted login session, show a brief calm splash screen.
  if (!authReady || (user && isAccessChecking)) {
    return (
      <div className="min-h-screen bg-[#17324D] text-white flex items-center justify-center p-4 font-['Mukta']">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#0F766E] border border-teal-300 flex items-center justify-center shadow-lg">
            <FlaskConical className="w-6 h-6 text-white" />
          </div>
          <div className="text-base font-black tracking-wide">PathoLab Pro</div>
          <div className="flex items-center gap-2 text-xs text-teal-100 font-semibold">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            <span>{isMr ? 'सुरक्षित प्रवेश तपासत आहे...' : 'Verifying secure access...'}</span>
          </div>
        </div>
      </div>
    );
  }

  // Authorized user -> render full app normally.
  if (user && isAccessAllowed) {
    return <>{children}</>;
  }

  const isBusy = status.phase === 'connecting';
  const isUnauthorizedUser = Boolean(user && !isAccessAllowed);

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F2439] via-[#17324D] to-[#0F4C4C] text-white flex items-center justify-center p-4 font-['Mukta']">
      <div className="w-full max-w-md bg-white text-slate-900 rounded-3xl shadow-2xl border-2 border-[#0F766E] overflow-hidden">
        {/* Top Brand Bar */}
        <div className="px-5 py-4 bg-[#17324D] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#0F766E] border border-teal-300 flex items-center justify-center shrink-0">
              {isUnauthorizedUser ? (
                <ShieldAlert className="w-5 h-5 text-amber-200" />
              ) : (
                <Lock className="w-5 h-5 text-teal-100" />
              )}
            </div>
            <div>
              <h1 className="text-base font-black leading-tight">PathoLab Pro</h1>
              <p className="text-[11px] text-teal-200 font-semibold">
                {isMr ? 'सुरक्षित ईमेल लॉक' : 'Authorized Email Lock'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleLanguage}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#234A70] hover:bg-[#2E5C8A] text-[11px] font-bold text-white cursor-pointer border border-white/15"
          >
            <Languages className="w-3.5 h-3.5" />
            <span>{isMr ? 'EN' : 'मराठी'}</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4">
          {!isUnauthorizedUser ? (
            <>
              <div className="space-y-1.5 text-center">
                <h2 className="text-lg font-black text-slate-900">
                  {isMr ? 'लॅब सॉफ्टवेअर उघडण्यासाठी लॉगिन करा' : 'Sign in to Open Lab Software'}
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isMr
                    ? 'हे ॲप फक्त अधिकृत Google ईमेलनेच उघडेल. इतर कोणीही तुमचे सॉफ्टवेअर किंवा डेटा उघडू शकणार नाही.'
                    : 'This app opens only with the authorized Google email account. Unauthorized users cannot access your lab software or data.'}
                </p>
              </div>

              {status.errorMessage && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold break-words">
                  {status.errorMessage}
                </div>
              )}

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void signInWithGoogle()}
                className="w-full min-h-[48px] px-4 py-3 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white rounded-2xl font-extrabold text-sm flex items-center justify-center gap-2.5 shadow-md cursor-pointer transition"
              >
                {isBusy ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Lock className="w-4 h-4" />
                )}
                <span>
                  {isBusy
                    ? isMr
                      ? 'लॉगिन होत आहे...'
                      : 'Signing in...'
                    : isMr
                    ? 'Google ईमेलने लॉगिन करा'
                    : 'Sign in with Google Email'}
                </span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void signInWithRedirectGoogle()}
                className="w-full min-h-[38px] px-4 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-800 border border-slate-300 rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <span>
                  {isMr
                    ? 'पॉपअप बंद असल्यास: थेट लॉगिन करा'
                    : 'Popup blocked? Direct Sign-In'}
                </span>
              </button>

              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                {isMr
                  ? 'एकदा लॉगिन केल्यानंतर इंटरनेट नसतानाही या डिव्हाइसवर ॲप उघडता येईल आणि आतील सेटिंग्जमधून लॉक काढता किंवा ईमेल बदलता येईल.'
                  : 'Once signed in, this device remembers your session offline. You can disable the lock or change the email anytime from Cloud Sync settings.'}
              </p>
            </>
          ) : (
            <>
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-1.5 text-center">
                <div className="text-sm font-black text-amber-950">
                  {isMr ? 'या ईमेलला परवानगी नाही' : 'Access Not Authorized'}
                </div>
                <div className="text-xs font-bold text-amber-900 break-all">{user?.email}</div>
                <p className="text-xs text-amber-800 leading-relaxed pt-1">
                  {isMr
                    ? 'कृपया अधिकृत Google ईमेल खात्याने लॉगिन करा. तुमचा सर्व लॅब डेटा पूर्णपणे सुरक्षित आहे.'
                    : 'Please sign in with the authorized Google email account. All lab data remains safely protected.'}
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void switchGoogleAccount()}
                  className="w-full min-h-[44px] px-4 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`} />
                  <span>{isMr ? 'दुसऱ्या Google खात्याने लॉगिन करा' : 'Sign in with Another Google Account'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void signOutCloud()}
                  className="w-full min-h-[40px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{isMr ? 'लॉग आउट' : 'Sign Out'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
