import React, { useEffect, useRef, useState } from 'react';
import {
  Sliders,
  Palette,
  FileImage,
  Upload,
  Trash2,
  Plus,
  Copy,
  Check,
  Sparkles,
  Image as ImageIcon,
} from 'lucide-react';
import { LabSettings } from '../types/pathology';
import {
  DEFAULT_UNIFIED_PRINT_CONTROL,
  UnifiedPrintColorControl,
  UnifiedPrintControlSettings,
  normalizeUnifiedPrintControl,
} from '../utils/unifiedDocumentLayout';
import {
  DigitalLetterheadConfig,
  LETTERHEAD_FONT_OPTIONS,
  LetterheadMode,
  LetterheadScope,
  compressLetterheadImageFile,
  copyReportLetterheadToBill,
  createDefaultDigitalLetterhead,
  loadDigitalLetterhead,
  saveDigitalLetterhead,
} from '../utils/letterheadStorage';

interface UnifiedPrintLetterheadPanelProps {
  settings: LabSettings;
  onSaveSettings: (updated: LabSettings) => void;
  language: 'mr' | 'en';
}

export const UnifiedPrintLetterheadPanel: React.FC<UnifiedPrintLetterheadPanelProps> = ({
  settings,
  onSaveSettings,
  language,
}) => {
  const isMr = language === 'mr';
  const [activeSubTab, setActiveSubTab] = useState<'print-color' | 'report' | 'bill'>('print-color');
  const [showOffsets, setShowOffsets] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [reportLh, setReportLh] = useState<DigitalLetterheadConfig>(() =>
    createDefaultDigitalLetterhead('report')
  );
  const [billLh, setBillLh] = useState<DigitalLetterheadConfig>(() =>
    createDefaultDigitalLetterhead('bill')
  );
  const [loadingLh, setLoadingLh] = useState(true);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const headerImgInputRef = useRef<HTMLInputElement | null>(null);
  const footerImgInputRef = useRef<HTMLInputElement | null>(null);
  const bgImgInputRef = useRef<HTMLInputElement | null>(null);
  const machinePhotoInputRef = useRef<HTMLInputElement | null>(null);

  const unified = normalizeUnifiedPrintControl(settings.unifiedPrintControl);

  useEffect(() => {
    let active = true;
    Promise.all([loadDigitalLetterhead('report'), loadDigitalLetterhead('bill')]).then(
      ([rep, bill]) => {
        if (!active) return;
        setReportLh(rep);
        setBillLh(bill);
        setLoadingLh(false);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 2600);
  };

  const updateUnified = (patch: Partial<UnifiedPrintControlSettings>) => {
    const next: UnifiedPrintControlSettings = normalizeUnifiedPrintControl({
      ...unified,
      ...patch,
      pdfOffset: { ...unified.pdfOffset, ...(patch.pdfOffset || {}) },
      wordOffset: { ...unified.wordOffset, ...(patch.wordOffset || {}) },
      color: { ...unified.color, ...(patch.color || {}) },
    });
    onSaveSettings({ ...settings, unifiedPrintControl: next });
    flash(isMr ? 'प्रिंट व कलर सेटिंग्ज जतन झाल्या!' : 'Print & Color settings saved!');
  };

  const activeScope: LetterheadScope = activeSubTab === 'bill' ? 'bill' : 'report';
  const currentLh = activeScope === 'bill' ? billLh : reportLh;

  const updateLetterhead = async (
    scope: LetterheadScope,
    next: DigitalLetterheadConfig,
    toast?: string
  ) => {
    if (scope === 'bill') setBillLh(next);
    else setReportLh(next);
    await saveDigitalLetterhead(scope, next);
    if (toast) flash(toast);
  };

  const handleUploadImage = async (
    file: File | undefined,
    scope: LetterheadScope,
    slot: 'logo' | 'header' | 'footer' | 'bg' | 'machine'
  ) => {
    if (!file) return;
    if (file.type === 'application/pdf') {
      flash(
        isMr
          ? 'PDF थेट न वापरता तिचे पहिले पान 300 DPI PNG/JPG म्हणून सेव्ह करून अपलोड करा (स्पष्ट व जलद ऑफलाइन प्रिंटसाठी).'
          : 'Export PDF page 1 as 300 DPI PNG/JPG first for crisp fast offline Print, PDF & Word.'
      );
      return;
    }
    try {
      const keepPng = slot === 'logo' || slot === 'machine' || file.type === 'image/png';
      const maxDim = slot === 'logo' || slot === 'machine' ? 900 : 1800;
      const dataUrl = await compressLetterheadImageFile(file, {
        maxWidth: maxDim,
        maxHeight: slot === 'header' || slot === 'footer' ? 700 : maxDim,
        keepPng,
      });
      const base = scope === 'bill' ? billLh : reportLh;
      if (slot === 'logo') {
        await updateLetterhead(
          scope,
          { ...base, logoDataUrl: dataUrl },
          isMr ? 'लोगो जतन झाला!' : 'Logo saved!'
        );
      } else if (slot === 'header') {
        await updateLetterhead(
          scope,
          { ...base, headerImageDataUrl: dataUrl, mode: 'images' },
          isMr ? 'हेडर इमेज जतन झाली!' : 'Header image saved!'
        );
      } else if (slot === 'footer') {
        await updateLetterhead(
          scope,
          { ...base, footerImageDataUrl: dataUrl, mode: 'images' },
          isMr ? 'फुटर इमेज जतन झाली!' : 'Footer image saved!'
        );
      } else if (slot === 'bg') {
        await updateLetterhead(
          scope,
          { ...base, backgroundImageDataUrl: dataUrl, mode: 'images' },
          isMr ? 'पूर्ण लेटरहेड बॅकग्राउंड जतन झाले!' : 'Full letterhead background saved!'
        );
      } else if (slot === 'machine') {
        const nextPhotos = [
          ...base.footerPhotos,
          {
            id: `fp_${Date.now()}`,
            label: file.name.replace(/\.[^.]+$/, '').slice(0, 20),
            dataUrl,
          },
        ].slice(0, 8);
        await updateLetterhead(
          scope,
          { ...base, footerPhotos: nextPhotos },
          isMr ? 'फुटर फोटो जोडला!' : 'Footer photo added!'
        );
      }
    } catch {
      flash(
        isMr
          ? 'इमेज वाचताना त्रुटी आली. कृपया PNG किंवा JPG वापरा.'
          : 'Could not read image. Please upload a PNG or JPG file.'
      );
    }
  };

  const colorTargets: Array<{ key: keyof UnifiedPrintColorControl; mr: string; en: string }> = [
    { key: 'report', mr: 'रिपोर्ट (Print)', en: 'Report Print' },
    { key: 'bill', mr: 'बिल (Print)', en: 'Bill Print' },
    { key: 'header', mr: 'हेडर (Header)', en: 'Header' },
    { key: 'footer', mr: 'फुटर (Footer)', en: 'Footer' },
    { key: 'pdf', mr: 'PDF फाईल', en: 'PDF Export' },
    { key: 'word', mr: 'Word (.docx)', en: 'Word Export' },
  ];

  const lhModes: Array<{ value: LetterheadMode; mr: string; en: string }> = [
    { value: 'default', mr: 'मूळ साधा हेडर', en: 'Default Text' },
    { value: 'manual', mr: 'मॅन्युअल डिझायनर (फॉन्ट/कलर)', en: 'Manual Designer' },
    { value: 'images', mr: 'हेडर / फुटर / पूर्ण इमेज', en: 'Uploaded Images' },
    { value: 'preprinted', mr: 'छापील पॅड (रिकामी जागा)', en: 'Pre-Printed Pad' },
  ];

  return (
    <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-sm border-2 border-[#0F766E]/30 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-[#0F766E] text-white rounded-xl shrink-0">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-[#17324D] text-base sm:text-lg leading-tight">
              {isMr
                ? 'एकत्रित प्रिंट, कलर आणि डिजिटल लेटरहेड सेंटर'
                : 'Unified Print, Color & Digital Letterhead Hub'}
            </h3>
            <p className="text-xs text-[#475569]">
              {isMr
                ? 'Screen Print, PDF व Word ची एकच मापे, स्वतंत्र Color/B&W स्विच आणि रिपोर्ट व बिलासाठी वेगळे लेटरहेड.'
                : 'Single margin/header/footer truth for Screen, PDF & Word, independent Color/B&W toggles, and separate Report & Bill letterheads.'}
            </p>
          </div>
        </div>
        {statusMsg && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#DCFCE7] text-[#166534] border border-[#166534]/30 rounded-lg text-xs font-bold">
            <Check className="w-3.5 h-3.5" />
            <span>{statusMsg}</span>
          </div>
        )}
      </div>

      {/* Main 3 Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#D4DEE6] pb-2.5">
        <button
          type="button"
          onClick={() => setActiveSubTab('print-color')}
          className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer ${
            activeSubTab === 'print-color'
              ? 'bg-[#17324D] text-white border-[#17324D]'
              : 'bg-[#F8FAFC] text-[#17324D] border-[#CBD5E1] hover:border-[#0F766E]'
          }`}
        >
          <Palette className="w-4 h-4" />
          <span>{isMr ? '१. प्रिंट मापे व कलर कंट्रोल' : '1. Print & Color Control'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('report')}
          className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer ${
            activeSubTab === 'report'
              ? 'bg-[#0F766E] text-white border-[#0F766E]'
              : 'bg-[#F8FAFC] text-[#17324D] border-[#CBD5E1] hover:border-[#0F766E]'
          }`}
        >
          <FileImage className="w-4 h-4" />
          <span>{isMr ? '२. रिपोर्ट लेटरहेड' : '2. Report Letterhead'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('bill')}
          className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer ${
            activeSubTab === 'bill'
              ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
              : 'bg-[#F8FAFC] text-[#17324D] border-[#CBD5E1] hover:border-blue-500'
          }`}
        >
          <ImageIcon className="w-4 h-4" />
          <span>{isMr ? '३. बिल लेटरहेड' : '3. Bill Letterhead'}</span>
        </button>
      </div>

      {/* TAB 1: UNIFIED PRINT & COLOR CONTROL */}
      {activeSubTab === 'print-color' && (
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-[#EFF6FF] border border-blue-200 text-xs text-[#1E3A8A] space-y-1 leading-relaxed">
            <div className="font-bold">
              {isMr
                ? '📍 हे कोठे आहे व कसे वापरायचे:'
                : '📍 Location & How to Use:'}
            </div>
            <div>
              {isMr
                ? 'सेटिंग्ज (⚙️) → वरच्या बाजूला "एकत्रित प्रिंट, कलर आणि डिजिटल लेटरहेड सेंटर". येथे दिलेली मार्जिन, हेडर उंची व फुटर उंची Screen Print, PDF आणि Word या तिन्ही ठिकाणी एकसारखी लागू होते (किमान 6mm सुरक्षित कडा आपोआप राखली जाते).'
                : 'Located in Settings (⚙️) → top hub. Margins, header height & footer height sync across Screen Print, PDF & Word automatically (minimum 6mm safe print edge is always enforced).'}
            </div>
            <div className="text-[#475569]">
              {isMr
                ? '⚠️ मर्यादा: MS Word च्या अंतर्गत ओळ-गणनेमुळे कधी कधी 1–2mm चा किरकोळ फरक दिसू शकतो — तो खालील "PDF व Word साठी सूक्ष्म मार्जिन दुरुस्ती (±mm)" ने सहज जुळवता येतो.'
                : '⚠️ Limitation: MS Word internal line metrics can vary by ~1–2mm — adjust via the ±mm Calibration Offsets below if needed.'}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#F0FDFA] border border-teal-200">
            <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#134E4A] cursor-pointer">
              <input
                type="checkbox"
                checked={unified.enabled}
                onChange={(e) => updateUnified({ enabled: e.target.checked })}
                className="w-4 h-4 accent-[#0F766E]"
              />
              <span>
                {isMr
                  ? 'Screen Print, PDF आणि Word मध्ये एकसारखीच मापे वापरा (Safe-Print Unit चालू)'
                  : 'Sync identical margins & header/footer heights across Screen, PDF & Word'}
              </span>
            </label>
            <button
              type="button"
              onClick={() => updateUnified(DEFAULT_UNIFIED_PRINT_CONTROL)}
              className="px-2.5 py-1 rounded-lg bg-white border border-teal-300 text-xs font-bold text-[#0F766E] hover:bg-teal-50 cursor-pointer"
            >
              {isMr ? 'मूळ मापे (Reset)' : 'Reset Defaults'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
            {(
              [
                ['marginTopMm', isMr ? 'वर मार्जिन (mm)' : 'Top (mm)', 0, 80],
                ['marginBottomMm', isMr ? 'खाली मार्जिन (mm)' : 'Bottom (mm)', 0, 80],
                ['marginLeftMm', isMr ? 'डावीकडे (mm)' : 'Left (mm)', 0, 35],
                ['marginRightMm', isMr ? 'उजवीकडे (mm)' : 'Right (mm)', 0, 35],
                ['headerHeightMm', isMr ? 'हेडर उंची (mm)' : 'Header H (mm)', 0, 100],
                ['footerHeightMm', isMr ? 'फुटर उंची (mm)' : 'Footer H (mm)', 0, 90],
                ['safeEdgeFloorMm', isMr ? 'किमान कडा (Floor)' : 'Safe Edge (mm)', 0, 15],
              ] as const
            ).map(([field, label, min, max]) => (
              <div key={field} className="bg-[#F8FAFC] p-2.5 rounded-xl border border-[#CBD5E1]">
                <label className="block text-[11px] font-bold text-[#334155] mb-1">{label}</label>
                <input
                  type="number"
                  step="0.5"
                  min={min}
                  max={max}
                  value={unified[field]}
                  onChange={(e) => updateUnified({ [field]: Number(e.target.value) })}
                  className="w-full px-2 py-1 rounded-lg border border-[#CBD5E1] bg-white text-sm font-bold text-[#17324D] tabular-nums"
                />
              </div>
            ))}
          </div>
          <div className="text-[11px] text-[#475569] bg-[#FFFBEB] border border-amber-200 rounded-lg px-3 py-1.5">
            {isMr
              ? 'टीप: ही "हेडर उंची" व "फुटर उंची" प्रिंट प्रिव्ह्यू, PDF व Word या तिन्ही ठिकाणी एकसारखी लागू होते. छापील पॅडवर वरच्या पट्टीखाली नाव येण्यासाठी "हेडर उंची (mm)" पट्टी मोजून (उदा. 42–55mm) ठेवा आणि खालील फोटो/टीपेच्या वर फुटर लाईन ठेवण्यासाठी "फुटर उंची (mm)" (उदा. 35–48mm) ठेवा.'
              : 'Tip: These Header & Footer heights are the single master values synced across Print Preview, PDF & Word. Measure your pre-printed header band (e.g. 42–55mm) and bottom artwork band (e.g. 35–48mm) so text and the footer line never overlap letterhead ink.'}
          </div>

          {/* Centralized Color vs B&W independent switches */}
          <div className="space-y-2">
            <div className="text-xs sm:text-sm font-bold text-[#17324D]">
              {isMr
                ? 'स्वतंत्र Color / Black & White निवड (प्रत्येक भागासाठी वेगळी)'
                : 'Independent Color / Black & White Choice (All in One Place)'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {colorTargets.map((item) => {
                const mode = unified.color[item.key];
                return (
                  <div
                    key={item.key}
                    className="p-2.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] space-y-1.5"
                  >
                    <div className="text-[11px] font-bold text-[#17324D] truncate">
                      {isMr ? item.mr : item.en}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateUnified({ color: { ...unified.color, [item.key]: 'color' } })
                        }
                        className={`py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                          mode === 'color'
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-white text-[#475569] border-[#CBD5E1]'
                        }`}
                      >
                        Color
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateUnified({ color: { ...unified.color, [item.key]: 'bw' } })
                        }
                        className={`py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                          mode === 'bw'
                            ? 'bg-[#17324D] text-white border-[#17324D]'
                            : 'bg-white text-[#475569] border-[#CBD5E1]'
                        }`}
                      >
                        B&amp;W
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optional Fine Calibration Offsets for PDF & Word */}
          <div className="border border-[#CBD5E1] rounded-xl p-3 bg-[#F8FAFC] space-y-2.5">
            <button
              type="button"
              onClick={() => setShowOffsets((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-bold text-[#17324D] cursor-pointer"
            >
              <span>
                {isMr
                  ? 'PDF व Word साठी सूक्ष्म मार्जिन दुरुस्ती (Calibration ±mm — गरज असल्यास)'
                  : 'Fine Calibration Offsets for PDF & Word (±mm relative to Screen Print)'}
              </span>
              <span className="text-[#0F766E]">{showOffsets ? '▲' : '▼'}</span>
            </button>
            {showOffsets && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {(['pdfOffset', 'wordOffset'] as const).map((group) => (
                  <div key={group} className="bg-white p-2.5 rounded-lg border border-[#CBD5E1] space-y-1.5">
                    <div className="text-xs font-bold text-[#17324D]">
                      {group === 'pdfOffset'
                        ? isMr
                          ? 'PDF फरक (mm)'
                          : 'PDF Offset (mm)'
                        : isMr
                        ? 'Word फरक (mm)'
                        : 'Word Offset (mm)'}
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(['topMm', 'bottomMm', 'leftMm', 'rightMm'] as const).map((side) => (
                        <div key={side}>
                          <label className="block text-[10px] font-semibold text-[#64748B]">
                            {side.replace('Mm', '')}
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            min={-10}
                            max={10}
                            value={unified[group][side]}
                            onChange={(e) =>
                              updateUnified({
                                [group]: {
                                  ...unified[group],
                                  [side]: Number(e.target.value),
                                },
                              })
                            }
                            className="w-full px-1.5 py-1 rounded border border-[#CBD5E1] text-xs font-bold tabular-nums"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2 & 3: REPORT / BILL DIGITAL LETTERHEAD */}
      {(activeSubTab === 'report' || activeSubTab === 'bill') && !loadingLh && (
        <div className="space-y-4">
          {/* Inline Placement Guide, Recommended Image Sizes & Real Limitations */}
          <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-amber-300 text-xs text-[#78350F] space-y-2 leading-relaxed">
            <div className="font-bold text-sm text-[#92400E]">
              {activeScope === 'report'
                ? isMr
                  ? '📘 रिपोर्ट लेटरहेड कसे टाकावे, इमेज साईज आणि मर्यादा (A4 रिपोर्टसाठी)'
                  : '📘 Report Letterhead Guide, Image Specs & Limitations (A4)'
                : isMr
                ? '📘 बिल लेटरहेड कसे टाकावे, इमेज साईज आणि मर्यादा (A5 / थर्मल बिलासाठी)'
                : '📘 Bill Letterhead Guide, Image Specs & Limitations (A5 / Thermal)'}
            </div>
            <div>
              {isMr
                ? '१) वरून मोड निवडा (मॅन्युअल डिझायनर किंवा हेडर/फुटर/पूर्ण इमेज) → २) खाली लोगो/फोटो अपलोड करा किंवा ओळी टाका → ३) प्रत्येक बदल आपोआप सेव्ह होतो आणि पुढील रिपोर्ट/बिल प्रिंटवर लगेच दिसतो.'
                : '1) Pick a mode (Manual Designer or Uploaded Images) → 2) Upload logo/banners or type lines → 3) Every change auto-saves immediately and appears on Print/PDF.'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] bg-white/80 p-2.5 rounded-lg border border-amber-200 text-[#1E293B]">
              <div>
                <div className="font-bold text-[#0F766E]">
                  {isMr ? 'हेडर बॅनर इमेज' : 'Header Banner'}
                </div>
                <div>
                  {activeScope === 'report'
                    ? '2200 × 320 px (20–30mm)'
                    : '1600 × 240 px (14–22mm)'}
                </div>
                <div className="text-[#64748B]">PNG / JPG · 300 DPI</div>
              </div>
              <div>
                <div className="font-bold text-[#0F766E]">
                  {isMr ? 'फुटर बॅनर इमेज' : 'Footer Banner'}
                </div>
                <div>
                  {activeScope === 'report'
                    ? '2200 × 180 px (12–18mm)'
                    : '1600 × 140 px (10–14mm)'}
                </div>
                <div className="text-[#64748B]">PNG / JPG · 300 DPI</div>
              </div>
              <div>
                <div className="font-bold text-[#0F766E]">
                  {isMr ? 'पूर्ण पान बॅकग्राउंड' : 'Full Page BG'}
                </div>
                <div>
                  {activeScope === 'report'
                    ? 'A4: 2480 × 3508 px'
                    : 'A5: 1748 × 2480 px'}
                </div>
                <div className="text-[#64748B]">
                  {isMr ? 'मधला भाग पांढरा ठेवा' : 'Keep center area white'}
                </div>
              </div>
              <div>
                <div className="font-bold text-[#0F766E]">
                  {isMr ? 'लोगो व मशीन फोटो' : 'Logo & Machine Photos'}
                </div>
                <div>
                  {activeScope === 'report'
                    ? isMr
                      ? 'लोगो 500×500 | मशीन 400×250'
                      : 'Logo 500×500 | Machine 400×250'
                    : isMr
                    ? 'लोगो 400×400 | बॅज 320×200'
                    : 'Logo 400×400 | Badge 320×200'}
                </div>
                <div className="text-[#64748B]">
                  {isMr ? 'पारदर्शक PNG उत्तम (कमाल 8 फोटो)' : 'Transparent PNG best (max 8)'}
                </div>
              </div>
            </div>
            <div className="text-[11px] text-[#78350F] space-y-0.5">
              <div>
                {isMr
                  ? '• मर्यादा १: थेट PDF फाईल येथे अपलोड होत नाही — PDF चे पहिले पान 300 DPI PNG किंवा JPG मध्ये सेव्ह करून अपलोड करा.'
                  : '• Limit 1: Direct PDF upload is not supported — export page 1 as 300 DPI PNG/JPG first.'}
              </div>
              <div>
                {isMr
                  ? '• मर्यादा २: खूप मोठ्या इमेज फाईल्स (1600px पेक्षा जास्त) ऑफलाइन स्पीडसाठी आपोआप ऑप्टिमाईझ केल्या जातात.'
                  : '• Limit 2: Very large images are automatically compressed/resized so offline speed stays fast.'}
              </div>
              <div>
                {isMr
                  ? '• मर्यादा ३: Screen Print आणि PDF मध्ये पूर्ण बॅकग्राउंड, वॉटरमार्क व मशीन फोटो पूर्णपणे दिसतात; Word (.docx) फाईलमध्ये फक्त लोगो, हेडर इमेज व मॅन्युअल ओळी जातात.'
                  : '• Limit 3: Screen Print & PDF show full background, watermark & machine photos; Word (.docx) embeds logo, header image & manual lines.'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {lhModes.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() =>
                    void updateLetterhead(
                      activeScope,
                      { ...currentLh, mode: m.value },
                      isMr ? 'मोड जतन झाला!' : 'Mode updated!'
                    )
                  }
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    currentLh.mode === m.value
                      ? activeScope === 'bill'
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                        : 'bg-[#0F766E] text-white border-[#0F766E]'
                      : 'bg-[#F8FAFC] text-[#17324D] border-[#CBD5E1]'
                  }`}
                >
                  {isMr ? m.mr : m.en}
                </button>
              ))}
            </div>

            {activeScope === 'bill' && (
              <button
                type="button"
                onClick={async () => {
                  const next = await copyReportLetterheadToBill();
                  setBillLh(next);
                  flash(
                    isMr
                      ? 'रिपोर्ट लेटरहेड बिलावर कॉपी झाले!'
                      : 'Copied Report Letterhead to Bill!'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EFF6FF] hover:bg-blue-100 border border-blue-300 text-[#1D4ED8] text-xs font-bold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>
                  {isMr ? 'रिपोर्टमधून कॉपी करा' : 'Copy from Report Letterhead'}
                </span>
              </button>
            )}
          </div>

          {/* Hidden File Inputs */}
          <input
            ref={logoInputRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => {
              void handleUploadImage(e.target.files?.[0], activeScope, 'logo');
              e.target.value = '';
            }}
          />
          <input
            ref={headerImgInputRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => {
              void handleUploadImage(e.target.files?.[0], activeScope, 'header');
              e.target.value = '';
            }}
          />
          <input
            ref={footerImgInputRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => {
              void handleUploadImage(e.target.files?.[0], activeScope, 'footer');
              e.target.value = '';
            }}
          />
          <input
            ref={bgImgInputRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => {
              void handleUploadImage(e.target.files?.[0], activeScope, 'bg');
              e.target.value = '';
            }}
          />
          <input
            ref={machinePhotoInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              void handleUploadImage(e.target.files?.[0], activeScope, 'machine');
              e.target.value = '';
            }}
          />

          {/* Lab Logo Row (Uniform height, proportional width) */}
          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {currentLh.logoDataUrl ? (
                <img
                  src={currentLh.logoDataUrl}
                  alt="Logo"
                  className="h-12 w-auto object-contain bg-white border border-slate-200 rounded p-0.5"
                />
              ) : (
                <div className="h-12 w-12 rounded border border-dashed border-slate-300 bg-white flex items-center justify-center text-[10px] text-slate-400">
                  Logo
                </div>
              )}
              <div className="space-y-1">
                <div className="text-xs font-bold text-[#17324D]">
                  {isMr
                    ? 'लॅब लोगो (उंची फिक्स — रुंदी आपोआप प्रमाणबद्ध)'
                    : 'Lab Logo (Fixed height — proportional width)'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F766E] text-white text-[11px] font-bold cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>{currentLh.logoDataUrl ? (isMr ? 'बदला' : 'Replace') : isMr ? 'लोगो अपलोड' : 'Upload Logo'}</span>
                  </button>
                  {currentLh.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        void updateLetterhead(activeScope, { ...currentLh, logoDataUrl: '' })
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{isMr ? 'काढा' : 'Remove'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <label className="font-bold text-[#334155]">
                {isMr ? 'उंची (mm):' : 'Height (mm):'}
              </label>
              <input
                type="number"
                min={8}
                max={32}
                value={currentLh.logoHeightMm}
                onChange={(e) =>
                  void updateLetterhead(activeScope, {
                    ...currentLh,
                    logoHeightMm: Math.max(8, Math.min(32, Number(e.target.value) || 14)),
                  })
                }
                className="w-16 px-2 py-1 border border-[#CBD5E1] rounded-lg bg-white font-bold"
              />
              <select
                value={currentLh.logoPosition}
                onChange={(e) =>
                  void updateLetterhead(activeScope, {
                    ...currentLh,
                    logoPosition: e.target.value as 'left' | 'center' | 'right',
                  })
                }
                className="px-2 py-1 border border-[#CBD5E1] rounded-lg bg-white font-bold"
              >
                <option value="left">{isMr ? 'डावीकडे' : 'Left'}</option>
                <option value="center">{isMr ? 'मध्यभागी' : 'Center'}</option>
                <option value="right">{isMr ? 'उजवीकडे' : 'Right'}</option>
              </select>
            </div>
          </div>

          {/* Manual Per-Line Header & Footer Designer */}
          {currentLh.mode === 'manual' && (
            <div className="space-y-3 p-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC]">
              {(['headerLines', 'footerLines'] as const).map((lineGroup) => {
                const isHeader = lineGroup === 'headerLines';
                return (
                  <div key={lineGroup} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-[#17324D]">
                        {isHeader
                          ? isMr
                            ? 'हेडर ओळी (प्रत्येक ओळीचा फॉन्ट, साईझ व कलर वेगळा)'
                            : 'Header Lines (Custom Font, Size & Color per Line)'
                          : isMr
                          ? 'फुटर ओळी'
                          : 'Footer Lines'}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = [
                            ...currentLh[lineGroup],
                            {
                              id: `${lineGroup}_${Date.now()}`,
                              text: '',
                              fontFamily: 'Arial, sans-serif',
                              fontSizePt: isHeader ? 9 : 7.5,
                              bold: false,
                              color: '#334155',
                              align: isHeader ? ('left' as const) : ('center' as const),
                            },
                          ];
                          void updateLetterhead(activeScope, { ...currentLh, [lineGroup]: next });
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0F766E] text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isMr ? 'ओळ जोडा' : 'Add Line'}</span>
                      </button>
                    </div>
                    {currentLh[lineGroup].map((line, idx) => (
                      <div
                        key={line.id}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center bg-white p-2 rounded-lg border border-slate-200"
                      >
                        <input
                          type="text"
                          value={line.text}
                          placeholder={
                            isHeader
                              ? idx === 0
                                ? settings.labName
                                : isMr
                                ? 'पत्ता / फोन / टॅगलाईन'
                                : 'Address / Phone / Tagline'
                              : isMr
                              ? 'फुटर मजकूर'
                              : 'Footer text'
                          }
                          onChange={(e) => {
                            const copy = [...currentLh[lineGroup]];
                            copy[idx] = { ...line, text: e.target.value };
                            void updateLetterhead(activeScope, { ...currentLh, [lineGroup]: copy });
                          }}
                          className="sm:col-span-5 px-2 py-1 border border-[#CBD5E1] rounded text-xs"
                        />
                        <select
                          value={line.fontFamily}
                          onChange={(e) => {
                            const copy = [...currentLh[lineGroup]];
                            copy[idx] = { ...line, fontFamily: e.target.value };
                            void updateLetterhead(activeScope, { ...currentLh, [lineGroup]: copy });
                          }}
                          className="sm:col-span-3 px-1.5 py-1 border border-[#CBD5E1] rounded text-[11px]"
                        >
                          {LETTERHEAD_FONT_OPTIONS.map((f) => (
                            <option key={f} value={f}>
                              {f.split(',')[0]}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={6}
                          max={28}
                          value={line.fontSizePt}
                          onChange={(e) => {
                            const copy = [...currentLh[lineGroup]];
                            copy[idx] = {
                              ...line,
                              fontSizePt: Math.max(6, Math.min(28, Number(e.target.value) || 9)),
                            };
                            void updateLetterhead(activeScope, { ...currentLh, [lineGroup]: copy });
                          }}
                          className="sm:col-span-1 px-1.5 py-1 border border-[#CBD5E1] rounded text-xs tabular-nums"
                          title="Font size (pt)"
                        />
                        <input
                          type="color"
                          value={line.color}
                          onChange={(e) => {
                            const copy = [...currentLh[lineGroup]];
                            copy[idx] = { ...line, color: e.target.value };
                            void updateLetterhead(activeScope, { ...currentLh, [lineGroup]: copy });
                          }}
                          className="sm:col-span-1 h-7 w-full border border-[#CBD5E1] rounded cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const copy = [...currentLh[lineGroup]];
                            copy[idx] = { ...line, bold: !line.bold };
                            void updateLetterhead(activeScope, { ...currentLh, [lineGroup]: copy });
                          }}
                          className={`sm:col-span-1 py-1 rounded border text-xs font-black cursor-pointer ${
                            line.bold
                              ? 'bg-[#17324D] text-white border-[#17324D]'
                              : 'bg-white text-slate-600 border-[#CBD5E1]'
                          }`}
                        >
                          B
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const copy = currentLh[lineGroup].filter((_, i) => i !== idx);
                            void updateLetterhead(activeScope, { ...currentLh, [lineGroup]: copy });
                          }}
                          className="sm:col-span-1 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 flex justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          {/* Uploaded Header / Footer / Full Background Images */}
          {currentLh.mode === 'images' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {(
                [
                  ['header', 'headerImageDataUrl', 'headerImageHeightMm', isMr ? 'हेडर इमेज' : 'Header Image', headerImgInputRef],
                  ['footer', 'footerImageDataUrl', 'footerImageHeightMm', isMr ? 'फुटर इमेज' : 'Footer Image', footerImgInputRef],
                  ['bg', 'backgroundImageDataUrl', null, isMr ? 'पूर्ण पान बॅकग्राउंड (A4/A5)' : 'Full Page Background', bgImgInputRef],
                ] as const
              ).map(([slot, dataKey, hKey, label, refObj]) => (
                <div
                  key={slot}
                  className="p-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] space-y-2"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="text-xs font-bold text-[#17324D]">{label}</div>
                    <span className="text-[10px] font-semibold text-[#64748B]">
                      {slot === 'header'
                        ? activeScope === 'report'
                          ? '2200×320'
                          : '1600×240'
                        : slot === 'footer'
                        ? activeScope === 'report'
                          ? '2200×180'
                          : '1600×140'
                        : activeScope === 'report'
                        ? '2480×3508'
                        : '1748×2480'}
                    </span>
                  </div>
                  {currentLh[dataKey] ? (
                    <img
                      src={currentLh[dataKey]}
                      alt={label}
                      className="w-full h-16 object-contain bg-white border border-slate-200 rounded"
                    />
                  ) : (
                    <div className="w-full h-16 rounded border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center text-[10px] text-slate-400 text-center px-2">
                      <span>PNG / JPG · 300 DPI</span>
                      <span>
                        {slot === 'bg'
                          ? isMr
                            ? '(PDF ऐवजी PNG/JPG पान 1 वापरा)'
                            : '(Use PNG/JPG page 1, not PDF)'
                          : isMr
                          ? '(उंची mm बाजूने बदला)'
                          : '(Adjust height mm below)'}
                      </span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => refObj.current?.click()}
                      className="px-2.5 py-1 rounded bg-[#0F766E] text-white text-[11px] font-bold cursor-pointer"
                    >
                      {isMr ? 'अपलोड' : 'Upload'}
                    </button>
                    {currentLh[dataKey] && (
                      <button
                        type="button"
                        onClick={() =>
                          void updateLetterhead(activeScope, { ...currentLh, [dataKey]: '' })
                        }
                        className="px-2 py-1 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold cursor-pointer"
                      >
                        {isMr ? 'काढा' : 'Clear'}
                      </button>
                    )}
                    {hKey && (
                      <input
                        type="number"
                        min={0}
                        max={slot === 'header' ? 100 : 90}
                        value={currentLh[hKey]}
                        onChange={(e) =>
                          void updateLetterhead(activeScope, {
                            ...currentLh,
                            [hKey]: Math.max(0, Math.min(slot === 'header' ? 100 : 90, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-14 px-1.5 py-0.5 rounded border border-[#CBD5E1] bg-white text-[11px] font-bold ml-auto"
                        title="Height (mm)"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Multiple Footer Machine / Accreditation Photos (Uniform Height) */}
          <div className="p-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#17324D]">
                {isMr
                  ? 'फुटरमधील मशीन / ISO / NABL फोटो (सर्व फोटो एकसारख्या उंचीचे)'
                  : 'Footer Machine / Badge Photos (Uniform Fixed Height)'}
              </div>
              <div className="flex items-center gap-2 text-xs">
                <label className="font-semibold text-[#475569]">mm:</label>
                <input
                  type="number"
                  min={6}
                  max={24}
                  value={currentLh.footerPhotoHeightMm}
                  onChange={(e) =>
                    void updateLetterhead(activeScope, {
                      ...currentLh,
                      footerPhotoHeightMm: Math.max(6, Math.min(24, Number(e.target.value) || 12)),
                    })
                  }
                  className="w-14 px-1.5 py-0.5 rounded border border-[#CBD5E1] bg-white font-bold"
                />
                <button
                  type="button"
                  onClick={() => machinePhotoInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#1D4ED8] text-white text-[11px] font-bold cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{isMr ? 'फोटो जोडा' : 'Add Photo'}</span>
                </button>
              </div>
            </div>
            {currentLh.footerPhotos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {currentLh.footerPhotos.map((ph) => (
                  <div
                    key={ph.id}
                    className="relative bg-white border border-slate-200 rounded-lg p-1 flex flex-col items-center gap-0.5"
                  >
                    <img
                      src={ph.dataUrl}
                      alt={ph.label}
                      className="h-10 w-auto object-contain"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void updateLetterhead(activeScope, {
                          ...currentLh,
                          footerPhotos: currentLh.footerPhotos.filter((x) => x.id !== ph.id),
                        })
                      }
                      className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] leading-none flex items-center justify-center cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Watermark Settings */}
          <div className="p-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#17324D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={currentLh.watermark.enabled}
                  onChange={(e) =>
                    void updateLetterhead(activeScope, {
                      ...currentLh,
                      watermark: { ...currentLh.watermark, enabled: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <Sparkles className="w-3.5 h-3.5 text-[#0F766E]" />
                <span>{isMr ? 'वॉटरमार्क चालू करा (Watermark)' : 'Enable Watermark'}</span>
              </label>
            </div>
            {currentLh.watermark.enabled && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs pt-1">
                <select
                  value={currentLh.watermark.type}
                  onChange={(e) =>
                    void updateLetterhead(activeScope, {
                      ...currentLh,
                      watermark: {
                        ...currentLh.watermark,
                        type: e.target.value as 'text' | 'logo',
                      },
                    })
                  }
                  className="px-2 py-1 rounded border border-[#CBD5E1] bg-white font-bold"
                >
                  <option value="text">{isMr ? 'मजकूर' : 'Text'}</option>
                  <option value="logo">{isMr ? 'लोगो' : 'Logo'}</option>
                </select>
                {currentLh.watermark.type === 'text' && (
                  <input
                    type="text"
                    value={currentLh.watermark.text}
                    placeholder={settings.labName}
                    onChange={(e) =>
                      void updateLetterhead(activeScope, {
                        ...currentLh,
                        watermark: { ...currentLh.watermark, text: e.target.value },
                      })
                    }
                    className="sm:col-span-2 px-2 py-1 rounded border border-[#CBD5E1] bg-white"
                  />
                )}
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-bold text-[#475569]">%</span>
                  <input
                    type="number"
                    min={20}
                    max={120}
                    value={currentLh.watermark.sizePct}
                    onChange={(e) =>
                      void updateLetterhead(activeScope, {
                        ...currentLh,
                        watermark: {
                          ...currentLh.watermark,
                          sizePct: Math.max(20, Math.min(120, Number(e.target.value) || 65)),
                        },
                      })
                    }
                    className="w-full px-1.5 py-1 rounded border border-[#CBD5E1] bg-white font-bold"
                    title="Size (%)"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-bold text-[#475569]">α</span>
                  <input
                    type="number"
                    min={5}
                    max={30}
                    value={currentLh.watermark.opacityPct}
                    onChange={(e) =>
                      void updateLetterhead(activeScope, {
                        ...currentLh,
                        watermark: {
                          ...currentLh.watermark,
                          opacityPct: Math.max(5, Math.min(30, Number(e.target.value) || 10)),
                        },
                      })
                    }
                    className="w-full px-1.5 py-1 rounded border border-[#CBD5E1] bg-white font-bold"
                    title="Opacity (%)"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
