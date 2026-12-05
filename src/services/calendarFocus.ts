export function gaussianWeight(distance: number, sigma: number): number {
  if (sigma <= 0) return distance === 0 ? 1 : 0;
  return Math.exp(-(distance * distance) / (2 * sigma * sigma));
}

export function computeFocusTrackWeights(
  count: number,
  center: number,
  sigma: number,
  boost: number,
): number[] {
  const weights: number[] = [];
  for (let i = 0; i < count; i++) {
    const w = gaussianWeight(i + 0.5 - center, sigma);
    weights.push(1 + boost * w);
  }
  return weights;
}

/** Returns cumulative percentage stops of length `weights.length + 1` in [0, 100]. */
export function computeTrackOffsetsPct(weights: readonly number[]): number[] {
  const total = weights.reduce((acc, w) => acc + w, 0);
  if (total <= 0 || weights.length === 0) return [0];
  const stops: number[] = [0];
  let acc = 0;
  for (const w of weights) {
    acc += w;
    stops.push((acc / total) * 100);
  }
  stops[stops.length - 1] = 100;
  return stops;
}

export function computeCellFocusScore(
  col: number,
  row: number,
  centerCol: number,
  centerRow: number,
  sigmaX: number,
  sigmaY: number,
): number {
  return gaussianWeight(col + 0.5 - centerCol, sigmaX) * gaussianWeight(row + 0.5 - centerRow, sigmaY);
}

/** Interpolate any fractional track position `pos` in `[0, offsets.length - 1]` to `[0, 100]%`. */
export function sampleTrackPct(offsetsPct: readonly number[], pos: number): number {
  const maxIdx = offsetsPct.length - 1;
  if (maxIdx <= 0) return 0;
  const clamped = Math.max(0, Math.min(maxIdx, pos));
  const idx = Math.floor(clamped);
  if (idx >= maxIdx) return offsetsPct[maxIdx];
  const frac = clamped - idx;
  return offsetsPct[idx] + (offsetsPct[idx + 1] - offsetsPct[idx]) * frac;
}

export function computeRoiFramePct(
  colOffsetsPct: readonly number[],
  rowOffsetsPct: readonly number[],
  centerCol: number,
  centerRow: number,
  radiusCols = 1.45,
  radiusRows = 1.25,
): { leftPct: number; topPct: number; widthPct: number; heightPct: number } {
  const left = sampleTrackPct(colOffsetsPct, centerCol - radiusCols);
  const right = sampleTrackPct(colOffsetsPct, centerCol + radiusCols);
  const top = sampleTrackPct(rowOffsetsPct, centerRow - radiusRows);
  const bottom = sampleTrackPct(rowOffsetsPct, centerRow + radiusRows);
  return {
    leftPct: left,
    topPct: top,
    widthPct: Math.max(8, right - left),
    heightPct: Math.max(8, bottom - top),
  };
}

export interface SmoothLensZoomConfig {
  zoomX: number;
  zoomY: number;
  overscanX: number;
  overscanY: number;
}

/**
 * Derive Smooth Lens background zoom and overscan from ROI size.
 * When linked, smaller ROI sizes zoom the calendar in deeper (fewer visible columns, larger text).
 */
export function computeSmoothLensZoom(
  focusSize: number,
  linked: boolean,
  manualZoom = 1.42,
): SmoothLensZoomConfig {
  const safeFocus = clamp(Number.isFinite(focusSize) ? focusSize : 1, 0.65, 1.45);
  let zoomX: number;
  let zoomY: number;
  if (linked) {
    const t = clamp((1.45 - safeFocus) / 0.8, 0, 1);
    zoomX = Number((1.28 + t * 0.88).toFixed(3));
    zoomY = Number((1.24 + t * 0.62).toFixed(3));
  } else {
    const z = clamp(Number.isFinite(manualZoom) ? manualZoom : 1.42, 1.15, 2.2);
    zoomX = Number(z.toFixed(3));
    zoomY = Number((1 + (z - 1) * 0.9).toFixed(3));
  }
  const overscanX = Number(clamp(zoomX * 0.125, 0.16, 0.27).toFixed(3));
  return { zoomX, zoomY, overscanX, overscanY: 0.08 };
}

