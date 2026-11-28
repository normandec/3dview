import * as THREE from 'three';
import './style.css';

const canvas = document.querySelector('#world-canvas');
const fileInput = document.querySelector('#file-input');
const dropzone = document.querySelector('#dropzone');
const dragOverlay = document.querySelector('#drag-overlay');
const welcomeCard = document.querySelector('.welcome-card');
const inspector = document.querySelector('#inspector');
const toast = document.querySelector('#toast');
const processing = document.querySelector('#processing');
const statusLabel = document.querySelector('#status-label');
const mediaCount = document.querySelector('#media-count');
const worldReadout = document.querySelector('#world-readout');
const positionReadout = document.querySelector('#position-readout');
const compassNeedle = document.querySelector('#compass-needle');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080d12);
scene.fog = new THREE.FogExp2(0x091217, 0.0075);

const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.08, 360);
camera.rotation.order = 'YXZ';

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.setClearColor(0x080d12, 1);

scene.add(new THREE.HemisphereLight(0xa6d8d3, 0x10101a, 1.9));
const entryLight = new THREE.PointLight(0x78f2d0, 24, 38, 1.7);
entryLight.position.set(1, 4, 4);
scene.add(entryLight);

const mediaItems = [];
const movementKeys = new Set();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const clock = new THREE.Clock();
let worldMesh = null;
let worldDetails = null;
let atmosphere = null;
let currentSelection = null;
let worldIsUserCreated = false;
let worldLength = 96;
let segmentLength = 16;
let yaw = 0;
let pitch = 0;
let isPointerDown = false;
let pointerMoved = false;
let pointerStart = { x: 0, y: 0 };
let lastPointer = { x: 0, y: 0 };
let dragDepth = 0;
let dragCounter = 0;
let toastTimer;
let worldBuildTimer;
let lastUiUpdate = 0;

