import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

export type MeasurementUnit = 'MM' | 'CM' | 'M';

export type DetectionMode = 'AUTO_MULTI_OBJECT' | 'MANUAL_POINT_TO_POINT';

export type ARTrackingState =
  | 'TRACKING'
  | 'SEARCHING'
  | 'INSUFFICIENT_LIGHT'
  | 'PAUSED'
  | 'UNAVAILABLE';

export interface Point2D {
  /** Normalized horizontal screen coordinate in [0.0, 1.0] */
  x: number;
  /** Normalized vertical screen coordinate in [0.0, 1.0] */
  y: number;
}

export interface Vector3D {
  /** World X coordinate in meters (ARCore right-handed space) */
  x: number;
  /** World Y coordinate in meters */
  y: number;
  /** World Z coordinate in meters */
  z: number;
}

export interface RulerTick2D {
  /** Projected 2D normalized point along the measured edge */
  pos: Point2D;
  /** Unit normal perpendicular to the edge in normalized screen space */
  normal: Point2D;
  /** Distance from edge start in centimeters */
  cmValue: number;
  /** True every 5 cm */
  isMajor: boolean;
}

export interface ObjectWorldDimensions {
  widthCm: number;
  heightCm: number;
  depthCm: number;
  distanceCm: number;
  surfaceAreaCm2: number;
}

export interface DetectedObjectMeasurement {
  trackingId: number;
  label: string;
  confidence: number;
  locked: boolean;
  /** World-space 3D center pose from ARCore hit-test / Depth API */
  worldCenter: Vector3D;
  worldDimensions: ObjectWorldDimensions;
  /** Projected 2D screen corners: [TopLeft, TopRight, BottomRight, BottomLeft] */
  screenCorners: [Point2D, Point2D, Point2D, Point2D];
  /** Pre-projected 1 cm / 5 cm ruler ticks along top/bottom width edge */
  widthTicks: RulerTick2D[];
  /** Pre-projected 1 cm / 5 cm ruler ticks along left/right height edge */
  heightTicks: RulerTick2D[];
  /** Source of depth resolution from ARCore */
  depthSource: 'DEPTH_API' | 'PLANE_HIT' | 'FEATURE_POINT';
}

export interface ManualPointAnchor {
  id: number;
  screen: Point2D;
  world: Vector3D;
  depthSource: 'DEPTH_API' | 'PLANE_HIT' | 'FEATURE_POINT';
}

export interface ManualSpanMeasurement {
  pointA: ManualPointAnchor | null;
  pointB: ManualPointAnchor | null;
  distanceCm: number | null;
  ticks: RulerTick2D[];
}

export interface GpsFix {
  latitude: number;
  longitude: number;
  altitudeM: number | null;
  accuracyM: number;
}

export interface TelemetryFrameEvent {
  timestampMs: number;
  trackingState: ARTrackingState;
  trackingMessage: string;
  /** IMU pitch angle in degrees */
  pitchDeg: number;
  /** IMU roll angle in degrees */
  rollDeg: number;
  /** IMU azimuth/yaw angle in degrees */
  yawDeg: number;
  /** Center reticle surface normal vector from ARCore plane/depth hit */
  surfaceNormal: Vector3D | null;
  /** True when center reticle hit-test finds a trackable surface aligned with reticle */
  surfaceAligned: boolean;
  /** Distance at center crosshair in cm, if ARCore hit-test succeeded */
  centerDepthCm: number | null;
  /** Real GPS coordinate from Android LocationManager / FusedLocationProvider */
  gps: GpsFix | null;
  /** Real-time detected objects from ML Kit + ARCore 3D projection */
  objects: DetectedObjectMeasurement[];
  /** Manual 2-point span state */
  manualSpan: ManualSpanMeasurement;
  /** Frame freeze lock state */
  frozen: boolean;
}

export interface StartSessionOptions {
  unit: MeasurementUnit;
  mode: DetectionMode;
  enableDepthApi: boolean;
}

export interface StartSessionResult {
  started: boolean;
  depthApiSupported: boolean;
  arCoreAvailability: string;
}

export interface TacticalCaptureOptions {
  unit: MeasurementUnit;
  includeWatermark: boolean;
  operatorTag?: string;
}

export interface TacticalCaptureResult {
  saved: boolean;
  filePath: string;
  contentUri: string;
  timestampIso: string;
  gps: GpsFix | null;
  pitchDeg: number;
  rollDeg: number;
  previewBase64?: string;
}

export interface CaliperEdgeUpdateOptions {
  trackingId: number;
  edge: 'left' | 'right' | 'top' | 'bottom';
  normX: number;
  normY: number;
}

export interface ARRulerPluginInterface {
  startARSession(options: StartSessionOptions): Promise<StartSessionResult>;
  stopARSession(): Promise<void>;
  setDetectionMode(options: { mode: DetectionMode }): Promise<void>;
  setMeasurementUnit(options: { unit: MeasurementUnit }): Promise<void>;
  setFrozen(options: { frozen: boolean }): Promise<{ frozen: boolean }>;
  addManualPoint(options: { normX: number; normY: number }): Promise<{
    accepted: boolean;
    reason?: string;
    manualSpan: ManualSpanMeasurement;
  }>;
  clearManualPoints(): Promise<void>;
  updateCaliperEdge(options: CaliperEdgeUpdateOptions): Promise<{
    updated: boolean;
    object?: DetectedObjectMeasurement;
  }>;
  captureTacticalSnapshot(options: TacticalCaptureOptions): Promise<TacticalCaptureResult>;
  setTorch(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  triggerHaptic(options?: { durationMs?: number }): Promise<void>;
  addListener(
    eventName: 'telemetryFrame',
    listenerFunc: (event: TelemetryFrameEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'arError',
    listenerFunc: (error: { code: string; message: string }) => void,
  ): Promise<PluginListenerHandle>;
  removeAllListeners(): Promise<void>;
}

export const ARRulerPlugin = registerPlugin<ARRulerPluginInterface>('ARRulerPlugin');

export function isNativeARRulerAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('ARRulerPlugin');
}

export function formatLengthFromCm(cm: number, unit: MeasurementUnit): string {
  if (!Number.isFinite(cm)) return '—';
  switch (unit) {
    case 'MM':
      return `${(cm * 10).toFixed(0)} mm`;
    case 'CM':
      return `${cm.toFixed(1)} cm`;
    case 'M':
      return `${(cm / 100).toFixed(2)} m`;
  }
}

export function formatAreaFromCm2(cm2: number, unit: MeasurementUnit): string {
  if (!Number.isFinite(cm2)) return '—';
  switch (unit) {
    case 'MM':
      return `${(cm2 * 100).toFixed(0)} mm²`;
    case 'CM':
      return `${cm2.toFixed(1)} cm²`;
    case 'M':
      return `${(cm2 / 10000).toFixed(4)} m²`;
  }
}

export function formatSignedDegrees(deg: number | null): string {
  if (deg === null || !Number.isFinite(deg)) return '--.-°';
  const sign = deg >= 0 ? '+' : '';
  return `${sign}${deg.toFixed(1)}°`;
}

export function formatGpsCoords(gps: GpsFix | null): string {
  if (!gps) return 'GPS: ACQUIRING';
  return `${gps.latitude.toFixed(6)}, ${gps.longitude.toFixed(6)}`;
}
