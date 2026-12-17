import React from 'react';
import { PosterMotif } from '../types/media';

interface EditorialPosterProps {
  title: string;
  subtitle?: string;
  scriptureRef: string;
  motif: PosterMotif;
  accentHex?: string;
  compact?: boolean;
}

export const EditorialPoster: React.FC<EditorialPosterProps> = ({
  title,
  scriptureRef,
  motif,
  accentHex = '#E5A93B',
  compact = false,
}) => {
  return (
    <div className="relative w-full h-full overflow-hidden bg-[#121216] select-none flex flex-col justify-between p-5">
      {/* Subtle architectural radial lighting */}
      <div
        className="absolute inset-0 pointer-events-none opacity-45"
        style={{
          background: `radial-gradient(circle at 78% 22%, ${accentHex}30 0%, rgba(18,18,22,0) 62%)`,
        }}
      />

      {/* Bespoke geometric motif artwork */}
      <svg
        viewBox="0 0 400 300"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-35"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        {motif === 'sanctuary-arch' && (
          <g stroke={accentHex} strokeWidth="1.2" fill="none">
            <polygon points="140,0 260,0 340,300 60,300" opacity="0.22" fill={accentHex} fillOpacity="0.06" />
            <line x1="140" y1="0" x2="60" y2="300" opacity="0.55" />
            <line x1="260" y1="0" x2="340" y2="300" opacity="0.55" />
            <circle cx="200" cy="145" r="56" opacity="0.35" />
            <circle cx="200" cy="145" r="92" opacity="0.18" />
          </g>
        )}

        {motif === 'acoustic-waves' && (
          <g stroke={accentHex} strokeWidth="1.2" fill="none">
            {[45, 75, 105, 135, 165].map((r, idx) => (
              <circle
                key={r}
                cx="260"
                cy="145"
                r={r}
                opacity={0.55 - idx * 0.08}
              />
            ))}
            <line x1="40" y1="145" x2="360" y2="145" opacity="0.2" />
          </g>
        )}

        {motif === 'olive-dawn' && (
          <g stroke={accentHex} strokeWidth="1.2" fill="none">
            <path d="M0 225 Q110 185 215 215 T400 205" opacity="0.55" />
            <path d="M0 250 Q140 215 255 240 T400 232" opacity="0.35" />
            <circle cx="290" cy="88" r="34" opacity="0.5" />
            <circle cx="290" cy="88" r="56" opacity="0.22" />
          </g>
        )}

        {motif === 'desert-scrolls' && (
          <g stroke={accentHex} strokeWidth="1.2" fill="none">
            <rect x="85" y="48" width="230" height="204" rx="4" opacity="0.35" />
            <line x1="120" y1="92" x2="280" y2="92" opacity="0.55" />
            <line x1="120" y1="124" x2="255" y2="124" opacity="0.4" />
            <line x1="120" y1="156" x2="270" y2="156" opacity="0.35" />
            <line x1="120" y1="188" x2="220" y2="188" opacity="0.25" />
          </g>
        )}

        {motif === 'golden-harp' && (
          <g stroke={accentHex} strokeWidth="1.3" fill="none">
            <path d="M130 250 C130 120 190 65 280 75 C265 135 255 190 255 250 Z" opacity="0.5" />
            {[155, 175, 195, 215, 235].map((x) => (
              <line key={x} x1={x} y1="86" x2={x} y2="250" opacity="0.3" />
            ))}
          </g>
        )}

        {motif === 'vigil-embers' && (
          <g fill={accentHex}>
            <circle cx="275" cy="95" r="2.5" opacity="0.7" />
            <circle cx="240" cy="135" r="1.8" opacity="0.5" />
            <circle cx="310" cy="150" r="2" opacity="0.45" />
            <circle cx="215" cy="80" r="1.5" opacity="0.4" />
            <circle cx="290" cy="195" r="2.2" opacity="0.55" />
            <circle cx="275" cy="95" r="46" fill="none" stroke={accentHex} strokeWidth="1" opacity="0.25" />
          </g>
        )}
      </svg>

      {/* Top reference text (unboxed) */}
      <div className="relative z-10 text-[11px] font-medium tracking-wide text-[#D2CEC5]">
        {scriptureRef}
      </div>

      {/* Bottom editorial title */}
      <div className="relative z-10 max-w-[90%]">
        <p
          className={`font-editorial font-semibold leading-tight text-[#F5F3EF] ${
            compact ? 'text-base' : 'text-xl sm:text-2xl'
          }`}
        >
          {title}
        </p>
      </div>
    </div>
  );
};
