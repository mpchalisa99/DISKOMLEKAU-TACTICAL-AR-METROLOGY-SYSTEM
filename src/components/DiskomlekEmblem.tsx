import React from 'react';

export const DiskomlekEmblem: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="radarGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#00F0FF" stopOpacity="0.18" />
          <stop offset="70%" stopColor="#00F0FF" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#00F0FF" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="32" cy="32" r="29" fill="url(#radarGlow)" />
      <circle cx="32" cy="32" r="27" stroke="#00F0FF" strokeWidth="0.9" strokeOpacity="0.4" />
      <circle
        cx="32"
        cy="32"
        r="20.5"
        stroke="#00F0FF"
        strokeWidth="0.8"
        strokeDasharray="2 3"
        strokeOpacity="0.45"
      />
      <circle cx="32" cy="32" r="12.5" stroke="#00F0FF" strokeWidth="0.8" strokeOpacity="0.28" />

      {/* Cardinal calibration notches */}
      <line x1="32" y1="3" x2="32" y2="9" stroke="#00F0FF" strokeWidth="1.2" strokeOpacity="0.8" />
      <line x1="32" y1="55" x2="32" y2="61" stroke="#00F0FF" strokeWidth="1.2" strokeOpacity="0.8" />
      <line x1="3" y1="32" x2="9" y2="32" stroke="#00F0FF" strokeWidth="1.2" strokeOpacity="0.8" />
      <line x1="55" y1="32" x2="61" y2="32" stroke="#00F0FF" strokeWidth="1.2" strokeOpacity="0.8" />

      {/* Aerospace swept wings silhouette */}
      <path
        d="M32 17.5L35.5 26.5L49.5 23L41 32.5L46.5 37.5L34.8 36.5L32 45L29.2 36.5L17.5 37.5L23 32.5L14.5 23L28.5 26.5L32 17.5Z"
        fill="#FFB000"
        fillOpacity="0.14"
        stroke="#FFB000"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />

      {/* Active sweep vector */}
      <line x1="32" y1="32" x2="47.5" y2="16.5" stroke="#00FF66" strokeWidth="1.15" strokeOpacity="0.9" />
      <circle cx="32" cy="32" r="1.8" fill="#00F0FF" />
    </svg>
  );
};
