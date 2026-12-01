import React, { useEffect, useRef } from 'react';
import {
  DetectionMode,
  DetectedObjectMeasurement,
  ManualSpanMeasurement,
  MeasurementUnit,
  Point2D,
  RulerTick2D,
  Vector3D,
  formatAreaFromCm2,
  formatLengthFromCm,
} from '../plugins/arRulerPlugin';

interface TacticalHudCanvasProps {
  width: number;
  height: number;
  mode: DetectionMode;
  unit: MeasurementUnit;
  frozen: boolean;
  pitchDeg: number | null;
  rollDeg: number | null;
  surfaceNormal: Vector3D | null;
  surfaceAligned: boolean;
  centerDepthCm: number | null;
  objects: DetectedObjectMeasurement[];
  manualSpan: ManualSpanMeasurement;
  onManualTap: (normX: number, normY: number) => void;
  onCaliperDrag: (
    trackingId: number,
    edge: 'left' | 'right' | 'top' | 'bottom',
    normX: number,
    normY: number,
  ) => void;
  canvasRefOut?: React.RefObject<HTMLCanvasElement | null>;
}

interface CaliperDragTarget {
  trackingId: number;
  edge: 'left' | 'right' | 'top' | 'bottom';
}

export const TacticalHudCanvas: React.FC<TacticalHudCanvasProps> = ({
  width,
  height,
  mode,
  unit,
  frozen,
  pitchDeg,
  rollDeg,
  surfaceNormal,
  surfaceAligned,
  centerDepthCm,
  objects,
  manualSpan,
  onManualTap,
  onCaliperDrag,
  canvasRefOut,
}) => {
  const internalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = canvasRefOut ?? internalCanvasRef;
  const activeDragRef = useRef<CaliperDragTarget | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    // 1. Optical lens corner framing & delicate edge calibration scales
    drawOpticalFraming(ctx, width, height);

    // 2. Precision aerospace center crosshair, pitch ladder & surface-normal indicator
    drawCenterReticle(
      ctx,
      width / 2,
      height / 2,
      pitchDeg ?? 0,
      rollDeg ?? 0,
      surfaceNormal,
      surfaceAligned,
      centerDepthCm,
      unit,
    );

    // 3. Draw ALL detected objects' 3D projected etched ruler lines & floating dimensions
    for (const obj of objects) {
      drawDetectedObjectHud(ctx, obj, width, height, unit, frozen);
    }

    // 4. Draw Manual Point-to-Point 3D span & ruler ticks
    if (mode === 'MANUAL_POINT_TO_POINT' || manualSpan.pointA || manualSpan.pointB) {
      drawManualSpanHud(ctx, manualSpan, width, height, unit);
    }

    ctx.restore();
  }, [
    canvasRef,
    width,
    height,
    mode,
    unit,
    frozen,
    pitchDeg,
    rollDeg,
    surfaceNormal,
    surfaceAligned,
    centerDepthCm,
    objects,
    manualSpan,
  ]);

  const getEdgeHandles = (obj: DetectedObjectMeasurement): Array<{
    edge: 'left' | 'right' | 'top' | 'bottom';
    x: number;
    y: number;
  }> => {
    const [tl, tr, br, bl] = obj.screenCorners;
    return [
      { edge: 'top', x: ((tl.x + tr.x) / 2) * width, y: ((tl.y + tr.y) / 2) * height },
      { edge: 'right', x: ((tr.x + br.x) / 2) * width, y: ((tr.y + br.y) / 2) * height },
      { edge: 'bottom', x: ((bl.x + br.x) / 2) * width, y: ((bl.y + br.y) / 2) * height },
      { edge: 'left', x: ((tl.x + bl.x) / 2) * width, y: ((tl.y + bl.y) / 2) * height },
    ];
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    if (frozen && objects.length > 0) {
      for (const obj of objects) {
        for (const handle of getEdgeHandles(obj)) {
          if (Math.hypot(px - handle.x, py - handle.y) <= 24) {
            activeDragRef.current = { trackingId: obj.trackingId, edge: handle.edge };
            e.currentTarget.setPointerCapture(e.pointerId);
            return;
          }
        }
      }
    }

    if (mode === 'MANUAL_POINT_TO_POINT') {
      const normX = Math.max(0, Math.min(1, px / Math.max(1, rect.width)));
      const normY = Math.max(0, Math.min(1, py / Math.max(1, rect.height)));
      onManualTap(normX, normY);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = activeDragRef.current;
    if (!drag) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    onCaliperDrag(drag.trackingId, drag.edge, normX, normY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeDragRef.current) {
      activeDragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const isInteractive = mode === 'MANUAL_POINT_TO_POINT' || (frozen && objects.length > 0);

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`absolute inset-0 w-full h-full z-20 touch-none ${
        isInteractive ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'
      }`}
    />
  );
};

