import React from 'react';
import { Camera, Crosshair, Lock, RotateCcw, Scan, Unlock, Video, VideoOff } from 'lucide-react';
import {
  DetectionMode,
  GpsFix,
  MeasurementUnit,
  formatGpsCoords,
} from '../plugins/arRulerPlugin';

interface TacticalBottomDockProps {
  mode: DetectionMode;
  unit: MeasurementUnit;
  frozen: boolean;
  gps: GpsFix | null;
  objectCount: number;
  hasManualPoints: boolean;
  capturing: boolean;
  isNative: boolean;
  webCameraActive: boolean;
  onModeChange: (mode: DetectionMode) => void;
  onToggleFreeze: () => void;
  onClearManualPoints: () => void;
  onTacticalCapture: () => void;
  onToggleWebCamera: () => void;
}

export const TacticalBottomDock: React.FC<TacticalBottomDockProps> = ({
  mode,
  unit,
  frozen,
  gps,
  objectCount,
  hasManualPoints,
  capturing,
  isNative,
  webCameraActive,
  onModeChange,
  onToggleFreeze,
  onClearManualPoints,
  onTacticalCapture,
  onToggleWebCamera,
}) => {
  return (
    <footer className="relative z-30 w-full shrink-0 px-2.5 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-3.5 bg-gradient-to-t from-[#070B12] via-[#070B12]/90 to-transparent">
      <div className="max-w-6xl mx-auto relative bg-[#070B12]/85 backdrop-blur-xl border border-white/12 shadow-[0_-12px_36px_rgba(0,0,0,0.55)]">
        {/* Corner micro-reticle accents */}
        <span aria-hidden="true" className="absolute -top-[1px] -left-[1px] w-2 h-2 border-t border-l border-[#00F0FF]/70" />
        <span aria-hidden="true" className="absolute -top-[1px] -right-[1px] w-2 h-2 border-t border-r border-[#00F0FF]/70" />
        <span aria-hidden="true" className="absolute -bottom-[1px] -left-[1px] w-2 h-2 border-b border-l border-[#00F0FF]/70" />
        <span aria-hidden="true" className="absolute -bottom-[1px] -right-[1px] w-2 h-2 border-b border-r border-[#00F0FF]/70" />

        <div className="px-2.5 py-2 sm:px-4 sm:py-2.5 flex flex-col gap-2">
          {/* Controls Layout: Stacked clean 2-row grid on phone, unified row on tablet/desktop */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
            {/* Mode Switcher */}
            <div
              className="grid grid-cols-2 md:inline-flex items-center border border-white/12 bg-[#0C121E]/85 divide-x divide-white/10 w-full md:w-auto"
              role="group"
              aria-label="Detection Mode"
            >
              <button
                type="button"
                onClick={() => onModeChange('AUTO_MULTI_OBJECT')}
                className={`relative min-h-[42px] px-2 sm:px-3.5 font-mono text-[10px] sm:text-xs font-medium tracking-wider flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#00F0FF] ${
                  mode === 'AUTO_MULTI_OBJECT'
                    ? 'bg-[#00F0FF]/12 text-[#00F0FF]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                }`}
              >
                <Scan className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  <span className="sm:hidden">AUTO MULTI</span>
                  <span className="hidden sm:inline">[AUTO MULTI-OBJECT]</span>
                </span>
                {mode === 'AUTO_MULTI_OBJECT' && (
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-[#00F0FF]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onModeChange('MANUAL_POINT_TO_POINT')}
                className={`relative min-h-[42px] px-2 sm:px-3.5 font-mono text-[10px] sm:text-xs font-medium tracking-wider flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#00F0FF] ${
                  mode === 'MANUAL_POINT_TO_POINT'
                    ? 'bg-[#00F0FF]/12 text-[#00F0FF]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  <span className="sm:hidden">MANUAL 2-PT</span>
                  <span className="hidden sm:inline">[MANUAL POINT-TO-POINT]</span>
                </span>
                {mode === 'MANUAL_POINT_TO_POINT' && (
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-[#00F0FF]" />
                )}
              </button>
            </div>

            {/* Tactical Action Buttons */}
            <div className="flex items-center gap-1.5 sm:gap-2 w-full md:w-auto">
              {mode === 'MANUAL_POINT_TO_POINT' && hasManualPoints && (
                <button
                  type="button"
                  onClick={onClearManualPoints}
                  className="min-h-[42px] px-2.5 sm:px-3 border border-white/15 bg-[#0C121E]/85 text-slate-300 hover:border-[#00F0FF]/50 hover:text-[#00F0FF] font-mono text-[10px] sm:text-xs font-medium tracking-wider flex items-center justify-center gap-1 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
                  title="Clear manual pins"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">CLEAR</span>
                </button>
              )}

              {!isNative && (
                <button
                  type="button"
                  onClick={onToggleWebCamera}
                  className={`flex-1 md:flex-initial min-h-[42px] px-2 sm:px-3.5 border font-mono text-[10px] sm:text-xs font-medium tracking-wider flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                    webCameraActive
                      ? 'border-[#00FF66]/45 bg-[#00FF66]/10 text-[#00FF66]'
                      : 'border-white/15 bg-[#0C121E]/85 text-slate-300 hover:border-[#00F0FF]/50 hover:text-[#00F0FF]'
                  }`}
                >
                  {webCameraActive ? (
                    <Video className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <VideoOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{webCameraActive ? 'CAM ON' : 'CAMERA'}</span>
                </button>
              )}

              {/* [FREEZE & INSPECT] */}
              <button
                type="button"
                onClick={onToggleFreeze}
                className={`flex-1 md:flex-initial min-h-[42px] px-2 sm:px-3.5 border font-mono text-[10px] sm:text-xs font-medium tracking-wider flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#FFB000] ${
                  frozen
                    ? 'border-[#FFB000]/70 bg-[#FFB000]/15 text-[#FFB000]'
                    : 'border-white/15 bg-[#0C121E]/85 text-slate-200 hover:border-[#FFB000]/50 hover:text-[#FFB000]'
                }`}
              >
                {frozen ? (
                  <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Unlock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">
                  <span className="sm:hidden">FREEZE</span>
                  <span className="hidden sm:inline">[FREEZE &amp; INSPECT]</span>
                </span>
              </button>

              {/* [TACTICAL CAPTURE] */}
              <button
                type="button"
                onClick={onTacticalCapture}
                disabled={capturing}
                className="flex-1 md:flex-initial min-h-[42px] px-2.5 sm:px-4 border border-[#00FF66]/55 bg-[#00FF66]/12 hover:bg-[#00FF66]/22 disabled:opacity-50 text-[#00FF66] font-mono text-[10px] sm:text-xs font-semibold tracking-wider flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#00FF66]"
              >
                <Camera className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {capturing ? (
                    'SAVING...'
                  ) : (
                    <>
                      <span className="sm:hidden">CAPTURE</span>
                      <span className="hidden sm:inline">[TACTICAL CAPTURE]</span>
                    </>
                  )}
                </span>
              </button>
            </div>
          </div>

          {/* Unboxed Precision Telemetry Footer */}
          <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-mono tabular-nums text-slate-400 border-t border-white/[0.07] pt-1.5">
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <span>
                TGT <strong className="text-[#00F0FF] font-semibold">{objectCount}</strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>
                UNIT <strong className="text-slate-200 font-medium">{unit}</strong>
              </span>
              <span className="hidden xs:inline text-slate-600" aria-hidden="true">·</span>
              <span className="hidden xs:inline">
                <strong className={frozen ? 'text-[#FFB000]' : 'text-[#00FF66]'}>
                  {frozen ? 'LOCKED' : 'LIVE'}
                </strong>
              </span>
            </div>
            <div className="text-slate-300 truncate text-right">
              {formatGpsCoords(gps)}
              {gps ? ` (±${gps.accuracyM.toFixed(0)}m)` : ''}
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
