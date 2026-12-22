import React, { useEffect, useRef, useState } from 'react';
import {
  RotateCw,
  Crop,
  Check,
  X,
  RotateCcw,
  Sparkles,
  ZoomIn,
} from 'lucide-react';

interface QrImageEditorModalProps {
  sourceDataUrl: string;
  language: 'mr' | 'en';
  initialHighContrast?: boolean;
  onSave: (editedDataUrl: string) => void;
  onCancel: () => void;
}

interface CropState {
  cropTopPct: number;
  cropBottomPct: number;
  cropLeftPct: number;
  cropRightPct: number;
  rotationDeg: 0 | 90 | 180 | 270;
  highContrast: boolean;
  threshold: number;
}

const DEFAULT_CROP: CropState = {
  cropTopPct: 0,
  cropBottomPct: 0,
  cropLeftPct: 0,
  cropRightPct: 0,
  rotationDeg: 0,
  highContrast: true,
  threshold: 145,
};

/**
 * Finds the tight square bounding box of dense dark QR modules inside a screenshot
 * so headers, logos, and tiny bottom "UPI ID:" text lines are trimmed cleanly.
 */
function detectQrBoundsPct(img: HTMLImageElement, rotationDeg: number): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  const sampleMax = 240;
  const swap = rotationDeg === 90 || rotationDeg === 270;
  const w0 = swap ? img.naturalHeight || img.height : img.naturalWidth || img.width;
  const h0 = swap ? img.naturalWidth || img.width : img.naturalHeight || img.height;
  const scale = Math.min(1, sampleMax / Math.max(w0, h0));
  const w = Math.max(60, Math.round(w0 * scale));
  const h = Math.max(60, Math.round(h0 * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return { top: 0, bottom: 0, left: 0, right: 0 };

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  const drawW = swap ? h : w;
  const drawH = swap ? w : h;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  const data = ctx.getImageData(0, 0, w, h).data;
  const rowCounts = new Array<number>(h).fill(0);
  const colCounts = new Array<number>(w).fill(0);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum < 115) {
        rowCounts[y]++;
        colCounts[x]++;
      }
    }
  }

  // Dense QR rows/cols have significantly more dark pixels than sparse text lines
  const rowPeak = Math.max(...rowCounts, 1);
  const colPeak = Math.max(...colCounts, 1);
  const rowThresh = Math.max(6, rowPeak * 0.34);
  const colThresh = Math.max(6, colPeak * 0.34);

  // Pick longest contiguous dense vertical run (the QR matrix itself, skipping bottom UPI text)
  let bestStart = 0;
  let bestLen = 0;
  let curStart = -1;
  for (let y = 0; y < h; y++) {
    if (rowCounts[y] >= rowThresh) {
      if (curStart === -1) curStart = y;
    } else if (curStart !== -1) {
      const len = y - curStart;
      if (len > bestLen) {
        bestLen = len;
        bestStart = curStart;
      }
      curStart = -1;
    }
  }
  if (curStart !== -1 && h - curStart > bestLen) {
    bestLen = h - curStart;
    bestStart = curStart;
  }

  if (bestLen < h * 0.22) {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }

  let bestX0 = 0;
  let bestXLen = 0;
  curStart = -1;
  for (let x = 0; x < w; x++) {
    if (colCounts[x] >= colThresh) {
      if (curStart === -1) curStart = x;
    } else if (curStart !== -1) {
      const len = x - curStart;
      if (len > bestXLen) {
        bestXLen = len;
        bestX0 = curStart;
      }
      curStart = -1;
    }
  }
  if (curStart !== -1 && w - curStart > bestXLen) {
    bestXLen = w - curStart;
    bestX0 = curStart;
  }

  // Add subtle clean white quiet zone (~3.5%) around detected QR square
  const padY = Math.max(2, Math.round(bestLen * 0.04));
  const padX = Math.max(2, Math.round(bestXLen * 0.04));
  const y0 = Math.max(0, bestStart - padY);
  const y1 = Math.min(h, bestStart + bestLen + padY);
  const x0 = Math.max(0, bestX0 - padX);
  const x1 = Math.min(w, bestX0 + bestXLen + padX);

  return {
    top: Math.max(0, Math.min(45, Math.round((y0 / h) * 100))),
    bottom: Math.max(0, Math.min(45, Math.round(((h - y1) / h) * 100))),
    left: Math.max(0, Math.min(45, Math.round((x0 / w) * 100))),
    right: Math.max(0, Math.min(45, Math.round(((w - x1) / w) * 100))),
  };
}

