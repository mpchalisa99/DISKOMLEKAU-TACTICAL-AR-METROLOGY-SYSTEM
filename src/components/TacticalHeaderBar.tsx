import React from 'react';
import { Code2 } from 'lucide-react';
import {
  ARTrackingState,
  MeasurementUnit,
  formatSignedDegrees,
} from '../plugins/arRulerPlugin';
import { DiskomlekEmblem } from './DiskomlekEmblem';

interface TacticalHeaderBarProps {
  trackingState: ARTrackingState;
  trackingMessage: string;
  pitchDeg: number | null;
  rollDeg: number | null;
  unit: MeasurementUnit;
  onUnitChange: (unit: MeasurementUnit) => void;
  onOpenSpecs: () => void;
}

const UNITS: MeasurementUnit[] = ['MM', 'CM', 'M'];

export const TacticalHeaderBar: React.FC<TacticalHeaderBarProps> = ({
  trackingState,
  trackingMessage,
  pitchDeg,
  rollDeg,
  unit,
  onUnitChange,
  onOpenSpecs,
}) => {
  const trackingTone =
    trackingState === 'TRACKING'
      ? {
          text: 'text-[#00FF66]',
          border: 'border-[#00FF66]/35',
          bg: 'bg-[#00FF66]/[0.07]',
          marker: '●',
        }
      : trackingState === 'INSUFFICIENT_LIGHT' || trackingState === 'SEARCHING'
        ? {
            text: 'text-[#FFB000]',
            border: 'border-[#FFB000]/35',
            bg: 'bg-[#FFB000]/[0.07]',
            marker: '▲',
          }
        : {
            text: 'text-[#00F0FF]',
            border: 'border-[#00F0FF]/25',
            bg: 'bg-[#00F0FF]/[0.06]',
            marker: '◇',
          };

  const compactStateLabel =
    trackingState === 'INSUFFICIENT_LIGHT'
      ? 'LOW LIGHT'
      : trackingState === 'UNAVAILABLE'
        ? 'STANDBY'
        : trackingState;

  return (
    <header className="relative z-30 w-full shrink-0 bg-[#070B12]/85 backdrop-blur-xl border-b border-white/10 pt-[env(safe-area-inset-top)]">
      {/* Subtle top-edge cyan calibration hairline */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#00F0FF]/50 to-transparent"
      />

      <div className="max-w-[1440px] mx-auto px-2.5 py-1.5 sm:px-5 sm:py-2 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1.5 lg:gap-4">
        {/* Row 1 (Mobile/Tablet) / Left Zone (Desktop): Brand + Mobile APK trigger */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <DiskomlekEmblem className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
            <h1 className="font-display text-[11px] sm:text-sm md:text-[15px] font-semibold tracking-[0.09em] sm:tracking-[0.12em] text-slate-100 truncate">
              <span className="text-[#00F0FF]">DISKOMLEKAU</span>
              <span className="text-slate-500 mx-1.5 font-light">//</span>
              <span className="text-slate-200">TACTICAL AR-METROLOGY SYSTEM</span>
            </h1>
          </div>

          {/* Mobile/Tablet compact APK trigger */}
          <button
            type="button"
            onClick={onOpenSpecs}
            className="lg:hidden h-8 px-2.5 border border-[#FFB000]/30 bg-[#FFB000]/[0.06] text-[#FFB000] hover:bg-[#FFB000]/14 font-mono text-[10px] font-medium tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>APK</span>
          </button>
        </div>

        {/* Row 2 (Mobile/Tablet) / Right Zone (Desktop): Tracking + IMU + Unit + Desktop APK */}
        <div className="flex items-center justify-between lg:justify-end gap-2 sm:gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            {/* ARCore Tracking State */}
            <div
              className={`h-8 sm:h-9 px-2 sm:px-3 border flex items-center gap-1.5 font-mono text-[10px] sm:text-[11px] font-medium tracking-[0.06em] whitespace-nowrap shrink-0 ${trackingTone.text} ${trackingTone.border} ${trackingTone.bg}`}
              title={trackingMessage}
            >
              <span aria-hidden="true" className="text-[8px] sm:text-[9px] leading-none">
                {trackingTone.marker}
              </span>
              <span className="sm:hidden">AR · {compactStateLabel}</span>
              <span className="hidden sm:inline">ARCORE · {trackingState.replace('_', ' ')}</span>
            </div>

            {/* IMU Pitch / Roll Readout */}
            <div className="h-8 sm:h-9 flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 border border-white/10 bg-[#0C121E]/75 font-mono text-[10px] sm:text-[11px] tabular-nums whitespace-nowrap shrink-0">
              <span className="text-slate-400">P/R</span>
              <span className="text-slate-100 font-medium">
                {formatSignedDegrees(pitchDeg)}
                <span className="text-slate-500 mx-0.5">/</span>
                {formatSignedDegrees(rollDeg)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Active Unit Selector (MM / CM / M) */}
            <div
              className="flex items-center h-8 sm:h-9 border border-white/12 bg-[#0C121E]/85 divide-x divide-white/10"
              role="group"
              aria-label="Measurement Unit"
            >
              {UNITS.map((u) => {
                const active = unit === u;
                return (
                  <button
                    key={u}
                    type="button"
                    onClick={() => onUnitChange(u)}
                    className={`relative h-full px-2.5 sm:px-3 font-mono text-[10px] sm:text-[11px] font-medium tracking-widest transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#00F0FF] ${
                      active
                        ? 'bg-[#00F0FF]/14 text-[#00F0FF]'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                    }`}
                  >
                    {u}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-[#00F0FF]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Desktop APK Inspector */}
            <button
              type="button"
              onClick={onOpenSpecs}
              className="hidden lg:flex h-9 px-3 border border-[#FFB000]/30 bg-[#FFB000]/[0.06] text-[#FFB000] hover:bg-[#FFB000]/14 hover:border-[#FFB000]/60 font-mono text-[11px] font-medium tracking-wider items-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#FFB000]"
            >
              <Code2 className="w-3.5 h-3.5 opacity-90" aria-hidden="true" />
              <span>APK / NATIVE</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