function drawOpticalFraming(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const isCompact = w < 480 || h < 480;
  const pad = isCompact ? 10 : 20;
  const len = isCompact ? 14 : 20;

  ctx.save();
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.28)';
  ctx.lineWidth = 1;

  // Four subtle optical corner fiducials
  ctx.beginPath();
  ctx.moveTo(pad, pad + len);
  ctx.lineTo(pad, pad);
  ctx.lineTo(pad + len, pad);

  ctx.moveTo(w - pad - len, pad);
  ctx.lineTo(w - pad, pad);
  ctx.lineTo(w - pad, pad + len);

  ctx.moveTo(pad, h - pad - len);
  ctx.lineTo(pad, h - pad);
  ctx.lineTo(pad + len, h - pad);

  ctx.moveTo(w - pad - len, h - pad);
  ctx.lineTo(w - pad, h - pad);
  ctx.lineTo(w - pad, h - pad - len);
  ctx.stroke();

  // Subtle horizontal optical calibration ruler strip near bottom of viewport
  const stripWidth = Math.min(340, w * 0.56);
  const startX = (w - stripWidth) / 2;
  const baseY = h - (isCompact ? 12 : 20);
  const steps = 20;
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.16)';
  ctx.beginPath();
  ctx.moveTo(startX, baseY);
  ctx.lineTo(startX + stripWidth, baseY);
  for (let i = 0; i <= steps; i++) {
    const tx = startX + (stripWidth * i) / steps;
    const isMajor = i % 5 === 0;
    ctx.moveTo(tx, baseY);
    ctx.lineTo(tx, baseY - (isMajor ? 6 : 3));
  }
  ctx.stroke();

  // Subtle left/right vertical elevation ticks
  if (h >= 280) {
    const vHeight = Math.min(180, h * 0.36);
    const vTop = (h - vHeight) / 2;
    for (let i = 0; i <= 12; i++) {
      const ty = vTop + (vHeight * i) / 12;
      const tickLen = i % 4 === 0 ? (isCompact ? 6 : 8) : 3.5;
      ctx.beginPath();
      ctx.moveTo(pad, ty);
      ctx.lineTo(pad + tickLen, ty);
      ctx.moveTo(w - pad, ty);
      ctx.lineTo(w - pad - tickLen, ty);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawCenterReticle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  pitchDeg: number,
  rollDeg: number,
  surfaceNormal: Vector3D | null,
  surfaceAligned: boolean,
  centerDepthCm: number | null,
  unit: MeasurementUnit,
) {
  const minDim = Math.min(cx * 2, cy * 2);
  const outerRadius = Math.max(40, Math.min(72, minDim * 0.155));
  const innerRadius = outerRadius * 0.64;

  ctx.save();
  ctx.translate(cx, cy);

  // Subtle concentric halo
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, outerRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Fine radial degree ticks every 15° around the outer ring
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.25)';
  ctx.lineWidth = 1;
  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * Math.PI) / 180;
    const r0 = outerRadius - (deg % 45 === 0 ? 5 : 2.5);
    ctx.beginPath();
    ctx.moveTo(Math.cos(rad) * r0, Math.sin(rad) * r0);
    ctx.lineTo(Math.cos(rad) * outerRadius, Math.sin(rad) * outerRadius);
    ctx.stroke();
  }

  // Segmented optical lock arcs
  ctx.strokeStyle = surfaceAligned ? 'rgba(0, 255, 102, 0.78)' : 'rgba(0, 240, 255, 0.58)';
  ctx.lineWidth = 1.25;
  const gap = 0.34;
  for (let i = 0; i < 4; i++) {
    const start = i * (Math.PI / 2) + gap;
    const end = (i + 1) * (Math.PI / 2) - gap;
    ctx.beginPath();
    ctx.arc(0, 0, innerRadius, start, end);
    ctx.stroke();
  }

  // Dynamic IMU artificial horizon & pitch ladder
  ctx.save();
  ctx.rotate((-rollDeg * Math.PI) / 180);
  const maxPitchPx = innerRadius * 0.65;
  const pitchOffset = Math.max(-maxPitchPx, Math.min(maxPitchPx, pitchDeg * 0.5));
  const wingOuter = innerRadius * 0.72;
  const wingInner = innerRadius * 0.3;
  ctx.strokeStyle = 'rgba(255, 176, 0, 0.72)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-wingOuter, pitchOffset);
  ctx.lineTo(-wingInner, pitchOffset);
  ctx.moveTo(-wingInner, pitchOffset);
  ctx.lineTo(-wingInner, pitchOffset + 3);
  ctx.moveTo(wingInner, pitchOffset);
  ctx.lineTo(wingOuter, pitchOffset);
  ctx.moveTo(wingInner, pitchOffset);
  ctx.lineTo(wingInner, pitchOffset + 3);
  ctx.stroke();
  ctx.restore();

  // Precision crosshair
  const crossOuter = Math.max(11, innerRadius * 0.35);
  const crossInner = 4.5;
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.85)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-crossOuter, 0);
  ctx.lineTo(-crossInner, 0);
  ctx.moveTo(crossInner, 0);
  ctx.lineTo(crossOuter, 0);
  ctx.moveTo(0, -crossOuter);
  ctx.lineTo(0, -crossInner);
  ctx.moveTo(0, crossInner);
  ctx.lineTo(0, crossOuter);
  ctx.stroke();

  // Center pinpoint
  ctx.fillStyle = surfaceAligned ? '#00FF66' : '#FFB000';
  ctx.beginPath();
  ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Surface-normal orientation vector if ARCore provides a plane normal
  if (surfaceNormal) {
    const nx = surfaceNormal.x * (innerRadius * 0.55);
    const ny = -surfaceNormal.y * (innerRadius * 0.55);
    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(nx, ny);
    ctx.stroke();
  }

  // Refined status & rangefinder typography
  ctx.font = '500 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  const statusText = surfaceAligned ? 'NORMAL · ALIGNED' : 'NORMAL · SCANNING';
  ctx.fillStyle = surfaceAligned ? 'rgba(0, 255, 102, 0.9)' : 'rgba(255, 176, 0, 0.88)';
  ctx.fillText(statusText, 0, outerRadius + 16);

  if (centerDepthCm !== null) {
    ctx.fillStyle = '#00F0FF';
    ctx.fillText(`RNG ${formatLengthFromCm(centerDepthCm, unit)}`, 0, outerRadius + 30);
  }

  ctx.restore();
}