function renderEditedQrToDataUrl(
  img: HTMLImageElement,
  state: CropState,
  outputSize = 440
): string {
  const swap = state.rotationDeg === 90 || state.rotationDeg === 270;
  const fullW = swap ? img.naturalHeight || img.height : img.naturalWidth || img.width;
  const fullH = swap ? img.naturalWidth || img.width : img.naturalHeight || img.height;
  if (!fullW || !fullH) return '';

  // Step 1: draw rotated source onto temp canvas
  const temp = document.createElement('canvas');
  temp.width = fullW;
  temp.height = fullH;
  const tctx = temp.getContext('2d');
  if (!tctx) return '';
  tctx.fillStyle = '#FFFFFF';
  tctx.fillRect(0, 0, fullW, fullH);
  tctx.save();
  tctx.translate(fullW / 2, fullH / 2);
  tctx.rotate((state.rotationDeg * Math.PI) / 180);
  const drawW = swap ? fullH : fullW;
  const drawH = swap ? fullW : fullH;
  tctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  tctx.restore();

  // Step 2: compute safe cropped box
  const sx = Math.round((fullW * state.cropLeftPct) / 100);
  const sy = Math.round((fullH * state.cropTopPct) / 100);
  const sw = Math.max(24, Math.round(fullW * (1 - (state.cropLeftPct + state.cropRightPct) / 100)));
  const sh = Math.max(24, Math.round(fullH * (1 - (state.cropTopPct + state.cropBottomPct) / 100)));

  // Step 3: fit cleanly into square canvas with white quiet zone margin
  const out = document.createElement('canvas');
  out.width = outputSize;
  out.height = outputSize;
  const ctx = out.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outputSize, outputSize);

  const quietPad = Math.round(outputSize * 0.04);
  const inner = outputSize - quietPad * 2;
  const fitScale = Math.min(inner / sw, inner / sh);
  const dw = Math.round(sw * fitScale);
  const dh = Math.round(sh * fitScale);
  const dx = Math.round((outputSize - dw) / 2);
  const dy = Math.round((outputSize - dh) / 2);

  ctx.imageSmoothingEnabled = fitScale < 0.75;
  ctx.drawImage(temp, sx, sy, sw, sh, dx, dy, dw, dh);

  // Step 4: bold crisp black-and-white contrast boost for reliable thermal & inkjet scanning
  if (state.highContrast) {
    try {
      const imgData = ctx.getImageData(0, 0, outputSize, outputSize);
      const d = imgData.data;
      const th = state.threshold;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum < th - 12) {
          d[i] = 0;
          d[i + 1] = 0;
          d[i + 2] = 0;
        } else if (lum > th + 20) {
          d[i] = 255;
          d[i + 1] = 255;
          d[i + 2] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
    } catch {
      // ignore tainted canvas
    }
  }

  let dataUrl = out.toDataURL('image/png');
  if (dataUrl.length > 180_000) {
    dataUrl = out.toDataURL('image/jpeg', 0.9);
  }
  return dataUrl;
}

