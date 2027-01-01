import React, { useEffect, useState } from 'react';
import {
  Cloud,
  CloudOff,
  RefreshCw,
  LogOut,
  X,
  CheckCircle2,
  AlertTriangle,
  Smartphone,
  Monitor,
  Lock,
  Unlock,
  Mail,
} from 'lucide-react';
import { useCloudSync } from '../contexts/CloudSyncContext';
import { DEFAULT_OWNER_EMAIL, isValidEmail, normalizeEmail } from '../services/accessLockService';

interface CloudSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: 'mr' | 'en';
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({ isOpen, onClose, language }) => {
  const {
    user,
    status,
    quotaUpgradeUrl,
    accessPolicy,
    canManageAccessPolicy,
    signInWithGoogle,
    switchGoogleAccount,
    signOutCloud,
    syncNow,
    updateAccessPolicy,
  } = useCloudSync();
  const isMr = language === 'mr';

  const [emailInput, setEmailInput] = useState(accessPolicy.allowedEmail || DEFAULT_OWNER_EMAIL);
  const [policyBusy, setPolicyBusy] = useState(false);
  const [policyMsg, setPolicyMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setEmailInput(accessPolicy.allowedEmail || DEFAULT_OWNER_EMAIL);
      setPolicyMsg(null);
    }
  }, [isOpen, accessPolicy.allowedEmail]);

  if (!isOpen) return null;

  const formattedLastSync = (() => {
    if (!status.lastSyncedAt) return isMr ? 'अजून सिंक झाले नाही' : 'Not synced yet';
    try {
      return new Date(status.lastSyncedAt).toLocaleTimeString(isMr ? 'mr-IN' : 'en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return status.lastSyncedAt;
    }
  })();

  const isLive = status.phase === 'live';
  const isBusy = status.phase === 'connecting' || status.phase === 'syncing';

  const handleToggleLock = async () => {
    setPolicyMsg(null);
    setPolicyBusy(true);
    try {
      const nextLock = !accessPolicy.lockEnabled;
      const targetEmail = isValidEmail(emailInput)
        ? normalizeEmail(emailInput)
        : accessPolicy.allowedEmail || DEFAULT_OWNER_EMAIL;
      await updateAccessPolicy({ lockEnabled: nextLock, allowedEmail: targetEmail });
      setPolicyMsg({
        type: 'ok',
        text: nextLock
          ? isMr
            ? 'ईमेल लॉक चालू केला आहे. आता फक्त अधिकृत ईमेलनेच ॲप उघडेल.'
            : 'Email lock enabled. Only the authorized email can open the app.'
          : isMr
          ? 'ईमेल लॉक काढला आहे. आता कोणालाही लॉगिनशिवाय ॲप उघडता येईल.'
          : 'Email lock disabled. The app now opens without requiring email lock.',
      });
    } catch (err) {
      setPolicyMsg({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : isMr
            ? 'लॉक सेटिंग सेव्ह करताना अडचण आली.'
            : 'Failed to update lock setting.',
      });
    } finally {
      setPolicyBusy(false);
    }
  };

  const handleSaveEmail = async () => {
    const cleaned = normalizeEmail(emailInput);
    if (!isValidEmail(cleaned)) {
      setPolicyMsg({
        type: 'err',
        text: isMr ? 'कृपया योग्य Gmail / Email पत्ता टाका.' : 'Please enter a valid email address.',
      });
      return;
    }
    setPolicyMsg(null);
    setPolicyBusy(true);
    try {
      await updateAccessPolicy({ lockEnabled: accessPolicy.lockEnabled, allowedEmail: cleaned });
      setPolicyMsg({
        type: 'ok',
        text: isMr
          ? `अधिकृत ईमेल "${cleaned}" सेव्ह झाला! आता खालील बटणाने त्या ईमेलने लॉगिन व सिंक करू शकता.`
          : `Authorized email updated to "${cleaned}". You can now switch account below to sync.`,
      });
    } catch (err) {
      setPolicyMsg({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : isMr
            ? 'ईमेल सेव्ह करताना अडचण आली.'
            : 'Failed to save authorized email.',
      });
    } finally {
      setPolicyBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-white w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border-2 border-[#0F766E] shadow-2xl text-slate-900">
        {/* Header */}
        <div className="px-4 py-3 bg-[#F0FDFA] border-b border-teal-200 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#0F766E] text-white">
              {user && isLive ? <Cloud className="w-4 h-4" /> : <CloudOff className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                {isMr ? 'लाइव्ह ऑनलाइन सिंक व ईमेल लॉक' : 'Cloud Sync & Email Lock'}
              </h3>
              <p className="text-[11px] font-semibold text-slate-600">
                {isMr ? 'मोबाईल + कॉम्प्युटर सिंक आणि लॉक व्यवस्थापन' : 'Multi-device sync & authorized email lock'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 text-xs">
          {!user ? (
            <>
              <div className="flex items-center justify-center gap-4 py-2 text-slate-700">
                <div className="flex flex-col items-center gap-1">
                  <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200">
                    <Monitor className="w-6 h-6 text-[#0F766E]" />
                  </div>
                  <span className="text-[11px] font-bold">{isMr ? 'कॉम्प्युटर' : 'PC'}</span>
                </div>
                <RefreshCw className="w-5 h-5 text-teal-600" />
                <div className="flex flex-col items-center gap-1">
                  <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200">
                    <Smartphone className="w-6 h-6 text-[#0F766E]" />
                  </div>
                  <span className="text-[11px] font-bold">{isMr ? 'मोबाईल' : 'Mobile'}</span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5 text-slate-700 leading-relaxed">
                <p className="font-bold text-slate-900">
                  {isMr ? 'हे कसे काम करते:' : 'How it works:'}
                </p>
                <p>
                  {isMr
                    ? '• कॉम्प्युटर आणि मोबाईलवर एकाच Google ईमेलने लॉगिन करा.'
                    : '• Sign in with the same Google email on both PC and mobile.'}
                </p>
                <p>
                  {isMr
                    ? '• दोन्ही ठिकाणी एकाच वेळी वेगवेगळे रुग्ण/बिल भरले तरी कोणताही डेटा ओव्हरराईट होणार नाही.'
                    : '• Enter different patients on both devices simultaneously without overwriting.'}
                </p>
                <p>
                  {isMr
                    ? '• लॉगिन केल्यावर तुम्ही इथूनच ईमेल लॉक चालू/बंद करू शकता किंवा दुसरा ईमेल जोडू शकता.'
                    : '• After signing in, you can enable/disable the email lock or switch emails here.'}
                </p>
              </div>

              {status.errorMessage && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="break-words">{status.errorMessage}</span>
                </div>
              )}

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void signInWithGoogle()}
                className="w-full min-h-[44px] px-4 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                {isBusy ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Cloud className="w-4 h-4" />
                )}
                <span>
                  {isBusy
                    ? isMr
                      ? 'जोडत आहे...'
                      : 'Connecting...'
                    : isMr
                    ? 'Google ईमेलने ऑनलाइन सिंक सुरू करा'
                    : 'Sign in with Google to Start Sync'}
                </span>
              </button>
            </>
          ) : (
            <>
              <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-black text-emerald-950 truncate">{user.email}</div>
                    <div className="text-[11px] font-semibold text-emerald-800">
                      {isLive
                        ? isMr
                          ? `लाइव्ह सिंक चालू • शेवटचे अपडेट: ${formattedLastSync}`
                          : `Live Sync Active • Last: ${formattedLastSync}`
                        : status.phase === 'syncing'
                        ? isMr
                          ? 'डेटा सिंक होत आहे...'
                          : 'Syncing records...'
                        : status.phase === 'offline'
                        ? isMr
                          ? 'इंटरनेट बंद — ऑफलाइन सेव्ह होत आहे'
                          : 'Offline — saving locally'
                        : status.phase === 'quota'
                        ? isMr
                          ? 'आजची मोफत मर्यादा पूर्ण झाली'
                          : 'Daily free quota reached'
                        : isMr
                        ? 'जोडत आहे...'
                        : 'Connecting...'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-sm font-black text-slate-900">{status.counts.reports}</div>
                  <div className="text-[10px] font-bold text-slate-600">{isMr ? 'रिपोर्ट्स' : 'Reports'}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-sm font-black text-slate-900">{status.counts.invoices}</div>
                  <div className="text-[10px] font-bold text-slate-600">{isMr ? 'बिले' : 'Bills'}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-sm font-black text-slate-900">{status.counts.doctors}</div>
                  <div className="text-[10px] font-bold text-slate-600">{isMr ? 'डॉक्टर' : 'Doctors'}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-sm font-black text-slate-900">{status.counts.tests}</div>
                  <div className="text-[10px] font-bold text-slate-600">{isMr ? 'टेस्ट' : 'Tests'}</div>
                </div>
              </div>

              {status.errorMessage && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 font-semibold space-y-1.5">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                    <span className="break-words">{status.errorMessage}</span>
                  </div>
                  {quotaUpgradeUrl && (
                    <a
                      href={quotaUpgradeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block text-[11px] font-bold text-[#0F766E] underline"
                    >
                      {isMr ? 'Firestore Quota तपशील पहा' : 'View Firestore Quota Details'}
                    </a>
                  )}
                </div>
              )}

              {/* Email Lock Management Section */}
              {canManageAccessPolicy && (
                <div className="rounded-xl border-2 border-slate-200 bg-slate-50 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {accessPolicy.lockEnabled ? (
                        <div className="p-1.5 rounded-lg bg-[#0F766E] text-white">
                          <Lock className="w-3.5 h-3.5" />
                        </div>
                      ) : (
                        <div className="p-1.5 rounded-lg bg-amber-500 text-white">
                          <Unlock className="w-3.5 h-3.5" />
                        </div>
                      )}
                      <div>
                        <div className="font-black text-slate-900 text-xs">
                          {accessPolicy.lockEnabled
                            ? isMr
                              ? 'ईमेल लॉक: चालू'
                              : 'Email Lock: ON'
                            : isMr
                            ? 'ईमेल लॉक: बंद'
                            : 'Email Lock: OFF'}
                        </div>
                        <div className="text-[10px] text-slate-600 font-semibold">
                          {accessPolicy.lockEnabled
                            ? isMr
                              ? 'फक्त अधिकृत ईमेलनेच ॲप उघडेल'
                              : 'Only authorized email can open app'
                            : isMr
                            ? 'लॉगिनशिवाय ॲप थेट उघडते'
                            : 'App opens without login lock'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={policyBusy}
                      onClick={() => void handleToggleLock()}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                        accessPolicy.lockEnabled
                          ? 'bg-white hover:bg-rose-50 text-rose-800 border-rose-300'
                          : 'bg-[#0F766E] hover:bg-[#115E59] text-white border-[#0A4F49]'
                      }`}
                    >
                      {policyBusy
                        ? isMr
                          ? 'सेव्ह...'
                          : 'Saving...'
                        : accessPolicy.lockEnabled
                        ? isMr
                          ? 'लॉक काढा (बंद)'
                          : 'Remove Lock'
                        : isMr
                        ? 'लॉक चालू करा'
                        : 'Enable Lock'}
                    </button>
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-slate-200">
                    <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                      <Mail className="w-3 h-3 text-[#0F766E]" />
                      <span>
                        {isMr ? 'अधिकृत Google ईमेल (बदलण्यासाठी):' : 'Authorized Google Email (replaceable):'}
                      </span>
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="example@gmail.com"
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#0F766E]"
                      />
                      <button
                        type="button"
                        disabled={policyBusy}
                        onClick={() => void handleSaveEmail()}
                        className="px-3 py-1.5 rounded-lg bg-[#17324D] hover:bg-[#1E3F60] disabled:opacity-60 text-white font-bold text-[11px] cursor-pointer whitespace-nowrap"
                      >
                        {isMr ? 'सेव्ह' : 'Save'}
                      </button>
                    </div>
                  </div>

                  {policyMsg && (
                    <div
                      className={`p-2 rounded-lg text-[11px] font-semibold border ${
                        policyMsg.type === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-rose-50 border-rose-200 text-rose-900'
                      }`}
                    >
                      {policyMsg.text}
                    </div>
                  )}

                  <p className="text-[10px] text-slate-500 leading-relaxed">
                    {isMr
                      ? `टीप: दुसरा ईमेल सेव्ह करून "ईमेल बदला" दाबल्यास या डिव्हाइसवरील सर्व जुना डेटा त्या नवीन ईमेलवर सुरक्षित सिंक होईल. सुरक्षेसाठी रिकव्हरी ईमेल: ${DEFAULT_OWNER_EMAIL}`
                      : `Note: Switching to another email preserves and syncs all local lab data to the new account. Recovery owner: ${DEFAULT_OWNER_EMAIL}`}
                  </p>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void syncNow()}
                  className="flex-1 min-h-[40px] px-3 py-2 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`} />
                  <span>{isMr ? 'आता सिंक करा' : 'Sync Now'}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void switchGoogleAccount()}
                  className="min-h-[40px] px-3 py-2 bg-slate-100 hover:bg-sky-50 hover:text-sky-900 hover:border-sky-300 text-slate-800 border border-slate-300 font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{isMr ? 'ईमेल बदला' : 'Switch'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void signOutCloud()}
                  className="min-h-[40px] px-3 py-2 bg-slate-100 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300 text-slate-800 border border-slate-300 font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                  title={isMr ? 'लॉग आउट' : 'Sign Out'}
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px] text-slate-500 text-center">
                {isMr
                  ? 'लॉग आउट किंवा ईमेल बदलल्यानंतरही या डिव्हाइसवरील सर्व डेटा सुरक्षित राहतो.'
                  : 'Local data stays safely stored on this device even after signing out or switching email.'}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
