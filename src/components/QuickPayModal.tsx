import React, { useMemo, useState } from 'react';
import { IndianRupee, X, CheckCircle2, AlertTriangle } from 'lucide-react';
import { LabInvoice, PatientLabReport, PaymentRecord } from '../types/pathology';
import { addInvoicePayment, getStoredSettings, syncInvoiceFromReport } from '../utils/storage';
import { formatINR } from '../utils/calculator';
import { DateInputDMY } from './DateInputDMY';

interface QuickPayModalProps {
  report: PatientLabReport;
  language: 'mr' | 'en';
  onClose: () => void;
  onPaymentSaved?: (updatedInvoice?: LabInvoice | null) => void;
}

const PAYMENT_MODES: Array<{ value: PaymentRecord['paymentMode']; labelMr: string; labelEn: string }> = [
  { value: 'Cash', labelMr: 'रोख (Cash)', labelEn: 'Cash' },
  { value: 'UPI QR', labelMr: 'UPI / QR', labelEn: 'UPI / QR' },
  { value: 'UPI ID', labelMr: 'UPI ID', labelEn: 'UPI ID' },
  { value: 'Google Pay', labelMr: 'Google Pay', labelEn: 'Google Pay' },
  { value: 'PhonePe', labelMr: 'PhonePe', labelEn: 'PhonePe' },
  { value: 'Paytm', labelMr: 'Paytm', labelEn: 'Paytm' },
  { value: 'Other', labelMr: 'इतर (Card/Bank)', labelEn: 'Other (Card/Bank)' },
];

