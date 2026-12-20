import test from "node:test";
import assert from "node:assert/strict";
import { DRAINAGE } from "../src/features/landing/scene-contract";
import {
  DEBRIS_COUNTS,
  DEBRIS_KINDS,
  FLOW_BOUNDS,
  PERSISTENT_PIECES_PER_KIND,
  createDebrisSpecs,
  debrisCycleDuration,
  debrisStopTime,
  sampleDebrisPose,
  type DebrisSpec,
} from "../src/features/landing/water/flow-field";

function assertFiniteBounded(spec: DebrisSpec, time: number) {
  const pose = sampleDebrisPose(spec, time);
  for (const value of Object.values(pose)) {
    if (typeof value === "number") assert.ok(Number.isFinite(value), `${spec.kind} has a non-finite pose value at ${time}`);
  }
  assert.ok(pose.x >= FLOW_BOUNDS.minX && pose.x <= FLOW_BOUNDS.maxX, "debris remains inside the water banks");
  assert.ok(pose.z >= DRAINAGE.upstreamZ, "debris never starts below the upstream birth bound");
  assert.ok(pose.z <= DRAINAGE.catchLineZ, "debris never reaches or crosses the fixed grate");
  assert.ok(pose.z < DRAINAGE.gateZ, "debris never passes through the grate");
  assert.ok(pose.scale >= 0 && Number.isFinite(pose.scale), "pool visibility scale is finite and non-negative");
  return pose;
}

test("seeded refuse population is reproducible, mixed and modest", () => {
  assert.deepEqual(createDebrisSpecs(2718), createDebrisSpecs(2718));
  assert.notDeepEqual(createDebrisSpecs(2718), createDebrisSpecs(31415));
  const specs = createDebrisSpecs();
  const total = Object.values(DEBRIS_COUNTS).reduce((sum, count) => sum + count, 0);
  assert.equal(specs.length, 74);
  assert.equal(total, specs.length);
  for (const kind of DEBRIS_KINDS) {
    assert.equal(specs.filter((spec) => spec.kind === kind).length, DEBRIS_COUNTS[kind]);
    assert.equal(specs.filter((spec) => spec.kind === kind && spec.persistent).length, PERSISTENT_PIECES_PER_KIND);
  }
});

test("all traveling refuse moves downstream in +Z without frame-delta overshoot", () => {
  for (const seed of [1, 71, 2718, 0x44e2a5]) {
    for (const original of createDebrisSpecs(seed).filter((spec) => !spec.persistent)) {
      const spec = { ...original, ageOffset: 0 };
      let previousZ: number = DRAINAGE.upstreamZ;
      for (let age = 0; age <= debrisStopTime(spec); age += 0.37) {
        const pose = assertFiniteBounded(spec, age);
        assert.ok(pose.z >= previousZ - 1e-10, `${spec.kind} moved upstream during travel`);
        assert.ok(pose.velocityZ >= 0, "forward travel never reverses");
        previousZ = pose.z;
      }
      const enteringBrake = sampleDebrisPose(spec, Math.max(0, debrisStopTime(spec) - 0.5));
      assert.ok(enteringBrake.z < spec.targetZ, "piece decelerates before reaching its catch slot");
      assert.ok(enteringBrake.velocityZ >= 0 && enteringBrake.velocityZ <= spec.speed);
    }
  }
});

test("refuse stops at its bounded catch slot and does not drift through the grate", () => {
  for (const seed of [1, 71, 2718]) {
    for (const original of createDebrisSpecs(seed).filter((candidate) => !candidate.persistent)) {
      const spec = { ...original, ageOffset: 0 };
      const stopped = debrisStopTime(spec);
      for (const delta of [0, 0.016, 1, 8, 30]) {
        const pose = assertFiniteBounded(spec, stopped + delta);
        assert.ok(pose.caught);
        assert.ok(Math.abs(pose.z - spec.targetZ) < 1e-9, "stopped position remains fixed");
        assert.equal(pose.velocityZ, 0);
      }
      const longFrame = assertFiniteBounded(spec, stopped + 100_000);
      assert.ok(longFrame.z <= DRAINAGE.catchLineZ);
    }
  }
});

test("persistent trapped refuse remains at the catch line for the entire run", () => {
  const trapped = createDebrisSpecs().filter((spec) => spec.persistent);
  assert.equal(trapped.length, DEBRIS_KINDS.length * PERSISTENT_PIECES_PER_KIND);
  for (const spec of trapped) {
    for (const time of [0, 1, 60, 600, 60_000, Number.NaN, Number.POSITIVE_INFINITY]) {
      const pose = assertFiniteBounded(spec, time);
      assert.ok(pose.caught);
      assert.equal(pose.z, spec.targetZ);
      assert.equal(pose.velocityZ, 0);
      assert.equal(pose.scale, spec.scale);
    }
  }
});

test("pool recycling needs a zero-scale birth and never substitutes a gate crossing", () => {
  for (const original of createDebrisSpecs().filter((spec) => !spec.persistent)) {
    const spec = { ...original, ageOffset: 0 };
    const cycle = debrisCycleDuration(spec);
    const reset = assertFiniteBounded(spec, cycle);
    assert.equal(reset.scale, 0, `cycle reset visibility for ${spec.kind}/${spec.index}`);
    assert.equal(reset.z, DRAINAGE.upstreamZ, `cycle reset birth for ${spec.kind}/${spec.index}`);
    const held = assertFiniteBounded(spec, debrisStopTime(spec) + 0.01);
    assert.equal(held.z, spec.targetZ);
    assert.ok(held.scale > 0, "persistent catch pose is not immediately recycled");
    assertFiniteBounded(spec, cycle + 100_000);
  }
});

test("poses stay finite and bounded over sparse, delayed and invalid frame times", () => {
  for (const spec of createDebrisSpecs(987654321)) {
    for (const time of [-10, 0, 1 / 60, 0.25, 4, 77, 500, 10_000, 1e9, Number.NaN, Number.NEGATIVE_INFINITY]) {
      assertFiniteBounded(spec, time);
    }
  }
});
