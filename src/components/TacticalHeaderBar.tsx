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

  return (
    <header className="relative z-30 w-full bg-[#070B12]/80 backdrop-blur-xl border-b border-white/10 px-3.5 py-2 sm:px-6 sm:py-2.5">
      {/* Subtle top-edge cyan calibration hairline */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#00F0FF]/50 to-transparent"
      />

      <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
        {/* Zone 1: Insignia & System Title */}
        <div className="flex items-center gap-3 min-w-0">
          <DiskomlekEmblem className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
          <div className="min-w-0 flex flex-col">
            <h1 className="font-display text-xs sm:text-sm md:text-[15px] font-semibold tracking-[0.12em] text-slate-100 truncate whitespace-nowrap">
              <span className="text-[#00F0FF]">DISKOMLEKAU</span>
              <span className="text-slate-500 mx-2 font-light">//</span>
              <span className="text-slate-200">TACTICAL AR-METROLOGY SYSTEM</span>
            </h1>
          </div>
        </div>

        {/* Zone 2: Precision Telemetry & Controls */}
        <div className="flex items-center flex-wrap gap-2 sm:gap-3 shrink-0">
          {/* ARCore Tracking State */}
          <div
            className={`h-9 px-3 border flex items-center gap-2 font-mono text-[11px] font-medium tracking-[0.08em] whitespace-nowrap shrink-0 ${trackingTone.text} ${trackingTone.border} ${trackingTone.bg}`}
            title={trackingMessage}
          >
            <span aria-hidden="true" className="text-[9px] leading-none">
              {trackingTone.marker}
            </span>
            <span>ARCORE · {trackingState.replace('_', ' ')}</span>
          </div>

          {/* IMU Pitch / Roll Readout */}
          <div className="hidden md:flex h-9 items-center gap-2.5 px-3 border border-white/10 bg-[#0C121E]/75 font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0">
            <span className="text-slate-400 tracking-wider">IMU P/R</span>
            <span className="h-3.5 w-[1px] bg-white/10" aria-hidden="true" />
            <span className="text-slate-100 font-medium">
              {formatSignedDegrees(pitchDeg)}
              <span className="text-slate-500 mx-1">/</span>
              {formatSignedDegrees(rollDeg)}
            </span>
          </div>

          {/* Active Unit Selector (MM / CM / M) */}
          <div
            className="flex items-center h-9 border border-white/12 bg-[#0C121E]/85 divide-x divide-white/10"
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
                  className={`relative h-full px-3 font-mono text-[11px] font-medium tracking-widest transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#00F0FF] ${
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

          {/* APK & Native Kotlin Inspector */}
          <button
            type="button"
            onClick={onOpenSpecs}
            className="h-9 px-3 border border-[#FFB000]/30 bg-[#FFB000]/[0.06] text-[#FFB000] hover:bg-[#FFB000]/14 hover:border-[#FFB000]/60 font-mono text-[11px] font-medium tracking-wider flex items-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#FFB000]"
          >
            <Code2 className="w-3.5 h-3.5 opacity-90" aria-hidden="true" />
            <span className="hidden sm:inline">APK / NATIVE</span>
            <span className="sm:hidden">APK</span>
          </button>
        </div>
      </div>

      {/* Compact mobile IMU bar */}
      <div className="mt-1.5 flex md:hidden items-center justify-between text-[11px] font-mono tabular-nums text-slate-400 border-t border-white/[0.06] pt-1.5">
        <span>
          IMU P/R{' '}
          <strong className="text-slate-100 font-medium ml-1">
            {formatSignedDegrees(pitchDeg)} / {formatSignedDegrees(rollDeg)}
          </strong>
        </span>
        <span className="text-[#00F0FF]/90 truncate max-w-[52%]">{trackingMessage}</span>
      </div>
    </header>
  );
};