function drawDetectedObjectHud(
  ctx: CanvasRenderingContext2D,
  obj: DetectedObjectMeasurement,
  w: number,
  h: number,
  unit: MeasurementUnit,
  frozen: boolean,
) {
  const pts: Point2D[] = obj.screenCorners.map((c) => ({ x: c.x * w, y: c.y * h }));
  const [tl, tr, br, bl] = pts;

  ctx.save();
  // Subtle optical glow under bounding outline
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.18)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(0, 240, 255, 0.85)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Engraved 1 cm & 5 cm ruler tick marks along object edges
  drawEngravedTicks(ctx, obj.widthTicks, w, h, true);
  drawEngravedTicks(ctx, obj.heightTicks, w, h, false);

  // Phosphor green corner brackets
  const minX = Math.min(tl.x, bl.x) - 8;
  const maxX = Math.max(tr.x, br.x) + 8;
  const minY = Math.min(tl.y, tr.y) - 8;
  const maxY = Math.max(bl.y, br.y) + 8;
  const bracket = Math.max(14, Math.min(32, (maxX - minX) * 0.16));

  ctx.strokeStyle = obj.locked ? '#00FF66' : '#FFB000';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(minX, minY + bracket);
  ctx.lineTo(minX, minY);
  ctx.lineTo(minX + bracket, minY);

  ctx.moveTo(maxX - bracket, minY);
  ctx.lineTo(maxX, minY);
  ctx.lineTo(maxX, minY + bracket);

  ctx.moveTo(maxX, maxY - bracket);
  ctx.lineTo(maxX, maxY);
  ctx.lineTo(maxX - bracket, maxY);

  ctx.moveTo(minX + bracket, maxY);
  ctx.lineTo(minX, maxY);
  ctx.lineTo(minX, maxY - bracket);
  ctx.stroke();

  // Caliper drag handles when frozen
  if (frozen) {
    const handles = [
      { x: (tl.x + tr.x) / 2, y: (tl.y + tr.y) / 2 },
      { x: (tr.x + br.x) / 2, y: (tr.y + br.y) / 2 },
      { x: (bl.x + br.x) / 2, y: (bl.y + br.y) / 2 },
      { x: (tl.x + bl.x) / 2, y: (tl.y + bl.y) / 2 },
    ];
    for (const handle of handles) {
      ctx.fillStyle = '#070B12';
      ctx.strokeStyle = '#FFB000';
      ctx.lineWidth = 1.5;
      ctx.fillRect(handle.x - 5, handle.y - 5, 10, 10);
      ctx.strokeRect(handle.x - 5, handle.y - 5, 10, 10);
    }
  }

  // Floating dimension callout card beside bounding edge
  const title = `TARGET ${obj.trackingId} · ${obj.label.toUpperCase()}`;
  const row1 = `W ${formatLengthFromCm(obj.worldDimensions.widthCm, unit)}  |  H ${formatLengthFromCm(
    obj.worldDimensions.heightCm,
    unit,
  )}`;
  const row2 = `D ${formatLengthFromCm(obj.worldDimensions.distanceCm, unit)}  |  AREA ${formatAreaFromCm2(
    obj.worldDimensions.surfaceAreaCm2,
    unit,
  )}`;

  ctx.font = '600 10.5px "JetBrains Mono", monospace';
  const wTitle = ctx.measureText(title).width;
  ctx.font = '500 10.5px "JetBrains Mono", monospace';
  const wRow1 = ctx.measureText(row1).width;
  const wRow2 = ctx.measureText(row2).width;

  const boxW = Math.max(wTitle, wRow1, wRow2) + 24;
  const boxH = 58;
  const boxX = Math.max(12, Math.min(w - boxW - 12, (minX + maxX) / 2 - boxW / 2));
  const placeAbove = minY - boxH - 16 > 64;
  const boxY = placeAbove ? minY - boxH - 16 : Math.min(h - boxH - 110, maxY + 14);

  // Leader line
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(boxX + boxW / 2, placeAbove ? boxY + boxH : boxY);
  ctx.lineTo((tl.x + tr.x) / 2, placeAbove ? minY : maxY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Smoked obsidian card with hairline border
  ctx.fillStyle = 'rgba(7, 11, 18, 0.88)';
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  // Top accent line
  ctx.strokeStyle = obj.locked ? '#00FF66' : '#00F0FF';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(boxX, boxY);
  ctx.lineTo(boxX + boxW, boxY);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.font = '600 10.5px "JetBrains Mono", monospace';
  ctx.fillStyle = '#FFB000';
  ctx.fillText(title, boxX + 12, boxY + 17);

  ctx.font = '500 10.5px "JetBrains Mono", monospace';
  ctx.fillStyle = '#F1F5F9';
  ctx.fillText(row1, boxX + 12, boxY + 34);
  ctx.fillStyle = '#00F0FF';
  ctx.fillText(row2, boxX + 12, boxY + 49);

  ctx.restore();
}

