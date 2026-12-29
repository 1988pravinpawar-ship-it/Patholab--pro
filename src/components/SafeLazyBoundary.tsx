import React from 'react';
import { AlertTriangle, RefreshCw, ArrowLeft } from 'lucide-react';

interface SafeLazyBoundaryProps {
  children: React.ReactNode;
  language?: 'mr' | 'en';
  label?: string;
  onBack?: () => void;
}

interface SafeLazyBoundaryState {
  hasError: boolean;
  message: string;
}

export class SafeLazyBoundary extends React.Component<
  SafeLazyBoundaryProps,
  SafeLazyBoundaryState
> {
  constructor(props: SafeLazyBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): SafeLazyBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Module failed to load.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('[SafeLazyBoundary] Caught error:', error);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  private handleRefreshWithoutDataLoss = async () => {
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      }
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
      }
    } catch {
      // Ignore cache clear failures and still reload safely
    }
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isMr = this.props.language !== 'en';
    const label = this.props.label || (isMr ? 'हे पेज' : 'This page');

    return (
      <div className="p-5 sm:p-6 bg-white border-2 border-amber-400 rounded-2xl shadow-sm text-[#152230] max-w-xl mx-auto my-4 space-y-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-amber-100 text-amber-800 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h3 className="text-base font-extrabold">
              {isMr
                ? `${label} उघडताना तात्पुरती अडचण आली`
                : `${label} could not load right now`}
            </h3>
            <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
              {isMr
                ? 'तुमचा कोणताही रुग्ण डेटा, रिपोर्ट किंवा बिल सुरक्षित आहे. अपडेटनंतर जुनी कॅशे फाइल अडकली असल्यास खालील बटनावर क्लिक करून पुन्हा उघडा.'
                : 'All patient data, reports, and bills are completely safe. If a stale update cache caused this, retry or safely refresh below.'}
            </p>
            {this.state.message && (
              <p className="text-[11px] font-mono text-slate-500 break-all bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                {this.state.message}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={this.handleRetry}
            className="min-h-[38px] px-3.5 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{isMr ? 'पुन्हा उघडा' : 'Retry'}</span>
          </button>
          <button
            type="button"
            onClick={this.handleRefreshWithoutDataLoss}
            className="min-h-[38px] px-3.5 py-1.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{isMr ? 'सुरक्षित रिफ्रेश (डेटा सुरक्षित)' : 'Safe Refresh (No Data Loss)'}</span>
          </button>
          {this.props.onBack && (
            <button
              type="button"
              onClick={this.props.onBack}
              className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-100 text-[#152230] border border-[#94A3B8] rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isMr ? 'मागे जा' : 'Go Back'}</span>
            </button>
          )}
        </div>
      </div>
    );
  }
}
