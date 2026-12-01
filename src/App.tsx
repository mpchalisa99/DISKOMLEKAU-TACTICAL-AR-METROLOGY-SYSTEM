import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginListenerHandle } from '@capacitor/core';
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

  const [trackingState, setTrackingState] = useState<ARTrackingState>(
    isNative ? 'SEARCHING' : 'UNAVAILABLE',
  );
  const [trackingMessage, setTrackingMessage] = useState<string>(
    isNative ? 'INITIALIZING ARCORE' : 'ARCORE NATIVE BRIDGE STANDBY',
  );
  const [pitchDeg, setPitchDeg] = useState<number | null>(null);
  const [rollDeg, setRollDeg] = useState<number | null>(null);
  const [surfaceNormal, setSurfaceNormal] = useState<Vector3D | null>(null);
  const [surfaceAligned, setSurfaceAligned] = useState<boolean>(false);
  const [centerDepthCm, setCenterDepthCm] = useState<number | null>(null);
  const [gps, setGps] = useState<GpsFix | null>(null);
  const [objects, setObjects] = useState<DetectedObjectMeasurement[]>([]);
  const [manualSpan, setManualSpan] = useState<ManualSpanMeasurement>(EMPTY_MANUAL_SPAN);

  const [hudNotice, setHudNotice] = useState<string | null>(null);
  const [capturing, setCapturing] = useState<boolean>(false);
  const [captureResult, setCaptureResult] = useState<TacticalCaptureResult | null>(null);
  const [specsOpen, setSpecsOpen] = useState<boolean>(false);

  // Web preview real hardware sensors (zero mock data)
  const [webCameraActive, setWebCameraActive] = useState<boolean>(false);
  const [hasImuSensor, setHasImuSensor] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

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
            setPitchDeg(ev.pitchDeg);
            setRollDeg(ev.rollDeg);
            setHasImuSensor(true);
            setSurfaceNormal(ev.surfaceNormal);
            setSurfaceAligned(ev.surfaceAligned);
            setCenterDepthCm(ev.centerDepthCm);
            setGps(ev.gps);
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

  // Browser-mode real hardware telemetry (DeviceOrientation IMU + Geolocation GPS)
  useEffect(() => {
    if (isNative) return;

    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta !== null || e.gamma !== null) {
        setHasImuSensor(true);
        setPitchDeg(e.beta !== null ? Number(e.beta.toFixed(1)) : null);
        setRollDeg(e.gamma !== null ? Number(e.gamma.toFixed(1)) : null);
      }
    };

    window.addEventListener('deviceorientation', onOrientation);

    let geoWatchId: number | null = null;
    if ('geolocation' in navigator) {
      geoWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          setGps({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            altitudeM: pos.coords.altitude,
            accuracyM: pos.coords.accuracy,
          });
        },
        () => {
          // Leave GPS null when permission is unavailable; never fabricate coordinates
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
      );
    }

    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
      if (geoWatchId !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(geoWatchId);
      }
    };
  }, [isNative]);

  // Cleanup WebRTC camera stream on unmount
  useEffect(() => {
    return () => {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleToggleWebCamera = useCallback(async () => {
    if (webCameraActive) {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setWebCameraActive(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setHudNotice('Browser MediaDevices camera API is unavailable on this context.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setWebCameraActive(true);
      setHudNotice(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Camera permission denied';
      setHudNotice(`OPTIC FEED DENIED: ${msg}`);
    }
  }, [webCameraActive]);

  const handleUnitChange = useCallback(
    (nextUnit: MeasurementUnit) => {
      setUnit(nextUnit);
      if (isNative) {
        ARRulerPlugin.setMeasurementUnit({ unit: nextUnit }).catch(() => {});
      }
    },
    [isNative],
  );

  const handleModeChange = useCallback(
    (nextMode: DetectionMode) => {
      setMode(nextMode);
      setHudNotice(null);
      if (isNative) {
        ARRulerPlugin.setDetectionMode({ mode: nextMode }).catch(() => {});
      }
    },
    [isNative],
  );

  const handleToggleFreeze = useCallback(async () => {
    const nextFrozen = !frozen;
    if (isNative) {
      try {
        const res = await ARRulerPlugin.setFrozen({ frozen: nextFrozen });
        setFrozen(res.frozen);
      } catch (err) {
        setHudNotice(err instanceof Error ? err.message : 'Freeze state failed');
      }
    } else {
      if (videoRef.current && webCameraActive) {
        if (nextFrozen) videoRef.current.pause();
        else videoRef.current.play().catch(() => {});
      }
      setFrozen(nextFrozen);
    }
  }, [frozen, isNative, webCameraActive]);

  const handleManualTap = useCallback(
    async (normX: number, normY: number) => {
      if (!isNative) {
        setHudNotice(
          'MANUAL 3D RAYCAST REQUIRES ANDROID ARCORE APK. NO FAKE DISTANCES GENERATED.',
        );
        return;
      }

      try {
        const res = await ARRulerPlugin.addManualPoint({ normX, normY });
        setManualSpan(res.manualSpan);
      } catch (err) {
        setHudNotice(err instanceof Error ? err.message : 'Manual 3D hit-test failed');
      }
    },
    [isNative],
  );

  const handleClearManualPoints = useCallback(async () => {
    setManualSpan(EMPTY_MANUAL_SPAN);
    if (isNative) {
      await ARRulerPlugin.clearManualPoints().catch(() => {});
    }
  }, [isNative]);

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

      // Web preview: composite real video/grid + HUD canvas + DISKOMLEKAU telemetry stamp
      const w = Math.max(720, stageSize.width || 1280);
      const h = Math.max(480, stageSize.height || 720);
      const outCanvas = document.createElement('canvas');
      outCanvas.width = w;
      outCanvas.height = h;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#090D16';
      ctx.fillRect(0, 0, w, h);

      if (webCameraActive && videoRef.current && videoRef.current.readyState >= 2) {
        const vw = videoRef.current.videoWidth || w;
        const vh = videoRef.current.videoHeight || h;
        const scale = Math.max(w / vw, h / vh);
        const dw = vw * scale;
        const dh = vh * scale;
        ctx.drawImage(videoRef.current, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } else {
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.08)';
        ctx.lineWidth = 1;
        for (let gx = 0; gx < w; gx += 32) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, h);
          ctx.stroke();
        }
        for (let gy = 0; gy < h; gy += 32) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy);
          ctx.stroke();
        }
      }

      if (hudCanvasRef.current) {
        ctx.drawImage(hudCanvasRef.current, 0, 0, w, h);
      }

      // Stamp DISKOMLEKAU watermark & telemetry footer
      const stampH = 74;
      const timestampIso = new Date().toISOString();
      ctx.fillStyle = 'rgba(9, 13, 22, 0.92)';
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
        `${timestampIso}  |  ${formatGpsCoords(gps)}  |  PITCH ${formatSignedDegrees(
          pitchDeg,
        )} / ROLL ${formatSignedDegrees(rollDeg)}  |  UNIT ${unit}`,
        18,
        h - 20,
      );

      const previewBase64 = outCanvas.toDataURL('image/png');
      setCaptureResult({
        saved: true,
        filePath: `Browser Export (${timestampIso})`,
        contentUri: previewBase64,
        timestampIso,
        gps,
        pitchDeg: pitchDeg ?? 0,
        rollDeg: rollDeg ?? 0,
        previewBase64,
      });
    } finally {
      setCapturing(false);
    }
  }, [isNative, unit, stageSize, webCameraActive, gps, pitchDeg, rollDeg]);

  return (
    <div
      className={`h-[100dvh] w-full flex flex-col overflow-hidden ${
        isNative ? 'bg-transparent' : 'bg-[#070B12]'
      } text-slate-100 select-none`}
    >
      {/* Top Tactical Header */}
      <TacticalHeaderBar
        trackingState={trackingState}
        trackingMessage={trackingMessage}
        pitchDeg={pitchDeg}
        rollDeg={rollDeg}
        unit={unit}
        onUnitChange={handleUnitChange}
        onOpenSpecs={() => setSpecsOpen(true)}
      />

      {/* Central ARCore / Optic Viewport + Transparent HUD Overlay */}
      <main
        ref={stageRef}
        className={`relative flex-1 min-h-0 w-full overflow-hidden ${
          isNative ? 'bg-transparent' : 'tactical-grid-bg'
        }`}
      >
        {/* Real WebRTC camera feed when running in browser & permitted */}
        {!isNative && (
          <video
            ref={videoRef}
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
          pitchDeg={pitchDeg}
          rollDeg={rollDeg}
          surfaceNormal={surfaceNormal}
          surfaceAligned={surfaceAligned}
          centerDepthCm={centerDepthCm}
          objects={objects}
          manualSpan={manualSpan}
          onManualTap={handleManualTap}
          onCaliperDrag={handleCaliperDrag}
          canvasRefOut={hudCanvasRef}
        />

        {/* Quiet Smoked-Glass Telemetry Strip (Unboxed, No Fake Data) */}
        <div className="absolute top-2.5 left-2.5 right-2.5 sm:top-3.5 sm:left-4 sm:right-4 z-20 pointer-events-none flex items-start justify-between gap-2 font-mono text-[10px] sm:text-[11px] tabular-nums">
          <div className="bg-[#070B12]/72 backdrop-blur-md border border-white/10 px-2 py-1 sm:px-3 sm:py-1.5 text-slate-400 flex flex-col gap-0.5 max-w-[68%] sm:max-w-none">
            <div className="truncate">
              MODE{' '}
              <span className="text-[#00F0FF] font-medium ml-1">
                {mode === 'AUTO_MULTI_OBJECT' ? 'AUTO MULTI' : 'MANUAL 2-PT'}
              </span>
            </div>
            <div className="truncate hidden xs:block sm:block">
              PIPELINE{' '}
              <span className={`ml-1 font-medium ${isNative ? 'text-[#00FF66]' : 'text-[#FFB000]'}`}>
                {isNative ? 'ARCORE + ML KIT' : 'WEB PREVIEW · APK FOR 3D'}
              </span>
            </div>
          </div>

          {frozen && (
            <div className="bg-[#070B12]/82 backdrop-blur-md border border-[#FFB000]/50 px-2 py-1 sm:px-3 sm:py-1.5 text-[#FFB000] font-medium tracking-wider whitespace-nowrap">
              <span className="sm:hidden">FROZEN</span>
              <span className="hidden sm:inline">FRAME FROZEN · DRAG EDGE CALIPERS</span>
            </div>
          )}
        </div>

        {/* Transient Notice Banner (errors or web-mode ARCore guidance) */}
        {hudNotice && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 max-w-lg w-[94%] bg-[#070B12]/92 backdrop-blur-lg border border-[#FFB000]/45 px-3 py-2 sm:px-4 sm:py-2.5 flex items-center justify-between gap-2.5 font-mono text-[11px] sm:text-xs text-[#FFB000]">
            <span className="leading-snug">{hudNotice}</span>
            <button
              type="button"
              onClick={() => setHudNotice(null)}
              className="px-2 py-1 border border-white/15 text-slate-200 hover:border-[#FFB000]/60 hover:text-[#FFB000] text-[10px] sm:text-[11px] cursor-pointer shrink-0 transition-colors"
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
        gps={gps}
        objectCount={objects.length}
        hasManualPoints={Boolean(manualSpan.pointA || manualSpan.pointB)}
        capturing={capturing}
        isNative={isNative}
        webCameraActive={webCameraActive}
        onModeChange={handleModeChange}
        onToggleFreeze={handleToggleFreeze}
        onClearManualPoints={handleClearManualPoints}
        onTacticalCapture={handleTacticalCapture}
        onToggleWebCamera={handleToggleWebCamera}
      />

      {/* Tactical Capture Preview Modal */}
      <CapturePreviewModal capture={captureResult} onClose={() => setCaptureResult(null)} />

      {/* Android Native & GitHub Actions Build Architecture Drawer */}
      <NativeArchitectureDrawer
        open={specsOpen}
        onClose={() => setSpecsOpen(false)}
        isNative={isNative}
        webCameraActive={webCameraActive}
        hasImuSensor={hasImuSensor}
        hasGpsFix={gps !== null}
      />
    </div>
  );
}
