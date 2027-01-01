import React, { useState } from 'react';
import { Smartphone, Download, X, ExternalLink, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  language: 'mr' | 'en';
  variant?: 'menu' | 'header';
  onActionDone?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  language,
  variant = 'header',
  onActionDone,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const isMr = language === 'mr';

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        onActionDone?.();
        return;
      }
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'menu' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="min-h-[36px] flex items-center gap-1.5 px-2.5 py-1.5 bg-[#0F766E] hover:bg-[#115E59] rounded-xl text-xs font-bold border border-teal-300 cursor-pointer text-white w-full"
          title={isMr ? 'Android किंवा मोबाईलवर ॲप म्हणून इन्स्टॉल करा' : 'Install as Android / Mobile App'}
        >
          <Smartphone className="w-3.5 h-3.5 text-teal-100 shrink-0" />
          <span className="truncate">
            {isMr ? 'अँड्रॉइड / मोबाईल ॲप' : 'Install Mobile App'}
          </span>
        </button>
      ) : (
        isInstallable && (
          <button
            type="button"
            onClick={() => void handleClick()}
            className="pl-btn-tactile min-h-[36px] flex items-center gap-1.5 px-2.5 sm:px-3 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-extrabold rounded-lg border border-[#0A4F49] cursor-pointer whitespace-nowrap shrink-0"
            title={isMr ? 'मोबाईल / Android वर ॲप इन्स्टॉल करा' : 'Install as Android / Mobile App'}
          >
            <Download className="w-3.5 h-3.5 text-teal-100 shrink-0" />
            <span>{isMr ? 'ॲप इन्स्टॉल' : 'Install App'}</span>
          </button>
        )
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-[110] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl border-2 border-[#0F766E] shadow-2xl overflow-hidden text-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#F0FDFA] border-b border-teal-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-[#0F766E] text-white">
                  <Smartphone className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-black text-slate-900">
                  {isIOS
                    ? isMr
                      ? 'iPhone / iPad वर ॲप इन्स्टॉल करा'
                      : 'Install on iPhone / iPad'
                    : isMr
                    ? 'Android मोबाईल ॲप तयार व इन्स्टॉल करा'
                    : 'Install / Build Android App'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 rounded-lg hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs leading-relaxed text-slate-700">
              {isIOS ? (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                  <p>
                    {isMr
                      ? '1. Safari ब्राउझरमध्ये खालील Share (शेअर) बटण दाबा.'
                      : '1. Tap the Share button in Safari.'}
                  </p>
                  <p>
                    {isMr
                      ? '2. खाली स्क्रोल करून "Add to Home Screen" निवडा.'
                      : '2. Scroll down and tap "Add to Home Screen".'}
                  </p>
                  <p>
                    {isMr
                      ? '3. "Add" दाबल्यावर PathoLab Pro ॲप होम स्क्रीनवर येईल.'
                      : '3. Tap "Add" to place PathoLab Pro on your home screen.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-1.5">
                    <div className="font-black text-emerald-950 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      <span>
                        {isMr ? 'पद्धत १: थेट Android फोनवर इन्स्टॉल (सर्वात सोपे व मोफत)' : 'Option 1: Direct Android Install (Easiest & Free)'}
                      </span>
                    </div>
                    <p>
                      {isMr
                        ? '1. पब्लिश केलेली ॲपची लिंक Android फोनवर Chrome मध्ये उघडा.'
                        : '1. Open the published app URL in Chrome on your Android phone.'}
                    </p>
                    <p>
                      {isMr
                        ? '2. वर उजवीकडील तीन डॉट्स (⋮) वर क्लिक करा.'
                        : '2. Tap the three-dot menu (⋮) in the top right.'}
                    </p>
                    <p>
                      {isMr
                        ? '3. "Install app" किंवा "Add to Home screen" निवडा — PathoLab Pro खऱ्या Android ॲपसारखे इन्स्टॉल होईल!'
                        : '3. Tap "Install app" or "Add to Home screen" — PathoLab Pro installs like a native Android app!'}
                    </p>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                    <div className="font-black text-slate-900">
                      {isMr ? 'पद्धत २: स्वतंत्र Android .APK फाईल तयार करा (PWABuilder)' : 'Option 2: Generate a Standalone .APK File (PWABuilder)'}
                    </div>
                    <p>
                      {isMr
                        ? 'पब्लिश केलेली लिंक PWABuilder वेबसाइटवर पेस्ट करून "Package for Stores → Android" निवडल्यास तुम्हाला मोफत .apk / .aab फाईल डाउनलोड मिळते.'
                        : 'Paste your published HTTPS URL into PWABuilder, choose Android, and download your free signed .apk / .aab package.'}
                    </p>
                    <a
                      href="https://www.pwabuilder.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-[#0F766E] hover:underline pt-1"
                    >
                      <span>{isMr ? 'PWABuilder उघडा' : 'Open PWABuilder'}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </>
              )}

              <p className="text-[11px] text-slate-500">
                {isMr
                  ? 'टीप: मोबाईल आणि कॉम्प्युटरवर एकच डेटा हवा असल्यास दोन्ही ॲप्समध्ये वरच्या "ऑनलाइन सिंक" बटणाने एकाच Google ईमेलने लॉगिन करा.'
                  : 'Tip: Sign in with the same Google email via "Cloud Sync" on both mobile and PC for live simultaneous sync.'}
              </p>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[40px] bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl cursor-pointer"
              >
                {isMr ? 'बंद करा' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
