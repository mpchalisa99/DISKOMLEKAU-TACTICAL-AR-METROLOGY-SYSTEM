import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginListenerHandle } from '@capacitor/core';
import { Camera, Compass, ExternalLink, MapPin, ShieldAlert } from 'lucide-react';
import {
  ARRulerPlugin,
  ARTrackingState,
  DetectionMode,
  DetectedObjectMeasurement,
  GpsFix,
  ManualSpanMeasurement,
  MeasurementUnit,
  TacticalCaptureResult,
  TelemetryFrameEvent,
  Vector3D,
  formatGpsCoords,
  formatSignedDegrees,
  isNativeARRulerAvailable,
} from './plugins/arRulerPlugin';
import { useHardwareSensors } from './hooks/useHardwareSensors';
import { TacticalHeaderBar } from './components/TacticalHeaderBar';
import { TacticalHudCanvas } from './components/TacticalHudCanvas';
import { TacticalBottomDock } from './components/TacticalBottomDock';
import { CapturePreviewModal } from './components/CapturePreviewModal';
import { NativeArchitectureDrawer } from './components/NativeArchitectureDrawer';

const EMPTY_MANUAL_SPAN: ManualSpanMeasurement = {
  pointA: null,
  pointB: null,
  distanceCm: null,
  ticks: [],
};

