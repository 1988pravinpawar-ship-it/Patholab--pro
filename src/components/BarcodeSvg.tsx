import React, { useMemo } from 'react';
import {
  BarcodeOrientation,
  BarcodeShapeStyle,
  encodeCode128B,
} from '../utils/barcodeEngine';

interface BarcodeSvgProps {
  value: string;
  label?: string;
  className?: string;
  size?: 'standard' | 'large';
  widthPx?: number;
  heightPx?: number;
  orientation?: BarcodeOrientation;
  color?: string;
  shapeStyle?: BarcodeShapeStyle;
  quietZoneModules?: number;
  showLabel?: boolean;
}

export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({
  value,
  label,
  className = '',
  size = 'large',
  widthPx,
  heightPx,
  orientation = 'horizontal',
  color = '#000000',
  shapeStyle = 'classic',
  quietZoneModules = 8,
  showLabel = true,
}) => {
  const { bars, totalModules, encodedText } = useMemo(
    () => encodeCode128B(value || '1', quietZoneModules),
    [value, quietZoneModules]
  );

  const baseHeight = heightPx ?? (size === 'standard' ? 28 : 36);
  const barH =
    shapeStyle === 'tall'
      ? Math.round(baseHeight * 1.2)
      : shapeStyle === 'compact'
      ? Math.max(16, Math.round(baseHeight * 0.78))
      : baseHeight;
  const barLen = widthPx ?? (size === 'standard' ? 128 : 176);
  const isVertical = orientation === 'vertical';
  const effectiveLabel = showLabel && label !== undefined ? label : undefined;
  const labelH = effectiveLabel ? 14 : 0;
  const svgInnerW = barLen;
  const svgInnerH = barH + labelH;
  const outerW = isVertical ? svgInnerH : svgInnerW;
  const outerH = isVertical ? svgInnerW : svgInnerH;

  return (
    <div
      className={`inline-flex items-center justify-center bg-white ${
        shapeStyle === 'framed' ? 'border border-current' : ''
      } ${className}`}
      style={{ color, width: outerW, height: outerH }}
    >
      <svg
        width={outerW}
        height={outerH}
        viewBox={`0 0 ${outerW} ${outerH}`}
        className="block"
        role="img"
        aria-label={`Code 128 Barcode ${effectiveLabel || encodedText}`}
      >
        <g
          transform={
            isVertical
              ? `translate(${outerW}, 0) rotate(90)`
              : undefined
          }
        >
          <rect x={0} y={0} width={svgInnerW} height={svgInnerH} fill="#FFFFFF" />
          {bars.map((bar, idx) => (
            <rect
              key={idx}
              x={(bar.x / totalModules) * svgInnerW}
              y={shapeStyle === 'framed' ? 2 : 0}
              width={Math.max(0.8, (bar.w / totalModules) * svgInnerW)}
              height={shapeStyle === 'framed' ? Math.max(8, barH - 4) : barH}
              fill={color}
            />
          ))}
          {effectiveLabel && (
            <text
              x={svgInnerW / 2}
              y={barH + 11}
              textAnchor="middle"
              fontFamily="Arial, Helvetica, sans-serif"
              fontWeight={700}
              fontSize={size === 'standard' ? 9 : 10}
              fill={color}
            >
              {effectiveLabel}
            </text>
          )}
        </g>
      </svg>
    </div>
  );
};