export const QuickPayModal: React.FC<QuickPayModalProps> = ({
  report,
  language,
  onClose,
  onPaymentSaved,
}) => {
  const isMr = language === 'mr';
  const todayIso = new Date().toISOString().slice(0, 10);

  const previewInvoice = useMemo(
    () => syncInvoiceFromReport(report, { readOnlyPreview: true }),
    [report]
  );

  const [paymentDate, setPaymentDate] = useState(todayIso);
  const [amount, setAmount] = useState(
    previewInvoice.balanceAmount > 0 ? String(previewInvoice.balanceAmount) : ''
  );
  const [paymentMode, setPaymentMode] = useState<PaymentRecord['paymentMode']>('Cash');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const numAmount = Math.round((parseFloat(amount) || 0) * 100) / 100;
    if (numAmount <= 0) {
      setErrorMsg(isMr ? 'कृपया ₹0 पेक्षा जास्त रक्कम टाका.' : 'Please enter an amount greater than ₹0.');
      return;
    }

    try {
      // Ensure invoice record exists (reusing report.id — never duplicates bill or patient count)
      const persistedInvoice = syncInvoiceFromReport(report);
      if (persistedInvoice.status === 'Cancelled') {
        setErrorMsg(
          isMr
            ? 'रद्द केलेल्या बिलावर पेमेंट जमा करता येत नाही.'
            : 'Cannot add payment to a cancelled bill.'
        );
        return;
      }
      const settings = getStoredSettings();
      const res = addInvoicePayment(persistedInvoice.id, {
        paymentDate: paymentDate || todayIso,
        amount: numAmount,
        paymentMode,
        receivedBy: settings.currentUser || 'Admin',
        notes: notes.trim() || (isMr ? 'झटपट पेमेंट जमा (Quick Pay)' : 'Quick Pay collection'),
        receiptReprintCount: 0,
      });

      if (!res.updatedInvoice) {
        setErrorMsg(isMr ? 'बिल सापडले नाही, कृपया पुन्हा प्रयत्न करा.' : 'Bill not found. Please retry.');
        return;
      }

      setSavedNotice(
        isMr
          ? `✅ ₹${numAmount} जमा झाले! (पावती क्र. ${res.newReceipt?.receiptNumber || '-'})`
          : `✅ ₹${numAmount} recorded! (Receipt ${res.newReceipt?.receiptNumber || '-'})`
      );
      onPaymentSaved?.(res.updatedInvoice);
      window.setTimeout(() => {
        onClose();
      }, 650);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('ACCOUNT_MONTH_CLOSED:')) {
        setErrorMsg(
          isMr
            ? `हा महिना (${msg.split(':')[1]}) बंद (closed) केलेला आहे.`
            : `Account month (${msg.split(':')[1]}) is closed.`
        );
      } else {
        setErrorMsg(
          isMr
            ? 'पेमेंट सेव्ह करताना अडचण आली. कृपया पुन्हा प्रयत्न करा.'
            : 'Failed to save payment. Please try again.'
        );
      }
    }
  };

  return (
    <div
      onClick={onClose}
      className="no-print fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-md w-full border-2 border-[#0F766E] shadow-2xl overflow-hidden text-[#152230]"
      >
        <div className="bg-[#0F766E] text-white px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <IndianRupee className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold leading-tight truncate">
                {isMr ? 'झटपट पैसे जमा (Quick Pay)' : 'Quick Pay — Add Payment'}
              </h3>
              <p className="text-[11px] text-teal-100 truncate">
                {report.patient.fullName} • Bill #{previewInvoice.billNumber}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
            title={isMr ? 'बंद करा' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          {/* Summary strip */}
          <div className="grid grid-cols-3 gap-2 text-center bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl p-2.5 text-xs">
            <div>
              <div className="text-[#475569] font-semibold">{isMr ? 'एकूण देय' : 'Net Payable'}</div>
              <div className="font-mono font-black text-sm text-[#152230]">
                {formatINR(previewInvoice.netPayable)}
              </div>
            </div>
            <div>
              <div className="text-[#475569] font-semibold">{isMr ? 'आतापर्यंत जमा' : 'Paid'}</div>
              <div className="font-mono font-black text-sm text-[#166534]">
                {formatINR(previewInvoice.paidAmount)}
              </div>
            </div>
            <div>
              <div className="text-[#475569] font-semibold">{isMr ? 'बाकी' : 'Balance Due'}</div>
              <div
                className={`font-mono font-black text-sm ${
                  previewInvoice.balanceAmount > 0 ? 'text-[#B91C1C]' : 'text-[#166534]'
                }`}
              >
                {formatINR(previewInvoice.balanceAmount)}
              </div>
            </div>
          </div>

          {savedNotice && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-[#166534] text-xs font-extrabold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-300 text-[#B91C1C] text-xs font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-xs font-bold text-[#334155]">
                {isMr ? 'पेमेंट तारीख (DD-MM-YYYY)' : 'Payment Date'}
              </label>
              <DateInputDMY
                value={paymentDate}
                onChange={(iso) => setPaymentDate(iso || todayIso)}
                language={language}
                compact={true}
                className="w-full font-bold"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-bold text-[#334155]">
                {isMr ? 'पद्धत (Mode)' : 'Payment Mode'}
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentRecord['paymentMode'])}
                className="w-full min-h-[36px] px-2.5 py-1 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs font-bold focus:border-[#0F766E] focus:outline-none"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {isMr ? m.labelMr : m.labelEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#334155]">
                {isMr ? 'जमा रक्कम (₹)' : 'Amount Received (₹)'}
              </label>
              {previewInvoice.balanceAmount > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(String(previewInvoice.balanceAmount))}
                  className="px-2 py-0.5 rounded bg-[#DCFCE7] hover:bg-emerald-200 text-[#166534] border border-emerald-300 text-[11px] font-extrabold cursor-pointer"
                >
                  {isMr
                    ? `पूर्ण बाकी: ₹${previewInvoice.balanceAmount}`
                    : `Full Due: ₹${previewInvoice.balanceAmount}`}
                </button>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-black text-[#0F766E]">
                ₹
              </span>
              <input
                type="number"
                step="any"
                min="0"
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full min-h-[40px] pl-7 pr-3 py-1.5 bg-white border-2 border-[#94A3B8] focus:border-[#0F766E] rounded-xl text-base font-mono font-black focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-[#334155]">
              {isMr ? 'नोंद / UPI रेफरन्स (ऐच्छिक)' : 'Note / Txn Ref (Optional)'}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isMr ? 'उदा. संध्याकाळी रोख जमा / GPay Ref' : 'e.g. Paid later / GPay Ref'}
              className="w-full min-h-[36px] px-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <p className="text-[11px] text-[#475569] bg-[#F1F5F9] rounded-lg px-2.5 py-1.5 leading-snug">
            {isMr
              ? 'जुनी पेमेंट नोंद सुरक्षित राहील; नवीन पावती आपोआप बिल, डे-बुक आणि डॉक्टर लेजरमध्ये अपडेट होईल.'
              : 'Prior payments stay preserved. This receipt updates the bill, Day Book, and Doctor Ledger automatically.'}
          </p>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-3.5 py-1.5 bg-white hover:bg-slate-100 border border-[#94A3B8] text-[#152230] rounded-xl text-xs font-bold cursor-pointer"
            >
              {isMr ? 'रद्द करा' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="min-h-[38px] px-4 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isMr ? 'पैसे जमा करा' : 'Save Payment'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
