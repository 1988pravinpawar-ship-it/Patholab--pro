import React, { useState } from 'react';
import {
  Palette,
  Sun,
  Moon,
  Sparkles,
  Type,
  ShieldCheck,
  Lock,
  Unlock,
  Check,
  LayoutGrid,
  Columns2,
  ListChecks,
  Eye,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Save,
  AlertTriangle,
} from 'lucide-react';
import {
  LabSettings,
  ScreenLayoutPreferences,
  UiFontSizeMode,
} from '../types/pathology';
import { DEFAULT_SCREEN_LAYOUTS, isAdminRole } from '../utils/storage';

interface ScreenLayoutSettingsSectionProps {
  settings: LabSettings;
  effectiveLayouts: ScreenLayoutPreferences;
  currentTheme: 'light' | 'dark' | 'colorful';
  onToggleTheme?: (
    theme: 'light' | 'dark' | 'colorful',
    options?: { saveAsAdminDefault?: boolean; allowUserOverride?: boolean }
  ) => void;
  uiFontSize?: UiFontSizeMode;
  onChangeUiFontSize?: (size: UiFontSizeMode) => void;
  onUpdateDisplaySettings?: (patch: Partial<LabSettings>) => void;
  onApplyLayouts: (
    nextLayouts: ScreenLayoutPreferences,
    options?: { saveAsAdminDefault?: boolean; allowUserOverride?: boolean }
  ) => void;
  onRevertPreviousLayout: () => void;
  language: 'en' | 'mr';
}

