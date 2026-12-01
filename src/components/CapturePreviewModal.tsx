import React from 'react';
import { Download, X } from 'lucide-react';
import { TacticalCaptureResult, formatGpsCoords, formatSignedDegrees } from '../plugins/arRulerPlugin';

interface CapturePreviewModalProps {
  capture: TacticalCaptureResult | null;
  onClose: () => void;
}

export const CapturePreviewModal: React.FC<CapturePreviewModalProps> = ({ capture, onClose }) => {
  if (!capture) return null;

  const handleDownload = () => {
    if (!capture.previewBase64) return;
    const link = document.createElement('a');
    link.href = capture.previewBase64;
    link.download = `DISKOMLEK_AR_${capture.timestampIso.replace(/[:.]/g, '-')}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#070B12]/80 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Tactical Capture Preview"
    >
      <div className="relative w-full max-w-2xl bg-[#0C121E]/95 border border-white/15 shadow-2xl flex flex-col max-h-[90vh]">
        <span aria-hidden="true" className="absolute -top-[1px] -left-[1px] w-3 h-3 border-t border-l border-[#00FF66]" />
        <span aria-hidden="true" className="absolute -top-[1px] -right-[1px] w-3 h-3 border-t border-r border-[#00FF66]" />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <h2 className="font-display text-sm font-semibold tracking-[0.12em] text-[#00FF66]">
            TACTICAL CAPTURE RECORDED
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-100 cursor-pointer transition-colors"
            aria-label="Close capture preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto tactical-scroll flex flex-col gap-4">
          {capture.previewBase64 ? (
            <img
              src={capture.previewBase64}
              alt="DISKOMLEKAU Tactical AR Capture"
              className="w-full max-h-[55vh] object-contain border border-white/10 bg-[#070B12]"
            />
          ) : (
            <div className="p-6 border border-white/10 bg-[#070B12] font-mono text-xs text-slate-300">
              Saved directly to Android MediaStore: {capture.filePath}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-mono tabular-nums text-slate-300 border-t border-white/10 pt-3.5">
            <div>TIMESTAMP · {capture.timestampIso}</div>
            <div>{formatGpsCoords(capture.gps)}</div>
            <div>
              IMU P/R · {formatSignedDegrees(capture.pitchDeg)} /{' '}
              {formatSignedDegrees(capture.rollDeg)}
            </div>
            <div className="truncate text-slate-400">STORAGE · {capture.filePath}</div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 border border-white/15 text-slate-300 hover:text-slate-100 hover:border-white/30 font-mono text-xs font-medium cursor-pointer transition-colors"
          >
            CLOSE
          </button>
          {capture.previewBase64 && (
            <button
              type="button"
              onClick={handleDownload}
              className="min-h-[40px] px-4 border border-[#00F0FF]/55 bg-[#00F0FF]/12 text-[#00F0FF] hover:bg-[#00F0FF]/22 font-mono text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>SAVE IMAGE</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
