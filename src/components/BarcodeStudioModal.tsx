import React, { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  Printer,
  Sliders,
  History,
  ScanLine,
  X,
  Plus,
  Minus,
  Trash2,
  RotateCcw,
  Check,
  Search,
  Download,
  Edit3,
  AlertCircle,
} from 'lucide-react';
import { LabSettings, PatientLabReport } from '../types/pathology';
import {
  BarcodeOrientation,
  BarcodePlacementPreset,
  BarcodePrintLogEntry,
  BarcodeResetMode,
  BarcodeShapeStyle,
  BarcodeStickerPreset,
  BarcodeSystemConfig,
  clearAllBarcodePrintLogs,
  deleteBarcodePrintEntry,
  deriveLabInitials,
  formatPatientBarcode,
  getBarcodePrintLog,
  getStoredBarcodeConfig,
  getTotalPrintsForCode,
  parseScannedBarcode,
  playScannerBeep,
  recordBarcodePrints,
  renderCode128PngDataUrl,
  resetBarcodePrintCountForCode,
  saveStoredBarcodeConfig,
  STICKER_PRESET_DIMENSIONS,
} from '../utils/barcodeEngine';
import { BarcodeSvg } from './BarcodeSvg';
import { formatDisplayDate } from '../utils/dateFormat';
import { saveSingleReport } from '../utils/storage';
import { PDFDocument } from 'pdf-lib';

interface BarcodeStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: 'mr' | 'en';
  settings: LabSettings;
  reports: PatientLabReport[];
  initialReport?: PatientLabReport | null;
  initialTab?: 'stickers' | 'design' | 'log' | 'scanner';
  onOpenReport?: (report: PatientLabReport) => void;
  onReportsUpdated?: () => void;
}

