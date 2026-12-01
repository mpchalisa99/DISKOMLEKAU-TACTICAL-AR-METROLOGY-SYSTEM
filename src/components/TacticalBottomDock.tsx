import React from 'react';
import {
  Camera,
  Crosshair,
  Flashlight,
  Lock,
  RefreshCw,
  RotateCcw,
  Scan,
  Unlock,
  Video,
  VideoOff,
} from 'lucide-react';
import {
  DetectionMode,
  GpsFix,
  MeasurementUnit,
  formatGpsCoords,
} from '../plugins/arRulerPlugin';
import type { HardwareStatus } from '../hooks/useHardwareSensors';

interface TacticalBottomDockProps {
  mode: DetectionMode;
  unit: MeasurementUnit;
  frozen: boolean;
  gps: GpsFix | null;
  gpsStatus?: HardwareStatus;
  objectCount: number;
  hasManualPoints: boolean;
  capturing: boolean;
  isNative: boolean;
  webCameraActive: boolean;
  canSwitchCamera: boolean;
  torchSupported: boolean;
  torchEnabled: boolean;
  onModeChange: (mode: DetectionMode) => void;
  onToggleFreeze: () => void;
  onClearManualPoints: () => void;
  onTacticalCapture: () => void;
  onToggleWebCamera: () => void;
  onCycleCamera: () => void;
  onToggleTorch: () => void;
}