export const ScreenLayoutSettingsSection: React.FC<ScreenLayoutSettingsSectionProps> = ({
  settings,
  effectiveLayouts,
  currentTheme,
  onToggleTheme,
  uiFontSize = settings.uiFontSize || 'normal',
  onChangeUiFontSize,
  onUpdateDisplaySettings,
  onApplyLayouts,
  onRevertPreviousLayout,
  language,
}) => {
  const isMr = language === 'mr';
  const admin = isAdminRole(settings.currentRole);
  const canEditLayout = admin || settings.allowUserLayoutOverride !== false;
  const canEditTheme = admin || settings.allowUserThemeOverride !== false;

  const [draftLayouts, setDraftLayouts] = useState<ScreenLayoutPreferences>({ ...effectiveLayouts });
  const [allowUserLayoutOverride, setAllowUserLayoutOverride] = useState<boolean>(
    settings.allowUserLayoutOverride !== false
  );
  const [allowUserThemeOverride, setAllowUserThemeOverride] = useState<boolean>(
    settings.allowUserThemeOverride !== false
  );
  const [previewScreen, setPreviewScreen] = useState<keyof ScreenLayoutPreferences>('registration');
  const [previewTheme, setPreviewTheme] = useState<'light' | 'dark' | 'colorful'>(currentTheme);
  const [previewFont, setPreviewFont] = useState<UiFontSizeMode>(uiFontSize);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const screenList: Array<{
    key: keyof ScreenLayoutPreferences;
    title: string;
    subtitle: string;
  }> = [
    {
      key: 'registration',
      title: isMr ? '१. रुग्ण नोंदणी व पेमेंट स्क्रीन' : '1. Patient Registration & Payment',
      subtitle: isMr
        ? 'रुग्णाचे नाव, डॉक्टर, वय, संपर्क आणि पेमेंट तपशील'
        : 'Patient demographics, referring doctor, sample & billing info',
    },
    {
      key: 'testSelection',
      title: isMr ? '२. चाचण्या / सिरीज / प्रोफाईल निवड' : '2. Test / Series / Profile Selection',
      subtitle: isMr
        ? '१-क्लिक प्रोफाईल्स, चाचणी शोध आणि निवडलेल्या दरांची यादी'
        : '1-click packages, blood test search, selected tests & fees',
    },
    {
      key: 'resultEntry',
      title: isMr ? '३. तपासणी निकाल नोंदणी (Result Entry)' : '3. Result Entry Workspace',
      subtitle: isMr
        ? 'तपासणी रीडिंग्ज, ऑटो रेशो, H/L/C अलर्ट आणि क्लिनिकल नोट्स'
        : 'Row values, formula ratios, clinical flags & interpretation',
    },
  ];

  const layoutVariants = [
    {
      id: 'compact' as const,
      code: 'A',
      name: isMr ? 'Layout A – कॉम्पॅक्ट रचना (Compact)' : 'Layout A – Compact',
      desc: isMr
        ? 'कमी जागा, आवश्यक Fields सुटसुटीत मांडलेले, कमी Scroll आणि अतिजलद Data Entry.'
        : 'Dense fields, minimal whitespace, minimal scroll for high-speed operator entry.',
      icon: LayoutGrid,
    },
    {
      id: 'dual' as const,
      code: 'B',
      name: isMr ? 'Layout B – ड्युअल कॉलम (Dual Column)' : 'Layout B – Dual Column',
      desc: isMr
        ? 'स्क्रीनचे २ स्वतंत्र भाग (डावीकडे मुख्य माहिती / उजवीकडे संबंधित तपशील), दोन्ही स्वतंत्र Scrollable.'
        : 'Split 2-column pane: primary info on left, live details/charges on right, both independently scrollable.',
      icon: Columns2,
    },
    {
      id: 'guided' as const,
      code: 'C',
      name: isMr ? 'Layout C – टप्प्याटप्प्याने कार्ड (Guided Step)' : 'Layout C – Guided Step',
      desc: isMr
        ? 'वर स्पष्ट टप्पे, एका वेळी एक विभाग कार्ड आणि खाली Back / Save / Next नियंत्रण बटणे.'
        : 'Step progress bar on top, focused section cards one at a time, Back / Save / Next footer.',
      icon: ListChecks,
    },
  ];

  const fontPresets: Array<{
    id: UiFontSizeMode;
    title: string;
    subtitle: string;
    sampleSize: string;
  }> = [
    {
      id: 'compact-pc',
      title: isMr ? 'Compact PC (लॅपटॉप / डेस्कटॉप — 86%)' : 'Compact PC (1280×720 / 1366×768)',
      subtitle: isMr ? 'छोट्या कॉम्प्युटर स्क्रीनवर जास्त माहिती व सुटसुटीत बॉक्स' : 'Fits maximum fields neatly on standard Windows PC screens',
      sampleSize: '86%',
    },
    {
      id: 'normal',
      title: isMr ? 'Normal (संतुलित डेस्कटॉप — 93%)' : 'Normal (Balanced Desktop — 93%)',
      subtitle: isMr ? 'संतुलित आणि स्वच्छ डेस्कटॉप वाचन' : 'Balanced crisp desktop text without giant boxes',
      sampleSize: '93%',
    },
    {
      id: 'large',
      title: isMr ? 'Large (मोठे अक्षर — 104%)' : 'Large (Comfortable — 104%)',
      subtitle: isMr ? 'दीर्घकाळ कामासाठी स्पष्ट व मोठे अक्षर' : 'Easier reading for long lab shifts',
      sampleSize: '104%',
    },
    {
      id: 'xlarge',
      title: isMr ? 'Extra Large (खूप मोठे — 112%)' : 'Extra Large (Accessibility — 112%)',
      subtitle: isMr ? 'कमाल स्पष्टता व मोठी बटणे/अक्षरे' : 'Maximum legibility across all fields',
      sampleSize: '112%',
    },
  ];

  const handleSelectScreenLayout = (key: keyof ScreenLayoutPreferences, val: 'compact' | 'dual' | 'guided') => {
    if (!canEditLayout) return;
    setDraftLayouts((prev) => ({ ...prev, [key]: val }));
    setPreviewScreen(key);
  };

  const handleApplyUserLayouts = () => {
    onApplyLayouts(draftLayouts, { saveAsAdminDefault: false });
    setBannerMessage(
      isMr
        ? 'निवडलेली स्क्रीन रचना लागू केली आहे! तुमचा चालू डेटा १००% सुरक्षित आहे.'
        : 'Selected screen layouts applied cleanly with zero data loss!'
    );
    setTimeout(() => setBannerMessage(null), 4000);
  };

  const handleSaveAdminDefault = () => {
    if (!admin) return;
    onApplyLayouts(draftLayouts, { saveAsAdminDefault: true, allowUserOverride: allowUserLayoutOverride });
    setBannerMessage(
      isMr
        ? 'Admin डीफॉल्ट स्क्रीन रचना संपूर्ण सॉफ्टवेअरसाठी जतन व लागू केली!'
        : 'Admin Default screen layouts saved & applied system-wide!'
    );
    setTimeout(() => setBannerMessage(null), 4000);
  };

  const handleRevert = () => {
    onRevertPreviousLayout();
    const prev = settings.previousScreenLayouts || settings.screenLayouts || DEFAULT_SCREEN_LAYOUTS;
    setDraftLayouts({ ...prev });
    setBannerMessage(
      isMr
        ? 'आधीची स्क्रीन रचना कोणत्याही डेटा नुकसानाशिवाय परत आणली!'
        : 'Reverted to previous layout without touching any records!'
    );
    setTimeout(() => setBannerMessage(null), 4000);
  };

  const handlePickTheme = (theme: 'light' | 'dark' | 'colorful', asDefault = false) => {
    setPreviewTheme(theme);
    onToggleTheme?.(theme, { saveAsAdminDefault: asDefault, allowUserOverride: allowUserThemeOverride });
    setBannerMessage(
      asDefault
        ? isMr
          ? `Admin डीफॉल्ट थीम (${theme.toUpperCase()}) लागू व जतन केली!`
          : `Admin default theme (${theme.toUpperCase()}) saved!`
        : isMr
        ? `थीम (${theme.toUpperCase()}) बदलली (Font Size स्वतंत्र आणि सुरक्षित आहे).`
        : `Theme switched to ${theme.toUpperCase()} (Font Size preserved).`
    );
    setTimeout(() => setBannerMessage(null), 3500);
  };

  const handlePickFontSize = (size: UiFontSizeMode) => {
    setPreviewFont(size);
    onChangeUiFontSize?.(size);
    setBannerMessage(
      isMr
        ? `स्क्रीन अक्षर आकार (${size.toUpperCase()}) लागू केला! (थीम बदललेली नाही)`
        : `Screen Font Size set to ${size.toUpperCase()}! (Theme unchanged)`
    );
    setTimeout(() => setBannerMessage(null), 3500);
  };

  const activePreviewLayout = draftLayouts[previewScreen];
  const fontPreviewClass =
    previewFont === 'xlarge'
      ? 'text-[18px]'
      : previewFont === 'large'
      ? 'text-[17px]'
      : previewFont === 'compact-pc'
      ? 'text-[14px]'
      : 'text-[15px]';

  const previewShellClass =
    previewTheme === 'dark'
      ? 'bg-[#0F172A] text-[#F1F5F9] border-[#334155]'
      : previewTheme === 'colorful'
      ? 'bg-gradient-to-br from-[#F0F7FA] via-[#FFFFFF] to-[#EEF2FF] text-[#263746] border-[#0F766E]/40'
      : 'bg-[#F3F6F8] text-[#263746] border-[#E9EEF2]';

  const previewCardClass =
    previewTheme === 'dark'
      ? 'bg-[#1E293B] border-[#334155] text-[#F1F5F9]'
      : previewTheme === 'colorful'
      ? 'bg-white border-[#C7D2FE] text-[#263746]'
      : 'bg-white border-[#D4DEE6] text-[#263746]';

  const previewMutedClass = previewTheme === 'dark' ? 'text-[#CBD5E1]' : 'text-[#4B5563]';

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-[#D4DEE6] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9EEF2] pb-3.5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#E6F4F1] text-[#0F766E] rounded-xl border border-[#0F766E]/20">
              <Palette className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-[#263746] text-lg sm:text-xl leading-snug">
                {isMr
                  ? 'थीम व अक्षर आकार सेटिंग्ज (Theme & Independent Font Size)'
                  : 'Appearance: Color Theme & Independent Screen Font Size'}
              </h3>
              <p className="text-sm text-[#4B5563] mt-0.5">
                {isMr
                  ? 'रंगीत थीम (Light / Dark / Colorful) आणि अक्षर आकार (Normal / Large / Extra Large) हे दोन्ही स्वतंत्र आहेत.'
                  : 'Color Theme and Screen Font Size work independently — print A4 pages always remain crisp black-on-white.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm font-bold">
            <span className="px-3 py-1.5 rounded-xl bg-[#F3F6F8] text-[#263746] border border-[#D4DEE6] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
              <span>{admin ? (isMr ? 'Admin / Owner पूर्ण अधिकार' : 'Admin Full Control') : isMr ? 'वापरकर्ता (User)' : 'Standard User'}</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#D4DEE6] space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-[#263746] text-base flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#0F766E]" />
                <span>{isMr ? '१. सॉफ्टवेअर रंग थीम (Theme)' : '1. Color Theme'}</span>
              </h4>
              {!canEditTheme && (
                <span className="px-2.5 py-1 rounded-lg bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B] text-xs font-bold flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{isMr ? 'Admin ने लॉक केले' : 'Locked by Admin'}</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { id: 'light' as const, label: isMr ? 'Light (स्वच्छ)' : 'Light', sub: isMr ? 'पांढरा आणि निळसर-हिरवा' : 'Official Clean', icon: Sun },
                { id: 'dark' as const, label: isMr ? 'Dark (रात्र मोड)' : 'Dark', sub: isMr ? 'डोळ्यांना आरामदायक' : 'Low-Glare Dark', icon: Moon },
                { id: 'colorful' as const, label: isMr ? 'Colorful (आकर्षक)' : 'Colorful', sub: isMr ? 'अधिक उठावदार कार्ड्स' : 'Vibrant Accents', icon: Sparkles },
              ].map((item) => {
                const Icon = item.icon;
                const selected = currentTheme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!canEditTheme}
                    onClick={() => handlePickTheme(item.id, false)}
                    className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left transition flex flex-col gap-1 ${
                      canEditTheme ? 'cursor-pointer' : 'opacity-65 cursor-not-allowed'
                    } ${
                      selected
                        ? 'bg-[#0F766E] text-white border-[#115E59] shadow-sm'
                        : 'bg-white text-[#263746] border-[#CBD5E1] hover:border-[#0F766E] hover:bg-[#F0FDFA]'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="font-bold text-base flex items-center gap-1.5">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {selected && <Check className="w-4 h-4 shrink-0" />}
                    </div>
                    <span className={`text-xs font-medium ${selected ? 'text-teal-100' : 'text-[#4B5563]'}`}>
                      {item.sub}
                    </span>
                  </button>
                );
              })}
            </div>

            {admin && (
              <div className="pt-2 border-t border-[#E2E8F0] space-y-2.5">
                <label className="flex items-center gap-2.5 text-sm font-semibold text-[#263746] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowUserThemeOverride}
                    onChange={(e) => {
                      const val = e.target.checked;
                      setAllowUserThemeOverride(val);
                      onToggleTheme?.(currentTheme, { saveAsAdminDefault: true, allowUserOverride: val });
                    }}
                    className="cursor-pointer"
                  />
                  <span>
                    {isMr
                      ? 'इतर युजर्सना त्यांची स्वतःची Theme बदलण्याची परवानगी द्या'
                      : 'Allow Users to override Admin default theme'}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => handlePickTheme(currentTheme, true)}
                  className="min-h-[42px] px-4 py-2 bg-[#17324D] hover:bg-[#1E4163] text-white font-bold text-sm rounded-xl transition cursor-pointer flex items-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4 text-teal-300" />
                  <span>
                    {isMr
                      ? `सध्याची थीम (${currentTheme.toUpperCase()}) Admin डीफॉल्ट म्हणून सेव्ह करा`
                      : `Set ${currentTheme.toUpperCase()} as Admin Default`}
                  </span>
                </button>
              </div>
            )}
          </div>

          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#D4DEE6] space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-[#263746] text-base flex items-center gap-2">
                <Type className="w-4 h-4 text-[#0F766E]" />
                <span>{isMr ? '२. फ्री स्क्रीन साईज, अक्षर व लाईन स्पेस' : '2. Free Screen Zoom, Font & Spacing'}</span>
              </h4>
              <span className="px-2.5 py-1 rounded-lg bg-[#E0F2FE] text-[#1D4ED8] border border-[#93C5FD] text-xs font-bold">
                {isMr ? 'प्रिंट स्वतंत्र' : 'Screen Only'}
              </span>
            </div>

            {onUpdateDisplaySettings && (
              <div className="p-3 bg-white rounded-xl border border-[#CBD5E1] space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold text-[#263746]">
                    <span>{isMr ? 'स्क्रीन झूम / रिझोल्युशन (65%–135%)' : 'Screen Zoom / Resolution (65%–135%)'}</span>
                    <span className="font-mono text-[#0F766E]">{settings.uiZoomPct ?? 100}%</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateDisplaySettings({ uiZoomPct: Math.max(65, (settings.uiZoomPct ?? 100) - 5) })}
                      className="w-7 h-7 rounded-lg bg-[#F3F6F8] border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                    >
                      −
                    </button>
                    <input
                      type="range"
                      min={65}
                      max={135}
                      step={5}
                      value={settings.uiZoomPct ?? 100}
                      onChange={(e) => onUpdateDisplaySettings({ uiZoomPct: Number(e.target.value) })}
                      className="flex-1 accent-[#0F766E] cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => onUpdateDisplaySettings({ uiZoomPct: Math.min(135, (settings.uiZoomPct ?? 100) + 5) })}
                      className="w-7 h-7 rounded-lg bg-[#F3F6F8] border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold text-[#263746]">
                    <span>{isMr ? 'स्क्रीन अक्षरांची साईज (12px–22px)' : 'Screen Text Size (12px–22px)'}</span>
                    <span className="font-mono text-[#0F766E]">{settings.uiFontSizePx ?? 15}px</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateDisplaySettings({ uiFontSizePx: Math.max(12, (settings.uiFontSizePx ?? 15) - 1) })}
                      className="w-7 h-7 rounded-lg bg-[#F3F6F8] border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                    >
                      −
                    </button>
                    <input
                      type="range"
                      min={12}
                      max={22}
                      step={1}
                      value={settings.uiFontSizePx ?? 15}
                      onChange={(e) => onUpdateDisplaySettings({ uiFontSizePx: Number(e.target.value) })}
                      className="flex-1 accent-[#0F766E] cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => onUpdateDisplaySettings({ uiFontSizePx: Math.min(22, (settings.uiFontSizePx ?? 15) + 1) })}
                      className="w-7 h-7 rounded-lg bg-[#F3F6F8] border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold text-[#263746]">
                    <span>{isMr ? 'ओळींमधील अंतर (1.10–1.80)' : 'Line Spacing (1.10–1.80)'}</span>
                    <span className="font-mono text-[#0F766E]">{(settings.uiLineHeight ?? 1.38).toFixed(2)}×</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateDisplaySettings({
                          uiLineHeight: Math.max(1.1, Number(((settings.uiLineHeight ?? 1.38) - 0.05).toFixed(2))),
                        })
                      }
                      className="w-7 h-7 rounded-lg bg-[#F3F6F8] border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                    >
                      −
                    </button>
                    <input
                      type="range"
                      min={1.1}
                      max={1.8}
                      step={0.05}
                      value={settings.uiLineHeight ?? 1.38}
                      onChange={(e) => onUpdateDisplaySettings({ uiLineHeight: Number(e.target.value) })}
                      className="flex-1 accent-[#0F766E] cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateDisplaySettings({
                          uiLineHeight: Math.min(1.8, Number(((settings.uiLineHeight ?? 1.38) + 0.05).toFixed(2))),
                        })
                      }
                      className="w-7 h-7 rounded-lg bg-[#F3F6F8] border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#E2E8F0]">
                  <label className="flex items-center gap-2 text-xs font-bold text-[#263746] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.useShortTestNames !== false}
                      onChange={(e) => onUpdateDisplaySettings({ useShortTestNames: e.target.checked })}
                      className="w-4 h-4 accent-[#0F766E]"
                    />
                    <span>
                      {isMr ? 'शॉर्ट क्लिनिकल टेस्ट नावे (Hb, WBC, FBS, TSH)' : 'Short Test Names (Hb, WBC, FBS, TSH)'}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => onUpdateDisplaySettings({ uiZoomPct: 100, uiFontSizePx: 15, uiLineHeight: 1.38 })}
                    className="px-2.5 py-1 rounded-lg bg-[#F3F6F8] hover:bg-[#E2E8F0] text-xs font-bold text-[#263746] border border-[#CBD5E1] cursor-pointer"
                  >
                    {isMr ? 'Reset (100% / 15px)' : 'Reset'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {fontPresets.map((preset) => {
                const selected = (uiFontSize || 'normal') === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handlePickFontSize(preset.id)}
                    className={`min-h-[42px] px-3 py-1.5 rounded-xl border text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                      selected
                        ? 'bg-[#0F766E] text-white border-[#115E59] shadow-sm'
                        : 'bg-white text-[#263746] border-[#CBD5E1] hover:border-[#0F766E] hover:bg-[#F0FDFA]'
                    }`}
                  >
                    <div className="min-w-0 truncate font-bold text-xs">{preset.title}</div>
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono font-bold text-[11px] shrink-0 ${
                        selected ? 'bg-white/20 text-white' : 'bg-[#F3F6F8] text-[#263746] border border-[#CBD5E1]'
                      }`}
                    >
                      {preset.sampleSize}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-[#D4DEE6] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9EEF2] pb-3.5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#E0F2FE] text-[#1D4ED8] rounded-xl border border-[#93C5FD]">
              <LayoutGrid className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-[#263746] text-lg sm:text-xl leading-snug">
                {isMr
                  ? 'स्क्रीन डिझाइन व लेआउट पर्याय (Multiple Screen Design Options)'
                  : 'Multiple Screen Design & Layout Options'}
              </h3>
              <p className="text-sm text-[#4B5563] mt-0.5">
                {isMr
                  ? 'प्रत्येक स्क्रीनसाठी Layout A / B / C स्वतंत्रपणे निवडा, नमुना प्रिव्ह्यू पहा आणि डेटा न गमावता लगेच बदला.'
                  : 'Mix and match Layout A, B, or C per screen. Preview with sample data before applying.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm font-bold">
            {!canEditLayout && (
              <span className="px-3 py-1.5 rounded-xl bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B] flex items-center gap-1.5">
                <Lock className="w-4 h-4" />
                <span>{isMr ? 'Admin ने लॉक केले' : 'Locked by Admin'}</span>
              </span>
            )}
          </div>
        </div>

        {bannerMessage && (
          <div className="p-3.5 rounded-xl bg-[#DCFCE7] border border-[#166534]/30 text-[#14532D] font-bold text-sm flex items-center gap-2.5">
            <Check className="w-5 h-5 text-[#166534] shrink-0" />
            <span>{bannerMessage}</span>
          </div>
        )}

        <div className="space-y-4">
          {screenList.map((scr) => {
            const currentVal = draftLayouts[scr.key];
            return (
              <div
                key={scr.key}
                className={`p-4 rounded-xl border transition ${
                  previewScreen === scr.key ? 'border-[#0F766E] bg-[#F0FDFA]/50' : 'border-[#D4DEE6] bg-[#F8FAFC]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
                  <div>
                    <h4 className="font-bold text-[#263746] text-base sm:text-lg">{scr.title}</h4>
                    <p className="text-sm text-[#4B5563]">{scr.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewScreen(scr.key)}
                    className={`min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold border transition cursor-pointer ${
                      previewScreen === scr.key
                        ? 'bg-[#0F766E] text-white border-[#115E59]'
                        : 'bg-white text-[#263746] border-[#CBD5E1] hover:bg-[#F3F6F8]'
                    }`}
                  >
                    <Eye className="w-4 h-4" />
                    <span>{isMr ? 'नमुना प्रिव्ह्यू पहा' : 'Preview Sample'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {layoutVariants.map((variant) => {
                    const Icon = variant.icon;
                    const active = currentVal === variant.id;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        disabled={!canEditLayout}
                        onClick={() => handleSelectScreenLayout(scr.key, variant.id)}
                        className={`p-3.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                          canEditLayout ? 'cursor-pointer' : 'opacity-65 cursor-not-allowed'
                        } ${
                          active
                            ? 'bg-white border-[#0F766E] ring-2 ring-[#0F766E]/25 shadow-sm'
                            : 'bg-white border-[#CBD5E1] hover:border-[#0F766E]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm font-bold ${
                                active
                                  ? 'bg-[#0F766E] text-white'
                                  : 'bg-[#F3F6F8] text-[#263746] border border-[#CBD5E1]'
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </span>
                            <span className="font-bold text-base text-[#263746]">{variant.name}</span>
                          </div>
                          {active && (
                            <span className="w-6 h-6 rounded-full bg-[#166534] text-white flex items-center justify-center shrink-0">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-[#4B5563] leading-relaxed">{variant.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl border border-[#CBD5E1] overflow-hidden bg-white shadow-sm">
          <div className="bg-[#17324D] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Eye className="w-5 h-5 text-teal-300" />
              <span className="font-bold text-base">
                {isMr
                  ? 'थेट नमुना प्रिव्ह्यू (Theme + Font Size + Layout — प्रत्यक्ष डेटा सुरक्षित)'
                  : 'Live Sample Preview (Theme + Font Size + Layout — Mock Data Only)'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(['light', 'dark', 'colorful'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handlePickTheme(t, false)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-sm font-bold transition cursor-pointer ${
                    previewTheme === t ? 'bg-[#0F766E] text-white ring-1 ring-teal-300' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  {t === 'light' ? 'Light' : t === 'dark' ? 'Dark' : 'Colorful'}
                </button>
              ))}
              <span className="text-slate-400">|</span>
              {(['compact-pc', 'normal', 'large', 'xlarge'] as const).map((fs) => (
                <button
                  key={fs}
                  type="button"
                  onClick={() => handlePickFontSize(fs)}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-sm font-bold transition cursor-pointer ${
                    previewFont === fs ? 'bg-amber-400 text-[#17324D]' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  {fs === 'compact-pc' ? 'PC' : fs === 'normal' ? 'A' : fs === 'large' ? 'A+' : 'A++'}
                </button>
              ))}
            </div>
          </div>

          <div className={`p-4 sm:p-5 border-t transition-colors ${previewShellClass} ${fontPreviewClass}`}>
            <div className={`flex flex-wrap items-center justify-between gap-2 font-bold mb-3 ${previewMutedClass}`}>
              <span>
                {screenList.find((s) => s.key === previewScreen)?.title} ·{' '}
                <strong className="uppercase">{activePreviewLayout}</strong> ·{' '}
                <strong className="uppercase">{previewTheme}</strong> ·{' '}
                <strong className="uppercase">{previewFont}</strong>
              </span>
              <span className="font-mono">{isMr ? 'नमुना: श्री. राजेंद्र पाटील (#104)' : 'Sample: Mr. Rajendra Patil (#104)'}</span>
            </div>

            <div className={`p-4 rounded-xl border space-y-3.5 ${previewCardClass}`}>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className={`text-sm font-semibold mb-1 ${previewMutedClass}`}>
                    {isMr ? 'सक्रिय इनपुट नमुना' : 'Active Input Sample'}
                  </div>
                  <div
                    className={`px-3 py-2 rounded-lg border font-semibold ${
                      previewTheme === 'dark'
                        ? 'bg-[#0F172A] border-[#475569] text-white'
                        : 'bg-white border-[#CBD5E1] text-[#263746]'
                    }`}
                  >
                    श्री. राजेंद्र विठ्ठल पाटील
                  </div>
                </div>

                <div>
                  <div className={`text-sm font-semibold mb-1 ${previewMutedClass}`}>
                    {isMr ? 'निष्क्रिय (Disabled) फील्ड' : 'Disabled Input Sample'}
                  </div>
                  <div
                    className={`px-3 py-2 rounded-lg border font-bold ${
                      previewTheme === 'dark'
                        ? 'bg-[#334155] border-[#475569] text-[#E2E8F0]'
                        : 'bg-[#E2E8F0] border-[#CBD5E1] text-[#263746]'
                    }`}
                  >
                    PID #2026-0104 (Auto)
                  </div>
                </div>

                <div>
                  <div className={`text-sm font-semibold mb-1 ${previewMutedClass}`}>
                    {isMr ? 'High Alert सॅम्पल' : 'High Alert Sample'}
                  </div>
                  <div className="px-3 py-2 rounded-lg border border-amber-400 bg-amber-50 text-amber-900 font-bold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>{isMr ? 'High Value: 132 mg/dL' : 'High Alert: 132 mg/dL'}</span>
                  </div>
                </div>
              </div>

              {activePreviewLayout === 'compact' && (
                <div className="pt-2 border-t border-slate-300/40 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold">
                    {isMr ? 'Layout A: कमी स्क्रोल कॉम्पॅक्ट तक्ता' : 'Layout A: Compact High-Speed Row'}
                  </span>
                  <span className="px-3 py-1 rounded-lg bg-[#0F766E] text-white font-bold">
                    {isMr ? 'मुख्य बटण (Primary)' : 'Primary Button'}
                  </span>
                </div>
              )}

              {activePreviewLayout === 'dual' && (
                <div className="pt-2 border-t border-slate-300/40 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-2.5 rounded-lg border border-slate-300/50 font-semibold">
                    {isMr ? 'डावा पॅनेल: रुग्ण व प्रोफाईल माहिती' : 'Left Pane: Patient & Profile Info'}
                  </div>
                  <div className="p-2.5 rounded-lg border border-slate-300/50 font-semibold flex justify-between">
                    <span>{isMr ? 'उजवा पॅनेल: देय रक्कम' : 'Right Pane: Payable'}</span>
                    <span className="font-mono font-bold">₹650 (Paid)</span>
                  </div>
                </div>
              )}

              {activePreviewLayout === 'guided' && (
                <div className="pt-2 border-t border-slate-300/40 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold">
                    <span className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white">
                      1. {isMr ? 'प्राथमिक' : 'Step 1'}
                    </span>
                    <span>→</span>
                    <span>2. {isMr ? 'तपशील' : 'Step 2'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 font-bold">
                      <ArrowLeft className="w-4 h-4" /> {isMr ? 'मागे' : 'Back'}
                    </span>
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F766E] text-white font-bold">
                      {isMr ? 'पुढे' : 'Next'} <ArrowRight className="w-4 h-4" />
                    </span>
                  </div>
                </div>
              )}

              <div className={`p-3 rounded-lg border border-slate-300/50 ${previewMutedClass}`}>
                <strong className="mr-1.5">{isMr ? 'क्लिनिकल नोंद नमुना:' : 'Clinical Note Sample:'}</strong>
                {isMr
                  ? 'रुग्णास सकाळी उपाशीपोटी (Fasting 10 तास) रक्त तपासणीसाठी बोलावले होते. मराठी जोडाक्षरे स्पष्ट व वाचनीय आहेत.'
                  : 'Patient advised fasting blood collection (10 hrs). Clinical notes remain large, dark, and legible.'}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E9EEF2]">
          {admin ? (
            <label className="flex items-center gap-2.5 text-base font-semibold text-[#263746] cursor-pointer">
              <input
                type="checkbox"
                checked={allowUserLayoutOverride}
                onChange={(e) => setAllowUserLayoutOverride(e.target.checked)}
                className="cursor-pointer"
              />
              {allowUserLayoutOverride ? (
                <Unlock className="w-4 h-4 text-[#166534]" />
              ) : (
                <Lock className="w-4 h-4 text-[#92400E]" />
              )}
              <span>
                {isMr
                  ? 'युजर्सना स्वतःची स्क्रीन रचना (Layout) बदलण्याची परवानगी द्या'
                  : 'Allow standard Users to customize their own screen layouts'}
              </span>
            </label>
          ) : (
            <span className="text-sm text-[#4B5563]">
              {canEditLayout
                ? isMr
                  ? 'तुमची निवड फक्त तुमच्या युजर प्रोफाईलसाठी जतन होईल.'
                  : 'Your chosen layouts save cleanly to your user profile.'
                : isMr
                ? 'फक्त Admin या सेटिंगमध्ये बदल करू शकतात.'
                : 'Only Admin can unlock screen layout changes.'}
            </span>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleRevert}
              className="min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-xl bg-[#F3F6F8] hover:bg-[#E2E8F0] text-[#263746] border border-[#CBD5E1] text-base font-bold transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isMr ? 'आधीची रचना परत आणा (Revert)' : 'Revert Previous Layout'}</span>
            </button>

            {canEditLayout && (
              <button
                type="button"
                onClick={handleApplyUserLayouts}
                className="min-h-[46px] flex items-center gap-2 px-5 py-2 rounded-xl text-white text-base font-bold shadow-sm transition cursor-pointer bg-[#0F766E] hover:bg-[#115E59]"
              >
                <Check className="w-4 h-4" />
                <span>{isMr ? 'माझ्यासाठी लागू करा (Apply)' : 'Apply Layout'}</span>
              </button>
            )}

            {admin && (
              <button
                type="button"
                onClick={handleSaveAdminDefault}
                className="min-h-[46px] flex items-center gap-2 px-5 py-2 rounded-xl bg-[#17324D] hover:bg-[#1E4163] text-white text-base font-bold shadow-sm transition cursor-pointer"
              >
                <Save className="w-4 h-4 text-teal-300" />
                <span>{isMr ? 'Admin डीफॉल्ट सेव्ह व लागू करा' : 'Save & Apply as Admin Default'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
