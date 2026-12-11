import React, { useEffect, useMemo, useState } from 'react';
import { LabSettings, UserAccount } from '../types/pathology';
import {
  authenticateUserPin,
  hashPinPBKDF2,
} from '../utils/authCrypto';
import {
  getStoredUsers,
  saveStoredUsers,
  getQuarantinedKeys,
  logAuditEdit,
} from '../utils/storage';
import {
  Lock,
  ShieldCheck,
  AlertTriangle,
  KeyRound,
  UserCheck,
  Clock,
  CheckCircle2,
} from 'lucide-react';

interface LoginGateModalProps {
  isOpen: boolean;
  settings: LabSettings;
  language: 'mr' | 'en';
  onAuthenticated: (user: UserAccount, updatedSettings: LabSettings) => void;
}

export const LoginGateModal: React.FC<LoginGateModalProps> = ({
  isOpen,
  settings,
  language,
  onAuthenticated,
}) => {
  const isMr = language === 'mr';
  const [users, setUsers] = useState<UserAccount[]>(() => getStoredUsers());
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [pinInput, setPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  // Forced PIN change state (e.g. default '1234' / '0000' or mustChangePin flag)
  const [pendingPinChangeUser, setPendingPinChangeUser] = useState<UserAccount | null>(null);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  // Zero-user recovery setup
  const [recoveryName, setRecoveryName] = useState('Pravin Pawar (Owner)');
  const [recoveryPin, setRecoveryPin] = useState('');
  const [recoveryConfirmPin, setRecoveryConfirmPin] = useState('');

  // Live countdown ticker for locked users
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!isOpen) return;
    const loaded = getStoredUsers();
    setUsers(loaded);
    const activeList = loaded.filter((u) => u.active);
    const preferred =
      activeList.find((u) => u.fullName === settings.currentUser) ||
      activeList[0] ||
      loaded[0];
    setSelectedUserId(preferred?.id || '');
    setPinInput('');
    setErrorMsg(null);
    setPendingPinChangeUser(null);
    setNewPin('');
    setConfirmPin('');
  }, [isOpen, settings.currentUser]);

  const activeUsers = useMemo(() => users.filter((u) => u.active), [users]);
  const selectedUser = useMemo(
    () => activeUsers.find((u) => u.id === selectedUserId) || activeUsers[0] || null,
    [activeUsers, selectedUserId]
  );

  const lockRemainingSeconds = useMemo(() => {
    if (!selectedUser?.lockedUntil) return 0;
    const until = new Date(selectedUser.lockedUntil).getTime();
    if (isNaN(until) || until <= nowMs) return 0;
    return Math.ceil((until - nowMs) / 1000);
  }, [selectedUser?.lockedUntil, nowMs]);

  useEffect(() => {
    if (!isOpen || lockRemainingSeconds <= 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, lockRemainingSeconds]);

  const quarantinedKeys = useMemo(() => (isOpen ? getQuarantinedKeys() : []), [isOpen]);

  if (!isOpen) return null;

  const formatCountdown = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const completeLogin = (user: UserAccount) => {
    const updatedSettings: LabSettings = {
      ...settings,
      currentUser: user.fullName,
      currentRole: user.role,
    };
    onAuthenticated(user, updatedSettings);
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    if (lockRemainingSeconds > 0) {
      setErrorMsg(
        isMr
          ? `🔒 खाते तात्पुरते लॉक केले आहे. कृपया ${formatCountdown(lockRemainingSeconds)} नंतर पुन्हा प्रयत्न करा.`
          : `🔒 Account temporarily locked. Retry in ${formatCountdown(lockRemainingSeconds)}.`
      );
      return;
    }

    setIsVerifying(true);
    setErrorMsg(null);
    try {
      const res = await authenticateUserPin(users, selectedUser.id, pinInput);
      setUsers(res.updatedUsers);
      saveStoredUsers(res.updatedUsers);

      if (res.ok && res.authenticatedUser) {
        if (res.requiresPinChange || res.authenticatedUser.mustChangePin) {
          setPendingPinChangeUser(res.authenticatedUser);
          setPinInput('');
          return;
        }
        completeLogin(res.authenticatedUser);
        return;
      }

      if (res.reason === 'LOCKED') {
        const secs = res.remainingSeconds ?? 300;
        setNowMs(Date.now());
        setErrorMsg(
          isMr
            ? `🔒 चुकीच्या पिन प्रयत्नांमुळे खाते ${formatCountdown(secs)} मिनिटांसाठी लॉक झाले आहे.`
            : `🔒 Too many failed attempts. Locked for ${formatCountdown(secs)}.`
        );
      } else if (res.reason === 'INVALID_PIN') {
        setErrorMsg(
          isMr
            ? `❌ चुकीचा पिन! उर्वरित प्रयत्न: ${res.remainingAttempts ?? 0}`
            : `❌ Invalid PIN! Remaining attempts: ${res.remainingAttempts ?? 0}`
        );
      } else if (res.reason === 'NOT_CONFIGURED') {
        setErrorMsg(
          isMr
            ? '⚠️ या वापरकर्त्यासाठी PIN सेट केलेला नाही. Admin कडून PIN सेट करून घ्या.'
            : '⚠️ No PIN configured for this account. Contact Lab Admin.'
        );
      } else {
        setErrorMsg(isMr ? '❌ खाते निष्क्रिय आहे.' : '❌ Account inactive.');
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleSaveForcedPinChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPinChangeUser) return;
    const cleanNew = newPin.trim();
    if (cleanNew.length < 4) {
      setErrorMsg(isMr ? 'नवीन PIN किमान ४ अंकांचा असावा.' : 'New PIN must be at least 4 characters.');
      return;
    }
    if (cleanNew === '1234' || cleanNew === '0000') {
      setErrorMsg(
        isMr
          ? 'सुरक्षेसाठी 1234 किंवा 0000 हा कमकुवत PIN वापरू नका.'
          : 'Do not use weak default PINs (1234 or 0000).'
      );
      return;
    }
    if (cleanNew !== confirmPin.trim()) {
      setErrorMsg(isMr ? 'दोन्ही PIN जुळत नाहीत.' : 'New PIN and confirmation do not match.');
      return;
    }

    setIsVerifying(true);
    try {
      const { pinHash, pinSalt } = await hashPinPBKDF2(cleanNew);
      const nextUsers = users.map((u) => {
        if (u.id !== pendingPinChangeUser.id) return u;
        const updated: UserAccount = {
          ...u,
          pinHash,
          pinSalt,
          failedAttempts: 0,
          lockedUntil: undefined,
          mustChangePin: false,
        };
        delete updated.pin;
        return updated;
      });
      setUsers(nextUsers);
      saveStoredUsers(nextUsers);
      const updatedUser = nextUsers.find((u) => u.id === pendingPinChangeUser.id)!;
      logAuditEdit({
        entityType: 'Settings',
        entityId: updatedUser.id,
        field: 'Default PIN Changed',
        oldValue: 'Weak / MustChangePin',
        newValue: 'PBKDF2 Secured PIN',
        editedBy: updatedUser.fullName,
        reason: 'Mandatory security PIN rotation on login',
      });
      setPendingPinChangeUser(null);
      completeLogin(updatedUser);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleInitializeRecoveryAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = recoveryPin.trim();
    if (clean.length < 4 || clean === '1234' || clean === '0000') {
      setErrorMsg(
        isMr
          ? 'किमान ४ अंकांचा सुरक्षित PIN सेट करा (1234 / 0000 नको).'
          : 'Set a strong PIN of at least 4 characters (not 1234 or 0000).'
      );
      return;
    }
    if (clean !== recoveryConfirmPin.trim()) {
      setErrorMsg(isMr ? 'दोन्ही PIN जुळत नाहीत.' : 'PINs do not match.');
      return;
    }
    setIsVerifying(true);
    try {
      const { pinHash, pinSalt } = await hashPinPBKDF2(clean);
      const owner: UserAccount = {
        id: `usr-owner-${Date.now()}`,
        username: 'owner',
        fullName: recoveryName.trim() || 'Lab Owner',
        role: 'Admin',
        pinHash,
        pinSalt,
        failedAttempts: 0,
        mustChangePin: false,
        active: true,
        permissions: {
          canEditBilling: true,
          canApproveBadDebt: true,
          canReleaseUnpaidReport: true,
          canRestoreBackup: true,
          canPermanentDelete: true,
          canEditMasterSettings: true,
        },
      };
      const nextUsers = [owner];
      setUsers(nextUsers);
      saveStoredUsers(nextUsers);
      completeLogin(owner);
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-300 overflow-hidden text-[#263746]">
        <div className="bg-[#17324D] text-white p-5 flex items-center gap-3 border-b border-[#102438]">
          <div className="w-11 h-11 rounded-xl bg-[#0F766E] flex items-center justify-center shrink-0">
            <Lock className="w-6 h-6 text-white" />
          </div>
          <div>
            <h2 className="font-black text-lg leading-tight">
              {settings.labName || 'PathoLab Pro'}
            </h2>
            <p className="text-xs text-teal-200 font-semibold">
              {isMr ? 'सुरक्षित लॅब लॉगिन गेट (PBKDF2 PIN Lock)' : 'Secure Laboratory Login Gate'}
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {quarantinedKeys.length > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                {isMr
                  ? `सावधान: ${quarantinedKeys.length} खराब स्टोरेज की सुरक्षितपणे क्वारंटाईन केल्या आहेत. लॉगिन नंतर गव्हर्नन्स केंद्रातून तपासू शकता.`
                  : `Notice: ${quarantinedKeys.length} corrupted storage key(s) were safely quarantined. Review in Governance Center after sign-in.`}
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-[#FEE2E2] border border-red-300 text-[#B91C1C] rounded-xl text-sm font-bold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeUsers.length === 0 ? (
            <form onSubmit={handleInitializeRecoveryAdmin} className="space-y-3">
              <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl text-xs text-sky-950 font-semibold">
                {isMr
                  ? 'कोणतेही सक्रिय वापरकर्ता खाते आढळले नाही (किंवा स्टोरेज रिकव्हर झाले). नवीन Owner Admin खाते तयार करा किंवा लॉगिन नंतर बॅकअप रिस्टोअर करा:'
                  : 'No active user account found. Initialize an Owner Admin PIN below (you can restore a full backup right after login):'}
              </div>
              <div>
                <label className="block text-sm font-bold mb-1">
                  {isMr ? 'मालक / अ‍ॅडमिन नाव:' : 'Owner / Admin Name:'}
                </label>
                <input
                  type="text"
                  required
                  value={recoveryName}
                  onChange={(e) => setRecoveryName(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-sm font-bold mb-1">
                    {isMr ? 'नवीन PIN *:' : 'New PIN *:'}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    required
                    maxLength={12}
                    value={recoveryPin}
                    onChange={(e) => setRecoveryPin(e.target.value)}
                    placeholder="****"
                    className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-xl font-mono text-center font-bold"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold mb-1">
                    {isMr ? 'PIN पुन्हा टाका *:' : 'Confirm PIN *:'}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    required
                    maxLength={12}
                    value={recoveryConfirmPin}
                    onChange={(e) => setRecoveryConfirmPin(e.target.value)}
                    placeholder="****"
                    className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-xl font-mono text-center font-bold"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={isVerifying}
                className="w-full min-h-[46px] bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white font-bold rounded-xl shadow-md transition cursor-pointer flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-5 h-5" />
                <span>{isMr ? 'Owner खाते तयार करा व प्रवेश करा' : 'Create Owner PIN & Unlock'}</span>
              </button>
            </form>
          ) : pendingPinChangeUser ? (
            <form onSubmit={handleSaveForcedPinChange} className="space-y-3">
              <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs sm:text-sm text-amber-950 font-bold">
                {isMr
                  ? `⚠️ सुरक्षा सूचना (${pendingPinChangeUser.fullName}): डीफॉल्ट किंवा कमकुवत PIN बदलणे आवश्यक आहे.`
                  : `⚠️ Security Required (${pendingPinChangeUser.fullName}): Please replace your default/weak PIN before continuing.`}
              </div>
              <div>
                <label className="block text-sm font-bold mb-1">
                  {isMr ? 'नवीन मजबूत PIN (किमान ४ अंक):' : 'New Strong PIN (min 4 chars):'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  autoFocus
                  maxLength={12}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-center text-lg tracking-widest"
                />
              </div>
              <div>
                <label className="block text-sm font-bold mb-1">
                  {isMr ? 'नवीन PIN पुष्टी करा:' : 'Confirm New PIN:'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  maxLength={12}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-center text-lg tracking-widest"
                />
              </div>
              <button
                type="submit"
                disabled={isVerifying}
                className="w-full min-h-[46px] bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white font-bold rounded-xl shadow-md transition cursor-pointer flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>{isMr ? 'नवीन PIN सेव्ह करा व उघडा' : 'Update PIN & Unlock'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handlePinSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-[#263746] mb-1.5 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-[#0F766E]" />
                  <span>{isMr ? 'वापरकर्ता निवडा (Select Staff / Admin):' : 'Select User Account:'}</span>
                </label>
                <select
                  value={selectedUser?.id || ''}
                  onChange={(e) => {
                    setSelectedUserId(e.target.value);
                    setErrorMsg(null);
                    setPinInput('');
                  }}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl font-bold text-[#263746] cursor-pointer"
                >
                  {activeUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({u.role})
                    </option>
                  ))}
                </select>
              </div>

              {lockRemainingSeconds > 0 && (
                <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-sm font-black text-rose-800 flex items-center justify-center gap-2">
                  <Clock className="w-4 h-4" />
                  <span>
                    {isMr
                      ? `लॉक वेळ शिल्लक: ${formatCountdown(lockRemainingSeconds)}`
                      : `Locked Retry Timer: ${formatCountdown(lockRemainingSeconds)}`}
                  </span>
                </div>
              )}

              <div>
                <label className="block text-sm font-bold text-[#263746] mb-1.5 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-[#1D4ED8]" />
                  <span>{isMr ? 'तुमचा सुरक्षित PIN टाका:' : 'Enter Secure PIN:'}</span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  autoFocus
                  required
                  disabled={lockRemainingSeconds > 0 || isVerifying}
                  maxLength={12}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="••••"
                  className="w-full min-h-[48px] px-4 py-2 bg-white border-2 border-[#CBD5E1] focus:border-[#0F766E] rounded-xl font-mono font-black text-center text-xl tracking-[0.4em] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={lockRemainingSeconds > 0 || isVerifying || !pinInput.trim()}
                className="w-full min-h-[48px] bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white font-black text-base rounded-xl shadow-md transition cursor-pointer flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-5 h-5" />
                <span>
                  {isVerifying
                    ? isMr
                      ? 'पडताळणी सुरू आहे...'
                      : 'Verifying...'
                    : isMr
                      ? 'लॅब सॉफ्टवेअर उघडा (Unlock)'
                      : 'Unlock PathoLab Pro'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
