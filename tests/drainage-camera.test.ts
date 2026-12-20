import test from "node:test";
import assert from "node:assert/strict";
import { CAMERA_STATIONS, CAMERA_PHASES, DRAINAGE as D, distanceToNearestBar, assertDrainageDimensions } from "../src/features/landing/scene-contract";
import { sampleLinearStations } from "../src/features/landing/trajectory";

test("fixed grate has a real camera gap without an animated opening", () => {
  assert.ok(assertDrainageDimensions() > 0);
  const pose = sampleLinearStations(CAMERA_STATIONS, 0.26);
  assert.ok(Math.abs(pose.z - D.gateZ) < 1e-10);
  assert.equal(pose.x, D.cameraGapX);
  assert.ok(Math.abs(pose.y - D.cameraGateY) < 1e-10);
  assert.ok(distanceToNearestBar(pose.x) > D.cameraRadius);
});

test("camera advances inside the channel, then genuinely reaches the other end", () => {
  assert.equal(CAMERA_PHASES.length, CAMERA_STATIONS.length);
  let previousZ = sampleLinearStations(CAMERA_STATIONS, 0).z;
  for (let index = 1; index <= 1000; index += 1) {
    const pose = sampleLinearStations(CAMERA_STATIONS, index / 1000);
    assert.ok([pose.x, pose.y, pose.z].every(Number.isFinite));
    assert.ok(pose.z < previousZ, "camera must not orbit, reverse or cross back behind the drain");
    if (pose.z < D.frontZ && pose.z > D.backZ) {
      assert.ok(Math.abs(pose.x) + D.cameraRadius < D.innerHalfWidth);
      assert.ok(Math.hypot(pose.x, pose.y) + D.cameraRadius < D.apertureRadius);
      assert.ok(pose.y - D.cameraRadius > D.floorY);
    }
    if (Math.abs(pose.z - D.gateZ) <= D.barDepth / 2) {
      assert.equal(pose.x, D.cameraGapX);
      assert.ok(Math.abs(pose.y - D.cameraGateY) < 1e-10);
      assert.ok(distanceToNearestBar(pose.x) > D.cameraRadius);
    }
    previousZ = pose.z;
  }
  assert.ok(previousZ < D.backZ);
});

test("non-finite or out-of-range progress stays on the safe route", () => {
  const start = sampleLinearStations(CAMERA_STATIONS, 0);
  const end = sampleLinearStations(CAMERA_STATIONS, 1);
  for (const value of [Number.NaN, Number.NEGATIVE_INFINITY, -5]) {
    assert.deepEqual(sampleLinearStations(CAMERA_STATIONS, value), start);
  }
  assert.deepEqual(sampleLinearStations(CAMERA_STATIONS, 2), end);
  assert.ok(Math.abs(end.x) <= 0.18);
});
