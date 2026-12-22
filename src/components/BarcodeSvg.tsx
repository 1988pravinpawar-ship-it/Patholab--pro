import React from 'react';

interface BarcodeSvgProps {
  value: string;
  label?: string;
  className?: string;
  size?: 'standard' | 'large';
  widthPx?: number;
  heightPx?: number;
}

export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({
  value,
  label,
  className = '',
  size = 'large',
  widthPx,
  heightPx,
}) => {
  const cleanVal = (value || '1').trim();
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 2;

  bars.push({ x: cursor, w: 2 });
  cursor += 4;
  bars.push({ x: cursor, w: 1 });
  cursor += 3;

  for (let i = 0; i < cleanVal.length; i++) {
    const code = cleanVal.charCodeAt(i);
    for (let b = 0; b < 4; b++) {
      const w = ((code >> b) & 1) === 1 ? 3 : 1.5;
      bars.push({ x: cursor, w });
      const gap = (((code >> (b + 1)) ^ i) & 1) === 1 ? 2.5 : 1.5;
      cursor += w + gap;
    }
  }

  bars.push({ x: cursor, w: 1 });
  cursor += 2.5;
  bars.push({ x: cursor, w: 2.5 });
  cursor += 2;

  const viewWidth = Math.max(24, Math.ceil(cursor + 2));
  const height = heightPx ?? (size === 'standard' ? 28 : 38);
  const width = widthPx ?? (size === 'standard' ? 120 : 178);

  return (
    <div className={`inline-flex flex-col items-center justify-center bg-white max-w-full ${className}`}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${viewWidth} ${height}`}
        preserveAspectRatio="none"
        className="block max-w-full"
        aria-label={`Barcode ${label || cleanVal}`}
      >
        {bars.map((bar, idx) => (
          <rect key={idx} x={bar.x} y={0} width={bar.w} height={height} fill="#000000" />
        ))}
      </svg>
      {label !== undefined && (
        <div
          className={`${
            size === 'standard' ? 'text-[8.5pt]' : 'text-[9.5pt]'
          } font-mono font-bold text-black leading-tight mt-0.5 tracking-wider`}
        >
          {label}
        </div>
      )}
    </div>
  );
};