export default function App() {
  const isNative = isNativeARRulerAvailable();

  const [unit, setUnit] = useState<MeasurementUnit>('CM');
  const [mode, setMode] = useState<DetectionMode>('AUTO_MULTI_OBJECT');
  const [frozen, setFrozen] = useState<boolean>(false);

  // Native ARCore telemetry state
  const [trackingState, setTrackingState] = useState<ARTrackingState>(
    isNative ? 'SEARCHING' : 'UNAVAILABLE',
  );
  const [trackingMessage, setTrackingMessage] = useState<string>(
    isNative ? 'INITIALIZING ARCORE' : 'INITIALIZING HARDWARE OPTICS',
  );
  const [nativePitchDeg, setNativePitchDeg] = useState<number | null>(null);
  const [nativeRollDeg, setNativeRollDeg] = useState<number | null>(null);
  const [surfaceNormal, setSurfaceNormal] = useState<Vector3D | null>(null);
  const [surfaceAligned, setSurfaceAligned] = useState<boolean>(false);
  const [centerDepthCm, setCenterDepthCm] = useState<number | null>(null);
  const [nativeGps, setNativeGps] = useState<GpsFix | null>(null);
  const [objects, setObjects] = useState<DetectedObjectMeasurement[]>([]);
  const [manualSpan, setManualSpan] = useState<ManualSpanMeasurement>(EMPTY_MANUAL_SPAN);
  const [nativeTorchEnabled, setNativeTorchEnabled] = useState<boolean>(false);

  const [hudNotice, setHudNotice] = useState<string | null>(null);
  const [capturing, setCapturing] = useState<boolean>(false);
  const [captureResult, setCaptureResult] = useState<TacticalCaptureResult | null>(null);
  const [specsOpen, setSpecsOpen] = useState<boolean>(false);

  // Real browser hardware sensors (WebRTC Camera, IMU Orientation/Motion, GPS, Torch)
  const webHw = useHardwareSensors(!isNative);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  // Track exact HUD stage pixel dimensions
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      setStageSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Keep Web tracking message aligned with real Web hardware state
  useEffect(() => {
    if (isNative) return;
    if (webHw.cameraStatus === 'ACTIVE') {
      setTrackingState('SEARCHING');
      setTrackingMessage('OPTIC FEED ACTIVE · ARCORE APK FOR 3D DEPTH');
    } else if (webHw.cameraStatus === 'REQUESTING') {
      setTrackingState('SEARCHING');
      setTrackingMessage('REQUESTING CAMERA & SENSOR ACCESS');
    } else if (webHw.cameraStatus === 'DENIED') {
      setTrackingState('UNAVAILABLE');
      setTrackingMessage('CAMERA PERMISSION REQUIRED');
    } else {
      setTrackingState('UNAVAILABLE');
      setTrackingMessage('OPTIC FEED STANDBY');
    }
  }, [isNative, webHw.cameraStatus]);

  // Native Capacitor ARCore + ML Kit session lifecycle
  useEffect(() => {
    if (!isNative) return;

    document.documentElement.classList.add('ar-native-transparent');
    let telemetryHandle: PluginListenerHandle | undefined;
    let errorHandle: PluginListenerHandle | undefined;

    const initNative = async () => {
      try {
        telemetryHandle = await ARRulerPlugin.addListener(
          'telemetryFrame',
          (ev: TelemetryFrameEvent) => {
            setTrackingState(ev.trackingState);
            setTrackingMessage(ev.trackingMessage);
            setNativePitchDeg(ev.pitchDeg);
            setNativeRollDeg(ev.rollDeg);
            setSurfaceNormal(ev.surfaceNormal);
            setSurfaceAligned(ev.surfaceAligned);
            setCenterDepthCm(ev.centerDepthCm);
            setNativeGps(ev.gps);
            setObjects(ev.objects ?? []);
            setManualSpan(ev.manualSpan ?? EMPTY_MANUAL_SPAN);
            setFrozen(ev.frozen);
          },
        );

        errorHandle = await ARRulerPlugin.addListener('arError', (err) => {
          setHudNotice(`${err.code}: ${err.message}`);
        });

        await ARRulerPlugin.startARSession({
          unit,
          mode,
          enableDepthApi: true,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to start ARCore session';
        setTrackingState('UNAVAILABLE');
        setTrackingMessage(msg);
        setHudNotice(msg);
      }
    };

    initNative();

    return () => {
      document.documentElement.classList.remove('ar-native-transparent');
      telemetryHandle?.remove();
      errorHandle?.remove();
      ARRulerPlugin.stopARSession().catch(() => {});
    };
  }, [isNative]);

  const activePitchDeg = isNative ? nativePitchDeg : webHw.pitchDeg;
  const activeRollDeg = isNative ? nativeRollDeg : webHw.rollDeg;
  const activeGps = isNative ? nativeGps : webHw.gps;
  const webCameraActive = webHw.cameraStatus === 'ACTIVE';

  const triggerHaptic = useCallback(() => {
    if (isNative) {
      ARRulerPlugin.triggerHaptic({ durationMs: 20 }).catch(() => {});
    } else if ('vibrate' in navigator) {
      navigator.vibrate(18);
    }
  }, [isNative]);

  const handleToggleWebCamera = useCallback(async () => {
    triggerHaptic();
    if (webCameraActive) {
      webHw.stopCamera();
    } else {
      await webHw.activateAllHardware();
    }
  }, [triggerHaptic, webCameraActive, webHw]);

  const handleToggleTorch = useCallback(async () => {
    triggerHaptic();
    if (isNative) {
      try {
        const res = await ARRulerPlugin.setTorch({ enabled: !nativeTorchEnabled });
        setNativeTorchEnabled(res.enabled);
      } catch (err) {
        setHudNotice(err instanceof Error ? err.message : 'Hardware torch unsupported');
      }
    } else {
      const ok = await webHw.toggleTorch();
      if (!ok) {
        setHudNotice('Torch constraint is not supported by this camera hardware.');
      }
    }
  }, [triggerHaptic, isNative, nativeTorchEnabled, webHw]);

  const handleUnitChange = useCallback(
    (nextUnit: MeasurementUnit) => {
      triggerHaptic();
      setUnit(nextUnit);
      if (isNative) {
        ARRulerPlugin.setMeasurementUnit({ unit: nextUnit }).catch(() => {});
      }
    },
    [isNative, triggerHaptic],
  );

  const handleModeChange = useCallback(
    (nextMode: DetectionMode) => {
      triggerHaptic();
      setMode(nextMode);
      setHudNotice(null);
      if (isNative) {
        ARRulerPlugin.setDetectionMode({ mode: nextMode }).catch(() => {});
      }
    },
    [isNative, triggerHaptic],
  );

  const handleToggleFreeze = useCallback(async () => {
    triggerHaptic();
    const nextFrozen = !frozen;
    if (isNative) {
      try {
        const res = await ARRulerPlugin.setFrozen({ frozen: nextFrozen });
        setFrozen(res.frozen);
      } catch (err) {
        setHudNotice(err instanceof Error ? err.message : 'Freeze state failed');
      }
    } else {
      const video = webHw.videoRef.current;
      if (video && webCameraActive) {
        if (nextFrozen) video.pause();
        else video.play().catch(() => {});
      }
      setFrozen(nextFrozen);
    }
  }, [frozen, isNative, webCameraActive, webHw.videoRef, triggerHaptic]);

  const handleManualTap = useCallback(
    async (normX: number, normY: number) => {
      if (!isNative) {
        setHudNotice(
          'MANUAL 3D RAYCAST REQUIRES ANDROID ARCORE APK. NO FAKE DISTANCES GENERATED.',
        );
        return;
      }

      try {
        triggerHaptic();
        const res = await ARRulerPlugin.addManualPoint({ normX, normY });
        setManualSpan(res.manualSpan);
      } catch (err) {
        setHudNotice(err instanceof Error ? err.message : 'Manual 3D hit-test failed');
      }
    },
    [isNative, triggerHaptic],
  );

  const handleClearManualPoints = useCallback(async () => {
    triggerHaptic();
    setManualSpan(EMPTY_MANUAL_SPAN);
    if (isNative) {
      await ARRulerPlugin.clearManualPoints().catch(() => {});
    }
  }, [isNative, triggerHaptic]);

  const handleCaliperDrag = useCallback(
    (
      trackingId: number,
      edge: 'left' | 'right' | 'top' | 'bottom',
      normX: number,
      normY: number,
    ) => {
      if (!isNative) return;
      ARRulerPlugin.updateCaliperEdge({ trackingId, edge, normX, normY }).catch(() => {});
    },
    [isNative],
  );

  const handleTacticalCapture = useCallback(async () => {
    triggerHaptic();
    setCapturing(true);
    try {
      if (isNative) {
        const result = await ARRulerPlugin.captureTacticalSnapshot({
          unit,
          includeWatermark: true,
        });
        setCaptureResult(result);
        return;
      }

      const w = Math.max(720, stageSize.width || 1280);
      const h = Math.max(480, stageSize.height || 720);
      const outCanvas = document.createElement('canvas');
      outCanvas.width = w;
      outCanvas.height = h;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#070B12';
      ctx.fillRect(0, 0, w, h);

      const video = webHw.videoRef.current;
      if (webCameraActive && video && video.readyState >= 2) {
        const vw = video.videoWidth || w;
        const vh = video.videoHeight || h;
        const scale = Math.max(w / vw, h / vh);
        const dw = vw * scale;
        const dh = vh * scale;
        ctx.drawImage(video, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } else {
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.08)';
        ctx.lineWidth = 1;
        for (let gx = 0; gx < w; gx += 40) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, h);
          ctx.stroke();
        }
        for (let gy = 0; gy < h; gy += 40) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy);
          ctx.stroke();
        }
      }

      if (hudCanvasRef.current) {
        ctx.drawImage(hudCanvasRef.current, 0, 0, w, h);
      }

      const stampH = 74;
      const timestampIso = new Date().toISOString();
      ctx.fillStyle = 'rgba(7, 11, 18, 0.92)';
      ctx.fillRect(0, h - stampH, w, stampH);
      ctx.strokeStyle = '#00F0FF';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, h - stampH);
      ctx.lineTo(w, h - stampH);
      ctx.stroke();

      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.fillStyle = '#00F0FF';
      ctx.fillText('DISKOMLEKAU // TACTICAL AR-METROLOGY CAPTURE', 18, h - 46);

      ctx.font = '500 12px "JetBrains Mono", monospace';
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(
        `${timestampIso}  |  ${formatGpsCoords(activeGps)}  |  PITCH ${formatSignedDegrees(
          activePitchDeg,
        )} / ROLL ${formatSignedDegrees(activeRollDeg)}  |  UNIT ${unit}`,
        18,
        h - 20,
      );

      const previewBase64 = outCanvas.toDataURL('image/png');
      setCaptureResult({
        saved: true,
        filePath: `Browser Export (${timestampIso})`,
        contentUri: previewBase64,
        timestampIso,
        gps: activeGps,
        pitchDeg: activePitchDeg ?? 0,
        rollDeg: activeRollDeg ?? 0,
        previewBase64,
      });
    } finally {
      setCapturing(false);
    }
  }, [
    triggerHaptic,
    isNative,
    unit,
    stageSize,
    webHw.videoRef,
    webCameraActive,
    activeGps,
    activePitchDeg,
    activeRollDeg,
  ]);

  const showWebActivationCard = !isNative && !webCameraActive;

  return (
    <div
      className={`h-dvh w-full flex flex-col overflow-hidden ${
        isNative ? 'bg-transparent' : 'bg-[#070B12]'
      } text-slate-100 select-none`}
    >
      {/* Top Tactical Header */}
      <TacticalHeaderBar
        trackingState={trackingState}
        trackingMessage={trackingMessage}
        pitchDeg={activePitchDeg}
        rollDeg={activeRollDeg}
        unit={unit}
        onUnitChange={handleUnitChange}
        onOpenSpecs={() => setSpecsOpen(true)}
      />

      {/* Central ARCore / Optic Viewport + Transparent HUD Overlay */}
      <main
        ref={stageRef}
        className={`relative flex-1 w-full overflow-hidden ${
          isNative ? 'bg-transparent' : 'tactical-grid-bg'
        }`}
      >
        {/* Real WebRTC camera feed when running in browser & permitted */}
        {!isNative && (
          <video
            ref={webHw.videoRef}
            autoPlay
            playsInline
            muted
            className={`absolute inset-0 w-full h-full object-cover z-0 transition-opacity duration-200 ${
              webCameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          />
        )}

        {/* Transparent 60fps HUD Reticle, Crosshair & 3D Ruler Canvas */}
        <TacticalHudCanvas
          width={stageSize.width}
          height={stageSize.height}
          mode={mode}
          unit={unit}
          frozen={frozen}
          pitchDeg={activePitchDeg}
          rollDeg={activeRollDeg}
          surfaceNormal={surfaceNormal}
          surfaceAligned={surfaceAligned}
          centerDepthCm={centerDepthCm}
          objects={objects}
          manualSpan={manualSpan}
          onManualTap={handleManualTap}
          onCaliperDrag={handleCaliperDrag}
          canvasRefOut={hudCanvasRef}
        />

        {/* Quiet Smoked-Glass Telemetry Strip */}
        <div className="absolute top-3.5 left-4 right-4 z-20 pointer-events-none flex items-start justify-between gap-4 font-mono text-[11px] tabular-nums">
          <div className="bg-[#070B12]/72 backdrop-blur-md border border-white/10 px-3 py-1.5 text-slate-400 flex flex-col gap-0.5">
            <div>
              MODE{' '}
              <span className="text-[#00F0FF] font-medium ml-1">
                {mode === 'AUTO_MULTI_OBJECT' ? 'AUTO MULTI-OBJECT' : 'MANUAL 2-POINT'}
              </span>
            </div>
            <div>
              PIPELINE{' '}
              <span className={`ml-1 font-medium ${isNative ? 'text-[#00FF66]' : 'text-[#FFB000]'}`}>
                {isNative ? 'ARCORE + ML KIT STREAM' : 'WEB OPTIC · NATIVE APK FOR 3D'}
              </span>
            </div>
          </div>

          {frozen && (
            <div className="bg-[#070B12]/82 backdrop-blur-md border border-[#FFB000]/50 px-3 py-1.5 text-[#FFB000] font-medium tracking-wider">
              FRAME FROZEN · DRAG EDGE CALIPERS
            </div>
          )}
        </div>

        {/* Hardware Activation / Diagnostic Card when Web Camera is not yet streaming */}
        {showWebActivationCard && (
          <div className="absolute inset-0 z-25 flex items-center justify-center p-4 pointer-events-none">
            <div className="pointer-events-auto max-w-md w-full bg-[#070B12]/88 backdrop-blur-xl border border-white/15 p-5 shadow-2xl relative">
              <span aria-hidden="true" className="absolute -top-[1px] -left-[1px] w-3 h-3 border-t border-l border-[#00F0FF]" />
              <span aria-hidden="true" className="absolute -top-[1px] -right-[1px] w-3 h-3 border-t border-r border-[#00F0FF]" />
              <span aria-hidden="true" className="absolute -bottom-[1px] -left-[1px] w-3 h-3 border-b border-l border-[#00F0FF]" />
              <span aria-hidden="true" className="absolute -bottom-[1px] -right-[1px] w-3 h-3 border-b border-r border-[#00F0FF]" />

              <h2 className="font-display text-sm font-semibold tracking-[0.12em] text-[#00F0FF]">
                HARDWARE SENSOR INITIALIZATION
              </h2>
              <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                Browser memerlukan izin langsung untuk mengaktifkan kamera optik, sensor IMU
                (gyro/accelerometer), dan GPS secara real-time.
              </p>

              {/* Real Live Hardware Status List */}
              <div className="mt-3.5 grid grid-cols-3 gap-2 font-mono text-[10px] tabular-nums">
                <div className="border border-white/10 bg-[#0C121E]/80 p-2 flex flex-col gap-1">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Camera className="w-3 h-3" aria-hidden="true" /> CAMERA
                  </span>
                  <span className={webHw.cameraStatus === 'DENIED' || webHw.cameraStatus === 'ERROR' ? 'text-[#FFB000]' : 'text-slate-200'}>
                    {webHw.cameraStatus}
                  </span>
                </div>
                <div className="border border-white/10 bg-[#0C121E]/80 p-2 flex flex-col gap-1">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Compass className="w-3 h-3" aria-hidden="true" /> IMU
                  </span>
                  <span className={webHw.imuStatus === 'ACTIVE' ? 'text-[#00FF66]' : 'text-slate-200'}>
                    {webHw.imuStatus}
                  </span>
                </div>
                <div className="border border-white/10 bg-[#0C121E]/80 p-2 flex flex-col gap-1">
                  <span className="text-slate-400 flex items-center gap-1">
                    <MapPin className="w-3 h-3" aria-hidden="true" /> GPS
                  </span>
                  <span className={webHw.gpsStatus === 'ACTIVE' ? 'text-[#00FF66]' : 'text-slate-200'}>
                    {webHw.gpsStatus}
                  </span>
                </div>
              </div>

              {webHw.cameraError && (
                <div className="mt-3 border border-[#FFB000]/40 bg-[#FFB000]/10 px-3 py-2 text-[11px] font-mono text-[#FFB000] flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{webHw.cameraError}</span>
                </div>
              )}

              <div className="mt-4 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={webHw.activateAllHardware}
                  disabled={webHw.cameraStatus === 'REQUESTING'}
                  className="w-full min-h-[44px] px-4 border border-[#00F0FF]/60 bg-[#00F0FF]/14 hover:bg-[#00F0FF]/24 disabled:opacity-60 text-[#00F0FF] font-mono text-xs font-semibold tracking-wider cursor-pointer transition-colors"
                >
                  {webHw.cameraStatus === 'REQUESTING'
                    ? 'OPENING OPTIC STREAM...'
                    : 'ACTIVATE OPTIC CAMERA & SENSORS'}
                </button>

                {webHw.isInIframe && webHw.cameraStatus === 'DENIED' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[44px] px-4 border border-[#FFB000]/60 bg-[#FFB000]/12 hover:bg-[#FFB000]/22 text-[#FFB000] font-mono text-xs font-semibold tracking-wider flex items-center justify-center gap-2 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>OPEN STANDALONE TAB (UNLOCK CAMERA)</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Transient Notice Banner */}
        {hudNotice && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 max-w-lg w-[92%] bg-[#070B12]/92 backdrop-blur-lg border border-[#FFB000]/45 px-4 py-2.5 flex items-center justify-between gap-3 font-mono text-xs text-[#FFB000]">
            <span>{hudNotice}</span>
            <button
              type="button"
              onClick={() => setHudNotice(null)}
              className="px-2.5 py-1 border border-white/15 text-slate-200 hover:border-[#FFB000]/60 hover:text-[#FFB000] text-[11px] cursor-pointer shrink-0 transition-colors"
            >
              DISMISS
            </button>
          </div>
        )}
      </main>

      {/* Bottom Tactical Control Dock */}
      <TacticalBottomDock
        mode={mode}
        unit={unit}
        frozen={frozen}
        gps={activeGps}
        gpsStatus={isNative ? (activeGps ? 'ACTIVE' : 'REQUESTING') : webHw.gpsStatus}
        objectCount={objects.length}
        hasManualPoints={Boolean(manualSpan.pointA || manualSpan.pointB)}
        capturing={capturing}
        isNative={isNative}
        webCameraActive={webCameraActive}
        canSwitchCamera={webHw.cameras.length > 1}
        torchSupported={webHw.torchSupported}
        torchEnabled={isNative ? nativeTorchEnabled : webHw.torchEnabled}
        onModeChange={handleModeChange}
        onToggleFreeze={handleToggleFreeze}
        onClearManualPoints={handleClearManualPoints}
        onTacticalCapture={handleTacticalCapture}
        onToggleWebCamera={handleToggleWebCamera}
        onCycleCamera={webHw.cycleCamera}
        onToggleTorch={handleToggleTorch}
      />

      {/* Tactical Capture Preview Modal */}
      <CapturePreviewModal capture={captureResult} onClose={() => setCaptureResult(null)} />

      {/* Android Native & GitHub Actions Build Architecture Drawer */}
      <NativeArchitectureDrawer
        open={specsOpen}
        onClose={() => setSpecsOpen(false)}
        isNative={isNative}
        webCameraActive={webCameraActive}
        hasImuSensor={isNative ? nativePitchDeg !== null : webHw.imuStatus === 'ACTIVE'}
        hasGpsFix={activeGps !== null}
      />
    </div>
  );
}