export const BarcodeStudioModal: React.FC<BarcodeStudioModalProps> = ({
  isOpen,
  onClose,
  language,
  settings,
  reports,
  initialReport,
  initialTab = 'stickers',
  onOpenReport,
  onReportsUpdated,
}) => {
  const isMr = language === 'mr';
  const dateFmt = settings.dateFormat || 'DD-MM-YYYY';
  const [tab, setTab] = useState<'stickers' | 'design' | 'log' | 'scanner'>(initialTab);
  const [config, setConfig] = useState<BarcodeSystemConfig>(() => getStoredBarcodeConfig());
  const [savedToast, setSavedToast] = useState<string | null>(null);

  // Sticker print state
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([]);
  const [stickerSearch, setStickerSearch] = useState('');
  const [customBarcodeInput, setCustomBarcodeInput] = useState('');
  const [customTitleInput, setCustomTitleInput] = useState('');
  const [copiesPerPatient, setCopiesPerPatient] = useState(2);
  const [selectedTubes, setSelectedTubes] = useState<string[]>(['EDTA']);
  const [useTubeNames, setUseTubeNames] = useState(true);

  // Log & manual edit state
  const [printLog, setPrintLog] = useState<BarcodePrintLogEntry[]>(() => getBarcodePrintLog());
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [editBarcodeValue, setEditBarcodeValue] = useState('');

  // Scanner hub state
  const [scanInput, setScanInput] = useState('');
  const [lastScannedReport, setLastScannedReport] = useState<PatientLabReport | null>(null);
  const [scanMessage, setScanMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setConfig(getStoredBarcodeConfig());
      setPrintLog(getBarcodePrintLog());
      setTab(initialTab);
      if (initialReport) {
        setSelectedReportIds([initialReport.id]);
      } else if (reports.length > 0 && selectedReportIds.length === 0) {
        setSelectedReportIds([reports[0].id]);
      }
    }
  }, [isOpen, initialReport, initialTab]);

  const showToast = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 3200);
  };

  const updateConfig = (patch: Partial<BarcodeSystemConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    saveStoredBarcodeConfig(next);
  };

  const autoInitials = useMemo(() => deriveLabInitials(settings.labName), [settings.labName]);

  const samplePreviewReport = initialReport || reports[0] || {
    id: 'demo',
    patient: {
      patientId: '4',
      fullName: 'Ganesh Shankar',
      age: 35,
      ageUnit: 'years' as const,
      gender: 'Male' as const,
      reportDate: new Date().toISOString().slice(0, 10),
    },
  };

  const previewBarcode = useMemo(
    () =>
      formatPatientBarcode({
        patientId: samplePreviewReport.patient.patientId,
        dateStr: samplePreviewReport.patient.reportDate,
        labName: settings.labName,
        customBarcode: (samplePreviewReport as PatientLabReport).customBarcode,
        config,
        copyNumber: 1,
      }),
    [samplePreviewReport, settings.labName, config]
  );

  const filteredReports = useMemo(() => {
    const q = stickerSearch.trim().toLowerCase();
    if (!q) return reports.slice(0, 80);
    return reports.filter((r) => {
      const bc = formatPatientBarcode({
        patientId: r.patient.patientId,
        dateStr: r.patient.reportDate || r.patient.sampleCollectionDate,
        labName: settings.labName,
        customBarcode: r.customBarcode,
        config,
      });
      return (
        (r.patient.fullName || '').toLowerCase().includes(q) ||
        (r.patient.patientId || '').toLowerCase().includes(q) ||
        bc.value.toLowerCase().includes(q)
      );
    }).slice(0, 80);
  }, [reports, stickerSearch, settings.labName, config]);

  const toggleReportSelect = (id: string) => {
    setSelectedReportIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleTube = (tube: string) => {
    setSelectedTubes((prev) =>
      prev.includes(tube) ? prev.filter((x) => x !== tube) : [...prev, tube]
    );
  };

  const getStickerDimensions = () => {
    if (config.stickerPreset === 'a4-grid') return { w: 50, h: 25, isA4: true };
    if (config.stickerPreset === 'custom') {
      return {
        w: Math.max(20, Math.min(120, Number(config.stickerWidthMm) || 50)),
        h: Math.max(15, Math.min(90, Number(config.stickerHeightMm) || 25)),
        isA4: false,
      };
    }
    const preset = STICKER_PRESET_DIMENSIONS[config.stickerPreset] || STICKER_PRESET_DIMENSIONS['50x25'];
    return { w: preset.w, h: preset.h, isA4: false };
  };

  const buildStickerItems = () => {
    const items: Array<{
      code: string;
      displayCode: string;
      copyNumber: number;
      patientId?: string;
      patientName: string;
      ageSex: string;
      dateText: string;
      tubeLabel: string;
      source: 'sticker' | 'batch' | 'manual';
    }> = [];

    const activeTubes = useTubeNames && selectedTubes.length > 0 ? selectedTubes : [''];
    const totalCopies = Math.max(1, Math.min(50, copiesPerPatient));

    if (customBarcodeInput.trim()) {
      const code = customBarcodeInput.trim();
      const baseCount = getTotalPrintsForCode(code);
      let copyIdx = baseCount;
      const recorded = recordBarcodePrints({
        code,
        copies: totalCopies * activeTubes.length,
        patientName: customTitleInput.trim() || 'Custom Sticker',
        tubeLabel: activeTubes.join(', '),
        source: 'manual',
      });
      recorded.forEach((entry, i) => {
        copyIdx = entry.copyNumber;
        const tube = activeTubes[i % activeTubes.length];
        items.push({
          code,
          displayCode: config.showCopyNumberOnSticker ? `${code} #${copyIdx}` : code,
          copyNumber: copyIdx,
          patientName: customTitleInput.trim() || settings.labName,
          ageSex: '',
          dateText: formatDisplayDate(new Date().toISOString().slice(0, 10), dateFmt),
          tubeLabel: tube,
          source: 'manual',
        });
      });
      return items;
    }

    const chosenReports = reports.filter((r) => selectedReportIds.includes(r.id));
    chosenReports.forEach((r) => {
      const formatted = formatPatientBarcode({
        patientId: r.patient.patientId,
        dateStr: r.patient.reportDate || r.patient.sampleCollectionDate,
        labName: settings.labName,
        customBarcode: r.customBarcode,
        config,
      });
      const recorded = recordBarcodePrints({
        code: formatted.value,
        copies: totalCopies * activeTubes.length,
        patientId: r.patient.patientId,
        patientName: r.patient.fullName,
        tubeLabel: activeTubes.join(', '),
        source: chosenReports.length > 1 ? 'batch' : 'sticker',
      });
      recorded.forEach((entry, i) => {
        const tube = activeTubes[i % activeTubes.length];
        items.push({
          code: formatted.value,
          displayCode: config.showCopyNumberOnSticker ? `${formatted.value} #${entry.copyNumber}` : formatted.value,
          copyNumber: entry.copyNumber,
          patientId: r.patient.patientId,
          patientName: r.patient.fullName || 'Patient',
          ageSex: `${r.patient.age || '-'} ${r.patient.ageUnit === 'years' ? 'Y' : r.patient.ageUnit}/${(r.patient.gender || '').charAt(0)}`,
          dateText: formatDisplayDate(r.patient.reportDate || r.patient.sampleCollectionDate, dateFmt),
          tubeLabel: tube,
          source: chosenReports.length > 1 ? 'batch' : 'sticker',
        });
      });
    });
    return items;
  };

  const escapeHtml = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const handlePrintStickers = () => {
    const items = buildStickerItems();
    if (items.length === 0) {
      showToast(isMr ? 'कृपया किमान एक पेशंट किंवा कस्टम नंबर निवडा.' : 'Select a patient or enter a custom barcode.');
      return;
    }
    setPrintLog(getBarcodePrintLog());

    const dim = getStickerDimensions();
    const stickerBlocks = items
      .map((it) => {
        const imgUrl = renderCode128PngDataUrl({
          value: it.code,
          label: config.showTextLabel ? it.displayCode : undefined,
          orientation: 'horizontal',
          color: config.barColor || '#000000',
          barLengthPx: Math.round(dim.w * 7.5),
          barHeightPx: Math.max(26, Math.round(dim.h * 2.2)),
          shapeStyle: config.shapeStyle,
          quietZoneModules: config.quietZoneModules,
        });
        return `
          <div class="sticker">
            <div class="hdr">
              <span class="name">${escapeHtml(it.patientName)}</span>
              ${it.tubeLabel ? `<span class="tube">${escapeHtml(it.tubeLabel)}</span>` : ''}
            </div>
            <div class="meta">${escapeHtml([it.patientId ? `PID #${it.patientId}` : '', it.ageSex, it.dateText].filter(Boolean).join(' • '))}</div>
            ${imgUrl ? `<img class="bc" src="${imgUrl}" alt="${escapeHtml(it.code)}" />` : `<div class="fallback">${escapeHtml(it.displayCode)}</div>`}
          </div>
        `;
      })
      .join('\n');

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Barcode Stickers</title>
      <style>
        @page { size: ${dim.isA4 ? 'A4 portrait' : `${dim.w}mm ${dim.h}mm`}; margin: ${dim.isA4 ? '8mm' : '0'}; }
        * { box-sizing: border-box; margin: 0; padding: 0; font-family: Arial, sans-serif; }
        body { background: #fff; color: #000; ${dim.isA4 ? 'display:grid; grid-template-columns:repeat(3, 1fr); gap:3mm;' : ''} }
        .sticker { width: ${dim.isA4 ? '100%' : `${dim.w}mm`}; height: ${dim.h}mm; padding: 1.5mm 2mm; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; ${dim.isA4 ? 'border: 0.5pt dashed #94a3b8;' : 'page-break-after: always;'} }
        .sticker:last-child { page-break-after: auto; }
        .hdr { display: flex; justify-content: space-between; align-items: center; gap: 2px; font-size: 7.5pt; font-weight: 700; white-space: nowrap; }
        .name { overflow: hidden; text-overflow: ellipsis; }
        .tube { border: 0.6pt solid #000; padding: 0 3px; font-size: 6.5pt; font-weight: 800; flex-shrink: 0; }
        .meta { font-size: 6pt; color: #111; white-space: nowrap; }
        .bc { width: 100%; height: auto; max-height: ${Math.max(10, dim.h - 9)}mm; object-fit: contain; }
      </style></head><body>${stickerBlocks}</body></html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          document.body.removeChild(iframe);
        }, 1200);
      }, 280);
    }
    showToast(isMr ? `✅ ${items.length} स्टिकर तयार व नंबर नोंदला!` : `✅ Prepared ${items.length} sticker(s) & updated print count!`);
  };

  const handleDownloadStickersPdf = async () => {
    const items = buildStickerItems();
    if (items.length === 0) {
      showToast(isMr ? 'कृपया किमान एक पेशंट किंवा कस्टम नंबर निवडा.' : 'Select a patient or enter a custom barcode.');
      return;
    }
    setPrintLog(getBarcodePrintLog());
    try {
      const dim = getStickerDimensions();
      const pdfDoc = await PDFDocument.create();
      const mmToPt = 2.83465;

      for (const it of items) {
        const wPt = dim.w * mmToPt;
        const hPt = dim.h * mmToPt;
        const page = pdfDoc.addPage([wPt, hPt]);
        const c = document.createElement('canvas');
        c.width = Math.round(dim.w * 8);
        c.height = Math.round(dim.h * 8);
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = '#000000';
        ctx.font = `700 ${Math.round(c.height * 0.14)}px Arial, sans-serif`;
        ctx.textBaseline = 'top';
        ctx.fillText(it.patientName.slice(0, 22), 10, 6);
        if (it.tubeLabel) {
          ctx.textAlign = 'right';
          ctx.fillText(it.tubeLabel, c.width - 10, 6);
          ctx.textAlign = 'left';
        }
        ctx.font = `500 ${Math.round(c.height * 0.1)}px Arial, sans-serif`;
        ctx.fillText([it.patientId ? `PID #${it.patientId}` : '', it.ageSex, it.dateText].filter(Boolean).join(' • '), 10, Math.round(c.height * 0.23));
        const pngUrl = renderCode128PngDataUrl({
          value: it.code,
          label: config.showTextLabel ? it.displayCode : undefined,
          orientation: 'horizontal',
          color: config.barColor || '#000000',
          barLengthPx: c.width - 20,
          barHeightPx: Math.round(c.height * 0.48),
          shapeStyle: config.shapeStyle,
          quietZoneModules: config.quietZoneModules,
        });
        if (pngUrl) {
          const img = new Image();
          await new Promise<void>((res) => {
            img.onload = () => res();
            img.onerror = () => res();
            img.src = pngUrl;
          });
          ctx.drawImage(img, 10, Math.round(c.height * 0.35), c.width - 20, Math.round(c.height * 0.62));
        }
        const jpgBytes = Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.95).split(',')[1]), (ch) => ch.charCodeAt(0));
        const embedded = await pdfDoc.embedJpg(jpgBytes);
        page.drawImage(embedded, { x: 0, y: 0, width: wPt, height: hPt });
      }
      const bytes = await pdfDoc.save();
      const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Barcodes_${items.length}_Stickers.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast(isMr ? `✅ ${items.length} स्टिकर PDF डाउनलोड झाले!` : `✅ Downloaded ${items.length}-sticker PDF!`);
    } catch (err) {
      console.error('Sticker PDF error:', err);
      showToast(isMr ? '❌ स्टिकर PDF तयार करताना त्रुटी आली.' : '❌ Failed to create sticker PDF.');
    }
  };

  const handleScanLookup = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    const parsed = parseScannedBarcode(clean);
    const match = reports.find((r) => {
      const formatted = formatPatientBarcode({
        patientId: r.patient.patientId,
        dateStr: r.patient.reportDate || r.patient.sampleCollectionDate,
        labName: settings.labName,
        customBarcode: r.customBarcode,
        config,
      });
      if (formatted.value.toUpperCase() === parsed.normalized) return true;
      if (r.customBarcode && r.customBarcode.trim().toUpperCase() === parsed.normalized) return true;
      if (r.sampleBarcode && r.sampleBarcode.trim().toUpperCase() === parsed.normalized) return true;
      if (parsed.pidCandidate && String(parseInt(r.patient.patientId || '0', 10)) === parsed.pidCandidate) {
        return true;
      }
      return false;
    });

    if (match) {
      if (config.scannerSoundEnabled) playScannerBeep(true);
      setLastScannedReport(match);
      setScanMessage({
        ok: true,
        text: isMr
          ? `✅ सापडले: ${match.patient.fullName} (PID #${match.patient.patientId})`
          : `✅ Found: ${match.patient.fullName} (PID #${match.patient.patientId})`,
      });
    } else {
      if (config.scannerSoundEnabled) playScannerBeep(false);
      setLastScannedReport(null);
      setScanMessage({
        ok: false,
        text: isMr
          ? `❌ "${clean}" या बारकोडचा कोणताही पेशंट सापडला नाही.`
          : `❌ No patient found for barcode "${clean}".`,
      });
    }
  };

  const handleUpdateSampleStatus = (report: PatientLabReport, status: NonNullable<PatientLabReport['sampleStatus']>) => {
    const updated: PatientLabReport = {
      ...report,
      sampleStatus: status,
      updatedAt: new Date().toISOString(),
    };
    saveSingleReport(updated);
    setLastScannedReport(updated);
    onReportsUpdated?.();
    showToast(isMr ? `✅ सॅम्पल स्टेटस अपडेट: ${status}` : `✅ Sample status updated: ${status}`);
  };

  const handleSaveCustomBarcode = (report: PatientLabReport) => {
    const updated: PatientLabReport = {
      ...report,
      customBarcode: editBarcodeValue.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };
    saveSingleReport(updated);
    setEditingReportId(null);
    onReportsUpdated?.();
    showToast(isMr ? '✅ बारकोड नंबर अपडेट झाला!' : '✅ Barcode number updated!');
  };

  const logSummaryByCode = useMemo(() => {
    const map = new Map<string, { code: string; patientName?: string; patientId?: string; count: number; lastAt: string }>();
    printLog.forEach((e) => {
      const existing = map.get(e.code);
      if (!existing) {
        map.set(e.code, { code: e.code, patientName: e.patientName, patientId: e.patientId, count: 1, lastAt: e.printedAt });
      } else {
        existing.count += 1;
        if (e.printedAt > existing.lastAt) existing.lastAt = e.printedAt;
      }
    });
    return Array.from(map.values()).sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
  }, [printLog]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[120] bg-black/60 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl border border-[#CBD5E1] flex flex-col max-h-[94vh] overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-[#0F766E] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Barcode className="w-6 h-6 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-bold text-base sm:text-lg truncate">
                {isMr ? 'प्रोफेशनल बारकोड, स्टिकर व स्कॅनर स्टुडिओ' : 'Professional Barcode, Sticker & Scanner Studio'}
              </h2>
              <p className="text-[11px] text-white/85 truncate">
                {isMr
                  ? 'असली Code 128B स्कॅनेबल बारकोड • उभा/आडवा • वर्ष+महिना+PID • थर्मल स्टिकर • ऑटो स्कॅनर'
                  : 'Real ISO Code 128B • Vertical/Horizontal • Year+Month+PID • Thermal Stickers • USB/BT Scanner'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {savedToast && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-[#0F766E] text-xs font-bold">
                <Check className="w-3.5 h-3.5" /> {savedToast}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="px-3 sm:px-6 pt-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center gap-1.5 overflow-x-auto shrink-0">
          {[
            { id: 'stickers', icon: Printer, mr: 'स्टिकर प्रिंट', en: 'Sticker Print' },
            { id: 'design', icon: Sliders, mr: 'रचना व जागा (मॅन्युअल)', en: 'Design & Position' },
            { id: 'log', icon: History, mr: 'प्रिंट नोंद व एडिट', en: 'Print Count & Edit' },
            { id: 'scanner', icon: ScanLine, mr: 'स्कॅनर हब', en: 'Scanner Hub' },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`px-3 py-2 text-xs sm:text-sm font-bold rounded-t-xl border-b-2 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                  active
                    ? 'bg-white text-[#0F766E] border-[#0F766E]'
                    : 'text-[#475569] border-transparent hover:text-[#0F172A]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {isMr ? t.mr : t.en}
              </button>
            );
          })}
        </div>

        {savedToast && (
          <div className="sm:hidden px-4 py-2 bg-[#DCFCE7] text-[#166534] text-xs font-bold border-b border-[#86EFAC]">
            {savedToast}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* TAB 1: STICKER PRINT */}
          {tab === 'stickers' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Patient / Custom Selector */}
              <div className="lg:col-span-7 space-y-4">
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-2.5">
                  <div className="text-sm font-bold text-[#0F172A]">
                    {isMr ? '1. कोणताही कस्टम बारकोड नंबर टाका (ऐच्छिक)' : '1. Custom Barcode Number (Optional)'}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={customBarcodeInput}
                      onChange={(e) => setCustomBarcodeInput(e.target.value)}
                      placeholder={isMr ? 'उदा. PPL-2612-004 किंवा 12345' : 'e.g. PPL-2612-004 or 12345'}
                      className="px-3 py-2 text-sm rounded-lg border border-[#CBD5E1] bg-white font-mono"
                    />
                    <input
                      type="text"
                      value={customTitleInput}
                      onChange={(e) => setCustomTitleInput(e.target.value)}
                      placeholder={isMr ? 'स्टिकरवरील नाव (ऐच्छिक)' : 'Label title (optional)'}
                      className="px-3 py-2 text-sm rounded-lg border border-[#CBD5E1] bg-white"
                    />
                  </div>
                  {customBarcodeInput.trim() && (
                    <div className="flex items-center justify-between text-xs text-[#0F766E] font-semibold">
                      <span>{isMr ? 'कस्टम नंबर मोड चालू — खालील पेशंट सिलेक्शन दुर्लक्षित होईल.' : 'Custom mode active.'}</span>
                      <button type="button" onClick={() => setCustomBarcodeInput('')} className="underline cursor-pointer">
                        {isMr ? 'काढा' : 'Clear'}
                      </button>
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-[#CBD5E1] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-bold text-[#0F172A]">
                      {isMr ? `2. पेशंट निवडा (${selectedReportIds.length} निवडले)` : `2. Select Patients (${selectedReportIds.length} selected)`}
                    </div>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        value={stickerSearch}
                        onChange={(e) => setStickerSearch(e.target.value)}
                        placeholder={isMr ? 'नाव / PID / बारकोड शोधा' : 'Search name / PID / code'}
                        className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#CBD5E1] w-48 sm:w-56"
                      />
                    </div>
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-lg">
                    {filteredReports.length === 0 && (
                      <div className="p-4 text-xs text-[#64748B] text-center">
                        {isMr ? 'कोणतेही पेशंट सापडले नाहीत.' : 'No patients found.'}
                      </div>
                    )}
                    {filteredReports.map((r) => {
                      const bc = formatPatientBarcode({
                        patientId: r.patient.patientId,
                        dateStr: r.patient.reportDate || r.patient.sampleCollectionDate,
                        labName: settings.labName,
                        customBarcode: r.customBarcode,
                        config,
                      });
                      const checked = selectedReportIds.includes(r.id);
                      const prints = getTotalPrintsForCode(bc.value);
                      return (
                        <label
                          key={r.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-[#F0FDFA] ${
                            checked ? 'bg-[#E6F4F1]' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleReportSelect(r.id)}
                              className="accent-[#0F766E]"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-[#0F172A] truncate">
                                #{r.patient.patientId} • {r.patient.fullName}
                              </div>
                              <div className="text-[11px] font-mono text-[#475569] truncate">
                                {bc.value} • {formatDisplayDate(r.patient.reportDate || r.patient.sampleCollectionDate, dateFmt)}
                              </div>
                            </div>
                          </div>
                          {prints > 0 && (
                            <span className="shrink-0 px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] font-bold text-[10px]">
                              {prints}x
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Printer, Size, Copies, Tube Labels & Preview */}
              <div className="lg:col-span-5 space-y-3.5">
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1">
                      {isMr ? 'प्रिंटर प्रकार निवडा' : 'Printer Profile'}
                    </label>
                    <select
                      value={config.printerProfile}
                      onChange={(e) => updateConfig({ printerProfile: e.target.value as BarcodeSystemConfig['printerProfile'] })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#CBD5E1] bg-white"
                    >
                      <option value="thermal-label">{isMr ? 'थर्मल बारकोड स्टिकर प्रिंटर (TSC / Zebra / TVS)' : 'Thermal Label Printer (TSC / Zebra / TVS)'}</option>
                      <option value="a4-sheet">{isMr ? 'A4 स्टिकर शीट प्रिंटर' : 'A4 Sticker Sheet Printer'}</option>
                      <option value="system-default">{isMr ? 'सिस्टम डिफॉल्ट प्रिंटर' : 'System Default Printer'}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1">
                      {isMr ? 'स्टिकर साईज' : 'Sticker Size'}
                    </label>
                    <select
                      value={config.stickerPreset}
                      onChange={(e) => {
                        const preset = e.target.value as BarcodeStickerPreset;
                        if (preset !== 'custom' && preset !== 'a4-grid') {
                          const d = STICKER_PRESET_DIMENSIONS[preset];
                          updateConfig({ stickerPreset: preset, stickerWidthMm: d.w, stickerHeightMm: d.h });
                        } else {
                          updateConfig({ stickerPreset: preset });
                        }
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#CBD5E1] bg-white"
                    >
                      <option value="50x25">50 × 25 mm (Standard Vial)</option>
                      <option value="38x25">38 × 25 mm (Compact Tube)</option>
                      <option value="50x30">50 × 30 mm (Wide Thermal)</option>
                      <option value="75x50">75 × 50 mm (Large Sample)</option>
                      <option value="a4-grid">A4 Sheet (3 × Grid)</option>
                      <option value="custom">{isMr ? 'कस्टम साईज (mm)' : 'Custom Size (mm)'}</option>
                    </select>
                    {config.stickerPreset === 'custom' && (
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        <input
                          type="number"
                          min={20}
                          max={120}
                          value={config.stickerWidthMm}
                          onChange={(e) => updateConfig({ stickerWidthMm: Number(e.target.value) })}
                          className="px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                          placeholder="Width mm"
                        />
                        <input
                          type="number"
                          min={15}
                          max={90}
                          value={config.stickerHeightMm}
                          onChange={(e) => updateConfig({ stickerHeightMm: Number(e.target.value) })}
                          className="px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                          placeholder="Height mm"
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1">
                      {isMr ? 'प्रती पेशंट / ट्यूब प्रिंट कॉपी संख्या' : 'Copies per Patient / Tube'}
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCopiesPerPatient((c) => Math.max(1, c - 1))}
                        className="p-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] cursor-pointer"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={copiesPerPatient}
                        onChange={(e) => setCopiesPerPatient(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                        className="w-20 text-center py-1.5 rounded-lg border border-[#CBD5E1] bg-white font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => setCopiesPerPatient((c) => Math.min(50, c + 1))}
                        className="p-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="flex items-center gap-2 text-xs font-bold text-[#334155] mb-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useTubeNames}
                        onChange={(e) => setUseTubeNames(e.target.checked)}
                        className="accent-[#0F766E]"
                      />
                      {isMr ? 'सॅम्पल ट्यूबचे नाव छापा' : 'Print sample tube labels'}
                    </label>
                    {useTubeNames && (
                      <div className="flex flex-wrap gap-1.5">
                        {config.defaultTubeLabels.map((tube) => {
                          const on = selectedTubes.includes(tube);
                          return (
                            <button
                              key={tube}
                              type="button"
                              onClick={() => toggleTube(tube)}
                              className={`px-2 py-1 text-[11px] font-bold rounded-md border cursor-pointer ${
                                on
                                  ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                  : 'bg-white text-[#334155] border-[#CBD5E1]'
                              }`}
                            >
                              {tube}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Live Sticker Preview */}
                <div className="p-3 rounded-xl border border-dashed border-[#64748B] bg-white flex flex-col items-center">
                  <div className="w-full flex items-center justify-between text-[11px] font-bold mb-0.5">
                    <span className="truncate">{customTitleInput || samplePreviewReport.patient.fullName}</span>
                    {useTubeNames && selectedTubes[0] && (
                      <span className="px-1 border border-black text-[10px]">{selectedTubes[0]}</span>
                    )}
                  </div>
                  <div className="w-full text-[10px] text-[#334155] mb-1">
                    PID #{samplePreviewReport.patient.patientId} • {formatDisplayDate(samplePreviewReport.patient.reportDate, dateFmt)}
                  </div>
                  <BarcodeSvg
                    value={customBarcodeInput.trim() || previewBarcode.value}
                    label={config.showTextLabel ? (customBarcodeInput.trim() || previewBarcode.labelPrefix) : undefined}
                    orientation="horizontal"
                    color={config.barColor}
                    shapeStyle={config.shapeStyle}
                    quietZoneModules={config.quietZoneModules}
                    widthPx={220}
                    heightPx={40}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handlePrintStickers}
                    className="py-2.5 px-3 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white font-bold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    {isMr ? 'स्टिकर प्रिंट' : 'Print Stickers'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadStickersPdf}
                    className="py-2.5 px-3 rounded-xl bg-[#1E293B] hover:bg-[#334155] text-white font-bold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    {isMr ? 'स्टिकर PDF' : 'Sticker PDF'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DESIGN & POSITION */}
          {tab === 'design' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-4">
                {/* Format Builder */}
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-3">
                  <div className="text-sm font-bold text-[#0F172A]">
                    {isMr ? 'बारकोड नंबर रचना (Prefix + वर्ष + महिना + PID)' : 'Barcode Format (Prefix + Year + Month + PID)'}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.includeLabPrefix}
                        onChange={(e) => updateConfig({ includeLabPrefix: e.target.checked })}
                        className="accent-[#0F766E]"
                      />
                      {isMr ? `लॅब इनिशियल जोडा (Auto: ${autoInitials})` : `Include Lab Initials (Auto: ${autoInitials})`}
                    </label>
                    <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.includeYearMonth}
                        onChange={(e) => updateConfig({ includeYearMonth: e.target.checked })}
                        className="accent-[#0F766E]"
                      />
                      {isMr ? 'वर्ष व महिना जोडा (YYMM)' : 'Include Year & Month (YYMM)'}
                    </label>
                    <div>
                      <label className="block text-[11px] font-bold text-[#475569] mb-1">
                        {isMr ? 'इनिशियल बदला (रिकामे = लॅब नावावरून ऑटो)' : 'Custom Lab Prefix (blank = auto)'}
                      </label>
                      <input
                        type="text"
                        maxLength={6}
                        value={config.labPrefix}
                        onChange={(e) => updateConfig({ labPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
                        placeholder={autoInitials}
                        className="w-full px-3 py-1.5 text-sm rounded-lg border border-[#CBD5E1] bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#475569] mb-1">
                        {isMr ? 'सेपरेटर व PID अंक' : 'Separator & PID Digits'}
                      </label>
                      <div className="flex gap-2">
                        <select
                          value={config.separator}
                          onChange={(e) => updateConfig({ separator: e.target.value as BarcodeSystemConfig['separator'] })}
                          className="flex-1 px-2 py-1.5 text-sm rounded-lg border border-[#CBD5E1] bg-white"
                        >
                          <option value="-">Dash (-)</option>
                          <option value="/">Slash (/)</option>
                          <option value="">None</option>
                        </select>
                        <select
                          value={config.pidPadding}
                          onChange={(e) => updateConfig({ pidPadding: Number(e.target.value) })}
                          className="w-24 px-2 py-1.5 text-sm rounded-lg border border-[#CBD5E1] bg-white"
                        >
                          {[1, 2, 3, 4, 5, 6].map((n) => (
                            <option key={n} value={n}>{n} digits</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#475569] mb-1">
                        {isMr ? 'वार्षिक रिसेट नियम' : 'Yearly Sequence Reset'}
                      </label>
                      <select
                        value={config.yearResetMode}
                        onChange={(e) => updateConfig({ yearResetMode: e.target.value as BarcodeResetMode })}
                        className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-[#CBD5E1] bg-white"
                      >
                        <option value="calendar">{isMr ? 'कॅलेंडर वर्ष (1 जानेवारीपासून #1)' : 'Calendar Year (Jan 1 -> #1)'}</option>
                        <option value="financial">{isMr ? 'आर्थिक वर्ष (1 एप्रिलपासून #1)' : 'Financial Year (Apr 1 -> #1)'}</option>
                        <option value="custom">{isMr ? 'कस्टम तारीख निवडा' : 'Custom Reset Date'}</option>
                      </select>
                    </div>
                    {config.yearResetMode === 'custom' && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#475569] mb-1">
                          {isMr ? 'रिसेट तारीख' : 'Reset Date'}
                        </label>
                        <input
                          type="date"
                          value={config.customResetDate || ''}
                          onChange={(e) => updateConfig({ customResetDate: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-[#CBD5E1] bg-white"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Orientation, Pages, Placement */}
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-3">
                  <div className="text-sm font-bold text-[#0F172A]">
                    {isMr ? 'दिशा, प्रत्येक पेजवर व मॅन्युअल जागा' : 'Orientation, Pages & Placement'}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => updateConfig({ orientation: 'vertical', reportPlacement: 'right-margin-vertical' })}
                      className={`py-2 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                        config.orientation === 'vertical'
                          ? 'bg-[#0F766E] text-white border-[#0F766E]'
                          : 'bg-white text-[#334155] border-[#CBD5E1]'
                      }`}
                    >
                      {isMr ? '▮ उभा (Vertical)' : '▮ Vertical'}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateConfig({ orientation: 'horizontal', reportPlacement: 'below-doctor' })}
                      className={`py-2 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                        config.orientation === 'horizontal'
                          ? 'bg-[#0F766E] text-white border-[#0F766E]'
                          : 'bg-white text-[#334155] border-[#CBD5E1]'
                      }`}
                    >
                      {isMr ? '▬ आडवा (Horizontal)' : '▬ Horizontal'}
                    </button>
                    <select
                      value={config.pagesMode}
                      onChange={(e) => updateConfig({ pagesMode: e.target.value as 'every-page' | 'first-page' })}
                      className="px-2 py-2 text-xs font-bold rounded-lg border border-[#CBD5E1] bg-white"
                    >
                      <option value="every-page">{isMr ? 'प्रत्येक पेजवर' : 'Every Page'}</option>
                      <option value="first-page">{isMr ? 'फक्त पहिले पेज' : 'First Page Only'}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#475569] mb-1">
                      {isMr ? 'पेजवरील जागा (Quick Preset किंवा मॅन्युअल)' : 'Report Page Position'}
                    </label>
                    <select
                      value={config.reportPlacement}
                      onChange={(e) => updateConfig({ reportPlacement: e.target.value as BarcodePlacementPreset })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#CBD5E1] bg-white"
                    >
                      <option value="right-margin-vertical">{isMr ? 'उजवी उभी कड (Right Vertical Margin — सर्वोत्तम)' : 'Right Vertical Margin (Recommended)'}</option>
                      <option value="left-margin-vertical">{isMr ? 'डावी उभी कड (Left Vertical Margin)' : 'Left Vertical Margin'}</option>
                      <option value="top-right">{isMr ? 'वरती उजव्या बाजूला (Top Right Header)' : 'Top Right Header'}</option>
                      <option value="below-doctor">{isMr ? 'Ref. Doctor च्या खाली' : 'Below Ref. Doctor'}</option>
                      <option value="bottom-left">{isMr ? 'खाली डाव्या बाजूला (Bottom Left)' : 'Bottom Left Footer'}</option>
                      <option value="bottom-right">{isMr ? 'खाली उजव्या बाजूला (Bottom Right)' : 'Bottom Right Footer'}</option>
                      <option value="custom">{isMr ? 'मॅन्युअल X / Y (कुठेही हलवा)' : 'Manual Custom X / Y (mm)'}</option>
                    </select>
                  </div>

                  {config.reportPlacement === 'custom' && (
                    <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-white border border-[#CBD5E1]">
                      <div>
                        <label className="block text-[11px] font-bold text-[#334155]">
                          {isMr ? `आडवी जागा X: ${config.customPosXMm} mm` : `Horizontal X: ${config.customPosXMm} mm`}
                        </label>
                        <input
                          type="range"
                          min={1}
                          max={200}
                          value={config.customPosXMm}
                          onChange={(e) => updateConfig({ customPosXMm: Number(e.target.value) })}
                          className="w-full accent-[#0F766E]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#334155]">
                          {isMr ? `उभी जागा Y: ${config.customPosYMm} mm` : `Vertical Y: ${config.customPosYMm} mm`}
                        </label>
                        <input
                          type="range"
                          min={1}
                          max={275}
                          value={config.customPosYMm}
                          onChange={(e) => updateConfig({ customPosYMm: Number(e.target.value) })}
                          className="w-full accent-[#0F766E]"
                        />
                      </div>
                    </div>
                  )}

                  {/* Size, Color, Shape */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-bold text-[#475569]">{isMr ? `साईज (${config.scale.toFixed(1)}x)` : `Scale (${config.scale.toFixed(1)}x)`}</label>
                      <input
                        type="range"
                        min={0.6}
                        max={1.8}
                        step={0.1}
                        value={config.scale}
                        onChange={(e) => updateConfig({ scale: Number(e.target.value) })}
                        className="w-full accent-[#0F766E]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#475569]">{isMr ? `जाडी (${config.barHeightMm}mm)` : `Height (${config.barHeightMm}mm)`}</label>
                      <input
                        type="range"
                        min={6}
                        max={20}
                        step={1}
                        value={config.barHeightMm}
                        onChange={(e) => updateConfig({ barHeightMm: Number(e.target.value) })}
                        className="w-full accent-[#0F766E]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#475569]">{isMr ? 'आकार (Style)' : 'Shape Style'}</label>
                      <select
                        value={config.shapeStyle}
                        onChange={(e) => updateConfig({ shapeStyle: e.target.value as BarcodeShapeStyle })}
                        className="w-full px-2 py-1 text-xs rounded border border-[#CBD5E1] bg-white"
                      >
                        <option value="classic">Classic</option>
                        <option value="compact">Compact</option>
                        <option value="tall">Tall</option>
                        <option value="framed">Framed</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#475569]">{isMr ? 'रंग (Color)' : 'Color'}</label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={config.barColor}
                          onChange={(e) => updateConfig({ barColor: e.target.value })}
                          className="w-8 h-7 rounded border border-[#CBD5E1] cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => updateConfig({ barColor: '#000000' })}
                          className="text-[10px] underline text-[#334155] cursor-pointer"
                        >
                          Black
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4 pt-1">
                    <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.showTextLabel}
                        onChange={(e) => updateConfig({ showTextLabel: e.target.checked })}
                        className="accent-[#0F766E]"
                      />
                      {isMr ? 'बारकोडखाली नंबर दाखवा' : 'Show barcode text label'}
                    </label>
                    <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.showCopyNumberOnSticker}
                        onChange={(e) => updateConfig({ showCopyNumberOnSticker: e.target.checked })}
                        className="accent-[#0F766E]"
                      />
                      {isMr ? 'स्टिकरवर प्रिंट कॉपी नंबर (#1, #2) दाखवा' : 'Show copy count (#1, #2) on sticker'}
                    </label>
                  </div>
                </div>
              </div>

              {/* Right: Live Mini A4 Preview */}
              <div className="lg:col-span-5 flex flex-col items-center gap-3">
                <div className="text-xs font-bold text-[#334155]">
                  {isMr ? 'लाईव्ह A4 पेज प्रीव्ह्यू' : 'Live A4 Page Preview'} ({previewBarcode.value})
                </div>
                <div
                  className="relative bg-white border-2 border-[#334155] shadow-md rounded-sm overflow-hidden"
                  style={{ width: 210, height: 297 }}
                >
                  <div className="p-3 space-y-1.5 opacity-40 pointer-events-none select-none">
                    <div className="h-3 w-3/4 bg-slate-800 rounded-sm" />
                    <div className="h-1.5 w-1/2 bg-slate-500 rounded-sm" />
                    <div className="h-px bg-slate-800 my-2" />
                    <div className="grid grid-cols-2 gap-2">
                      <div className="h-2 bg-slate-600 rounded-sm" />
                      <div className="h-2 bg-slate-600 rounded-sm" />
                    </div>
                    <div className="h-px bg-slate-700 mt-4" />
                    {Array.from({ length: 12 }).map((_, i) => (
                      <div key={i} className="h-1.5 bg-slate-400 rounded-sm" style={{ width: `${70 + (i % 3) * 10}%` }} />
                    ))}
                  </div>
                  {/* Positioned Barcode */}
                  <div
                    className="absolute transition-all"
                    style={{
                      left:
                        config.reportPlacement === 'left-margin-vertical'
                          ? 2
                          : config.reportPlacement === 'right-margin-vertical'
                          ? undefined
                          : config.reportPlacement === 'top-right' || config.reportPlacement === 'bottom-right'
                          ? undefined
                          : config.reportPlacement === 'custom'
                          ? Math.min(185, config.customPosXMm)
                          : 12,
                      right:
                        config.reportPlacement === 'right-margin-vertical'
                          ? 2
                          : config.reportPlacement === 'top-right' || config.reportPlacement === 'bottom-right'
                          ? 10
                          : undefined,
                      top:
                        config.reportPlacement === 'top-right'
                          ? 6
                          : config.reportPlacement === 'below-doctor'
                          ? 50
                          : config.reportPlacement === 'bottom-left' || config.reportPlacement === 'bottom-right'
                          ? undefined
                          : config.reportPlacement === 'custom'
                          ? Math.min(255, config.customPosYMm)
                          : 44,
                      bottom:
                        config.reportPlacement === 'bottom-left' || config.reportPlacement === 'bottom-right'
                          ? 10
                          : undefined,
                    }}
                  >
                    <BarcodeSvg
                      value={previewBarcode.value}
                      label={config.showTextLabel ? previewBarcode.value : undefined}
                      orientation={
                        config.reportPlacement === 'right-margin-vertical' ||
                        config.reportPlacement === 'left-margin-vertical'
                          ? 'vertical'
                          : config.orientation
                      }
                      color={config.barColor}
                      shapeStyle={config.shapeStyle}
                      widthPx={Math.round(86 * Math.min(1.3, config.scale))}
                      heightPx={Math.round(config.barHeightMm * 1.4)}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => showToast(isMr ? '✅ सर्व बारकोड सेटिंग्ज ऑटो-सेव्ह झाल्या!' : '✅ Barcode settings saved!')}
                  className="w-full py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-sm font-bold cursor-pointer"
                >
                  {isMr ? 'सेटिंग्ज पक्क्या करा' : 'Confirm Settings'}
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: PRINT LOG & EDIT */}
          {tab === 'log' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {isMr ? `प्रिंट कॉपी मोजणी (${printLog.length} नोंदी)` : `Print Copy Counter (${printLog.length} logs)`}
                </h3>
                {printLog.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearAllBarcodePrintLogs();
                      setPrintLog([]);
                      showToast(isMr ? 'सर्व प्रिंट नोंदी साफ केल्या.' : 'Cleared all print logs.');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#FEE2E2] text-[#991B1B] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {isMr ? 'सर्व नोंदी डिलीट करा' : 'Clear All Logs'}
                  </button>
                )}
              </div>

              {logSummaryByCode.length > 0 && (
                <div className="overflow-x-auto border border-[#CBD5E1] rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F1F5F9] text-[#334155]">
                      <tr>
                        <th className="p-2.5">{isMr ? 'बारकोड' : 'Barcode'}</th>
                        <th className="p-2.5">{isMr ? 'पेशंट' : 'Patient'}</th>
                        <th className="p-2.5">{isMr ? 'एकूण प्रिंट' : 'Total Prints'}</th>
                        <th className="p-2.5 text-right">{isMr ? 'कृती' : 'Action'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {logSummaryByCode.map((row) => (
                        <tr key={row.code}>
                          <td className="p-2.5 font-mono font-bold">{row.code}</td>
                          <td className="p-2.5">{row.patientName || '-'} {row.patientId ? `(#${row.patientId})` : ''}</td>
                          <td className="p-2.5">
                            <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] font-bold">{row.count}x</span>
                          </td>
                          <td className="p-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setPrintLog(resetBarcodePrintCountForCode(row.code));
                                showToast(isMr ? 'काउंट 0 केला!' : 'Reset count to 0!');
                              }}
                              className="px-2 py-1 rounded border border-[#CBD5E1] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#FEE2E2]"
                            >
                              <RotateCcw className="w-3 h-3" /> {isMr ? 'रिसेट/डिलीट' : 'Reset'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Manual Patient Barcode Override */}
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-2.5">
                <div className="text-sm font-bold text-[#0F172A]">
                  {isMr ? 'चुकीचा बारकोड बदला / एडिट करा' : 'Edit / Fix Patient Barcode'}
                </div>
                <div className="max-h-52 overflow-y-auto divide-y divide-[#E2E8F0] bg-white rounded-lg border border-[#E2E8F0]">
                  {reports.slice(0, 40).map((r) => {
                    const bc = formatPatientBarcode({
                      patientId: r.patient.patientId,
                      dateStr: r.patient.reportDate || r.patient.sampleCollectionDate,
                      labName: settings.labName,
                      customBarcode: r.customBarcode,
                      config,
                    });
                    const isEditing = editingReportId === r.id;
                    return (
                      <div key={r.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-bold">#{r.patient.patientId} • {r.patient.fullName}</div>
                          <div className="font-mono text-[#475569]">
                            {bc.value} {r.customBarcode ? '(Edited)' : '(Auto)'}
                          </div>
                        </div>
                        {isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editBarcodeValue}
                              onChange={(e) => setEditBarcodeValue(e.target.value)}
                              className="px-2 py-1 border border-[#0F766E] rounded font-mono text-xs w-40"
                              placeholder={bc.value}
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveCustomBarcode(r)}
                              className="px-2 py-1 bg-[#0F766E] text-white rounded font-bold cursor-pointer"
                            >
                              {isMr ? 'सेव्ह' : 'Save'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingReportId(null)}
                              className="px-2 py-1 border border-[#CBD5E1] rounded cursor-pointer"
                            >
                              {isMr ? 'रद्द' : 'Cancel'}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingReportId(r.id);
                              setEditBarcodeValue(r.customBarcode || bc.value);
                            }}
                            className="px-2.5 py-1 rounded border border-[#CBD5E1] hover:bg-[#E6F4F1] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" /> {isMr ? 'एडिट' : 'Edit'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {printLog.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-[#475569]">
                    {isMr ? 'अलीकडील प्रिंट नोंदी (कोणतीही एक डिलीट करा):' : 'Recent Individual Print Entries:'}
                  </div>
                  <div className="max-h-40 overflow-y-auto divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-lg">
                    {printLog.slice(0, 40).map((e) => (
                      <div key={e.id} className="px-3 py-1.5 flex items-center justify-between text-[11px]">
                        <span className="font-mono">{e.code} #{e.copyNumber} • {e.patientName || '-'}</span>
                        <button
                          type="button"
                          onClick={() => setPrintLog(deleteBarcodePrintEntry(e.id))}
                          className="text-[#991B1B] hover:underline cursor-pointer"
                        >
                          {isMr ? 'डिलीट' : 'Delete'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: SCANNER HUB */}
          {tab === 'scanner' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#F0FDFA] border border-[#0F766E]/30 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-[#0F766E] flex items-center gap-2">
                    <ScanLine className="w-5 h-5" />
                    {isMr ? 'युनिव्हर्सल बारकोड स्कॅनर तयार आहे (Plug & Play)' : 'Universal Barcode Scanner Ready (Plug & Play)'}
                  </div>
                  <div className="flex items-center gap-4 text-xs font-bold">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.scannerAutoListenEnabled}
                        onChange={(e) => updateConfig({ scannerAutoListenEnabled: e.target.checked })}
                        className="accent-[#0F766E]"
                      />
                      {isMr ? 'ऑटो स्कॅन चालू' : 'Auto-Listen'}
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.scannerSoundEnabled}
                        onChange={(e) => updateConfig({ scannerSoundEnabled: e.target.checked })}
                        className="accent-[#0F766E]"
                      />
                      {isMr ? 'बीप आवाज' : 'Beep'}
                    </label>
                  </div>
                </div>
                <p className="text-xs text-[#334155]">
                  {isMr
                    ? 'कोणतीही USB, वायरलेस 2.4GHz किंवा Bluetooth बारकोड स्कॅनर मशीन थेट जोडा — कोणतेही वेगळे सॉफ्टवेअर इन्स्टॉल करायची गरज नाही! स्कॅन करताच पेशंटचा रिपोर्ट लगेच उघडेल.'
                    : 'Connect ANY USB, Wireless 2.4GHz, or Bluetooth HID barcode scanner — no extra driver needed! Scanning immediately looks up the patient report anywhere in the app.'}
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleScanLookup(scanInput);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  data-barcode-scanner-input="true"
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder={isMr ? 'येथे बारकोड स्कॅन करा किंवा नंबर टाकून Enter दाबा...' : 'Scan barcode here or type code and press Enter...'}
                  className="flex-1 px-4 py-2.5 text-sm font-mono rounded-xl border-2 border-[#0F766E] bg-white"
                  autoFocus
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white font-bold text-sm cursor-pointer"
                >
                  {isMr ? 'शोधा' : 'Lookup'}
                </button>
              </form>

              {scanMessage && (
                <div
                  className={`p-3 rounded-xl text-sm font-bold flex items-center gap-2 ${
                    scanMessage.ok ? 'bg-[#DCFCE7] text-[#166534]' : 'bg-[#FEE2E2] text-[#991B1B]'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {scanMessage.text}
                </div>
              )}

              {lastScannedReport && (
                <div className="p-4 rounded-xl border border-[#CBD5E1] bg-white space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-base font-bold text-[#0F172A]">
                        #{lastScannedReport.patient.patientId} • {lastScannedReport.patient.fullName}
                      </div>
                      <div className="text-xs text-[#475569]">
                        {formatDisplayDate(lastScannedReport.patient.reportDate, dateFmt)} • {lastScannedReport.patient.age} {lastScannedReport.patient.ageUnit} / {lastScannedReport.patient.gender}
                      </div>
                    </div>
                    {onOpenReport && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenReport(lastScannedReport);
                          onClose();
                        }}
                        className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold cursor-pointer"
                      >
                        {isMr ? 'रिपोर्ट उघडा' : 'Open Report'}
                      </button>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#475569] mb-1.5">
                      {isMr ? 'सॅम्पल ट्रॅकिंग स्टेटस बदला:' : 'Sample Tracking Status:'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['Pending', 'Collected', 'Received', 'Processing', 'Completed'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleUpdateSampleStatus(lastScannedReport, st)}
                          className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                            (lastScannedReport.sampleStatus || 'Pending') === st
                              ? 'bg-[#0F766E] text-white border-[#0F766E]'
                              : 'bg-[#F8FAFC] text-[#334155] border-[#CBD5E1]'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
