import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, X } from 'lucide-react';

interface PdfPreviewModalProps {
  blob: Blob | null;
  filename: string;
  title?: string;
  isMr?: boolean;
  onClose: () => void;
}

/**
 * In-app PDF preview viewer that opens a generated PDF blob directly
 * without forcing a download first.
 */
export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  blob,
  filename,
  title,
  isMr = false,
  onClose,
}) => {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!blob) {
      setPdfUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setPdfUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [blob]);

  if (!blob || !pdfUrl) return null;

  const handleExplicitDownload = () => {
    const a = document.createElement('a');
    a.href = pdfUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="no-print fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-xs flex flex-col p-2 sm:p-4">
      <div className="bg-[#17324D] text-white px-4 py-3 rounded-t-2xl flex flex-wrap items-center justify-between gap-2 border border-b-0 border-[#35618C]">
        <div className="min-w-0">
          <div className="font-bold text-sm sm:text-base truncate">
            {title || filename}
          </div>
          <div className="text-xs text-sky-200 truncate">{filename}</div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0369A1] hover:bg-sky-800 text-white rounded-lg text-xs font-bold"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{isMr ? 'पूर्ण उघडा' : 'Open Tab'}</span>
          </a>
          <button
            type="button"
            onClick={handleExplicitDownload}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isMr ? 'डाउनलोड' : 'Download'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] inline-flex items-center justify-center px-3 py-1.5 bg-[#B91C1C] hover:bg-red-800 text-white rounded-lg text-xs font-bold cursor-pointer"
            aria-label={isMr ? 'बंद करा' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
      <div className="flex-1 bg-slate-200 rounded-b-2xl overflow-hidden border border-t-0 border-[#35618C]">
        <iframe
          src={pdfUrl}
          title={filename}
          className="w-full h-full bg-white"
        />
      </div>
    </div>
  );
};
