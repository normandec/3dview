import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = {
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
};

const { reconstructSpace } = await import('../src/sfm.js');

const WIDTH = 800;
const HEIGHT = 600;

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeScene() {
  const random = seededRandom(42);
  return Array.from({ length: 520 }, () => ({
    x: (random() - 0.5) * 4.5,
    y: (random() - 0.5) * 3.2,
    z: 4 + random() * 7,
    seed: Math.floor(random() * 1e8),
  }));
}

function makeFrame(scene, cameraX, name) {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let pixel = 0; pixel < WIDTH * HEIGHT; pixel += 1) {
    const offset = pixel * 4;
    data[offset] = 11;
    data[offset + 1] = 15;
    data[offset + 2] = 20;
    data[offset + 3] = 255;
  }

  scene.forEach((point) => {
    const x = Math.round(740 * (point.x - cameraX) / point.z + WIDTH / 2);
    const y = Math.round(740 * point.y / point.z + HEIGHT / 2);
    if (x < 7 || y < 7 || x >= WIDTH - 7 || y >= HEIGHT - 7) return;
    let state = point.seed;
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        state = (state * 1664525 + 1013904223) >>> 0;
        const value = 60 + (state % 196);
        const offset = ((y + dy) * WIDTH + x + dx) * 4;
        data[offset] = value;
        data[offset + 1] = Math.min(255, value + ((state >>> 8) % 40));
        data[offset + 2] = Math.max(0, value - ((state >>> 16) % 35));
      }
    }
  });

  return { name, imageData: { data, width: WIDTH, height: HEIGHT } };
}

test('triangulates a textured multi-view scene into points, cameras, and surface faces', async () => {
  const scene = makeScene();
  const frames = Array.from({ length: 8 }, (_, index) => makeFrame(scene, index * 0.18, `view-${index + 1}`));
  const progressPhases = new Set();
  const result = await reconstructSpace(frames, ({ phase }) => progressPhases.add(phase));

  assert.ok(result.points.length > 100, `expected >100 3D points, got ${result.points.length}`);
  assert.ok(result.faces.length > 100, `expected >100 surface faces, got ${result.faces.length}`);
  assert.ok(result.cameras.length >= 5, `expected at least 5 recovered cameras, got ${result.cameras.length}`);
  assert.ok(result.pairCount >= 2, 'expected connected camera-pair geometry');
  assert.ok(result.inlierCount > 100, 'expected robust multi-view feature inliers');
  assert.ok(progressPhases.has('features') && progressPhases.has('matching') && progressPhases.has('complete'));

  result.points.forEach(({ position, color }) => {
    assert.equal(position.length, 3);
    assert.equal(color.length, 3);
    assert.ok(position.every(Number.isFinite));
  });
  result.faces.forEach((face) => {
    assert.equal(face.length, 3);
    assert.ok(face.every((index) => Number.isInteger(index) && index >= 0 && index < result.points.length));
  });
  assert.ok(result.cameras.some((camera) => Math.hypot(...camera.center) > 0.1));
});

test('requires at least three frame inputs', async () => {
  await assert.rejects(reconstructSpace([]), /vsaj tri poglede/);
});

test('rejects identical views that contain no camera parallax', async () => {
  const scene = makeScene();
  const sameView = makeFrame(scene, 0, 'same-view');
  const frames = Array.from({ length: 3 }, (_, index) => ({
    ...sameView,
    name: `duplicate-${index + 1}`,
    imageData: { ...sameView.imageData, data: new Uint8ClampedArray(sameView.imageData.data) },
  }));

  await assert.rejects(
    reconstructSpace(frames),
    /Ne najdem dovolj skupnih točk|Pogledi niso dovolj povezani|premalo globinskih točk/,
  );
});
