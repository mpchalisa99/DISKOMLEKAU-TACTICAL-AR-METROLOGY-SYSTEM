import React from 'react';
import { Capacitor } from '@capacitor/core';
import { CheckCircle2, Cpu, FileCode2, ShieldAlert, X } from 'lucide-react';

interface NativeArchitectureDrawerProps {
  open: boolean;
  onClose: () => void;
  isNative: boolean;
  webCameraActive: boolean;
  hasImuSensor: boolean;
  hasGpsFix: boolean;
}

const DELIVERABLE_FILES = [
  {
    path: 'src/plugins/arRulerPlugin.ts',
    role: 'Capacitor TypeScript Bridge & 3D-to-2D Telemetry Stream Contract',
  },
  {
    path: 'android-native/app/src/main/java/mil/tni/au/diskomlek/arruler/ARRulerPlugin.kt',
    role: 'ARCore Session + Depth API + ML Kit STREAM_MODE + HitTest + PixelCopy',
  },
  {
    path: 'android-native/app/src/main/java/mil/tni/au/diskomlek/arruler/ARCoreOverlayView.kt',
    role: '60 FPS Native Android Canvas Engraved Ruler & Bracket Renderer',
  },
  {
    path: 'android-native/app/src/main/java/mil/tni/au/diskomlek/arruler/CameraBackgroundRenderer.kt',
    role: 'OpenGL ES 2.0 OES Texture Renderer for ARCore Camera Feed',
  },
  {
    path: 'android-native/app/src/main/java/mil/tni/au/diskomlek/arruler/MainActivity.kt',
    role: 'Capacitor BridgeActivity registering ARRulerPlugin with Transparent WebView',
  },
  {
    path: 'android-native/app/build.gradle',
    role: 'JDK 21 / Kotlin 2.0 / ARCore 1.45.0 / ML Kit Object Detection 17.0.2',
  },
  {
    path: 'android-native/app/src/main/AndroidManifest.xml',
    role: 'CAMERA, FINE_LOCATION, WRITE_EXTERNAL_STORAGE & required ARCore metadata',
  },
  {
    path: '.github/workflows/build-android-apk.yml',
    role: 'GitHub Actions CI Workflow (Node 20 + Temurin JDK 21 + Gradle APK)',
  },
];

export const NativeArchitectureDrawer: React.FC<NativeArchitectureDrawerProps> = ({
  open,
  onClose,
  isNative,
  webCameraActive,
  hasImuSensor,
  hasGpsFix,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#070B12]/75 backdrop-blur-md flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Android Native Bridge & APK Build Architecture"
    >
      <div className="w-full max-w-xl h-full bg-[#0C121E]/95 border-l border-white/12 flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-sm sm:text-base font-semibold tracking-[0.12em] text-[#00F0FF]">
              CAPACITOR NATIVE BRIDGE &amp; APK BUILD
            </h2>
            <p className="font-mono text-[11px] text-slate-400 mt-0.5">
              Package: mil.tni.au.diskomlek.arruler · JDK 21 / Gradle
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-100 cursor-pointer transition-colors"
            aria-label="Close native architecture drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto tactical-scroll p-6 flex flex-col gap-6">
          {/* Live Hardware Bridge Status */}
          <section className="border border-white/10 bg-[#070B12]/80 p-4">
            <h3 className="font-display text-xs font-semibold tracking-[0.1em] text-[#FFB000] uppercase mb-3 flex items-center gap-2">
              <Cpu className="w-4 h-4" aria-hidden="true" />
              Active Runtime Diagnostics (Zero-Mock Policy)
            </h3>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-xs tabular-nums">
              <div className="flex justify-between border-b border-white/[0.06] pb-1.5">
                <dt className="text-slate-400">Platform</dt>
                <dd className="text-slate-100 uppercase">{Capacitor.getPlatform()}</dd>
              </div>
              <div className="flex justify-between border-b border-white/[0.06] pb-1.5">
                <dt className="text-slate-400">ARRulerPlugin</dt>
                <dd className={isNative ? 'text-[#00FF66]' : 'text-[#FFB000]'}>
                  {isNative ? 'NATIVE ACTIVE' : 'WEB PREVIEW'}
                </dd>
              </div>
              <div className="flex justify-between border-b border-white/[0.06] pb-1.5">
                <dt className="text-slate-400">Optic Camera</dt>
                <dd className={isNative || webCameraActive ? 'text-[#00FF66]' : 'text-slate-300'}>
                  {isNative ? 'ARCORE YUV' : webCameraActive ? 'WEBRTC LIVE' : 'STANDBY'}
                </dd>
              </div>
              <div className="flex justify-between border-b border-white/[0.06] pb-1.5">
                <dt className="text-slate-400">IMU / GPS</dt>
                <dd className="text-slate-100">
                  {hasImuSensor ? 'IMU OK' : 'NO IMU'} / {hasGpsFix ? 'GPS FIX' : 'NO FIX'}
                </dd>
              </div>
            </dl>
            {!isNative && (
              <p className="mt-3 text-xs text-slate-300 leading-relaxed flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-[#FFB000] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Running in Web Preview. Real 3D bounding boxes, ARCore Depth API, and ML Kit
                  object tracking activate automatically inside the compiled Android APK without
                  synthetic mock overlays.
                </span>
              </p>
            )}
          </section>

          {/* Repository Native Files */}
          <section>
            <h3 className="font-display text-xs font-semibold tracking-[0.1em] text-[#00F0FF] uppercase mb-3 flex items-center gap-2">
              <FileCode2 className="w-4 h-4" aria-hidden="true" />
              Included Native &amp; CI/CD Deliverables
            </h3>
            <ul className="divide-y divide-white/[0.06] border border-white/10 bg-[#070B12]/80">
              {DELIVERABLE_FILES.map((item) => (
                <li key={item.path} className="p-3.5 flex items-start gap-3">
                  <CheckCircle2
                    className="w-4 h-4 text-[#00FF66] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="font-mono text-xs text-slate-100 break-all">{item.path}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{item.role}</div>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* GitHub Actions / Capacitor Injection Sequence */}
          <section className="border border-white/10 bg-[#070B12]/80 p-4">
            <h3 className="font-display text-xs font-semibold tracking-[0.1em] text-slate-200 uppercase mb-2.5">
              Capacitor Android Build Sequence (JDK 21)
            </h3>
            <pre className="font-mono text-[11px] leading-relaxed text-[#00F0FF]/90 overflow-x-auto">
{`npm ci && npm run build
npx cap add android
rm -f android/app/src/main/java/mil/tni/au/diskomlek/arruler/MainActivity.java
cp android-native/app/src/main/java/mil/tni/au/diskomlek/arruler/*.kt \\
   android/app/src/main/java/mil/tni/au/diskomlek/arruler/
cp android-native/app/build.gradle android/app/build.gradle
cp android-native/app/src/main/AndroidManifest.xml android/app/src/main/AndroidManifest.xml
npx cap sync android
cd android && ./gradlew assembleDebug`}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
};