export interface SmoothLensState {
  txCanvasPct: number;
  tyCanvasPct: number;
  frameLeftPct: number;
  frameTopPct: number;
  frameWidthPct: number;
  frameHeightPct: number;
  maskLeftPct: number;
  maskRightPct: number;
  maskTopPct: number;
  maskBottomPct: number;
  maskCenterXPct: number;
  maskCenterYPct: number;
  maskRadiusXPct: number;
  maskRadiusYPct: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Compute GPU-only canvas translation, ROI highlight box, and radial blur cutout
 * for a uniformly zoomed calendar surface (`zoomX` x `zoomY`) panned by `[vpX, vpY]`.
 */
export function computeSmoothLensState(
  vpX: number,
  vpY: number,
  rowCount: number,
  zoomX = 1.42,
  zoomY = 1.38,
  roiScale = 1,
  overscanX = 0,
  overscanY = 0,
): SmoothLensState {
  const x = clamp(vpX, 0, 1);
  const y = clamp(vpY, 0, 1);
  const rows = Math.max(1, rowCount);
  const scale = clamp(roiScale, 0.65, 1.45);
  const padX = clamp(overscanX, 0, 0.35);
  const padY = clamp(overscanY, 0, 0.25);

  const dxView = padX + (1 - zoomX - padX * 2) * x;
  const dyView = padY + (1 - zoomY - padY * 2) * y;
  const txCanvasPct = (dxView / zoomX) * 100 || 0;
  const tyCanvasPct = (dyView / zoomY) * 100 || 0;

  const frameWidthPct = clamp((zoomX / 7) * 2.85 * scale * 100, 26, 86);
  const frameHeightPct = clamp((zoomY / rows) * 2.35 * scale * 100, 28, 86);
  const frameLeftPct = clamp(x * 100 - frameWidthPct / 2, 1.5, 98.5 - frameWidthPct);
  const frameTopPct = clamp(y * 100 - frameHeightPct / 2, 1.5, 98.5 - frameHeightPct);
  const frameRightPct = frameLeftPct + frameWidthPct;
  const frameBottomPct = frameTopPct + frameHeightPct;

  const maskLeftPct = frameLeftPct <= 1.6 ? 0 : frameLeftPct;
  const maskRightPct = frameRightPct >= 98.4 ? 100 : frameRightPct;
  const maskTopPct = frameTopPct <= 1.6 ? 0 : frameTopPct;
  const maskBottomPct = frameBottomPct >= 98.4 ? 100 : frameBottomPct;

  const maskCenterXPct = frameLeftPct + frameWidthPct / 2;
  const maskCenterYPct = frameTopPct + frameHeightPct / 2;
  const maskRadiusXPct = frameWidthPct * 0.56;
  const maskRadiusYPct = frameHeightPct * 0.56;

  return {
    txCanvasPct,
    tyCanvasPct,
    frameLeftPct,
    frameTopPct,
    frameWidthPct,
    frameHeightPct,
    maskLeftPct,
    maskRightPct,
    maskTopPct,
    maskBottomPct,
    maskCenterXPct,
    maskCenterYPct,
    maskRadiusXPct,
    maskRadiusYPct,
  };
}

export interface CardGravityTilt {
  rotateXDeg: number;
  rotateYDeg: number;
  sheenXPct: number;
  sheenYPct: number;
}

/**
 * Compute corner-gravity 3D tilt angles and specular highlight coordinates
 * from normalized pointer coordinates `relX, relY` in `[0, 1]`.
 */
export function computeCardGravityTilt(
  relX: number,
  relY: number,
  maxDeg = 6,
): CardGravityTilt {
  const x = clamp(relX, 0, 1);
  const y = clamp(relY, 0, 1);
  const nx = x * 2 - 1;
  const ny = y * 2 - 1;
  return {
    rotateXDeg: -ny * maxDeg || 0,
    rotateYDeg: nx * maxDeg || 0,
    sheenXPct: x * 100,
    sheenYPct: y * 100,
  };
}

export interface HoverCardRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
}

export interface HoverCardLayout {
  widthPx: number;
  offsetLeftPx: number;
  expandUp: boolean;
  offsetTopPx: number;
  offsetBottomPx: number;
}

/**
 * Compute viewport-clamped horizontal expansion width and edge-safe offsets
 * so hovered day cards float inward from all four viewport borders without clipping.
 */
export function computeHoverCardLayout(
  cellRect: HoverCardRect,
  vpRect: HoverCardRect,
  widthScale: number,
  edgeMargin = 10,
): HoverCardLayout {
  const safeScale = clamp(Number.isFinite(widthScale) ? widthScale : 1.55, 1, 1.85);
  const maxWidth = Math.max(cellRect.width, vpRect.width - edgeMargin * 2);
  const widthPx = Math.min(maxWidth, Math.max(cellRect.width, cellRect.width * safeScale));
  const idealLeft = cellRect.left - (widthPx - cellRect.width) / 2;
  const minLeft = vpRect.left + edgeMargin;
  const maxLeft = Math.max(minLeft, vpRect.right - edgeMargin - widthPx);
  const clampedLeft = clamp(idealLeft, minLeft, maxLeft);
  const offsetLeftPx = clampedLeft - cellRect.left;
  const expandUp = cellRect.bottom + 150 > vpRect.bottom;
  const offsetTopPx = expandUp ? 0 : Math.max(0, vpRect.top + edgeMargin + 4 - cellRect.top);
  const offsetBottomPx = expandUp
    ? Math.max(0, cellRect.bottom - (vpRect.bottom - edgeMargin - 4))
    : 0;
  return {
    widthPx,
    offsetLeftPx,
    expandUp,
    offsetTopPx,
    offsetBottomPx,
  };
}