export const QrImageEditorModal: React.FC<QrImageEditorModalProps> = ({
  sourceDataUrl,
  language,
  initialHighContrast = true,
  onSave,
  onCancel,
}) => {
  const isMr = language === 'mr';
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [state, setState] = useState<CropState>({
    ...DEFAULT_CROP,
    highContrast: initialHighContrast,
  });
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
    };
    img.src = sourceDataUrl;
  }, [sourceDataUrl]);

  useEffect(() => {
    if (!imgLoaded || !imgRef.current) return;
    setPreviewUrl(renderEditedQrToDataUrl(imgRef.current, state, 320));
  }, [imgLoaded, state]);

  const handleAutoCrop = () => {
    if (!imgRef.current) return;
    const bounds = detectQrBoundsPct(imgRef.current, state.rotationDeg);
    setState((prev) => ({
      ...prev,
      cropTopPct: bounds.top,
      cropBottomPct: bounds.bottom,
      cropLeftPct: bounds.left,
      cropRightPct: bounds.right,
    }));
  };

  const handleZoomSquare = () => {
    setState((prev) => ({
      ...prev,
      cropTopPct: 12,
      cropBottomPct: 16,
      cropLeftPct: 12,
      cropRightPct: 12,
    }));
  };

  const handleRotate = () => {
    setState((prev) => ({
      ...prev,
      rotationDeg: (((prev.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270),
    }));
  };

  const handleConfirmSave = () => {
    if (!imgRef.current) {
      onSave(sourceDataUrl);
      return;
    }
    const finalDataUrl = renderEditedQrToDataUrl(imgRef.current, state, 440);
    onSave(finalDataUrl || sourceDataUrl);
  };

  return (
    <div className="no-print fixed inset-0 z-[150] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto">
      <div className="bg-white border-2 border-[#17324D] rounded-2xl shadow-2xl w-full max-w-2xl p-4 space-y-3 text-[#17324D]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2">
          <div className="flex items-center gap-2 font-black text-sm sm:text-base">
            <Crop className="w-4 h-4 text-[#0F766E]" />
            <span>
              {isMr
                ? 'QR फोटो एडिट व क्रॉप करा (सेव्ह करण्यापूर्वी)'
                : 'Crop & Edit QR Photo Before Saving'}
            </span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-[11px] sm:text-xs font-semibold text-[#475569] leading-snug">
          {isMr
            ? 'स्क्रीनशॉटमधील वरचा भाग किंवा खालचे छोटे अस्पष्ट अक्षर कापण्यासाठी "Auto QR Crop" दाबा किंवा खालील स्लाईडरने फक्त चौकोनी QR कोड निवडा.'
            : 'Click "Auto QR Crop" or drag the trim sliders to keep only the clean square QR code (removes app frames & tiny text below QR).'}
        </p>

        {/* Body */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
          {/* Live Result Preview */}
          <div className="flex flex-col items-center gap-2 p-3 bg-[#F8FAFC] border-2 border-[#CBD5E1] rounded-xl">
            <div className="text-[11px] font-black uppercase text-[#0F766E]">
              {isMr ? 'बिलावर असा प्रिंट होईल (Preview)' : 'Final Print Preview'}
            </div>
            <div className="bg-white border-2 border-black p-2 rounded-lg shadow-xs">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Edited QR preview"
                  className="w-48 h-48 object-contain block bg-white"
                  style={{ imageRendering: 'pixelated' }}
                />
              ) : (
                <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-400">
                  Loading...
                </div>
              )}
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={handleAutoCrop}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg text-[11px] font-bold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isMr ? 'Auto QR Crop' : 'Auto QR Crop'}</span>
              </button>
              <button
                type="button"
                onClick={handleZoomSquare}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] border border-blue-300 rounded-lg text-[11px] font-bold cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>{isMr ? 'झूम' : 'Zoom'}</span>
              </button>
              <button
                type="button"
                onClick={handleRotate}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-[#F1F5F9] hover:bg-slate-200 text-[#17324D] border border-[#CBD5E1] rounded-lg text-[11px] font-bold cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>90°</span>
              </button>
              <button
                type="button"
                onClick={() => setState({ ...DEFAULT_CROP, highContrast: initialHighContrast })}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] border border-amber-400 rounded-lg text-[11px] font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isMr ? 'मूळ फोटो' : 'Reset'}</span>
              </button>
            </div>
          </div>

          {/* Crop / Trim & Contrast Sliders */}
          <div className="space-y-2.5 text-xs">
            <div>
              <div className="flex justify-between font-bold mb-0.5">
                <span>{isMr ? 'वरून कापा (Crop Top)' : 'Trim Top'}</span>
                <span className="font-mono">{state.cropTopPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                value={state.cropTopPct}
                onChange={(e) => setState((p) => ({ ...p, cropTopPct: Number(e.target.value) }))}
                className="w-full accent-[#0F766E] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between font-bold mb-0.5">
                <span>{isMr ? 'खालून कापा (Crop Bottom)' : 'Trim Bottom'}</span>
                <span className="font-mono">{state.cropBottomPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                value={state.cropBottomPct}
                onChange={(e) => setState((p) => ({ ...p, cropBottomPct: Number(e.target.value) }))}
                className="w-full accent-[#0F766E] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between font-bold mb-0.5">
                <span>{isMr ? 'डावीकडून कापा (Crop Left)' : 'Trim Left'}</span>
                <span className="font-mono">{state.cropLeftPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                value={state.cropLeftPct}
                onChange={(e) => setState((p) => ({ ...p, cropLeftPct: Number(e.target.value) }))}
                className="w-full accent-[#0F766E] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between font-bold mb-0.5">
                <span>{isMr ? 'उजवीकडून कापा (Crop Right)' : 'Trim Right'}</span>
                <span className="font-mono">{state.cropRightPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                value={state.cropRightPct}
                onChange={(e) => setState((p) => ({ ...p, cropRightPct: Number(e.target.value) }))}
                className="w-full accent-[#0F766E] cursor-pointer"
              />
            </div>

            <div className="pt-2 border-t border-[#E2E8F0] space-y-2">
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.highContrast}
                  onChange={(e) => setState((p) => ({ ...p, highContrast: e.target.checked }))}
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <span>
                  {isMr
                    ? 'ठळक काळा-पांढरा QR (प्रिंटसाठी सर्वोत्तम)'
                    : 'Sharp Black & White Boost (Best for Print)'}
                </span>
              </label>

              {state.highContrast && (
                <div>
                  <div className="flex justify-between font-bold mb-0.5">
                    <span>{isMr ? 'गडदपणा (Sharpness / Dark)' : 'Darkness / Threshold'}</span>
                    <span className="font-mono">{state.threshold}</span>
                  </div>
                  <input
                    type="range"
                    min={80}
                    max={210}
                    value={state.threshold}
                    onChange={(e) => setState((p) => ({ ...p, threshold: Number(e.target.value) }))}
                    className="w-full accent-[#17324D] cursor-pointer"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 bg-[#F1F5F9] hover:bg-slate-200 text-[#17324D] rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
          >
            {isMr ? 'रद्द करा' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleConfirmSave}
            className="flex items-center gap-1.5 px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-xs sm:text-sm font-black cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{isMr ? 'एडिट केलेला QR सेव्ह करा' : 'Save Edited QR'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