export const TacticalBottomDock: React.FC<TacticalBottomDockProps> = ({
  mode,
  unit,
  frozen,
  gps,
  gpsStatus,
  objectCount,
  hasManualPoints,
  capturing,
  isNative,
  webCameraActive,
  canSwitchCamera,
  torchSupported,
  torchEnabled,
  onModeChange,
  onToggleFreeze,
  onClearManualPoints,
  onTacticalCapture,
  onToggleWebCamera,
  onCycleCamera,
  onToggleTorch,
}) => {
  const gpsLabel = gps
    ? `${formatGpsCoords(gps)} (±${gps.accuracyM.toFixed(0)}m)`
    : gpsStatus === 'DENIED'
      ? 'GPS: PERMISSION DENIED'
      : gpsStatus === 'UNAVAILABLE'
        ? 'GPS: UNAVAILABLE'
        : 'GPS: ACQUIRING';

  return (
    <footer className="relative z-30 w-full px-3 pb-3 pt-1 sm:px-6 sm:pb-4 bg-gradient-to-t from-[#070B12] via-[#070B12]/90 to-transparent">
      <div className="max-w-6xl mx-auto relative bg-[#070B12]/82 backdrop-blur-xl border border-white/12 shadow-[0_-12px_40px_rgba(0,0,0,0.55)]">
        {/* Corner micro-reticle accents */}
        <span aria-hidden="true" className="absolute -top-[1px] -left-[1px] w-2.5 h-2.5 border-t border-l border-[#00F0FF]/70" />
        <span aria-hidden="true" className="absolute -top-[1px] -right-[1px] w-2.5 h-2.5 border-t border-r border-[#00F0FF]/70" />
        <span aria-hidden="true" className="absolute -bottom-[1px] -left-[1px] w-2.5 h-2.5 border-b border-l border-[#00F0FF]/70" />
        <span aria-hidden="true" className="absolute -bottom-[1px] -right-[1px] w-2.5 h-2.5 border-b border-r border-[#00F0FF]/70" />

        <div className="px-3 py-2.5 sm:px-4 sm:py-3 flex flex-col gap-2.5">
          {/* Primary Command Row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Mode Switcher */}
            <div
              className="flex items-center border border-white/12 bg-[#0C121E]/85 divide-x divide-white/10"
              role="group"
              aria-label="Detection Mode"
            >
              <button
                type="button"
                onClick={() => onModeChange('AUTO_MULTI_OBJECT')}
                className={`relative min-h-[44px] px-3.5 sm:px-4 font-mono text-[11px] sm:text-xs font-medium tracking-wider flex items-center gap-2 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#00F0FF] ${
                  mode === 'AUTO_MULTI_OBJECT'
                    ? 'bg-[#00F0FF]/12 text-[#00F0FF]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                }`}
              >
                <Scan className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>[AUTO MULTI-OBJECT]</span>
                {mode === 'AUTO_MULTI_OBJECT' && (
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-[#00F0FF]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onModeChange('MANUAL_POINT_TO_POINT')}
                className={`relative min-h-[44px] px-3.5 sm:px-4 font-mono text-[11px] sm:text-xs font-medium tracking-wider flex items-center gap-2 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#00F0FF] ${
                  mode === 'MANUAL_POINT_TO_POINT'
                    ? 'bg-[#00F0FF]/12 text-[#00F0FF]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>[MANUAL POINT-TO-POINT]</span>
                {mode === 'MANUAL_POINT_TO_POINT' && (
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-[#00F0FF]" />
                )}
              </button>
            </div>

            {/* Tactical Action Controls */}
            <div className="flex items-center flex-wrap gap-2">
              {mode === 'MANUAL_POINT_TO_POINT' && hasManualPoints && (
                <button
                  type="button"
                  onClick={onClearManualPoints}
                  className="min-h-[44px] px-3 border border-white/15 bg-[#0C121E]/85 text-slate-300 hover:border-[#00F0FF]/50 hover:text-[#00F0FF] font-mono text-[11px] sm:text-xs font-medium tracking-wider flex items-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>CLEAR PINS</span>
                </button>
              )}

              {!isNative && (
                <button
                  type="button"
                  onClick={onToggleWebCamera}
                  className={`min-h-[44px] px-3.5 border font-mono text-[11px] sm:text-xs font-medium tracking-wider flex items-center gap-2 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                    webCameraActive
                      ? 'border-[#00FF66]/45 bg-[#00FF66]/10 text-[#00FF66]'
                      : 'border-white/15 bg-[#0C121E]/85 text-slate-300 hover:border-[#00F0FF]/50 hover:text-[#00F0FF]'
                  }`}
                >
                  {webCameraActive ? (
                    <Video className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <VideoOff className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{webCameraActive ? 'OPTIC LIVE' : 'OPEN OPTIC'}</span>
                </button>
              )}

              {!isNative && canSwitchCamera && (
                <button
                  type="button"
                  onClick={onCycleCamera}
                  className="min-h-[44px] px-3 border border-white/15 bg-[#0C121E]/85 text-slate-300 hover:border-[#00F0FF]/50 hover:text-[#00F0FF] font-mono text-[11px] sm:text-xs font-medium tracking-wider flex items-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
                  title="Switch physical camera lens"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>LENS</span>
                </button>
              )}

              {(isNative || torchSupported) && (
                <button
                  type="button"
                  onClick={onToggleTorch}
                  className={`min-h-[44px] px-3 border font-mono text-[11px] sm:text-xs font-medium tracking-wider flex items-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                    torchEnabled
                      ? 'border-[#FFB000]/70 bg-[#FFB000]/18 text-[#FFB000]'
                      : 'border-white/15 bg-[#0C121E]/85 text-slate-300 hover:border-[#FFB000]/50 hover:text-[#FFB000]'
                  }`}
                  title="Toggle hardware LED flashlight"
                >
                  <Flashlight className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>TORCH</span>
                </button>
              )}

              {/* [FREEZE & INSPECT] */}
              <button
                type="button"
                onClick={onToggleFreeze}
                className={`min-h-[44px] px-3.5 border font-mono text-[11px] sm:text-xs font-medium tracking-wider flex items-center gap-2 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#FFB000] ${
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
                <span>[FREEZE &amp; INSPECT]</span>
              </button>

              {/* [TACTICAL CAPTURE] */}
              <button
                type="button"
                onClick={onTacticalCapture}
                disabled={capturing}
                className="min-h-[44px] px-4 border border-[#00FF66]/55 bg-[#00FF66]/12 hover:bg-[#00FF66]/22 disabled:opacity-50 text-[#00FF66] font-mono text-[11px] sm:text-xs font-semibold tracking-wider flex items-center gap-2 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#00FF66]"
              >
                <Camera className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{capturing ? 'CAPTURING...' : '[TACTICAL CAPTURE]'}</span>
              </button>
            </div>
          </div>

          {/* Unboxed Precision Telemetry Footer */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-400 border-t border-white/[0.07] pt-2">
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1">
              <span>
                TARGETS <strong className="text-[#00F0FF] font-semibold ml-1">{objectCount}</strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>
                UNIT <strong className="text-slate-200 font-medium ml-1">{unit}</strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>
                STATE{' '}
                <strong
                  className={`font-medium ml-1 ${frozen ? 'text-[#FFB000]' : 'text-[#00FF66]'}`}
                >
                  {frozen ? 'CALIPER LOCKED' : 'LIVE STREAM'}
                </strong>
              </span>
            </div>
            <div className="text-slate-300">{gpsLabel}</div>
          </div>
        </div>
      </div>
    </footer>
  );
};
