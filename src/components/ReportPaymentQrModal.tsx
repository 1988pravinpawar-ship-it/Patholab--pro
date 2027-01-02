import React, { useEffect, useRef, useState } from 'react';
import { PrintPageSettings } from '../types/pathology';
import { getStoredBillPageSettings } from '../utils/storage';
import { compressQrImageFile, resolveStaticReportQrDataUrl, validateAndSanitizeUpiVpa } from '../utils/billQr';
import { QrImageEditorModal } from './QrImageEditorModal';
import {
  QrCode,
  Upload,
  Crop,
  Trash2,
  Copy,
  X,
  RotateCcw,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface ReportPaymentQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  pageConfig: PrintPageSettings;
  onChange: (updated: PrintPageSettings) => void;
  hideForThisReportOnly: boolean;
  onToggleHideForThisReport: (hide: boolean) => void;
  labName: string;
  language: 'mr' | 'en';
}

export const ReportPaymentQrModal: React.FC<ReportPaymentQrModalProps> = ({
  isOpen,
  onClose,
  pageConfig,
  onChange,
  hideForThisReportOnly,
  onToggleHideForThisReport,
  labName,
  language,
}) => {
  const isMr = language === 'mr';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [pendingCropUrl, setPendingCropUrl] = useState<string | null>(null);
  const [confirmRemovePhoto, setConfirmRemovePhoto] = useState(false);
  const [previewQr, setPreviewQr] = useState<{
    dataUrl: string;
    source: 'image' | 'upi' | 'none';
    upiUri: string;
  }>({ dataUrl: '', source: 'none', upiUri: '' });

  const patch = (partial: Partial<PrintPageSettings>) => {
    onChange({ ...pageConfig, ...partial });
  };

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    resolveStaticReportQrDataUrl({
      mode: pageConfig.reportPaymentQrMode || 'auto',
      imageDataUrl: pageConfig.reportPaymentQrImageDataUrl,
      upiId: pageConfig.reportPaymentQrUpiId,
      payeeName: pageConfig.reportPaymentQrPayeeName || labName,
      highContrast: pageConfig.reportPaymentQrHighContrast !== false,
    }).then((res) => {
      if (active) setPreviewQr(res);
    });
    return () => {
      active = false;
    };
  }, [
    isOpen,
    pageConfig.reportPaymentQrMode,
    pageConfig.reportPaymentQrImageDataUrl,
    pageConfig.reportPaymentQrUpiId,
    pageConfig.reportPaymentQrPayeeName,
    pageConfig.reportPaymentQrHighContrast,
    labName,
  ]);

  if (!isOpen) return null;

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadErr(null);
    try {
      const compressed = await compressQrImageFile(file, {
        maxDim: 520,
        highContrast: pageConfig.reportPaymentQrHighContrast !== false,
      });
      setPendingCropUrl(compressed);
    } catch (err) {
      setUploadErr(
        err instanceof Error
          ? err.message
          : isMr
          ? 'QR फोटो वाचताना अडचण आली.'
          : 'Failed to load QR image.'
      );
    }
  };

  const handleCopyFromBillQr = () => {
    const bill = getStoredBillPageSettings();
    const hasBillData = Boolean(bill.paymentQrImageDataUrl || bill.paymentQrUpiId || bill.paymentQrPayeeName);
    if (!hasBillData) {
      setCopyToast(isMr ? 'बिलामध्ये अद्याप QR सेट केलेला नाही.' : 'No QR configured in Bill settings yet.');
      setTimeout(() => setCopyToast(null), 2600);
      return;
    }
    patch({
      reportPaymentQrEnabled: true,
      reportPaymentQrImageDataUrl: bill.paymentQrImageDataUrl || pageConfig.reportPaymentQrImageDataUrl || '',
      reportPaymentQrUpiId: bill.paymentQrUpiId || pageConfig.reportPaymentQrUpiId || '',
      reportPaymentQrPayeeName: bill.paymentQrPayeeName || pageConfig.reportPaymentQrPayeeName || '',
      reportPaymentQrMode: bill.paymentQrMode || 'auto',
      reportPaymentQrTitle: bill.paymentQrTitle || 'Scan & Pay',
      reportPaymentQrSubtext: bill.paymentQrSubtext || 'GPay • PhonePe • Paytm • BHIM',
    });
    setCopyToast(isMr ? 'बिलातील QR फोटो, नाव व UPI कॉपी केले!' : 'Copied QR photo, Name & UPI from Bill!');
    setTimeout(() => setCopyToast(null), 2600);
  };

  const showPayeeWarn =
    (pageConfig.reportPaymentQrMode === 'upi' || !pageConfig.reportPaymentQrImageDataUrl) &&
    Boolean(pageConfig.reportPaymentQrUpiId?.trim()) &&
    !(pageConfig.reportPaymentQrPayeeName || '').trim();

  const qrSize = pageConfig.reportPaymentQrSizeMm || 22;
  const effectivePayee = (pageConfig.reportPaymentQrPayeeName || '').trim() || labName;

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-[#CBD5E1] flex flex-col max-h-[92vh] overflow-hidden text-[#17324D]">
        {/* Header */}
        <div className="px-4 py-3 bg-[#17324D] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-[#0F766E]">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black leading-tight truncate">
                {isMr ? 'रिपोर्ट पेमेंट QR सेटिंग्ज (स्टॅटिक QR)' : 'Report Payment QR Settings (Static QR)'}
              </h2>
              <p className="text-[11px] text-slate-200 truncate">
                {isMr
                  ? 'अमाऊंटशिवाय रेगुलर QR — बिल भरलेले असो वा नाही, फक्त तुमच्या ON/OFF नुसारच प्रिंट होईल'
                  : 'Static QR without amount lock — prints strictly per your ON/OFF toggle regardless of bill status'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            title={isMr ? 'बंद करा' : 'Close'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs sm:text-sm">
          {/* 1. Master ON/OFF + Per-report Hide + Copy from Bill */}
          <div className="p-3 rounded-xl bg-[#F3F6F8] border border-[#CBD5E1] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 font-black text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(pageConfig.reportPaymentQrEnabled)}
                  onChange={(e) => patch({ reportPaymentQrEnabled: e.target.checked })}
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <span>{isMr ? 'रिपोर्टवर पेमेंट QR दाखवा' : 'Enable Payment QR on Report'}</span>
              </label>

              {pageConfig.reportPaymentQrEnabled && (
                <button
                  type="button"
                  onClick={() => onToggleHideForThisReport(!hideForThisReportOnly)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-bold text-xs cursor-pointer ${
                    hideForThisReportOnly
                      ? 'bg-amber-100 border-amber-400 text-amber-900'
                      : 'bg-white border-[#CBD5E1] text-[#17324D] hover:bg-slate-50'
                  }`}
                >
                  {hideForThisReportOnly ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>
                    {hideForThisReportOnly
                      ? isMr
                        ? 'फक्त या रिपोर्टसाठी लपवले आहे'
                        : 'Hidden for this report'
                      : isMr
                      ? 'फक्त या रिपोर्टसाठी लपवा'
                      : 'Hide on this report only'}
                  </span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleCopyFromBillQr}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-blue-800 text-white font-bold text-xs cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{isMr ? 'बिलातील QR कॉपी करा' : 'Copy from Bill QR'}</span>
            </button>
          </div>

          {copyToast && (
            <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{copyToast}</span>
            </div>
          )}

          {/* 2. Source Mode + Photo Upload + Account Name & Static UPI ID */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl border border-[#CBD5E1] bg-white space-y-2.5">
              <div className="font-black text-xs text-[#0F766E] uppercase tracking-wide">
                {isMr ? '१) QR स्रोत व फोटो अपलोड' : '1) QR Source & Photo Upload'}
              </div>

              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {isMr ? 'QR मोड' : 'QR Mode'}
                </label>
                <select
                  value={pageConfig.reportPaymentQrMode || 'auto'}
                  onChange={(e) =>
                    patch({ reportPaymentQrMode: e.target.value as 'auto' | 'image' | 'upi' })
                  }
                  className="w-full min-h-[36px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg bg-white font-bold text-xs"
                >
                  <option value="auto">
                    {isMr ? 'Auto (फोटो असल्यास फोटो, नाहीतर UPI QR)' : 'Auto (Photo first, else static UPI QR)'}
                  </option>
                  <option value="image">
                    {isMr ? 'फक्त अपलोड केलेला QR फोटो' : 'Uploaded QR Photo Only'}
                  </option>
                  <option value="upi">
                    {isMr ? 'फक्त स्टॅटिक UPI ID QR' : 'Static UPI ID QR Only'}
                  </option>
                </select>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {pageConfig.reportPaymentQrImageDataUrl
                      ? isMr
                        ? 'नवीन / बदला (Replace)'
                        : 'New / Replace Photo'
                      : isMr
                      ? 'QR फोटो अपलोड'
                      : 'Upload QR Photo'}
                  </span>
                </button>
                {pageConfig.reportPaymentQrImageDataUrl && (
                  <>
                    <button
                      type="button"
                      onClick={() => setPendingCropUrl(pageConfig.reportPaymentQrImageDataUrl || null)}
                      className="flex items-center gap-1 px-2.5 py-1.5 bg-sky-50 border border-sky-300 text-sky-900 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      <Crop className="w-3.5 h-3.5" />
                      <span>{isMr ? 'क्रॉप / एडिट' : 'Crop / Edit'}</span>
                    </button>
                    {confirmRemovePhoto ? (
                      <div className="inline-flex items-center gap-1.5 px-2 py-1 bg-rose-50 border border-rose-300 rounded-lg text-xs font-bold">
                        <span className="text-rose-900">{isMr ? 'फोटो काढायचा?' : 'Remove QR?'}</span>
                        <button
                          type="button"
                          onClick={() => {
                            patch({ reportPaymentQrImageDataUrl: '' });
                            setConfirmRemovePhoto(false);
                          }}
                          className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded cursor-pointer"
                        >
                          {isMr ? 'होय' : 'Yes'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemovePhoto(false)}
                          className="px-2 py-0.5 bg-white border border-slate-300 text-slate-700 rounded cursor-pointer"
                        >
                          {isMr ? 'रद्द' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemovePhoto(true)}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 border border-rose-300 text-rose-800 rounded-lg text-xs font-bold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isMr ? 'जुना काढा' : 'Remove'}</span>
                      </button>
                    )}
                  </>
                )}
              </div>
              {uploadErr && <div className="text-[11px] font-bold text-rose-700">{uploadErr}</div>}

              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {isMr ? 'स्टॅटिक UPI ID (अमाऊंटशिवाय)' : 'Static UPI ID (No Amount)'}
                </label>
                <input
                  type="text"
                  data-no-autocap="true"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={pageConfig.reportPaymentQrUpiId || ''}
                  onChange={(e) => patch({ reportPaymentQrUpiId: e.target.value.trim() })}
                  placeholder="yourname@okicici"
                  className="w-full min-h-[36px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs bg-white"
                />
                {Boolean((pageConfig.reportPaymentQrUpiId || '').trim()) && !validateAndSanitizeUpiVpa(pageConfig.reportPaymentQrUpiId) && (
                  <div className="mt-1 px-2 py-1 rounded bg-rose-50 border border-rose-300 text-rose-800 text-[10px] font-bold">
                    {isMr
                      ? '⚠ चुकीचा UPI ID फॉरमॅट — बरोबर उदा. name@okaxis (स्पेस किंवा चुकीची चिन्हे नकोत). चुकीचा QR तयार होऊ दिला जाणार नाही.'
                      : '⚠ Invalid UPI ID format (e.g. name@okaxis, no spaces/symbols). Broken QR generation is blocked for safety.'}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {isMr ? 'अकाउंट होल्डर / बँकेतील नाव (Payee Name)' : 'Account Holder / Bank Name (Payee)'}
                </label>
                <input
                  type="text"
                  value={pageConfig.reportPaymentQrPayeeName ?? ''}
                  onChange={(e) => patch({ reportPaymentQrPayeeName: e.target.value })}
                  placeholder={labName}
                  className="w-full min-h-[36px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg font-semibold text-xs bg-white"
                />
                {showPayeeWarn && (
                  <div className="mt-1 px-2 py-1 rounded bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-bold flex items-start gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      {isMr
                        ? 'बँक खात्यातील अचूक नाव टाका (अंतिम बँकिंग नाव GPay/PhonePe स्वतः बँकेकडून दाखवतात). अपलोड केलेल्या फोटोसाठी हे नाव फक्त कागदावर दिसते.'
                        : 'Enter exact bank account name (final verified banking name is fetched by GPay/PhonePe from your bank). For uploaded photos, this name prints on paper only.'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Live Preview Card */}
            <div className="p-3 rounded-xl border border-[#CBD5E1] bg-slate-50 flex flex-col items-center justify-between gap-2">
              <div className="w-full flex items-center justify-between">
                <span className="font-black text-xs text-[#17324D] uppercase tracking-wide">
                  {isMr ? 'थेट प्रीव्ह्यू' : 'Live Preview'}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-100 text-teal-900">
                  {isMr ? 'अमाऊंट नाही (Static)' : 'No Amount (Static)'}
                </span>
              </div>

              {previewQr.dataUrl ? (
                <div
                  className="inline-flex flex-col items-center text-center bg-white"
                  style={{
                    border: pageConfig.reportPaymentQrShowBorder !== false ? '1px solid #000000' : 'none',
                    borderRadius: '4px',
                    padding: '6px',
                  }}
                >
                  {(pageConfig.reportPaymentQrTitle ?? 'Scan & Pay') && (
                    <div className="font-black uppercase text-black text-[10px] leading-tight mb-1">
                      {pageConfig.reportPaymentQrTitle ?? 'Scan & Pay'}
                    </div>
                  )}
                  <img
                    src={previewQr.dataUrl}
                    alt="Report Payment QR Preview"
                    className="block object-contain bg-white"
                    style={{
                      width: `${Math.min(Math.max(qrSize, 16), 40)}mm`,
                      height: `${Math.min(Math.max(qrSize, 16), 40)}mm`,
                      imageRendering: previewQr.source === 'upi' ? 'pixelated' : 'auto',
                      filter:
                        previewQr.source === 'image' && pageConfig.reportPaymentQrHighContrast !== false
                          ? 'contrast(1.12)'
                          : undefined,
                    }}
                  />
                  {pageConfig.reportPaymentQrShowPayeeName !== false && effectivePayee && (
                    <div className="font-black text-black text-[10px] leading-tight mt-1 max-w-[38mm] break-words">
                      {effectivePayee}
                    </div>
                  )}
                  {pageConfig.reportPaymentQrShowUpiText !== false && pageConfig.reportPaymentQrUpiId && (
                    <div className="font-mono font-bold text-black text-[9px] leading-tight break-all">
                      {pageConfig.reportPaymentQrUpiId}
                    </div>
                  )}
                  {pageConfig.reportPaymentQrSubtext && (
                    <div className="font-semibold text-[#111827] text-[8px] leading-tight mt-0.5">
                      {pageConfig.reportPaymentQrSubtext}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center text-xs text-slate-500 py-8 px-4 border border-dashed border-slate-300 rounded-xl w-full bg-white">
                  {isMr
                    ? 'QR फोटो अपलोड करा किंवा वर स्टॅटिक UPI ID टाका.'
                    : 'Upload a QR photo or enter a static UPI ID above.'}
                </div>
              )}

              <div className="text-[10px] text-slate-600 text-center leading-snug">
                {isMr
                  ? 'बिलाचा अमाऊंट-लॉक QR नियम वेगळा व पूर्ण सुरक्षित आहे. हा रिपोर्ट QR बारकोडवर परिणाम करत नाही.'
                  : 'Completely separate from locked Bill QR rules and the Report sample barcode.'}
              </div>
            </div>
          </div>

          {/* 3. Position, Size, Auto-Shrink & Manual X/Y */}
          <div className="p-3 rounded-xl border border-[#CBD5E1] bg-white space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-black text-xs text-[#0F766E] uppercase tracking-wide">
                {isMr ? '२) जागा, आकार व ऑटो-फिट नियंत्रण' : '2) Placement, Size & Auto-Fit Controls'}
              </div>
              <button
                type="button"
                onClick={() => patch({ reportPaymentQrOffsetXmm: 0, reportPaymentQrOffsetYmm: 0, reportPaymentQrSizeMm: 22 })}
                className="flex items-center gap-1 text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{isMr ? 'पोझिशन रिसेट' : 'Reset Position'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold mb-1">{isMr ? 'कोणत्या पानावर' : 'Pages'}</label>
                <select
                  value={pageConfig.reportPaymentQrPages || 'last-page'}
                  onChange={(e) =>
                    patch({ reportPaymentQrPages: e.target.value as 'last-page' | 'every-page' })
                  }
                  className="w-full min-h-[34px] px-2 border border-[#CBD5E1] rounded-lg bg-white font-bold text-xs"
                >
                  <option value="last-page">{isMr ? 'फक्त शेवटच्या पानावर' : 'Last Page Only'}</option>
                  <option value="every-page">{isMr ? 'प्रत्येक पानावर' : 'Every Page'}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">{isMr ? 'अलाइनमेंट' : 'Alignment'}</label>
                <select
                  value={pageConfig.reportPaymentQrPosition || 'left'}
                  onChange={(e) =>
                    patch({ reportPaymentQrPosition: e.target.value as 'left' | 'center' | 'right' })
                  }
                  className="w-full min-h-[34px] px-2 border border-[#CBD5E1] rounded-lg bg-white font-bold text-xs"
                >
                  <option value="left">{isMr ? 'डावीकडे (Left)' : 'Left'}</option>
                  <option value="center">{isMr ? 'मध्यभागी (Center)' : 'Center'}</option>
                  <option value="right">{isMr ? 'उजवीकडे (Right)' : 'Right'}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">{isMr ? 'उभी जागा (Vertical)' : 'Vertical Anchor'}</label>
                <select
                  value={pageConfig.reportPaymentQrAnchor || 'above-footer'}
                  onChange={(e) =>
                    patch({ reportPaymentQrAnchor: e.target.value as 'above-footer' | 'below-tests' })
                  }
                  className="w-full min-h-[34px] px-2 border border-[#CBD5E1] rounded-lg bg-white font-bold text-xs"
                >
                  <option value="above-footer">{isMr ? 'फुटरच्या वर (पानाच्या खाली)' : 'Above Footer (Bottom)'}</option>
                  <option value="below-tests">{isMr ? 'शेवटच्या टेस्टखाली' : 'Right Below Tests'}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {isMr ? `QR आकार: ${Math.max(qrSize, 16)} mm (किमान १६ mm)` : `QR Size: ${Math.max(qrSize, 16)} mm (min 16 mm)`}
                </label>
                <input
                  type="range"
                  min={16}
                  max={40}
                  step={1}
                  value={Math.max(qrSize, 16)}
                  onChange={(e) => patch({ reportPaymentQrSizeMm: Number(e.target.value) })}
                  className="w-full accent-[#0F766E] cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[11px] font-bold">
                    {isMr ? 'डावी / उजवी जागा (X mm)' : 'Manual X Offset (mm)'}
                  </label>
                  <input
                    type="number"
                    min={-80}
                    max={80}
                    value={pageConfig.reportPaymentQrOffsetXmm || 0}
                    onChange={(e) =>
                      patch({ reportPaymentQrOffsetXmm: Math.max(-80, Math.min(80, Number(e.target.value) || 0)) })
                    }
                    className="w-16 px-1.5 py-0.5 rounded border border-[#CBD5E1] text-xs font-bold tabular-nums text-right"
                  />
                </div>
                <input
                  type="range"
                  min={-80}
                  max={80}
                  step={1}
                  value={Math.max(-80, Math.min(80, pageConfig.reportPaymentQrOffsetXmm || 0))}
                  onChange={(e) => patch({ reportPaymentQrOffsetXmm: Number(e.target.value) })}
                  className="w-full accent-[#1D4ED8] cursor-pointer"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[11px] font-bold">
                    {isMr ? 'वर / खाली जागा (Y mm)' : 'Manual Y Offset (mm)'}
                  </label>
                  <input
                    type="number"
                    min={-140}
                    max={80}
                    value={pageConfig.reportPaymentQrOffsetYmm || 0}
                    onChange={(e) =>
                      patch({ reportPaymentQrOffsetYmm: Math.max(-140, Math.min(80, Number(e.target.value) || 0)) })
                    }
                    className="w-16 px-1.5 py-0.5 rounded border border-[#CBD5E1] text-xs font-bold tabular-nums text-right"
                  />
                </div>
                <input
                  type="range"
                  min={-140}
                  max={80}
                  step={1}
                  value={Math.max(-140, Math.min(80, pageConfig.reportPaymentQrOffsetYmm || 0))}
                  onChange={(e) => patch({ reportPaymentQrOffsetYmm: Number(e.target.value) })}
                  className="w-full accent-[#1D4ED8] cursor-pointer"
                />
              </div>
            </div>

            <label className="flex items-start gap-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-950 cursor-pointer">
              <input
                type="checkbox"
                checked={pageConfig.reportPaymentQrAutoShrink !== false}
                onChange={(e) => patch({ reportPaymentQrAutoShrink: e.target.checked })}
                className="w-4 h-4 mt-0.5 accent-[#0F766E]"
              />
              <span>
                {isMr
                  ? 'जागा कमी असल्यास QR आपोआप लहान करा — फक्त QR साठी कधीही पुढच्या पानावर जाऊ देऊ नका (शिफारस केलेले)'
                  : 'Auto-shrink QR when space is tight — never push Report onto an extra page just for the QR (Recommended)'}
              </span>
            </label>
          </div>

          {/* 4. Text & Style Toggles */}
          <div className="p-3 rounded-xl border border-[#CBD5E1] bg-white space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-black text-xs text-[#0F766E] uppercase tracking-wide">
                {isMr ? '३) QR भाषा, मजकूर व प्रिंट स्टाइल' : '3) QR Language, Labels & Print Style'}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] font-bold text-[#475569]">
                  {isMr ? 'QR भाषा निवडा:' : 'QR Language:'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    patch({
                      reportPaymentQrTitle: 'Scan & Pay',
                      reportPaymentQrSubtext: 'GPay • PhonePe • Paytm • BHIM',
                    })
                  }
                  className="px-2 py-0.5 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#0F766E] hover:text-white text-[11px] font-bold cursor-pointer"
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() =>
                    patch({
                      reportPaymentQrTitle: 'स्कॅन करून पेमेंट करा',
                      reportPaymentQrSubtext: 'जी-पे • फोन-पे • पेटीएम • भीम',
                    })
                  }
                  className="px-2 py-0.5 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#0F766E] hover:text-white text-[11px] font-bold cursor-pointer"
                >
                  मराठी
                </button>
                <button
                  type="button"
                  onClick={() =>
                    patch({
                      reportPaymentQrTitle: 'Scan & Pay / पेमेंट करा',
                      reportPaymentQrSubtext: 'GPay • PhonePe • Paytm • BHIM',
                    })
                  }
                  className="px-2 py-0.5 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#0F766E] hover:text-white text-[11px] font-bold cursor-pointer"
                >
                  {isMr ? 'दोन्ही (EN+MR)' : 'Bilingual'}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {isMr ? 'शीर्षक (Title)' : 'Card Title'}
                </label>
                <input
                  type="text"
                  value={pageConfig.reportPaymentQrTitle ?? 'Scan & Pay'}
                  onChange={(e) => patch({ reportPaymentQrTitle: e.target.value })}
                  className="w-full min-h-[34px] px-2.5 border border-[#CBD5E1] rounded-lg text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {isMr ? 'खालील ओळ (Subtext)' : 'Subtext'}
                </label>
                <input
                  type="text"
                  value={pageConfig.reportPaymentQrSubtext ?? 'GPay • PhonePe • Paytm • BHIM'}
                  onChange={(e) => patch({ reportPaymentQrSubtext: e.target.value })}
                  className="w-full min-h-[34px] px-2.5 border border-[#CBD5E1] rounded-lg text-xs font-semibold"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-4 pt-1 text-xs font-bold">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pageConfig.reportPaymentQrShowPayeeName !== false}
                  onChange={(e) => patch({ reportPaymentQrShowPayeeName: e.target.checked })}
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <span>{isMr ? 'खात्याचे नाव दाखवा' : 'Show Account Name'}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pageConfig.reportPaymentQrShowUpiText !== false}
                  onChange={(e) => patch({ reportPaymentQrShowUpiText: e.target.checked })}
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <span>{isMr ? 'UPI ID दाखवा' : 'Show UPI ID'}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pageConfig.reportPaymentQrShowBorder !== false}
                  onChange={(e) => patch({ reportPaymentQrShowBorder: e.target.checked })}
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <span>{isMr ? 'बॉर्डर दाखवा' : 'Show Border'}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pageConfig.reportPaymentQrHighContrast !== false}
                  onChange={(e) => patch({ reportPaymentQrHighContrast: e.target.checked })}
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <span>{isMr ? 'हाय-कॉन्ट्रास्ट डार्क प्रिंट' : 'High-Contrast B&W'}</span>
              </label>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-100 border-t border-[#CBD5E1] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-5 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-sm cursor-pointer"
          >
            {isMr ? 'पूर्ण व सेव्ह (Done)' : 'Done & Save'}
          </button>
        </div>
      </div>

      {pendingCropUrl && (
        <QrImageEditorModal
          sourceDataUrl={pendingCropUrl}
          language={language}
          initialHighContrast={pageConfig.reportPaymentQrHighContrast !== false}
          onCancel={() => setPendingCropUrl(null)}
          onSave={(editedDataUrl) => {
            setPendingCropUrl(null);
            patch({
              reportPaymentQrImageDataUrl: editedDataUrl,
              reportPaymentQrMode: 'image',
              reportPaymentQrEnabled: true,
            });
          }}
        />
      )}
    </div>
  );
};
