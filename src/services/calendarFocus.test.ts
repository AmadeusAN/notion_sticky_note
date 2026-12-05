import { describe, expect, it } from "vitest";
import {
  computeCardGravityTilt,
  computeCellFocusScore,
  computeFocusTrackWeights,
  computeHoverCardLayout,
  computeRoiFramePct,
  computeSmoothLensState,
  computeSmoothLensZoom,
  computeTrackOffsetsPct,
} from "./calendarFocus";

describe("calendarFocus", () => {
  it("expands the focused column/row symmetrically around the cursor center", () => {
    const weights = computeFocusTrackWeights(7, 3.5, 1.15, 2.3);
    expect(weights).toHaveLength(7);
    expect(weights[3]).toBeCloseTo(3.3, 5);
    expect(weights[2]).toBeCloseTo(weights[4], 5);
    expect(weights[0]).toBeLessThan(weights[2]);
    expect(weights[2]).toBeLessThan(weights[3]);

    const stops = computeTrackOffsetsPct(weights);
    expect(stops).toHaveLength(8);
    expect(stops[0]).toBe(0);
    expect(stops[7]).toBe(100);
    // Center column 3 should be wider than the far edge column 0.
    expect(stops[4] - stops[3]).toBeGreaterThan(stops[1] - stops[0]);
  });

  it("scores cells inside the ROI near 1 and distant cells low for peripheral blur", () => {
    const centerScore = computeCellFocusScore(3, 2, 3.5, 2.5, 1.35, 1.15);
    const neighborScore = computeCellFocusScore(4, 2, 3.5, 2.5, 1.35, 1.15);
    const farScore = computeCellFocusScore(0, 0, 3.5, 2.5, 1.35, 1.15);
    expect(centerScore).toBe(1);
    expect(neighborScore).toBeGreaterThan(0.6);
    expect(farScore).toBeLessThan(0.05);
  });

  it("computes bounded ROI lens frame percentages inside the calendar", () => {
    const colStops = computeTrackOffsetsPct(computeFocusTrackWeights(7, 3.5, 1.15, 2.3));
    const rowStops = computeTrackOffsetsPct(computeFocusTrackWeights(5, 2.5, 1.05, 1.8));
    const frame = computeRoiFramePct(colStops, rowStops, 3.5, 2.5);
    expect(frame.leftPct).toBeGreaterThan(15);
    expect(frame.leftPct + frame.widthPct).toBeLessThan(85);
    expect(frame.topPct).toBeGreaterThan(10);
    expect(frame.topPct + frame.heightPct).toBeLessThan(90);
  });

  it("computes GPU smooth lens translation, clamped ROI bounds, and blur cutout", () => {
    const topLeft = computeSmoothLensState(0, 0, 5, 1.42, 1.38);
    expect(topLeft.txCanvasPct).toBe(0);
    expect(topLeft.tyCanvasPct).toBe(0);
    expect(topLeft.frameLeftPct).toBeGreaterThanOrEqual(1.5);
    expect(topLeft.frameTopPct).toBeGreaterThanOrEqual(1.5);
    expect(topLeft.maskLeftPct).toBe(0);
    expect(topLeft.maskTopPct).toBe(0);

    const center = computeSmoothLensState(0.5, 0.5, 5, 1.42, 1.38);
    expect(center.maskCenterXPct).toBeCloseTo(50, 2);
    expect(center.maskCenterYPct).toBeCloseTo(50, 2);
    expect(center.maskLeftPct).toBeCloseTo(center.frameLeftPct, 4);
    expect(center.maskRightPct).toBeCloseTo(center.frameLeftPct + center.frameWidthPct, 4);
    expect(center.maskTopPct).toBeCloseTo(center.frameTopPct, 4);
    expect(center.maskBottomPct).toBeCloseTo(center.frameTopPct + center.frameHeightPct, 4);

    const bottomRight = computeSmoothLensState(1, 1, 5, 1.42, 1.38);
    expect(bottomRight.txCanvasPct).toBeCloseTo(((1 - 1.42) / 1.42) * 100, 4);
    expect(bottomRight.tyCanvasPct).toBeCloseTo(((1 - 1.38) / 1.38) * 100, 4);
    expect(bottomRight.frameLeftPct + bottomRight.frameWidthPct).toBeLessThanOrEqual(98.5);
    expect(bottomRight.frameTopPct + bottomRight.frameHeightPct).toBeLessThanOrEqual(98.5);
    expect(bottomRight.maskRightPct).toBe(100);
    expect(bottomRight.maskBottomPct).toBe(100);

    const compact = computeSmoothLensState(0.5, 0.5, 5, 1.42, 1.38, 0.7);
    const expanded = computeSmoothLensState(0.5, 0.5, 5, 1.42, 1.38, 1.35);
    expect(compact.frameWidthPct).toBeLessThan(center.frameWidthPct);
    expect(compact.frameHeightPct).toBeLessThan(center.frameHeightPct);
    expect(compact.maskRadiusXPct).toBeLessThan(center.maskRadiusXPct);
    expect(expanded.frameWidthPct).toBeGreaterThan(center.frameWidthPct);
    expect(expanded.frameHeightPct).toBeGreaterThan(center.frameHeightPct);
    expect(expanded.frameLeftPct).toBeGreaterThanOrEqual(1.5);
    expect(expanded.frameTopPct + expanded.frameHeightPct).toBeLessThanOrEqual(98.5);

    const paddedLeft = computeSmoothLensState(0, 0, 5, 1.42, 1.38, 1, 0.18, 0.08);
    const paddedRight = computeSmoothLensState(1, 1, 5, 1.42, 1.38, 1, 0.18, 0.08);
    expect(paddedLeft.txCanvasPct).toBeCloseTo((0.18 / 1.42) * 100, 4);
    expect(paddedLeft.tyCanvasPct).toBeCloseTo((0.08 / 1.38) * 100, 4);
    expect(paddedRight.txCanvasPct).toBeCloseTo(((1 - 1.42 - 0.18) / 1.42) * 100, 4);
    expect(paddedRight.tyCanvasPct).toBeCloseTo(((1 - 1.38 - 0.08) / 1.38) * 100, 4);

    const smallLinked = computeSmoothLensZoom(0.75, true);
    const mediumLinked = computeSmoothLensZoom(1.0, true);
    const largeLinked = computeSmoothLensZoom(1.3, true);
    expect(smallLinked.zoomX).toBeGreaterThan(mediumLinked.zoomX);
    expect(mediumLinked.zoomX).toBeGreaterThan(largeLinked.zoomX);
    expect(smallLinked.zoomY).toBeGreaterThan(largeLinked.zoomY);

    const unlinkedSmall = computeSmoothLensZoom(0.75, false, 1.6);
    const unlinkedLarge = computeSmoothLensZoom(1.3, false, 1.6);
    expect(unlinkedSmall.zoomX).toBe(1.6);
    expect(unlinkedLarge.zoomX).toBe(1.6);
  });

  it("computes corner gravity 3D tilt and specular coordinates with clamping", () => {
    const center = computeCardGravityTilt(0.5, 0.5, 6);
    expect(center.rotateXDeg).toBe(0);
    expect(center.rotateYDeg).toBe(0);
    expect(center.sheenXPct).toBe(50);
    expect(center.sheenYPct).toBe(50);

    const topLeft = computeCardGravityTilt(0, 0, 6);
    expect(topLeft.rotateXDeg).toBe(6);
    expect(topLeft.rotateYDeg).toBe(-6);
    expect(topLeft.sheenXPct).toBe(0);
    expect(topLeft.sheenYPct).toBe(0);

    const topRight = computeCardGravityTilt(1, 0, 6);
    expect(topRight.rotateXDeg).toBe(6);
    expect(topRight.rotateYDeg).toBe(6);

    const bottomLeft = computeCardGravityTilt(0, 1, 6);
    expect(bottomLeft.rotateXDeg).toBe(-6);
    expect(bottomLeft.rotateYDeg).toBe(-6);

    const bottomRight = computeCardGravityTilt(1, 1, 6);
    expect(bottomRight.rotateXDeg).toBe(-6);
    expect(bottomRight.rotateYDeg).toBe(6);
    expect(bottomRight.sheenXPct).toBe(100);
    expect(bottomRight.sheenYPct).toBe(100);

    const clamped = computeCardGravityTilt(-0.8, 1.9, 6);
    expect(clamped).toEqual(bottomLeft);
  });

  it("computes viewport-clamped hover card layout across center and edge cases", () => {
    const vp = { left: 200, right: 980, top: 140, bottom: 700, width: 780 };

    const center = computeHoverCardLayout(
      { left: 500, right: 610, top: 360, bottom: 450, width: 110 },
      vp,
      1.55,
      10,
    );
    expect(center.widthPx).toBeCloseTo(170.5, 4);
    expect(center.offsetLeftPx).toBeCloseTo(-30.25, 4);
    expect(center.expandUp).toBe(false);
    expect(center.offsetTopPx).toBe(0);
    expect(center.offsetBottomPx).toBe(0);

    const leftEdge = computeHoverCardLayout(
      { left: 200, right: 310, top: 360, bottom: 450, width: 110 },
      vp,
      1.55,
      10,
    );
    expect(leftEdge.offsetLeftPx).toBeCloseTo(10, 4);

    // Simulates Smooth Lens right-edge cell overflowing viewport right border
    const rightOverhang = computeHoverCardLayout(
      { left: 903, right: 1061, top: 500, bottom: 600, width: 158 },
      vp,
      1.55,
      10,
    );
    expect(rightOverhang.widthPx).toBeCloseTo(244.9, 4);
    expect(903 + rightOverhang.offsetLeftPx + rightOverhang.widthPx).toBeCloseTo(970, 4);
    expect(rightOverhang.offsetLeftPx).toBeLessThan(-100);
    expect(rightOverhang.expandUp).toBe(true);
    expect(rightOverhang.offsetTopPx).toBe(0);
    expect(rightOverhang.offsetBottomPx).toBe(0);

    const topOverhang = computeHoverCardLayout(
      { left: 500, right: 610, top: 120, bottom: 220, width: 110 },
      vp,
      1.55,
      10,
    );
    expect(topOverhang.expandUp).toBe(false);
    expect(topOverhang.offsetTopPx).toBe(34);
    expect(120 + topOverhang.offsetTopPx).toBe(vp.top + 10 + 4);
    expect(topOverhang.offsetBottomPx).toBe(0);

    const bottomOverhang = computeHoverCardLayout(
      { left: 500, right: 610, top: 615, bottom: 715, width: 110 },
      vp,
      1.55,
      10,
    );
    expect(bottomOverhang.expandUp).toBe(true);
    expect(bottomOverhang.offsetTopPx).toBe(0);
    expect(bottomOverhang.offsetBottomPx).toBe(29);
  });
});
