import React, { useRef, useState } from 'react';
import {
  RotateCcw,
  Sliders,
  Eye,
  QrCode,
  Upload,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  Crop,
  Info,
} from 'lucide-react';
import { BillPageFormat, BillPageSetup } from '../types/pathology';
import {
  BILL_PAGE_PRESETS,
  BILL_PRESET_ORDER,
  compressSignatureImageFile,
  getDefaultBillPageSetupForFormat,
  validateAndSanitizeUpiVpa,
} from '../utils/billQr';
import { QrImageEditorModal } from './QrImageEditorModal';

interface BillSetupPanelProps {
  setup: BillPageSetup;
  onChange: (patch: Partial<BillPageSetup>) => void;
  onReplace: (next: BillPageSetup) => void;
  onClose: () => void;
  language: 'mr' | 'en';
  previewQrDataUrl: string;
  previewQrSource: 'image' | 'upi' | 'none';
  effectiveScale: number;
  effectiveFontPt: number;
  effectiveWidthMm: number;
  effectiveHeightMm: number;
  effectiveQrMm: number;
  labName: string;
  billDueAmount: number;
}

type SetupTab = 'page' | 'global' | 'qr';

export const BillSetupPanel: React.FC<BillSetupPanelProps> = ({
  setup,
  onChange,
  onReplace,
  onClose,
  language,
  previewQrDataUrl,
  previewQrSource,
  effectiveScale,
  effectiveFontPt,
  effectiveWidthMm,
  effectiveHeightMm,
  effectiveQrMm,
  labName,
  billDueAmount,
}) => {
  const isMr = language === 'mr';
  const [activeTab, setActiveTab] = useState<SetupTab>('page');
  const [qrStatus, setQrStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [pendingQrSourceUrl, setPendingQrSourceUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingSig, setUploadingSig] = useState(false);
  const [sigStatus, setSigStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const sigFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSigFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingSig(true);
    setSigStatus(null);
    try {
      const dataUrl = await compressSignatureImageFile(file, {
        maxWidth: 420,
        maxHeight: 200,
        cleanWhiteBg: true,
      });
      onChange({
        signatureImageDataUrl: dataUrl,
        showSignatureImage: true,
        showSignature: true,
      });
      setSigStatus({
        type: 'ok',
        text: isMr
          ? 'सही / स्टॅम्प फोटो सुरक्षितपणे जोडला गेला!'
          : 'Signature / Stamp image uploaded cleanly!',
      });
    } catch (err) {
      setSigStatus({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : isMr
            ? 'फोटो अपलोड होऊ शकला नाही.'
            : 'Could not upload signature/stamp image.',
      });
    } finally {
      setUploadingSig(false);
    }
  };

  const handleSelectFormat = (fmt: BillPageFormat) => {
    const next = getDefaultBillPageSetupForFormat(fmt, setup);
    onReplace(next);
  };

  const handleResetDefaultForCurrentPage = () => {
    // Resets ONLY page size/margins/font/spacing settings — preserves QR, global visibility & all data!
    const next = getDefaultBillPageSetupForFormat(setup.format, setup, setup.orientation);
    onReplace(next);
    setQrStatus({
      type: 'ok',
      text: isMr
        ? `${setup.format} साठी डीफॉल्ट पेज सेटिंग परत आली आहे (QR, बिले व इतर सेटिंग सुरक्षित आहेत).`
        : `Default page settings restored for ${setup.format} (QR, visibility & bills unchanged).`,
    });
    window.setTimeout(() => setQrStatus(null), 2600);
  };

  const handleOrientationChange = (orientation: 'Portrait' | 'Landscape') => {
    if (setup.format === '80mm' || setup.format === '58mm') {
      onChange({ orientation: 'Portrait' });
      return;
    }
    const next = { ...setup, orientation };
    if (setup.format !== 'Custom') {
      const preset = BILL_PAGE_PRESETS[setup.format];
      next.widthMm = orientation === 'Landscape' ? preset.heightMm : preset.widthMm;
      next.heightMm = orientation === 'Landscape' ? preset.widthMm : preset.heightMm;
    }
    onReplace(next);
  };

  const handleQrImageUpload = async (file: File | undefined | null) => {
    if (!file) return;
    setUploadingQr(true);
    setQrStatus(null);
    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error(isMr ? 'QR इमेज वाचता आली नाही.' : 'Could not read QR image.'));
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(file);
      });
      if (!rawDataUrl) {
        throw new Error(isMr ? 'QR इमेज रिकामी आहे.' : 'Selected image is empty.');
      }
      // Open interactive Crop & Edit modal BEFORE saving so user can trim frames & tiny UPI text!
      setPendingQrSourceUrl(rawDataUrl);
    } catch (err) {
      setQrStatus({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : isMr
            ? 'QR इमेज वाचता आली नाही.'
            : 'Could not read QR image.',
      });
    } finally {
      setUploadingQr(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveEditedQr = (editedDataUrl: string) => {
    onChange({
      paymentQrImageDataUrl: editedDataUrl,
      paymentQrMode: 'image',
      showPaymentQr: true,
    });
    setPendingQrSourceUrl(null);
    setQrStatus({
      type: 'ok',
      text: isMr
        ? 'क्रॉप व एडिट केलेला QR कोड सेव्ह झाला आणि बिलाच्या खाली जोडला गेला!'
        : 'Cropped & edited QR code saved and enabled on bottom of bill!',
    });
    window.setTimeout(() => setQrStatus(null), 2800);
  };

  const ToggleItem: React.FC<{
    checked: boolean;
    onToggle: (val: boolean) => void;
    label: string;
    hint?: string;
  }> = ({ checked, onToggle, label, hint }) => (
    <label className="flex items-start gap-2 p-2 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] hover:border-[#0F766E] cursor-pointer text-xs font-bold text-[#17324D] leading-snug">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onToggle(e.target.checked)}
        className="w-4 h-4 mt-0.5 accent-[#0F766E] shrink-0"
      />
      <span className="min-w-0">
        <span className="block">{label}</span>
        {hint && <span className="block text-[10px] font-medium text-[#475569]">{hint}</span>}
      </span>
    </label>
  );

  return (
    <div className="no-print bg-white border-2 border-[#17324D] rounded-2xl p-3 sm:p-4 shadow-lg space-y-3 text-sm text-[#263746]">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E9EEF2] pb-2.5">
        <div className="font-black text-sm sm:text-base text-[#17324D] flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#0F766E] shrink-0" />
          <span>
            {isMr
              ? 'ग्लोबल बिल सेटिंग्ज, पेज साईज व पेमेंट QR (सर्व बिलांवर लागू)'
              : 'Global Bill Settings, Custom Page Size & Payment QR (All Bills)'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetDefaultForCurrentPage}
            className="flex items-center gap-1 px-2.5 py-1.5 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] border border-amber-400 rounded-lg text-xs font-black cursor-pointer"
            title={
              isMr
                ? 'फक्त निवडलेल्या पेजची साईज, मार्जिन व फॉन्ट डीफॉल्टवर आणा (QR व बिले सुरक्षित राहतील)'
                : 'Reset ONLY page size/margin/font settings to recommended defaults for this size'
            }
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isMr ? 'डीफॉल्ट (Default)' : 'Default'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1 px-2.5 py-1.5 bg-[#17324D] hover:bg-[#102438] text-white rounded-lg text-xs font-bold cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>{isMr ? 'बंद करा' : 'Done'}</span>
          </button>
        </div>
      </div>

      {/* Inline Status Toast */}
      {qrStatus && (
        <div
          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold border ${
            qrStatus.type === 'ok'
              ? 'bg-[#ECFDF5] border-emerald-400 text-[#065F46]'
              : 'bg-[#FEF2F2] border-red-400 text-[#991B1B]'
          }`}
        >
          {qrStatus.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{qrStatus.text}</span>
        </div>
      )}

      {/* 3 Section Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#E9EEF2] pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('page')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition ${
            activeTab === 'page'
              ? 'bg-[#0F766E] text-white shadow-sm'
              : 'bg-[#F3F6F8] text-[#17324D] hover:bg-slate-200'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>{isMr ? 'पेज साईज व ऑटो-स्केल' : 'Page Size & Auto-Scale'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('global')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition ${
            activeTab === 'global'
              ? 'bg-[#0F766E] text-white shadow-sm'
              : 'bg-[#F3F6F8] text-[#17324D] hover:bg-slate-200'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{isMr ? 'हेडर / सिग्नेचर / ग्लोबल' : 'Header / Signature / Global'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('qr')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition ${
            activeTab === 'qr'
              ? 'bg-[#0F766E] text-white shadow-sm'
              : 'bg-[#F3F6F8] text-[#17324D] hover:bg-slate-200'
          }`}
        >
          <QrCode className="w-3.5 h-3.5" />
          <span>
            {isMr ? 'पेमेंट QR कोड (GPay/PhonePe)' : 'Payment QR Code'}
            {setup.showPaymentQr ? ' • ON' : ''}
          </span>
        </button>
      </div>

      {/* TAB 1: PAGE SIZE, CUSTOM W×H, ORIENTATION, MARGINS & DEFAULT */}
      {activeTab === 'page' && (
        <div className="space-y-3">
          {/* Quick Preset Pills */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-[#17324D]">
              {isMr ? 'पेपर साईज निवडा (सर्व साईजवर एकसारखाच फॉरमॅट):' : 'Select Paper Size (Same Unified Format on Every Size):'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {BILL_PRESET_ORDER.map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleSelectFormat(fmt)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition ${
                    setup.format === fmt
                      ? 'bg-[#17324D] text-white border-[#17324D]'
                      : 'bg-[#F8FAFC] text-[#17324D] border-[#CBD5E1] hover:bg-slate-200'
                  }`}
                >
                  {BILL_PAGE_PRESETS[fmt].label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onChange({ format: 'Custom' })}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition ${
                  setup.format === 'Custom'
                    ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                    : 'bg-[#EFF6FF] text-[#1D4ED8] border-blue-300 hover:bg-blue-100'
                }`}
              >
                {isMr ? 'कस्टम (Custom mm)' : 'Custom (mm)'}
              </button>
            </div>
          </div>

          {/* Numeric Dimensions, Margins, Orientation & Scale */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 items-end">
            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'रुंदी (Width mm)' : 'Width (mm)'}
              </label>
              <input
                type="number"
                min={38}
                max={420}
                step={1}
                value={setup.widthMm}
                onChange={(e) =>
                  onChange({
                    format: 'Custom',
                    widthMm: Math.max(38, Math.min(420, Number(e.target.value) || 80)),
                  })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'उंची (Height mm)' : 'Height (mm)'}
              </label>
              <input
                type="number"
                min={50}
                max={594}
                step={1}
                disabled={Boolean(setup.autoHeight)}
                value={setup.heightMm}
                onChange={(e) =>
                  onChange({
                    format: 'Custom',
                    heightMm: Math.max(50, Math.min(594, Number(e.target.value) || 148)),
                  })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'दिशा (Orientation)' : 'Orientation'}
              </label>
              <select
                value={setup.orientation || 'Portrait'}
                disabled={setup.format === '80mm' || setup.format === '58mm'}
                onChange={(e) => handleOrientationChange(e.target.value as 'Portrait' | 'Landscape')}
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-bold text-xs bg-white disabled:bg-slate-100"
              >
                <option value="Portrait">{isMr ? 'उभे (Portrait)' : 'Portrait'}</option>
                <option value="Landscape">{isMr ? 'आडवे (Landscape)' : 'Landscape'}</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'फॉन्ट (Base pt)' : 'Base Font (pt)'}
              </label>
              <input
                type="number"
                min={4}
                max={16}
                step={0.5}
                value={setup.fontSizePt}
                onChange={(e) =>
                  onChange({
                    fontSizePt: Math.max(4, Math.min(16, Number(e.target.value) || 9.5)),
                  })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'लाईन स्पेसिंग' : 'Line Spacing'}
              </label>
              <input
                type="number"
                min={1.05}
                max={1.6}
                step={0.05}
                value={setup.lineSpacingRatio ?? 1.26}
                onChange={(e) =>
                  onChange({
                    lineSpacingRatio: Math.max(1.05, Math.min(1.6, Number(e.target.value) || 1.26)),
                  })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'बॉक्स पॅडिंग' : 'Box Padding'}
              </label>
              <input
                type="number"
                min={0.35}
                max={1.5}
                step={0.05}
                value={setup.cellPaddingScale ?? 0.96}
                onChange={(e) =>
                  onChange({
                    cellPaddingScale: Math.max(0.35, Math.min(1.5, Number(e.target.value) || 0.96)),
                  })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs"
              />
            </div>
          </div>

          {/* Margins */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end">
            <div>
              <label className="text-[11px] font-bold block mb-1">Top Margin (mm)</label>
              <input
                type="number"
                min={1}
                max={30}
                step={0.5}
                value={setup.marginTopMm}
                onChange={(e) =>
                  onChange({ marginTopMm: Math.max(1, Math.min(30, Number(e.target.value) || 4)) })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold block mb-1">Bottom Margin (mm)</label>
              <input
                type="number"
                min={1}
                max={30}
                step={0.5}
                value={setup.marginBottomMm}
                onChange={(e) =>
                  onChange({ marginBottomMm: Math.max(1, Math.min(30, Number(e.target.value) || 4)) })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold block mb-1">Left Margin (mm)</label>
              <input
                type="number"
                min={1}
                max={30}
                step={0.5}
                value={setup.marginLeftMm}
                onChange={(e) =>
                  onChange({ marginLeftMm: Math.max(1, Math.min(30, Number(e.target.value) || 4)) })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold block mb-1">Right Margin (mm)</label>
              <input
                type="number"
                min={1}
                max={30}
                step={0.5}
                value={setup.marginRightMm}
                onChange={(e) =>
                  onChange({ marginRightMm: Math.max(1, Math.min(30, Number(e.target.value) || 4)) })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs"
              />
            </div>
          </div>

          {/* Auto-Scale & Auto-Height Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <ToggleItem
              checked={setup.autoScaleToFit !== false}
              onToggle={(val) => onChange({ autoScaleToFit: val })}
              label={isMr ? 'ऑटो-स्केल (काहीही कट होऊ देऊ नका)' : 'Auto-Scale to Fit (Zero Clipping)'}
              hint={
                isMr
                  ? 'लहान पेजवर अक्षरे व चौकटी आपोआप लहान होतील'
                  : 'Automatically shrinks fonts & boxes to fit tiny pages'
              }
            />
            <ToggleItem
              checked={Boolean(setup.autoHeight)}
              onToggle={(val) => onChange({ autoHeight: val })}
              label={isMr ? 'ऑटो उंची (Auto Height / Roll)' : 'Auto Height (Roll Paper)'}
              hint={isMr ? 'थर्मल रोल प्रिंटरसाठी उपयुक्त' : 'Ideal for 80mm / 58mm roll printers'}
            />
            <ToggleItem
              checked={setup.autoSaveWordOnPrint !== false}
              onToggle={(val) => onChange({ autoSaveWordOnPrint: val })}
              label={isMr ? 'प्रिंटवर Word (.docx) ऑटो-सेव्ह' : 'Auto-Save Word (.docx) on Print'}
              hint={isMr ? 'प्रत्येक प्रिंटनंतर सायलेंट कॉपी सेव्ह' : 'Saves matching bill copy after print'}
            />
          </div>

          {/* Live Size Info Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#F1F5F9] rounded-xl text-[11px] font-mono text-[#17324D]">
            <span>
              Active: <strong>{effectiveWidthMm}mm × {setup.autoHeight ? 'Auto' : `${effectiveHeightMm}mm`}</strong> ({setup.format}, {setup.orientation || 'Portrait'})
            </span>
            <span>
              Auto-Scale: <strong>{Math.round(effectiveScale * 100)}%</strong> • Effective Font: <strong>{effectiveFontPt}pt</strong>
            </span>
          </div>
        </div>
      )}

      {/* TAB 2: GLOBAL BILL SETTINGS (HEADER / SIGNATURE / VISIBILITY — APPLIES TO ALL BILLS) */}
      {activeTab === 'global' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            <ToggleItem
              checked={setup.showLabHeader !== false}
              onToggle={(v) => onChange({ showLabHeader: v })}
              label={isMr ? 'लॅब हेडर दाखवा' : 'Show Lab Header'}
              hint={isMr ? 'बंद केल्यास लेटरहेडसाठी जागा राहील' : 'Hide for pre-printed letterhead'}
            />
            <ToggleItem
              checked={setup.showLabTagline !== false}
              onToggle={(v) => onChange({ showLabTagline: v })}
              label={isMr ? 'टॅगलाईन दाखवा' : 'Show Tagline'}
            />
            <ToggleItem
              checked={setup.showLabAddress !== false}
              onToggle={(v) => onChange({ showLabAddress: v })}
              label={isMr ? 'पत्ता दाखवा' : 'Show Address'}
            />
            <ToggleItem
              checked={setup.showLabContact !== false}
              onToggle={(v) => onChange({ showLabContact: v })}
              label={isMr ? 'मोबाईल / फोन दाखवा' : 'Show Phone / Contact'}
            />
            <ToggleItem
              checked={Boolean(setup.showLabEmail)}
              onToggle={(v) => onChange({ showLabEmail: v })}
              label={isMr ? 'ईमेल दाखवा' : 'Show Email'}
            />
            <ToggleItem
              checked={setup.showRegGstin !== false}
              onToggle={(v) => onChange({ showRegGstin: v })}
              label={isMr ? 'Reg / GSTIN दाखवा' : 'Show Reg / GSTIN'}
            />
            <ToggleItem
              checked={setup.showBillBox !== false}
              onToggle={(v) => onChange({ showBillBox: v })}
              label={isMr ? 'बिल क्रमांक बॉक्स दाखवा' : 'Show Bill No. Box'}
            />
            <ToggleItem
              checked={setup.showBarcode !== false}
              onToggle={(v) => onChange({ showBarcode: v })}
              label={isMr ? 'बारकोड दाखवा' : 'Show Barcode'}
            />
            <ToggleItem
              checked={setup.showDoctorName !== false}
              onToggle={(v) => onChange({ showDoctorName: v })}
              label={isMr ? 'डॉक्टर नाव दाखवा (सर्व बिले)' : 'Show Ref. Doctor (All Bills)'}
            />
            <ToggleItem
              checked={setup.showPatientId !== false}
              onToggle={(v) => onChange({ showPatientId: v })}
              label={isMr ? 'Patient ID दाखवा' : 'Show Patient ID'}
            />
            <ToggleItem
              checked={setup.showAgeSex !== false}
              onToggle={(v) => onChange({ showAgeSex: v })}
              label={isMr ? 'वय / लिंग दाखवा' : 'Show Age / Sex'}
            />
            <ToggleItem
              checked={setup.showAmountInWords !== false}
              onToggle={(v) => onChange({ showAmountInWords: v })}
              label={isMr ? 'रक्कम अक्षरात दाखवा' : 'Show Amount in Words'}
            />
            <ToggleItem
              checked={setup.showPaymentMode !== false}
              onToggle={(v) => onChange({ showPaymentMode: v })}
              label={isMr ? 'पेमेंट पद्धत दाखवा' : 'Show Payment Mode'}
            />
            <ToggleItem
              checked={Boolean(setup.showPaymentStatusBadge)}
              onToggle={(v) => onChange({ showPaymentStatusBadge: v })}
              label={isMr ? 'PAID / DUE बॅज दाखवा' : 'Show Paid/Due Badge'}
            />
            <ToggleItem
              checked={setup.showTerms !== false}
              onToggle={(v) => onChange({ showTerms: v })}
              label={isMr ? 'अटी व शर्ती (Terms) दाखवा' : 'Show Terms'}
            />
            <ToggleItem
              checked={setup.showThankYou !== false}
              onToggle={(v) => onChange({ showThankYou: v })}
              label={isMr ? 'Thank You ओळ दाखवा' : 'Show Thank You Line'}
            />
            <ToggleItem
              checked={setup.showSignature !== false}
              onToggle={(v) => onChange({ showSignature: v })}
              label={isMr ? 'सिग्नेचर ब्लॉक दाखवा' : 'Show Signature Block'}
            />
            <ToggleItem
              checked={Boolean(setup.leaveBlankSignatureSpace)}
              onToggle={(v) => onChange({ leaveBlankSignatureSpace: v })}
              label={isMr ? 'सहीसाठी कोरी जागा सोडा' : 'Leave Blank Signature Space'}
            />
            <ToggleItem
              checked={setup.groupSubtestsOnBill !== false}
              onToggle={(v) => onChange({ groupSubtestsOnBill: v })}
              label={
                isMr
                  ? 'बिलावर प्रोफाइल / सब-टेस्ट एकत्र (CBC, Bilirubin T/D/I, Thyroid, Urine, Stool, Semen, LFT...)'
                  : 'Combine Sub-tests on Bill Only (Default)'
              }
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 items-end pt-1">
            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'हेडर उंची (लेटरहेड mm)' : 'Header Space (mm)'}
              </label>
              <input
                type="number"
                min={0}
                max={70}
                value={setup.headerHeightMm ?? 0}
                onChange={(e) =>
                  onChange({ headerHeightMm: Math.max(0, Math.min(70, Number(e.target.value) || 0)) })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'फूटर जागा (mm)' : 'Footer Space (mm)'}
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={setup.footerHeightMm ?? 0}
                onChange={(e) =>
                  onChange({ footerHeightMm: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'सहीची जागा (mm)' : 'Sig. Space (mm)'}
              </label>
              <input
                type="number"
                min={4}
                max={30}
                disabled={!setup.leaveBlankSignatureSpace}
                value={setup.signatureSpaceMm ?? 12}
                onChange={(e) =>
                  onChange({ signatureSpaceMm: Math.max(4, Math.min(30, Number(e.target.value) || 12)) })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'सहीची बाजू' : 'Signatory Position'}
              </label>
              <select
                value={setup.signatoryPosition || 'right'}
                onChange={(e) =>
                  onChange({ signatoryPosition: e.target.value as 'left' | 'center' | 'right' })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-bold text-xs bg-white"
              >
                <option value="right">{isMr ? 'उजवीकडे (Right)' : 'Right'}</option>
                <option value="center">{isMr ? 'मध्यभागी (Center)' : 'Center'}</option>
                <option value="left">{isMr ? 'डावीकडे (Left)' : 'Left'}</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'फॉन्ट प्रकार' : 'Font Family'}
              </label>
              <select
                value={setup.fontFamily || 'Arial'}
                onChange={(e) =>
                  onChange({
                    fontFamily: e.target.value as NonNullable<BillPageSetup['fontFamily']>,
                  })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-bold text-xs bg-white"
              >
                <option value="Arial">Arial</option>
                <option value="Calibri">Calibri</option>
                <option value="Georgia">Georgia</option>
                <option value="Times New Roman">Times New Roman</option>
                <option value="Noto Sans Devanagari">Noto Sans Devanagari</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'चौकट बॉर्डर' : 'Border Style'}
              </label>
              <select
                value={setup.borderStyle || 'solid'}
                onChange={(e) =>
                  onChange({ borderStyle: e.target.value as 'solid' | 'minimal' | 'none' })
                }
                className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-bold text-xs bg-white"
              >
                <option value="solid">{isMr ? 'पूर्ण बॉर्डर (Solid)' : 'Solid Boxes'}</option>
                <option value="minimal">{isMr ? 'हलकी बॉर्डर (Minimal)' : 'Minimal Lines'}</option>
                <option value="none">{isMr ? 'बॉर्डर नाही (None)' : 'No Borders'}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'सिग्नेचर टायटल (सर्व बिले)' : 'Signatory Label (All Bills)'}
              </label>
              <input
                type="text"
                value={setup.signatoryLabel ?? 'Authorized Signatory'}
                onChange={(e) => onChange({ signatoryLabel: e.target.value })}
                placeholder="Authorized Signatory"
                className="w-full min-h-[36px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg text-xs font-semibold"
              />
            </div>

            <div>
              <label className="flex items-center justify-between gap-1 text-[11px] font-bold mb-1 text-[#0F766E]">
                <span>
                  {isMr ? 'ऑपरेटर / सही नाव (सर्व बिले)' : 'Operator / Signatory Name'}
                </span>
                <label className="inline-flex items-center gap-1 cursor-pointer text-[10px] font-bold text-[#17324D]">
                  <input
                    type="checkbox"
                    checked={setup.showGlobalSignatoryName !== false}
                    onChange={(e) => onChange({ showGlobalSignatoryName: e.target.checked })}
                    className="w-3.5 h-3.5 accent-[#0F766E]"
                  />
                  <span>{isMr ? 'दाखवा' : 'Show'}</span>
                </label>
              </label>
              <input
                type="text"
                value={setup.globalSignatoryName ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  onChange({
                    globalSignatoryName: val,
                    showGlobalSignatoryName: val.trim().length > 0,
                  });
                }}
                placeholder={isMr ? 'कोरे ठेवल्यास नाव प्रिंट होणार नाही' : 'Leave blank to print NO name'}
                className="w-full min-h-[36px] px-2.5 py-1 border-2 border-teal-400 rounded-lg text-xs font-bold bg-[#F0FDFA]"
              />
              <div className="text-[10px] font-medium text-[#134E4A] mt-0.5 leading-tight">
                {isMr
                  ? 'रिकामे (Blank) ठेवल्यास बिलावर कोणतेही नाव प्रिंट होणार नाही.'
                  : 'When left blank or unchecked, no name prints on bills.'}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'धन्यवाद संदेश (Thank You Text)' : 'Thank You Message'}
              </label>
              <input
                type="text"
                value={setup.thankYouText ?? 'Thank you for visiting!'}
                onChange={(e) => onChange({ thankYouText: e.target.value })}
                placeholder="Thank you for visiting!"
                className="w-full min-h-[36px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg text-xs font-semibold"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold block mb-1">
                {isMr ? 'ग्लोबल अटी व शर्ती (Global Terms)' : 'Global Default Terms'}
              </label>
              <input
                type="text"
                value={setup.globalTermsText ?? 'Bring this bill / PID for report collection.'}
                onChange={(e) => onChange({ globalTermsText: e.target.value })}
                placeholder="Bring this bill / PID for report collection."
                className="w-full min-h-[36px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg text-xs font-semibold"
              />
            </div>
          </div>

          {/* Optional Signature / Stamp Image Uploader */}
          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-black text-[#17324D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(setup.showSignatureImage)}
                  onChange={(e) =>
                    onChange({
                      showSignatureImage: e.target.checked,
                      ...(e.target.checked ? { showSignature: true } : {}),
                    })
                  }
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <span>
                  {isMr
                    ? 'बिलावर सही / स्टॅम्प फोटो दाखवा (ऐच्छिक)'
                    : 'Show Signature / Stamp Image on Bills (Optional)'}
                </span>
              </label>
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-bold text-[#334155]">
                  {isMr ? 'उंची (mm):' : 'Height (mm):'}
                </label>
                <input
                  type="number"
                  min={6}
                  max={32}
                  value={setup.signatureImageHeightMm ?? 14}
                  onChange={(e) =>
                    onChange({
                      signatureImageHeightMm: Math.max(
                        6,
                        Math.min(32, Number(e.target.value) || 14)
                      ),
                    })
                  }
                  className="w-16 min-h-[32px] px-2 py-0.5 border border-[#CBD5E1] rounded-lg font-mono font-bold text-xs bg-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={sigFileInputRef}
                type="file"
                accept="image/*"
                onChange={handleSigFileSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingSig}
                onClick={() => sigFileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {uploadingSig
                    ? isMr
                      ? 'प्रक्रिया सुरू...'
                      : 'Processing...'
                    : setup.signatureImageDataUrl
                    ? isMr
                      ? 'सही / स्टॅम्प बदला'
                      : 'Replace Signature / Stamp'
                    : isMr
                    ? 'सही / स्टॅम्प फोटो अपलोड करा'
                    : 'Upload Signature / Stamp'}
                </span>
              </button>
              {setup.signatureImageDataUrl && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({ signatureImageDataUrl: '', showSignatureImage: false })
                  }
                  className="flex items-center gap-1 px-2.5 py-1.5 bg-[#FEF2F2] hover:bg-red-100 text-[#991B1B] border border-red-300 rounded-lg text-xs font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isMr ? 'काढा (Blank ठेवा)' : 'Remove (Keep Blank)'}</span>
                </button>
              )}
              {setup.signatureImageDataUrl && (
                <div className="px-2 py-1 bg-white border border-[#CBD5E1] rounded-lg flex items-center gap-2">
                  <img
                    src={setup.signatureImageDataUrl}
                    alt="Signature / Stamp preview"
                    className="h-9 max-w-[140px] object-contain bg-white"
                  />
                  <span className="text-[10px] font-bold text-[#0F766E]">
                    {setup.showSignatureImage ? (isMr ? 'चालू' : 'Active') : isMr ? 'बंद' : 'Hidden'}
                  </span>
                </div>
              )}
            </div>

            {sigStatus && (
              <div
                className={`text-[11px] font-bold ${
                  sigStatus.type === 'ok' ? 'text-[#0F766E]' : 'text-[#B91C1C]'
                }`}
              >
                {sigStatus.text}
              </div>
            )}

            <div className="text-[11px] font-medium text-[#475569] leading-snug">
              {isMr
                ? 'टीप: निळा/काळा स्टॅम्प व सहीचे पांढरे बॅकग्राउंड आपोआप स्वच्छ केले जाते. फोटो नसेल किंवा बंद ठेवला असेल आणि "कोरी सहीची जागा सोडा" चालू असेल, तर ती जागा हाताने सही/स्टॅम्पसाठी पूर्ण कोरी (Blank) राहील.'
                : 'Note: Light paper backgrounds are cleaned automatically while preserving ink colors. If no image is uploaded/enabled and "Leave Blank Signature Space" is ON, that area stays completely blank for physical stamp/signature.'}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FUTURE-PROOF PAYMENT QR CODE (BOTTOM OF BILL — GPAY / PHONEPE / PAYTM / ANY UPI) */}
      {activeTab === 'qr' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="lg:col-span-2 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <ToggleItem
                checked={Boolean(setup.showPaymentQr)}
                onToggle={(v) => onChange({ showPaymentQr: v })}
                label={isMr ? 'बिलाच्या खाली पेमेंट QR कोड दाखवा' : 'Show Payment QR at Bottom of Bill'}
                hint={isMr ? 'GPay, PhonePe, Paytm, BHIM सर्व स्कॅनर सपोर्ट' : 'Works with GPay, PhonePe, Paytm & any UPI app'}
              />

              <div className="p-2 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1]">
                <label className="text-[11px] font-bold block mb-1 text-[#17324D]">
                  {isMr ? 'QR स्त्रोत (Mode)' : 'QR Source Mode'}
                </label>
                <select
                  value={setup.paymentQrMode || 'auto'}
                  onChange={(e) =>
                    onChange({ paymentQrMode: e.target.value as 'auto' | 'image' | 'upi' })
                  }
                  className="w-full min-h-[32px] px-2 py-1 border border-[#CBD5E1] rounded bg-white text-xs font-bold"
                >
                  <option value="auto">{isMr ? 'Auto (Image असल्यास ती, नाहीतर UPI)' : 'Auto (Uploaded Image or UPI)'}</option>
                  <option value="image">{isMr ? 'फक्त अपलोड केलेला QR फोटो' : 'Uploaded QR Image Only'}</option>
                  <option value="upi">{isMr ? 'फक्त UPI ID मधून तयार केलेला QR' : 'Generated from UPI ID'}</option>
                </select>
              </div>
            </div>

            {/* Important Clarity Note: How to Hide/Remove QR or Barcode */}
            <div className="p-2.5 rounded-xl bg-[#FEF3C7] border border-amber-400 text-[#92400E] text-[11px] font-semibold flex items-start gap-2 leading-snug">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                {isMr ? (
                  <>
                    <strong>महत्त्वाची माहिती:</strong> बिलाच्या खाली दिसणारा <strong>Payment QR कोड</strong> हा सर्व बिलांसाठी ग्लोबल सेटिंग आहे — तो <strong>Reset Print</strong> किंवा <strong>Edit Bill</strong> ने जात नाही. तो बंद करण्यासाठी वरच्या टूलबारमधील <strong>QR ON/OFF</strong> बटन दाबा किंवा वरील <strong>“बिलाच्या खाली पेमेंट QR कोड दाखवा”</strong> टिक काढा. तसेच वरचा बारकोड बंद करायचा असल्यास <strong>Header / Signature / Global → Show Barcode</strong> बंद करा.
                  </>
                ) : (
                  <>
                    <strong>Tip:</strong> The bottom <strong>Payment QR</strong> is a global setting for all bills (not cleared by <strong>Reset Print</strong> or <strong>Edit Bill</strong>). To hide it anytime, tap the <strong>QR ON/OFF</strong> button in the top bar or uncheck <strong>Show Payment QR</strong> above. To hide the top barcode, uncheck <strong>Show Barcode</strong> in the Global tab.
                  </>
                )}
              </div>
            </div>

            {/* Upload / Edit / Replace / Remove QR Image */}
            <div className="p-3 rounded-xl bg-[#F0FDFA] border border-teal-300 space-y-2">
              <div className="text-xs font-black text-[#0F766E]">
                {isMr
                  ? '१) थेट QR इमेज अपलोड करा (Uploaded QR Image Only)'
                  : '1) Upload Direct QR Image (GPay / PhonePe / Paytm / Bank QR)'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/jpg"
                  className="hidden"
                  onChange={(e) => handleQrImageUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={uploadingQr}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {uploadingQr
                      ? isMr
                        ? 'प्रोसेस होत आहे...'
                        : 'Processing...'
                      : setup.paymentQrImageDataUrl
                      ? isMr
                        ? 'नवीन QR फोटो अपलोड / बदला'
                        : 'Replace QR Image'
                      : isMr
                      ? 'QR फोटो अपलोड करा'
                      : 'Upload QR Image'}
                  </span>
                </button>
                {setup.paymentQrImageDataUrl && (
                  <>
                    <button
                      type="button"
                      onClick={() => setPendingQrSourceUrl(setup.paymentQrImageDataUrl || null)}
                      className="flex items-center gap-1 px-2.5 py-1.5 bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] border border-blue-300 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      <Crop className="w-3.5 h-3.5" />
                      <span>{isMr ? 'QR फोटो क्रॉप / एडिट करा' : 'Edit / Crop QR'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange({ paymentQrImageDataUrl: '' })}
                      className="flex items-center gap-1 px-2.5 py-1.5 bg-[#FEF2F2] hover:bg-red-100 text-[#991B1B] border border-red-300 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isMr ? 'काढा (Remove)' : 'Remove'}</span>
                    </button>
                  </>
                )}
              </div>
              {/* Clear Marathi + English Guide: How Uploaded QR Image Works */}
              <div className="bg-white/90 border border-teal-200 rounded-lg p-2.5 text-[11px] text-[#134E4A] space-y-1 leading-snug">
                <div className="font-black">
                  {isMr ? '❓ Uploaded QR Image कसे काम करते?' : '❓ How Uploaded QR Image Works:'}
                </div>
                {isMr ? (
                  <ul className="list-disc pl-4 space-y-0.5 font-medium">
                    <li>GPay / PhonePe / Paytm मधील तुमच्या QR चा फोटो किंवा स्क्रीनशॉट अपलोड करा.</li>
                    <li>फोटो निवडताच <strong>QR क्रॉप / एडिट विंडो</strong> उघडेल — <strong>Auto QR Crop</strong> किंवा स्लाईडरने खालचे छोटे अस्पष्ट अक्षर कापून फक्त स्वच्छ चौकोनी QR सेव्ह करा.</li>
                    <li>या मोडमध्ये प्रत्येक बिलावर <strong>तुमचा अपलोड केलेला तोच QR</strong> प्रिंट होतो (ग्राहक रक्कम स्वतः टाकून पेमेंट करतात).</li>
                  </ul>
                ) : (
                  <ul className="list-disc pl-4 space-y-0.5 font-medium">
                    <li>Upload any GPay / PhonePe / Paytm / Bank QR photo or screenshot.</li>
                    <li>The <strong>Crop & Edit editor</strong> opens automatically before saving — use <strong>Auto QR Crop</strong> or sliders to remove app frames & tiny text below the QR.</li>
                    <li>This mode prints the <strong>exact same uploaded QR</strong> on every bill (customers enter the amount when paying).</li>
                  </ul>
                )}
              </div>
            </div>

            {/* UPI ID Offline QR Generator */}
            <div className="p-3 rounded-xl bg-[#EFF6FF] border border-blue-200 space-y-2">
              <div className="text-xs font-black text-[#1D4ED8]">
                {isMr
                  ? '२) किंवा UPI ID मधून ऑटो QR तयार करा (Generated from UPI ID)'
                  : '2) Or Enter UPI ID (Generates crisp scannable QR offline)'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold block mb-1">UPI ID (e.g. labname@okaxis)</label>
                  <input
                    type="text"
                    data-no-autocap="true"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={setup.paymentQrUpiId || ''}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      onChange({
                        paymentQrUpiId: val,
                        ...(val.includes('@') && !setup.showPaymentQr ? { showPaymentQr: true } : {}),
                      });
                    }}
                    placeholder="yourname@okicici"
                    className="w-full min-h-[36px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg font-mono text-xs font-bold bg-white"
                  />
                  {Boolean((setup.paymentQrUpiId || '').trim()) && !validateAndSanitizeUpiVpa(setup.paymentQrUpiId) && (
                    <div className="text-[10px] font-bold text-rose-800 bg-rose-50 border border-rose-300 rounded px-1.5 py-0.5 mt-1">
                      {isMr
                        ? '⚠ चुकीचा UPI ID फॉरमॅट — बरोबर उदा. name@okaxis (स्पेस किंवा चुकीची चिन्हे नकोत). चुकीचा QR तयार होऊ दिला जाणार नाही.'
                        : '⚠ Invalid UPI ID format (e.g. name@okaxis, no spaces/symbols). Broken QR generation is blocked for safety.'}
                    </div>
                  )}
                </div>
                <div>
                  <label className="text-[11px] font-bold block mb-1">
                    {isMr ? 'पार्टी / पेई नाव (Payee / Party Name)' : 'Payee / Party Name'}
                  </label>
                  <input
                    type="text"
                    value={setup.paymentQrPayeeName ?? ''}
                    onChange={(e) => onChange({ paymentQrPayeeName: e.target.value })}
                    placeholder={labName}
                    className="w-full min-h-[36px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg text-xs font-semibold bg-white"
                  />
                  <div className="text-[10px] font-medium text-[#1E3A5F] mt-0.5 leading-snug">
                    {isMr
                      ? 'बिलावर हे नाव दिसेल. UPI ID मोडमध्ये अंतिम बँकिंग नाव GPay/PhonePe स्वतः बँकेकडून दाखवतात (फोटो मोडमध्ये हा मजकूर फक्त कागदावर दिसतो).'
                      : 'Printed on the bill QR card. In UPI ID mode, GPay/PhonePe always verify & show the official bank account name (photo mode prints text on paper only).'}
                  </div>
                  {setup.paymentQrUpiId && !(setup.paymentQrPayeeName || '').trim() && (
                    <div className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-300 rounded px-1.5 py-0.5 mt-1">
                      {isMr
                        ? '⚠ बँक खात्यातील अचूक नाव इथे टाका (तपासायला सोपे जाईल).'
                        : '⚠ Enter exact bank account holder name here for clear printing.'}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-3 pt-1">
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#17324D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setup.paymentQrShowPayeeName !== false}
                    onChange={(e) => onChange({ paymentQrShowPayeeName: e.target.checked })}
                    className="w-4 h-4 accent-[#1D4ED8]"
                  />
                  <span>{isMr ? 'QR वर पार्टी / पेई नाव दाखवा' : 'Show Payee / Party Name'}</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#17324D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setup.paymentQrIncludeAmount !== false}
                    onChange={(e) => onChange({ paymentQrIncludeAmount: e.target.checked })}
                    className="w-4 h-4 accent-[#1D4ED8]"
                  />
                  <span>
                    {isMr
                      ? `QR मध्ये बिल रक्कम जोडा (₹${billDueAmount})`
                      : `Include Bill Amount in QR (₹${billDueAmount})`}
                  </span>
                </label>
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#17324D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setup.paymentQrShowUpiText !== false}
                    onChange={(e) => onChange({ paymentQrShowUpiText: e.target.checked })}
                    className="w-4 h-4 accent-[#1D4ED8]"
                  />
                  <span>{isMr ? 'QR खाली UPI ID दाखवा' : 'Show UPI ID text'}</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#17324D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setup.paymentQrShowAmountText !== false}
                    onChange={(e) => onChange({ paymentQrShowAmountText: e.target.checked })}
                    className="w-4 h-4 accent-[#1D4ED8]"
                  />
                  <span>
                    {isMr
                      ? 'QR खाली "Pay: Rs. Amount" दाखवा'
                      : 'Show "Pay: Rs. Amount" text below QR'}
                  </span>
                </label>
              </div>
              <div className="pt-1 space-y-1.5">
                <label className="text-xs font-black text-[#152230] block">
                  {isMr ? 'QR कोणत्या रकमेचा तयार व्हावा? (थेट बटणाने निवडा)' : 'QR Amount Rule (Choose Directly)'}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        paymentQrAmountBasis: 'net_payable',
                        showPaymentQr: true,
                      })
                    }
                    className={`pl-btn-tactile min-h-[46px] px-3 py-2 rounded-xl border-2 text-left text-xs font-extrabold transition cursor-pointer ${
                      (setup.paymentQrAmountBasis || 'net_payable') === 'net_payable'
                        ? 'bg-[#0F766E] text-white border-[#0A4F49]'
                        : 'bg-white text-[#152230] border-[#7C8B9E] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    <div className="font-black">
                      {isMr ? '✓ एकूण बिल रक्कम (Net Payable)' : '✓ Net Payable (Bill Amount)'}
                    </div>
                    <div className={`text-[11px] font-semibold mt-0.5 ${(setup.paymentQrAmountBasis || 'net_payable') === 'net_payable' ? 'text-teal-100' : 'text-slate-600'}`}>
                      {isMr ? 'Paid / Unpaid वर QR चालू (Recommended)' : 'QR on Paid / Unpaid bills (Recommended)'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        paymentQrAmountBasis: 'balance_due',
                        showPaymentQr: true,
                      })
                    }
                    className={`pl-btn-tactile min-h-[46px] px-3 py-2 rounded-xl border-2 text-left text-xs font-extrabold transition cursor-pointer ${
                      setup.paymentQrAmountBasis === 'balance_due'
                        ? 'bg-[#1D4ED8] text-white border-[#1E3A8A]'
                        : 'bg-white text-[#152230] border-[#7C8B9E] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    <div className="font-black">
                      {isMr ? '✓ फक्त बाकी रक्कम (Balance Due)' : '✓ Balance Due Only'}
                    </div>
                    <div className={`text-[11px] font-semibold mt-0.5 ${setup.paymentQrAmountBasis === 'balance_due' ? 'text-blue-100' : 'text-slate-600'}`}>
                      {isMr ? 'Paid वर QR बंद, बाकीवर QR चालू' : 'QR only when balance is due'}
                    </div>
                  </button>
                </div>
              </div>
              {/* Clear Marathi + English Guide: How Generated from UPI ID Works */}
              <div className="bg-white/90 border border-blue-200 rounded-lg p-2.5 text-[11px] text-[#1E3A8A] space-y-1 leading-snug">
                <div className="font-black">
                  {isMr ? '❓ Generated from UPI ID कसे काम करते?' : '❓ How Generated from UPI ID Works:'}
                </div>
                {isMr ? (
                  <ul className="list-disc pl-4 space-y-0.5 font-medium">
                    <li>फक्त तुमचा अचूक <strong>UPI ID</strong> (उदा. <code>9876543210@ybl</code>) आणि <strong>पार्टी / पेई नाव</strong> टाका — इंटरनेट शिवाय स्वच्छ, ठळक व 100% स्कॅनेबल QR तयार होतो.</li>
                    <li><strong>QR मध्ये बिल रक्कम जोडा</strong> चालू असल्यास प्रत्येक बिलाच्या अचूक रकमेनुसार वेगळा QR बनेल — ग्राहक स्कॅन करताच ती रक्कम आपोआप भरून येईल!</li>
                    <li>इमेज अपलोड केलेली असतानाही फक्त हा QR वापरायचा असल्यास वर <strong>QR Source Mode → Generated from UPI ID</strong> निवडा.</li>
                    <li><strong>ऑनलाइन की ऑफलाईन?</strong> QR तयार करण्यासाठी सॉफ्टवेअरला <strong>इंटरनेटची अजिबात गरज नाही (100% ऑफलाईन)</strong>. फक्त ग्राहक स्कॅन करून पैसे पाठवताना त्यांच्या फोनवर इंटरनेट लागते आणि पैसे थेट तुमच्या बँक खात्यात जमा होतात.</li>
                  </ul>
                ) : (
                  <ul className="list-disc pl-4 space-y-0.5 font-medium">
                    <li>Enter your exact <strong>UPI ID</strong> (e.g. <code>9876543210@ybl</code>) and <strong>Payee / Party Name</strong> — generates a razor-sharp scannable QR offline.</li>
                    <li>When <strong>Include Bill Amount</strong> is checked, each bill gets a dynamic QR with the exact payable amount pre-filled!</li>
                    <li>If you also have an uploaded image, choose <strong>QR Source Mode → Generated from UPI ID</strong> above.</li>
                    <li><strong>Online or Offline?</strong> Generating this dynamic-amount QR is <strong>100% offline</strong> (no internet required on the lab device). Only the customer&apos;s phone needs internet to transfer money directly to your bank account.</li>
                  </ul>
                )}
              </div>
            </div>

            {/* Position, Size, Title, Subtext & Visual Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
              <div>
                <label className="text-[11px] font-bold block mb-1">
                  {isMr ? 'QR जागा (Position)' : 'QR Position'}
                </label>
                <select
                  value={setup.paymentQrPosition || 'bottom-left'}
                  onChange={(e) =>
                    onChange({
                      paymentQrPosition: e.target.value as
                        | 'bottom-left'
                        | 'bottom-center'
                        | 'bottom-right',
                    })
                  }
                  className="w-full min-h-[36px] px-2 py-1 border border-[#CBD5E1] rounded-lg font-bold text-xs bg-white"
                >
                  <option value="bottom-left">{isMr ? 'तळाशी डावीकडे' : 'Bottom Left'}</option>
                  <option value="bottom-center">{isMr ? 'तळाशी मध्यभागी' : 'Bottom Center'}</option>
                  <option value="bottom-right">{isMr ? 'तळाशी उजवीकडे' : 'Bottom Right'}</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold block mb-1">
                  {isMr
                    ? `QR साईज (${Math.max(setup.paymentQrSizeMm ?? 24, 16)}mm — ऑटो-फिट)`
                    : `QR Size (${Math.max(setup.paymentQrSizeMm ?? 24, 16)}mm — Auto-fit)`}
                </label>
                <input
                  type="range"
                  min={16}
                  max={55}
                  step={1}
                  value={Math.max(setup.paymentQrSizeMm ?? 24, 16)}
                  onChange={(e) => onChange({ paymentQrSizeMm: Number(e.target.value) })}
                  className="w-full accent-[#0F766E] cursor-pointer"
                />
              </div>

              <div className="flex flex-wrap gap-3 pb-1">
                <label className="flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setup.paymentQrShowBorder !== false}
                    onChange={(e) => onChange({ paymentQrShowBorder: e.target.checked })}
                    className="w-4 h-4 accent-[#0F766E]"
                  />
                  <span>{isMr ? 'बॉक्स बॉर्डर' : 'Box Border'}</span>
                </label>
                <label className="flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setup.paymentQrHighContrast !== false}
                    onChange={(e) => onChange({ paymentQrHighContrast: e.target.checked })}
                    className="w-4 h-4 accent-[#0F766E]"
                  />
                  <span>{isMr ? 'ठळक प्रिंट (Bold)' : 'High Contrast'}</span>
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-[#475569]">
                  {isMr ? 'QR भाषा निवडा:' : 'QR Language:'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      paymentQrTitle: 'Scan & Pay via UPI',
                      paymentQrSubtext: 'GPay • PhonePe • Paytm • BHIM',
                    })
                  }
                  className="px-2 py-0.5 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#0F766E] hover:text-white text-[11px] font-bold cursor-pointer"
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      paymentQrTitle: 'स्कॅन करून पेमेंट करा',
                      paymentQrSubtext: 'जी-पे • फोन-पे • पेटीएम • भीम',
                    })
                  }
                  className="px-2 py-0.5 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#0F766E] hover:text-white text-[11px] font-bold cursor-pointer"
                >
                  मराठी
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      paymentQrTitle: 'Scan & Pay / पेमेंट करा',
                      paymentQrSubtext: 'GPay • PhonePe • Paytm • BHIM',
                    })
                  }
                  className="px-2 py-0.5 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#0F766E] hover:text-white text-[11px] font-bold cursor-pointer"
                >
                  {isMr ? 'दोन्ही (EN+MR)' : 'Bilingual'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold block mb-1">
                    {isMr ? 'QR शीर्षक (Title)' : 'QR Title'}
                  </label>
                  <input
                    type="text"
                    value={setup.paymentQrTitle ?? 'Scan & Pay via UPI'}
                    onChange={(e) => onChange({ paymentQrTitle: e.target.value })}
                    placeholder="Scan & Pay via UPI"
                    className="w-full min-h-[36px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold block mb-1">
                    {isMr ? 'QR उपशीर्षक (Apps / Subtext)' : 'QR Subtext'}
                  </label>
                  <input
                    type="text"
                    value={setup.paymentQrSubtext ?? 'GPay • PhonePe • Paytm • BHIM'}
                    onChange={(e) => onChange({ paymentQrSubtext: e.target.value })}
                    placeholder="GPay • PhonePe • Paytm • BHIM"
                    className="w-full min-h-[36px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg text-xs font-semibold"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Live Crisp QR Preview Box */}
          <div className="p-3 rounded-xl bg-[#F8FAFC] border-2 border-[#CBD5E1] flex flex-col items-center text-center gap-2">
            <div className="text-xs font-black text-[#17324D]">
              {isMr ? 'लाईव्ह QR प्रिव्ह्यू' : 'Live QR Preview'}
            </div>
            {previewQrDataUrl ? (
              <div
                className={`bg-white p-2 rounded-lg flex flex-col items-center gap-1 ${
                  setup.paymentQrShowBorder !== false ? 'border-2 border-black' : ''
                }`}
              >
                <div
                  className={`text-[10px] font-black text-black leading-tight ${
                    /^[\x00-\x7F\s•|&\-+.,/()]+$/.test(setup.paymentQrTitle || 'Scan & Pay via UPI') ? 'uppercase' : ''
                  }`}
                >
                  {setup.paymentQrTitle || 'Scan & Pay via UPI'}
                </div>
                <img
                  src={previewQrDataUrl}
                  alt="Payment QR Preview"
                  className="w-28 h-28 object-contain bg-white"
                  style={{ imageRendering: 'pixelated' }}
                />
                {setup.paymentQrShowAmountText !== false && setup.paymentQrIncludeAmount !== false && (
                  <div className="text-[9.5px] font-black text-black leading-tight whitespace-nowrap">
                    Pay: Rs. {billDueAmount} ({(setup.paymentQrAmountBasis || 'net_payable') === 'balance_due' ? 'Balance Due' : 'Bill Amount'})
                  </div>
                )}
                {setup.paymentQrShowPayeeName !== false && (setup.paymentQrPayeeName || labName) && (
                  <div className="text-[9.5px] font-black text-black leading-tight break-words max-w-[140px]">
                    {setup.paymentQrPayeeName || labName}
                  </div>
                )}
                {setup.paymentQrShowUpiText !== false && setup.paymentQrUpiId && (
                  <div className="text-[9px] font-mono font-bold text-black break-all">
                    {setup.paymentQrUpiId}
                  </div>
                )}
                <div className="text-[9px] font-semibold text-[#111827]">
                  {setup.paymentQrSubtext || 'GPay • PhonePe • Paytm • BHIM'}
                </div>
              </div>
            ) : (
              <div className="w-32 h-32 rounded-lg border-2 border-dashed border-[#94A3B8] bg-white flex flex-col items-center justify-center p-2 text-[10px] font-semibold text-[#475569]">
                <QrCode className="w-8 h-8 mb-1 text-[#94A3B8]" />
                {isMr
                  ? 'QR फोटो अपलोड करा किंवा UPI ID टाका'
                  : 'Upload QR photo or enter UPI ID'}
              </div>
            )}
            <div className="text-[10px] font-mono text-[#475569]">
              {setup.showPaymentQr
                ? `Active (${previewQrSource}) • ${effectiveQrMm}mm on bill`
                : isMr
                ? 'सध्या बंद आहे (Show चालू करा)'
                : 'Currently Hidden'}
            </div>
          </div>
        </div>
      )}

      {/* Interactive QR Photo Crop & Edit Modal (opens before saving uploaded image OR on Edit click) */}
      {pendingQrSourceUrl && (
        <QrImageEditorModal
          sourceDataUrl={pendingQrSourceUrl}
          language={language}
          initialHighContrast={setup.paymentQrHighContrast !== false}
          onSave={handleSaveEditedQr}
          onCancel={() => setPendingQrSourceUrl(null)}
        />
      )}
    </div>
  );
};
