import { useEffect, useRef } from 'react';
import { getStoredBarcodeConfig, parseScannedBarcode, ParsedScannedBarcode, playScannerBeep } from '../utils/barcodeEngine';

/**
 * Universal Plug-and-Play HID Barcode Scanner Listener
 * ----------------------------------------------------
 * Automatically works with ALL USB, Wireless 2.4GHz, and Bluetooth keyboard-wedge
 * barcode scanners (Honeywell, Zebra, TVS, Symbol, Posiflex, generic HID) with
 * zero extra drivers required.
 */
export function useBarcodeScanner(onScan: (parsed: ParsedScannedBarcode) => void, enabled = true) {
  const bufferRef = useRef('');
  const lastKeyTimeRef = useRef(0);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const cfg = getStoredBarcodeConfig();
      if (!cfg.scannerAutoListenEnabled) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      const isEditable =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable);
      const isDedicatedScanInput = Boolean(target?.getAttribute?.('data-barcode-scanner-input'));

      // Ignore regular human typing inside form inputs
      if (isEditable && !isDedicatedScanInput) return;

      const now = Date.now();
      const elapsed = now - lastKeyTimeRef.current;

      if (e.key === 'Enter') {
        const raw = bufferRef.current.trim();
        bufferRef.current = '';
        // A real scanner sends at least 2 chars rapidly before Enter
        if (raw.length >= 2 && (elapsed < 120 || isDedicatedScanInput)) {
          if (isDedicatedScanInput) return; // Dedicated input handles its own Enter cleanly
          e.preventDefault();
          const parsed = parseScannedBarcode(raw);
          if (cfg.scannerSoundEnabled) playScannerBeep(true);
          onScanRef.current(parsed);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Reset buffer if keys arrive slower than a hardware scanner burst
        if (elapsed > 80) {
          bufferRef.current = e.key;
        } else {
          bufferRef.current += e.key;
        }
        lastKeyTimeRef.current = now;
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [enabled]);
}
