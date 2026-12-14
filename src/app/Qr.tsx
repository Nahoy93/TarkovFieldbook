/** A QR code of a text, drawn as one SVG path: dark on light whatever the style, so a phone reads it. */
import { useMemo } from 'react';
import { qrPath } from './qrcode.ts';

export function Qr({ text, label, size = 200 }: { text: string; label: string; size?: number }) {
  const qr = useMemo(() => qrPath(text), [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${qr.size} ${qr.size}`} width={size} height={size} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={qr.size} height={qr.size} fill="#fff" />
      <path d={qr.d} fill="#000" />
    </svg>
  );
}
