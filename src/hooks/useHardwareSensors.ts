import { useCallback, useEffect, useRef, useState } from 'react';
import { GpsFix } from '../plugins/arRulerPlugin';

export type HardwareStatus = 'IDLE' | 'REQUESTING' | 'ACTIVE' | 'DENIED' | 'UNAVAILABLE' | 'ERROR';

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
}

interface DeviceOrientationEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

interface MediaTrackCapabilitiesWithTorch extends MediaTrackCapabilities {
  torch?: boolean;
}

export function useHardwareSensors(enabled: boolean) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const orientationReceivedRef = useRef<boolean>(false);

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  const [cameraStatus, setCameraStatus] = useState<HardwareStatus>('IDLE');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<CameraDeviceInfo[]>([]);
  const [activeCameraId, setActiveCameraId] = useState<string | null>(null);

  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchEnabled, setTorchEnabled] = useState<boolean>(false);

  const [imuStatus, setImuStatus] = useState<HardwareStatus>('IDLE');
  const [pitchDeg, setPitchDeg] = useState<number | null>(null);
  const [rollDeg, setRollDeg] = useState<number | null>(null);

  const [gpsStatus, setGpsStatus] = useState<HardwareStatus>('IDLE');
  const [gps, setGps] = useState<GpsFix | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchSupported(false);
    setTorchEnabled(false);
    setCameraStatus('IDLE');
  }, []);

  const refreshCameraList = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `OPTIC CAM ${idx + 1}`,
        }));
      setCameras(videoInputs);
    } catch {
      // Ignore enumeration errors on restricted contexts
    }
  }, []);

  const attachStreamToVideo = useCallback(
    async (stream: MediaStream) => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        const settings = videoTrack.getSettings();
        if (settings.deviceId) {
          setActiveCameraId(settings.deviceId);
        }
        const caps = (videoTrack.getCapabilities?.() ?? {}) as MediaTrackCapabilitiesWithTorch;
        setTorchSupported(Boolean(caps.torch));
        setTorchEnabled(false);
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.muted = true;
        videoRef.current.playsInline = true;
        try {
          await videoRef.current.play();
        } catch {
          // Handled by autoPlay attribute
        }
      }

      setCameraStatus('ACTIVE');
      setCameraError(null);
      await refreshCameraList();
    },
    [refreshCameraList],
  );

  const startCamera = useCallback(
    async (preferredDeviceId?: string) => {
      if (!enabled) return;

      if (!window.isSecureContext && window.location.hostname !== 'localhost') {
        setCameraStatus('UNAVAILABLE');
        setCameraError('Kamera memerlukan koneksi HTTPS.');
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus('UNAVAILABLE');
        setCameraError('API kamera (getUserMedia) tidak tersedia pada browser ini.');
        return;
      }

      setCameraStatus('REQUESTING');
      setCameraError(null);

      const attempts: MediaStreamConstraints[] = preferredDeviceId
        ? [
            {
              video: {
                deviceId: { exact: preferredDeviceId },
                width: { ideal: 1920 },
                height: { ideal: 1080 },
              },
              audio: false,
            },
            { video: { deviceId: { exact: preferredDeviceId } }, audio: false },
            { video: true, audio: false },
          ]
        : [
            {
              video: {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1920 },
                height: { ideal: 1080 },
              },
              audio: false,
            },
            { video: { facingMode: 'environment' }, audio: false },
            { video: true, audio: false },
          ];

      let lastErr: unknown = null;
      for (const constraints of attempts) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia(constraints);
          await attachStreamToVideo(stream);
          return;
        } catch (err) {
          lastErr = err;
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            break;
          }
        }
      }

      if (lastErr instanceof DOMException) {
        if (lastErr.name === 'NotAllowedError' || lastErr.name === 'SecurityError') {
          setCameraStatus('DENIED');
          setCameraError(
            isInIframe
              ? 'Akses kamera diblokir oleh sandbox iframe preview atau izin browser. Buka app di Tab Baru untuk akses penuh kamera & sensor.'
              : 'Izin kamera ditolak oleh browser. Aktifkan izin kamera pada ikon gembok/pengaturan browser lalu klik coba lagi.',
          );
        } else if (lastErr.name === 'NotFoundError' || lastErr.name === 'DevicesNotFoundError') {
          setCameraStatus('UNAVAILABLE');
          setCameraError('Tidak ada perangkat kamera fisik yang terdeteksi.');
        } else if (lastErr.name === 'NotReadableError' || lastErr.name === 'TrackStartError') {
          setCameraStatus('ERROR');
          setCameraError('Kamera sedang digunakan oleh aplikasi lain.');
        } else {
          setCameraStatus('ERROR');
          setCameraError(`${lastErr.name}: ${lastErr.message}`);
        }
      } else {
        setCameraStatus('ERROR');
        setCameraError('Gagal membuka stream kamera.');
      }
    },
    [enabled, attachStreamToVideo, isInIframe],
  );

  const cycleCamera = useCallback(async () => {
    if (cameras.length < 2) return;
    const currentIdx = cameras.findIndex((c) => c.deviceId === activeCameraId);
    const nextCam = cameras[(currentIdx + 1) % cameras.length];
    if (nextCam) {
      await startCamera(nextCam.deviceId);
    }
  }, [cameras, activeCameraId, startCamera]);

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return false;
    const next = !torchEnabled;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchEnabled(next);
      return true;
    } catch {
      return false;
    }
  }, [torchEnabled, torchSupported]);

  const startImu = useCallback(async () => {
    if (!enabled) return;

    const OrientEvt = window.DeviceOrientationEvent as unknown as
      | DeviceOrientationEventWithPermission
      | undefined;
    const MotionEvt = window.DeviceMotionEvent as unknown as
      | DeviceOrientationEventWithPermission
      | undefined;

    try {
      if (OrientEvt?.requestPermission) {
        const res = await OrientEvt.requestPermission();
        if (res !== 'granted') {
          setImuStatus('DENIED');
          return;
        }
      }
      if (MotionEvt?.requestPermission) {
        await MotionEvt.requestPermission().catch(() => 'denied');
      }
      setImuStatus((prev) => (prev === 'ACTIVE' ? 'ACTIVE' : 'REQUESTING'));
    } catch {
      setImuStatus('DENIED');
    }
  }, [enabled]);

  const startGps = useCallback(() => {
    if (!enabled || !('geolocation' in navigator)) {
      setGpsStatus('UNAVAILABLE');
      return;
    }
    setGpsStatus('REQUESTING');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsStatus('ACTIVE');
        setGps({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          altitudeM: pos.coords.altitude,
          accuracyM: pos.coords.accuracy,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus('DENIED');
        } else {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              setGpsStatus('ACTIVE');
              setGps({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                altitudeM: pos.coords.altitude,
                accuracyM: pos.coords.accuracy,
              });
            },
            () => setGpsStatus('UNAVAILABLE'),
            { enableHighAccuracy: false, maximumAge: 30000, timeout: 10000 },
          );
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 8000 },
    );
  }, [enabled]);

  // Activate all real browser hardware sensors in one trusted user gesture
  const activateAllHardware = useCallback(async () => {
    await startImu();
    startGps();
    await startCamera();
  }, [startImu, startGps, startCamera]);

  // Passive listeners for IMU, GPS watch, and permission check
  useEffect(() => {
    if (!enabled) return;

    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta !== null || e.gamma !== null) {
        orientationReceivedRef.current = true;
        setImuStatus('ACTIVE');
        setPitchDeg(e.beta !== null ? Number(e.beta.toFixed(1)) : null);
        setRollDeg(e.gamma !== null ? Number(e.gamma.toFixed(1)) : null);
      }
    };

    const handleMotion = (e: DeviceMotionEvent) => {
      if (orientationReceivedRef.current) return;
      const g = e.accelerationIncludingGravity;
      if (!g || g.x === null || g.y === null || g.z === null) return;
      const ax = g.x;
      const ay = g.y;
      const az = g.z;
      const mag = Math.hypot(ax, ay, az);
      if (mag < 0.5) return;

      const pitch = (Math.atan2(ay, Math.hypot(ax, az)) * 180) / Math.PI;
      const roll = (Math.atan2(-ax, az) * 180) / Math.PI;
      setImuStatus('ACTIVE');
      setPitchDeg(Number(pitch.toFixed(1)));
      setRollDeg(Number(roll.toFixed(1)));
    };

    window.addEventListener('deviceorientationabsolute', handleOrientation as EventListener);
    window.addEventListener('deviceorientation', handleOrientation);
    window.addEventListener('devicemotion', handleMotion);

    let geoWatchId: number | null = null;
    if ('geolocation' in navigator) {
      setGpsStatus('REQUESTING');
      geoWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          setGpsStatus('ACTIVE');
          setGps({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            altitudeM: pos.coords.altitude,
            accuracyM: pos.coords.accuracy,
          });
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            setGpsStatus('DENIED');
          } else {
            startGps();
          }
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
      );
    } else {
      setGpsStatus('UNAVAILABLE');
    }

    // Only auto-start camera on mount if permission was already granted;
    // otherwise wait for the user's click gesture to avoid instant iframe block.
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'camera' as PermissionName })
        .then((perm) => {
          if (perm.state === 'granted') {
            startCamera();
          }
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('deviceorientationabsolute', handleOrientation as EventListener);
      window.removeEventListener('deviceorientation', handleOrientation);
      window.removeEventListener('devicemotion', handleMotion);
      if (geoWatchId !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(geoWatchId);
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [enabled, startCamera, startGps]);

  return {
    videoRef,
    isInIframe,
    cameraStatus,
    cameraError,
    cameras,
    activeCameraId,
    torchSupported,
    torchEnabled,
    imuStatus,
    pitchDeg,
    rollDeg,
    gpsStatus,
    gps,
    startCamera,
    stopCamera,
    cycleCamera,
    toggleTorch,
    activateAllHardware,
  };
}