function drawEngravedTicks(
  ctx: CanvasRenderingContext2D,
  ticks: RulerTick2D[],
  w: number,
  h: number,
  showLabels: boolean,
) {
  ctx.save();
  ctx.font = '500 9px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';

  for (const t of ticks) {
    const sx = t.pos.x * w;
    const sy = t.pos.y * h;
    const len = t.isMajor ? 10 : 5;
    const ex = sx + t.normal.x * len;
    const ey = sy + t.normal.y * len;

    ctx.strokeStyle = t.isMajor ? '#FFB000' : 'rgba(0, 240, 255, 0.72)';
    ctx.lineWidth = t.isMajor ? 1.3 : 0.9;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    if (showLabels && t.isMajor && t.cmValue > 0) {
      ctx.fillStyle = '#FFB000';
      ctx.fillText(`${t.cmValue}`, ex + t.normal.x * 8, ey + t.normal.y * 8 + 3);
    }
  }
  ctx.restore();
}

function drawManualSpanHud(
  ctx: CanvasRenderingContext2D,
  span: ManualSpanMeasurement,
  w: number,
  h: number,
  unit: MeasurementUnit,
) {
  const a = span.pointA ? { x: span.pointA.screen.x * w, y: span.pointA.screen.y * h } : null;
  const b = span.pointB ? { x: span.pointB.screen.x * w, y: span.pointB.screen.y * h } : null;

  const drawPin = (p: { x: number; y: number }, label: string) => {
    ctx.save();
    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x - 15, p.y);
    ctx.lineTo(p.x + 15, p.y);
    ctx.moveTo(p.x, p.y - 15);
    ctx.lineTo(p.x, p.y + 15);
    ctx.stroke();

    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#00FF66';
    ctx.fillText(label, p.x + 13, p.y - 9);
    ctx.restore();
  };

  if (a) drawPin(a, 'P1');
  if (b) drawPin(b, 'P2');

  if (a && b) {
    ctx.save();
    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    drawEngravedTicks(ctx, span.ticks, w, h, true);

    if (span.distanceCm !== null) {
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2 - 22;
      const text = `SPAN ${formatLengthFromCm(span.distanceCm, unit)}`;
      ctx.font = '600 11px "JetBrains Mono", monospace';
      const tw = ctx.measureText(text).width + 22;
      ctx.fillStyle = 'rgba(7, 11, 18, 0.9)';
      ctx.fillRect(mx - tw / 2, my - 15, tw, 24);
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 1;
      ctx.strokeRect(mx - tw / 2, my - 15, tw, 24);
      ctx.fillStyle = '#00FF66';
      ctx.textAlign = 'center';
      ctx.fillText(text, mx, my + 1);
    }
    ctx.restore();
  }
}