const demoPresets = [
  { name: 'MODRA URA', theme: 'alpine', type: 'image', kindLabel: 'FOTOGRAFIJA', colors: ['#123744', '#4b9e9a', '#d7d8ba'] },
  { name: 'MESTO OB POLNOČI', theme: 'city', type: 'image', kindLabel: 'FOTOGRAFIJA', colors: ['#171738', '#69538b', '#ed9296'] },
  { name: 'ZADNJA SVETLOBA', theme: 'sunset', type: 'video', kindLabel: 'VIDEO', colors: ['#371d3b', '#ce665b', '#ffcf98'] },
  { name: 'TIŠINA NA MORJU', theme: 'sea', type: 'video', kindLabel: 'VIDEO', colors: ['#103343', '#29808d', '#c6dcca'] },
  { name: 'GOZD MED ZVEZDAMI', theme: 'forest', type: 'image', kindLabel: 'FOTOGRAFIJA', colors: ['#112a29', '#337260', '#d2c99a'] },
  { name: 'ODPRTI HORIZONT', theme: 'horizon', type: 'image', kindLabel: 'FOTOGRAFIJA', colors: ['#1a2c42', '#5591a1', '#d4e0d0'] },
];

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function buildAtmosphere() {
  const random = seededRandom(28);
  const starCount = 2100;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  const colors = [new THREE.Color(0x8ddacb), new THREE.Color(0xb7c9e6), new THREE.Color(0xf0c8a6)];
  for (let i = 0; i < starCount; i += 1) {
    const radius = 24 + random() * 110;
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
    starPositions[i * 3 + 1] = Math.cos(phi) * radius * 0.75;
    starPositions[i * 3 + 2] = 12 - Math.sin(phi) * Math.sin(theta) * radius - random() * 50;
    const color = colors[Math.floor(random() * colors.length)];
    const gain = 0.28 + random() * 0.68;
    starColors[i * 3] = color.r * gain;
    starColors[i * 3 + 1] = color.g * gain;
    starColors[i * 3 + 2] = color.b * gain;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeometry.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({
    size: 0.07,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  }));
  scene.add(stars);

  const dustCount = 1350;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustColors = new Float32Array(dustCount * 3);
  const mint = new THREE.Color(0x8af5d2);
  const blue = new THREE.Color(0x71b8d2);
  for (let i = 0; i < dustCount; i += 1) {
    dustPositions[i * 3] = (random() - 0.5) * 17;
    dustPositions[i * 3 + 1] = (random() - 0.5) * 9;
    dustPositions[i * 3 + 2] = 5 - random() * 190;
    const color = random() > 0.55 ? mint : blue;
    const gain = 0.12 + random() * 0.28;
    dustColors[i * 3] = color.r * gain;
    dustColors[i * 3 + 1] = color.g * gain;
    dustColors[i * 3 + 2] = color.b * gain;
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeometry.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({
    size: 0.1,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  scene.add(dust);
  return { stars, dust };
}

atmosphere = buildAtmosphere();

function drawMountainLayer(context, seed, baseY, amplitude, color, width, height) {
  const random = seededRandom(seed);
  context.beginPath();
  context.moveTo(0, height);
  context.lineTo(0, baseY);
  let x = 0;
  while (x < width) {
    x += 34 + random() * 87;
    context.lineTo(Math.min(x, width), baseY - random() * amplitude);
  }
  context.lineTo(width, height);
  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function makeDemoArtwork(preset, index) {
  const art = document.createElement('canvas');
  art.width = 960;
  art.height = 600;
  const context = art.getContext('2d');
  const random = seededRandom(72 + index * 197);
  const [top, middle, accent] = preset.colors;
  const sky = context.createLinearGradient(0, 0, 0, art.height);
  sky.addColorStop(0, top);
  sky.addColorStop(0.58, middle);
  sky.addColorStop(1, '#111923');
  context.fillStyle = sky;
  context.fillRect(0, 0, art.width, art.height);

  const haze = context.createRadialGradient(680, 220, 8, 680, 220, 365);
  haze.addColorStop(0, `${accent}73`);
  haze.addColorStop(1, 'transparent');
  context.fillStyle = haze;
  context.fillRect(0, 0, art.width, art.height);

  if (preset.theme === 'city') {
    context.fillStyle = '#f4c6aa';
    context.beginPath();
    context.arc(698, 178, 49, 0, Math.PI * 2);
    context.fill();
    for (let building = 0; building < 25; building += 1) {
      const x = building * 40 - 10;
      const height = 84 + random() * 168;
      context.fillStyle = building % 2 ? '#131e35' : '#1d203a';
      context.fillRect(x, 450 - height, 33, height + 160);
      context.fillStyle = 'rgba(255, 204, 153, .6)';
      for (let wy = 463 - height; wy < 568; wy += 24) {
        for (let wx = x + 7; wx < x + 28; wx += 12) {
          if (random() > 0.5) context.fillRect(wx, wy, 3, 7);
        }
      }
    }
    context.fillStyle = 'rgba(72, 176, 170, .19)';
    context.fillRect(0, 482, 960, 118);
  } else if (preset.theme === 'sea') {
    context.fillStyle = '#e7d8b5';
    context.beginPath();
    context.arc(668, 225, 58, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#0a2d3e';
    context.fillRect(0, 353, 960, 247);
    for (let row = 0; row < 16; row += 1) {
      const y = 375 + row * 15;
      context.beginPath();
      for (let x = 0; x <= 960; x += 16) {
        const wave = y + Math.sin(x * 0.015 + row * 0.58) * (3 + row * 0.14);
        if (x === 0) context.moveTo(x, wave);
        else context.lineTo(x, wave);
      }
      context.strokeStyle = `rgba(128, 224, 199, ${0.2 - row * 0.008})`;
      context.lineWidth = row % 4 === 0 ? 2 : 1;
      context.stroke();
    }
  } else if (preset.theme === 'forest') {
    context.fillStyle = 'rgba(226, 227, 184, .9)';
    context.beginPath();
    context.arc(692, 165, 43, 0, Math.PI * 2);
    context.fill();
    for (let tree = 0; tree < 33; tree += 1) {
      const x = tree * 31 + random() * 17;
      const height = 145 + random() * 210;
      const base = 482 + random() * 30;
      context.fillStyle = tree % 2 ? '#0d2925' : '#15382f';
      context.beginPath();
      context.moveTo(x, base - height);
      context.lineTo(x - 51, base + 22);
      context.lineTo(x + 49, base + 22);
      context.closePath();
      context.fill();
      context.fillStyle = '#091d1b';
      context.fillRect(x - 4, base - 7, 8, 135);
    }
  } else {
    context.fillStyle = '#e4dfca';
    context.beginPath();
    context.arc(680, 210, 54, 0, Math.PI * 2);
    context.fill();
    const back = preset.theme === 'sunset' ? '#693346' : '#285361';
    const middleLand = preset.theme === 'sunset' ? '#352538' : '#173746';
    const front = '#0d1d29';
    drawMountainLayer(context, 110 + index, 422, 122, back, 960, 600);
    drawMountainLayer(context, 225 + index, 488, 99, middleLand, 960, 600);
    drawMountainLayer(context, 332 + index, 540, 70, front, 960, 600);
  }

  for (let star = 0; star < 250; star += 1) {
    const alpha = 0.08 + random() * 0.45;
    context.fillStyle = `rgba(220, 246, 230, ${alpha})`;
    context.fillRect(random() * 960, random() * 430, random() > 0.94 ? 2 : 1, random() > 0.94 ? 2 : 1);
  }
  const vignette = context.createLinearGradient(0, 0, 0, 600);
  vignette.addColorStop(0, 'rgba(5, 10, 16, .28)');
  vignette.addColorStop(0.5, 'transparent');
  vignette.addColorStop(1, 'rgba(5, 10, 16, .3)');
  context.fillStyle = vignette;
  context.fillRect(0, 0, 960, 600);

  const texture = new THREE.CanvasTexture(art);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  return { texture, art };
}

function sampleDepthField(source) {
  const width = 72;
  const height = 48;
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = width;
  sampleCanvas.height = height;
  const context = sampleCanvas.getContext('2d', { willReadFrequently: true });
  try {
    context.drawImage(source, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    const values = new Float32Array(width * height);
    for (let index = 0; index < values.length; index += 1) {
      const offset = index * 4;
      const luminance = (pixels[offset] * 0.2126 + pixels[offset + 1] * 0.7152 + pixels[offset + 2] * 0.0722) / 255;
      values[index] = luminance;
    }
    return { values, width, height };
  } catch {
    return null;
  }
}

function depthAt(item, u, v) {
  const field = item.depthField;
  if (!field) return 0.5;
  const x = Math.round(THREE.MathUtils.clamp(u, 0, 1) * (field.width - 1));
  const y = Math.round((1 - THREE.MathUtils.clamp(v, 0, 1)) * (field.height - 1));
  return field.values[y * field.width + x] ?? 0.5;
}

function corridorCenter(distance) {
  return new THREE.Vector3(
    Math.sin(distance * 0.038) * 5.4 + Math.sin(distance * 0.105) * 0.85,
    1.35 + Math.sin(distance * 0.047) * 0.66 + Math.cos(distance * 0.12) * 0.12,
    -distance,
  );
}

function corridorFrame(distance) {
  const center = corridorCenter(distance);
  const before = corridorCenter(distance - 0.08);
  const after = corridorCenter(distance + 0.08);
  const tangent = after.sub(before).normalize();
  const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
  if (right.lengthSq() < 0.1) right.set(1, 0, 0);
  const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
  return { center, tangent, right, up };
}

function ease(value) {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function disposeWorldVisuals() {
  if (worldMesh) {
    scene.remove(worldMesh);
    worldMesh.geometry.dispose();
    const materials = Array.isArray(worldMesh.material) ? worldMesh.material : [worldMesh.material];
    materials.forEach((material) => material.dispose());
    worldMesh = null;
  }
  if (worldDetails) {
    worldDetails.traverse((object) => {
      object.geometry?.dispose();
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
    scene.remove(worldDetails);
    worldDetails = null;
  }
}

function makeTunnelGeometry(items) {
  const axialSegments = 26;
  const radialSegments = 72;
  const positions = [];
  const uvs = [];
  const indices = [];
  const geometry = new THREE.BufferGeometry();
  segmentLength = 16;
  worldLength = Math.max(24, items.length * segmentLength);

  items.forEach((item, itemIndex) => {
    const vertexOffset = positions.length / 3;
    const groupStart = indices.length;
    for (let row = 0; row <= axialSegments; row += 1) {
      const along = row / axialSegments;
      const distance = (itemIndex + along) * segmentLength;
      const frame = corridorFrame(distance);
      const roomCurve = Math.sin(Math.PI * along) ** 2;
      const baseRadiusX = 5.25 + roomCurve * (1.6 + (itemIndex % 3) * 0.22);
      const baseRadiusY = 3.45 + roomCurve * 0.94;
      const edgeBlend = ease(along / 0.13) * ease((1 - along) / 0.13);

      for (let column = 0; column <= radialSegments; column += 1) {
        const around = column / radialSegments;
        const angle = around * Math.PI * 2;
        const relief = (depthAt(item, along, 1 - around) - 0.5) * 0.92 * edgeBlend;
        const radiusX = baseRadiusX + relief;
        const radiusY = baseRadiusY + relief * 0.68;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const point = frame.center.clone()
          .addScaledVector(frame.right, cos * radiusX)
          .addScaledVector(frame.up, sin * radiusY);
        positions.push(point.x, point.y, point.z);
        // The photo/video spans the length of the passage and wraps around its cross-section.
        uvs.push(along, 1 - around);
      }
    }

    const rowSize = radialSegments + 1;
    for (let row = 0; row < axialSegments; row += 1) {
      for (let column = 0; column < radialSegments; column += 1) {
        const a = vertexOffset + row * rowSize + column;
        const b = a + rowSize;
        const c = b + 1;
        const d = a + 1;
        indices.push(a, b, d, b, c, d);
      }
    }
    geometry.addGroup(groupStart, indices.length - groupStart, itemIndex);
  });

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function addTubeDetailPaths(group) {
  const floorPoints = [];
  const leftRailPoints = [];
  const rightRailPoints = [];
  const steps = Math.max(80, Math.ceil(worldLength * 1.8));
  for (let index = 0; index <= steps; index += 1) {
    const distance = (index / steps) * worldLength;
    const frame = corridorFrame(distance);
    const floor = frame.center.clone().addScaledVector(frame.up, -2.35);
    floorPoints.push(floor);
    leftRailPoints.push(floor.clone().addScaledVector(frame.right, -2.55));
    rightRailPoints.push(floor.clone().addScaledVector(frame.right, 2.55));
  }
  const curves = [
    { points: floorPoints, color: 0x8ef8dc, radius: 0.032, opacity: 0.56 },
    { points: leftRailPoints, color: 0x57b9c8, radius: 0.022, opacity: 0.33 },
    { points: rightRailPoints, color: 0x57b9c8, radius: 0.022, opacity: 0.33 },
  ];
  curves.forEach(({ points, color, radius, opacity }) => {
    const curve = new THREE.CatmullRomCurve3(points);
    const rail = new THREE.Mesh(
      new THREE.TubeGeometry(curve, steps, radius, 7, false),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    group.add(rail);
  });
}

function buildTunnelDetails(items) {
  const group = new THREE.Group();
  const axis = new THREE.Vector3(0, 0, 1);
  const baseRingGeometry = new THREE.TorusGeometry(1, 0.042, 7, 88);
  const accentRingGeometry = new THREE.TorusGeometry(1, 0.018, 5, 88);

  for (let boundary = 0; boundary <= items.length; boundary += 1) {
    const distance = boundary * segmentLength;
    const frame = corridorFrame(distance);
    const ring = new THREE.Mesh(
      baseRingGeometry,
      new THREE.MeshBasicMaterial({ color: 0x6ed8c4, transparent: true, opacity: 0.29, depthWrite: false }),
    );
    ring.position.copy(frame.center);
    ring.quaternion.setFromUnitVectors(axis, frame.tangent);
    ring.scale.set(5.28, 3.5, 1);
    group.add(ring);
  }

  items.forEach((item, index) => {
    const middle = (index + 0.5) * segmentLength;
    const frame = corridorFrame(middle);
    const color = item.accent ?? 0x81e9d0;
    const arch = new THREE.Mesh(
      accentRingGeometry,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    arch.position.copy(frame.center);
    arch.quaternion.setFromUnitVectors(axis, frame.tangent);
    arch.scale.set(6.7, 4.35, 1);
    group.add(arch);

    const light = new THREE.PointLight(color, 7, 25, 1.7);
    light.position.copy(frame.center);
    light.position.addScaledVector(frame.up, 0.75);
    group.add(light);

    const beacon = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.15, 1),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending }),
    );
    beacon.position.copy(frame.center).addScaledVector(frame.up, 2.25);
    group.add(beacon);
    item.beacon = beacon;
  });

  addTubeDetailPaths(group);
  scene.add(group);
  return group;
}

function buildConnectedWorld() {
  if (!mediaItems.length) return;
  disposeWorldVisuals();

  const geometry = makeTunnelGeometry(mediaItems);
  const materials = mediaItems.map((item) => new THREE.MeshStandardMaterial({
    map: item.texture,
    emissive: new THREE.Color(0x252c30),
    emissiveMap: item.texture,
    emissiveIntensity: 0.22,
    roughness: 0.92,
    metalness: 0.025,
    side: THREE.DoubleSide,
  }));
  worldMesh = new THREE.Mesh(geometry, materials);
  worldMesh.frustumCulled = false;
  worldMesh.userData.mediaItems = mediaItems;
  scene.add(worldMesh);
  worldDetails = buildTunnelDetails(mediaItems);
}

function scheduleWorldBuild() {
  window.clearTimeout(worldBuildTimer);
  worldBuildTimer = window.setTimeout(() => {
    if (mediaItems.length) buildConnectedWorld();
  }, 180);
}

function clearMediaItems(revokeUserFiles = false) {
  window.clearTimeout(worldBuildTimer);
  disposeWorldVisuals();
  mediaItems.splice(0).forEach((item) => {
    if (item.video) {
      item.video.pause();
      item.video.removeAttribute('src');
      item.video.load();
    }
    if (revokeUserFiles && item.url) URL.revokeObjectURL(item.url);
    item.texture?.dispose();
  });
  currentSelection = null;
  closeInspector();
}

function createDemoWorld() {
  demoPresets.forEach((preset, index) => {
    const { texture, art } = makeDemoArtwork(preset, index);
    mediaItems.push({
      name: preset.name,
      type: preset.type,
      kindLabel: preset.kindLabel,
      isDemo: true,
      size: null,
      dimensions: '960 × 600',
      aspect: art.width / art.height,
      url: null,
      previewUrl: art.toDataURL('image/jpeg', 0.86),
      texture,
      video: null,
      depthField: sampleDepthField(art),
      accent: new THREE.Color(preset.colors[1]).getHex(),
    });
  });
  updateMediaCount();
  buildConnectedWorld();
  resetCamera(false);
}

function updateMediaCount() {
  const count = String(mediaItems.length).padStart(2, '0');
  if (worldIsUserCreated) {
    mediaCount.innerHTML = `MEDIJI V SVETU <span class="count-separator">/</span> <b>${count}</b>`;
    worldReadout.textContent = 'TVOJ SVET';
  } else {
    mediaCount.innerHTML = `DEMO SVET <span class="count-separator">/</span> <b>${count}</b>`;
    worldReadout.textContent = 'DEMO SVET';
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes > 10 * 1024 * 1024 ? 0 : 1)} MB`;
}

function showInspector(item) {
  if (!item) return;
  currentSelection = item;
  const preview = document.querySelector('#inspector-preview');
  preview.querySelectorAll('video').forEach((video) => video.pause());
  preview.replaceChildren();
  preview.style.backgroundImage = '';

  if (item.type === 'video' && item.url) {
    const video = document.createElement('video');
    video.src = item.url;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.autoplay = true;
    video.setAttribute('aria-label', `Predogled videa ${item.name}`);
    preview.append(video);
    video.play().catch(() => {});
  } else if (item.previewUrl || item.url) {
    const image = document.createElement('img');
    image.src = item.previewUrl || item.url;
    image.alt = item.name;
    preview.append(image);
  }

  document.querySelector('#inspector-kind').textContent = item.isDemo
    ? 'VZORČNI MEDIJ V POVEZANEM SVETU'
    : (item.type === 'video' ? 'VIDEO V 3D POKRAJINI' : 'FOTOGRAFIJA V 3D POKRAJINI');
  document.querySelector('#inspector-name').textContent = item.name;
  const specs = [item.dimensions, item.size ? formatBytes(item.size) : ''].filter(Boolean).join('  ·  ');
  document.querySelector('#inspector-detail').textContent = item.isDemo
    ? 'Ta motiv je vgrajen v neprekinjeno steno prostora. Dodaj svoje medije in svet se bo sestavil na novo.'
    : (specs ? `${specs} · tekstura in relief sta vdelana v povezano okolje.` : 'Tekstura in relief sta vdelana v povezano okolje.');
  inspector.classList.add('is-open');
  inspector.setAttribute('aria-hidden', 'false');
}

function closeInspector() {
  document.querySelectorAll('#inspector-preview video').forEach((video) => video.pause());
  inspector.classList.remove('is-open');
  inspector.setAttribute('aria-hidden', 'true');
  currentSelection = null;
}

function showToast(message, duration = 3200) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), duration);
}

function setProcessing(isProcessing, message = 'Sestavljam povezan 3D svet …') {
  document.querySelector('#processing-label').textContent = message;
  processing.classList.toggle('is-visible', isProcessing);
  processing.setAttribute('aria-hidden', String(!isProcessing));
}

function resetCamera(showMessage = true) {
  const start = corridorFrame(4.5);
  camera.position.copy(start.center);
  yaw = Math.atan2(-start.tangent.x, -start.tangent.z);
  pitch = 0;
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  updateCompass();
  closeInspector();
  if (showMessage) showToast('Vrnjen si na začetek povezanega sveta.');
}

function getMediaType(file) {
  const mimeType = (file.type || '').toLowerCase();
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (mimeType.startsWith('video/') || ['mp4', 'mov', 'm4v', 'webm', 'ogv'].includes(extension)) return 'video';
  if (mimeType.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'heic', 'heif'].includes(extension)) return 'image';
  return null;
}

function makeUserItem(file, itemIndex) {
  const url = URL.createObjectURL(file);
  const type = getMediaType(file);
  const item = {
    name: file.name.replace(/\.[^.]+$/, '') || file.name,
    originalName: file.name,
    type,
    kindLabel: type === 'video' ? 'VIDEO' : 'FOTOGRAFIJA',
    isDemo: false,
    size: file.size,
    dimensions: null,
    aspect: 1.6,
    url,
    previewUrl: url,
    texture: null,
    video: null,
    depthField: null,
    accent: itemIndex % 3 === 0 ? 0x8ff5d9 : itemIndex % 3 === 1 ? 0x81c8e0 : 0xc6a8f0,
  };

  if (type === 'video') {
    const video = document.createElement('video');
    video.src = url;
    video.muted = true;
    video.loop = true;
    video.autoplay = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.addEventListener('loadeddata', () => {
      item.dimensions = `${video.videoWidth} × ${video.videoHeight}`;
      item.aspect = video.videoWidth / video.videoHeight || 1.6;
      item.depthField = sampleDepthField(video);
      scheduleWorldBuild();
      if (currentSelection === item) showInspector(item);
    }, { once: true });
    video.addEventListener('error', () => showToast(`Videa »${item.name}« ni bilo mogoče prebrati.`), { once: true });
    item.video = video;
    item.texture = new THREE.VideoTexture(video);
    item.texture.colorSpace = THREE.SRGBColorSpace;
    item.texture.minFilter = THREE.LinearFilter;
    item.texture.magFilter = THREE.LinearFilter;
    item.texture.generateMipmaps = false;
    video.play().catch(() => {});
  } else {
    const loader = new THREE.TextureLoader();
    item.texture = loader.load(
      url,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
        const image = texture.image;
        if (image?.naturalWidth && image?.naturalHeight) {
          item.dimensions = `${image.naturalWidth} × ${image.naturalHeight}`;
          item.aspect = image.naturalWidth / image.naturalHeight;
          item.depthField = sampleDepthField(image);
          scheduleWorldBuild();
          if (currentSelection === item) showInspector(item);
        }
      },
      undefined,
      () => showToast(`Datoteke »${item.name}« ni bilo mogoče odpreti.`),
    );
    item.texture.colorSpace = THREE.SRGBColorSpace;
  }

  mediaItems.push(item);
}

function processFiles(fileList) {
  const files = Array.from(fileList ?? []);
  if (!files.length) return;
  const accepted = files.filter((file) => getMediaType(file) !== null);
  const rejected = files.length - accepted.length;
  if (!accepted.length) {
    showToast('Izberi fotografije ali videe (JPG, PNG, MP4, MOV …).');
    return;
  }

  if (!worldIsUserCreated) {
    clearMediaItems(false);
    worldIsUserCreated = true;
    welcomeCard.classList.add('has-media');
    document.querySelector('#drop-title').textContent = 'Dodaj še medije';
    document.querySelector('#drop-subtitle').textContent = 'ali izberi nove datoteke';
  }

  setProcessing(true, 'Medije povezujem v en neprekinjen svet …');
  statusLabel.textContent = 'SESTAVLJAM POVEZANO OKOLJE';
  accepted.forEach((file) => makeUserItem(file, mediaItems.length));
  updateMediaCount();
  scheduleWorldBuild();

  window.setTimeout(() => {
    setProcessing(false);
    statusLabel.textContent = 'TVOJ POVEZAN SVET JE PRIPRAVLJEN';
    const count = accepted.length;
    const summary = count === 1
      ? '1 medij je vgrajen'
      : count === 2
        ? '2 medija sta vgrajena'
        : count < 5
          ? `${count} mediji so vgrajeni`
          : `${count} medijev je vgrajenih`;
    showToast(`${summary} v povezan 3D prostor — razišči ga.`);
  }, 1050);

  if (rejected > 0) {
    window.setTimeout(() => showToast(`${rejected} datotek ni bilo mogoče uporabiti kot fotografije ali videe.`, 3600), 1500);
  }
}

function openFilePicker() {
  fileInput.click();
}

dropzone.addEventListener('click', openFilePicker);
document.querySelector('#header-upload').addEventListener('click', openFilePicker);
fileInput.addEventListener('change', (event) => {
  processFiles(event.target.files);
  fileInput.value = '';
});

document.querySelector('#close-inspector').addEventListener('click', closeInspector);
document.querySelector('#reset-view').addEventListener('click', () => resetCamera(true));

function isFileDrag(event) {
  return event.dataTransfer && Array.from(event.dataTransfer.types ?? []).includes('Files');
}
window.addEventListener('dragenter', (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  dragCounter += 1;
  dragOverlay.classList.add('is-visible');
  dragOverlay.setAttribute('aria-hidden', 'false');
  dropzone.classList.add('is-over');
});
window.addEventListener('dragover', (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
});
window.addEventListener('dragleave', (event) => {
  if (!isFileDrag(event)) return;
  dragCounter = Math.max(0, dragCounter - 1);
  if (dragCounter === 0) {
    dragOverlay.classList.remove('is-visible');
    dragOverlay.setAttribute('aria-hidden', 'true');
    dropzone.classList.remove('is-over');
  }
});
window.addEventListener('drop', (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  dragCounter = 0;
  dragOverlay.classList.remove('is-visible');
  dragOverlay.setAttribute('aria-hidden', 'true');
  dropzone.classList.remove('is-over');
  processFiles(event.dataTransfer.files);
});

function updateCompass() {
  compassNeedle.style.transform = `rotate(${(-yaw * 180) / Math.PI}deg)`;
}

function updateLook() {
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  updateCompass();
}

canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  isPointerDown = true;
  pointerMoved = false;
  dragDepth = 0;
  pointerStart = { x: event.clientX, y: event.clientY };
  lastPointer = { x: event.clientX, y: event.clientY };
  canvas.classList.add('is-dragging');
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (!isPointerDown) return;
  const dx = event.clientX - lastPointer.x;
  const dy = event.clientY - lastPointer.y;
  dragDepth += Math.abs(dx) + Math.abs(dy);
  if (dragDepth > 4) pointerMoved = true;
  if (pointerMoved) {
    yaw -= dx * 0.0032;
    pitch = THREE.MathUtils.clamp(pitch - dy * 0.0026, -1.2, 1.2);
    updateLook();
  }
  lastPointer = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener('pointerup', (event) => {
  if (!isPointerDown) return;
  isPointerDown = false;
  canvas.classList.remove('is-dragging');
  try { canvas.releasePointerCapture(event.pointerId); } catch { /* Pointer was already released. */ }
  const movedFromStart = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  if (movedFromStart < 6 && !pointerMoved && worldMesh) {
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const intersections = raycaster.intersectObject(worldMesh, false);
    const hit = intersections[0];
    if (hit?.face) {
      const item = mediaItems[hit.face.materialIndex];
      if (item) showInspector(item);
    } else {
      closeInspector();
    }
  }
});
canvas.addEventListener('pointercancel', () => {
  isPointerDown = false;
  pointerMoved = false;
  canvas.classList.remove('is-dragging');
});
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  camera.position.addScaledVector(forward, THREE.MathUtils.clamp(event.deltaY * 0.008, -5, 5));
}, { passive: false });

window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  const key = event.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
    movementKeys.add(key);
    event.preventDefault();
  }
  if (key === 'escape') closeInspector();
  if (key === 'r' && !event.ctrlKey && !event.metaKey) resetCamera(true);
});
window.addEventListener('keyup', (event) => movementKeys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => movementKeys.clear());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) movementKeys.clear();
});

function moveCamera(deltaSeconds) {
  const direction = new THREE.Vector3();
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const speed = movementKeys.has('shift') ? 10 : 5.1;
  if (movementKeys.has('w') || movementKeys.has('arrowup')) direction.add(forward);
  if (movementKeys.has('s') || movementKeys.has('arrowdown')) direction.sub(forward);
  if (movementKeys.has('d') || movementKeys.has('arrowright')) direction.add(right);
  if (movementKeys.has('a') || movementKeys.has('arrowleft')) direction.sub(right);
  if (direction.lengthSq() > 0) {
    direction.normalize();
    camera.position.addScaledVector(direction, speed * deltaSeconds);
  }
  if (movementKeys.has('e')) camera.position.y += speed * deltaSeconds;
  if (movementKeys.has('q')) camera.position.y -= speed * deltaSeconds;
}

function updateScene(time, deltaSeconds) {
  moveCamera(deltaSeconds);
  if (atmosphere) {
    atmosphere.stars.rotation.y = Math.sin(time * 0.022) * 0.025;
    atmosphere.dust.rotation.y = time * 0.0012;
  }
  if (worldDetails) {
    worldDetails.children.forEach((object) => {
      if (object.isMesh && object.geometry.type === 'IcosahedronGeometry') {
        object.rotation.y += deltaSeconds * 0.12;
        object.rotation.x += deltaSeconds * 0.06;
      }
    });
  }
  if (time - lastUiUpdate > 0.22) {
    lastUiUpdate = time;
    const x = Math.round(camera.position.x);
    const y = Math.round(camera.position.y);
    const z = Math.round(-camera.position.z);
    positionReadout.textContent = `${x}, ${y}, ${z}`;
  }
}

function render() {
  const deltaSeconds = Math.min(clock.getDelta(), 0.05);
  updateScene(clock.elapsedTime, deltaSeconds);
  renderer.render(scene, camera);
  requestAnimationFrame(render);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

createDemoWorld();
render();
