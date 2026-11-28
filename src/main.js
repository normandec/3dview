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
scene.fog = new THREE.FogExp2(0x091217, 0.0085);

const camera = new THREE.PerspectiveCamera(61, window.innerWidth / window.innerHeight, 0.08, 260);
camera.position.set(0, 1.55, 13.5);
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
renderer.toneMappingExposure = 1.08;
renderer.setClearColor(0x080d12, 1);

const ambient = new THREE.HemisphereLight(0xa7d9d1, 0x09111b, 1.35);
scene.add(ambient);
const keyLight = new THREE.PointLight(0x72f4ce, 28, 52, 1.7);
keyLight.position.set(3, 7, 5);
scene.add(keyLight);
const farLight = new THREE.PointLight(0x3b81bf, 32, 75, 2);
farLight.position.set(-9, 6, -28);
scene.add(farLight);

const mediaEntries = [];
const movementKeys = new Set();
const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let yaw = 0;
let pitch = 0;
let isPointerDown = false;
let pointerMoved = false;
let pointerStart = { x: 0, y: 0 };
let lastPointer = { x: 0, y: 0 };
let dragDepth = 0;
let toastTimer;
let dragCounter = 0;
let worldIsUserCreated = false;
let currentSelection = null;
let lastUiUpdate = 0;

const demoPresets = [
  { name: 'MODRA URA', theme: 'alpine', type: 'SLIKA', subtitle: '01  /  MODRA URA', colors: ['#17414d', '#56b5a4', '#e7d8bd'] },
  { name: 'MESTO OB POLNOČI', theme: 'city', type: 'SLIKA', subtitle: '02  /  NOČNI TOK', colors: ['#151c4c', '#7254aa', '#fd9b96'] },
  { name: 'ZADNJA SVETLOBA', theme: 'sunset', type: 'VIDEO', subtitle: '03  /  ZADNJA SVETLOBA', colors: ['#451b3c', '#ed785d', '#ffd59b'] },
  { name: 'TIŠINA NA MORJU', theme: 'sea', type: 'VIDEO', subtitle: '04  /  TIŠINA NA MORJU', colors: ['#0d364a', '#2c96a0', '#c7ded0'] },
  { name: 'GOZD MED ZVEZDAMI', theme: 'forest', type: 'SLIKA', subtitle: '05  /  NOČNI GOZD', colors: ['#122d2a', '#387d68', '#d5cc9c'] },
  { name: 'ODPRTI HORIZONT', theme: 'horizon', type: 'SLIKA', subtitle: '06  /  ODPRTI HORIZONT', colors: ['#172a42', '#559bb0', '#cfdfd3'] },
];

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function buildAtmosphere() {
  const random = seededRandom(24);
  const starCount = 3200;
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const colorA = new THREE.Color(0x8dcfc6);
  const colorB = new THREE.Color(0xc1d9ed);
  const colorC = new THREE.Color(0xf1c2a0);

  for (let i = 0; i < starCount; i += 1) {
    const radius = 34 + random() * 105;
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    positions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
    positions[i * 3 + 1] = Math.cos(phi) * radius * 0.75;
    positions[i * 3 + 2] = -8 + Math.sin(phi) * Math.sin(theta) * radius - random() * 48;
    const chosen = random() > 0.86 ? colorC : random() > 0.48 ? colorB : colorA;
    const fade = 0.3 + random() * 0.6;
    colors[i * 3] = chosen.r * fade;
    colors[i * 3 + 1] = chosen.g * fade;
    colors[i * 3 + 2] = chosen.b * fade;
  }

  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({
    size: 0.075,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  }));
  scene.add(stars);

  const dustCount = 1500;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustColors = new Float32Array(dustCount * 3);
  const mint = new THREE.Color(0x8ef4d7);
  const blue = new THREE.Color(0x7cbed2);
  for (let i = 0; i < dustCount; i += 1) {
    const x = (random() - 0.5) * 37;
    const y = (random() - 0.5) * 19;
    const z = -random() * 150 + 9;
    dustPositions.set([x, y, z], i * 3);
    const color = random() > 0.55 ? mint : blue;
    const strength = 0.11 + random() * 0.3;
    dustColors[i * 3] = color.r * strength;
    dustColors[i * 3 + 1] = color.g * strength;
    dustColors[i * 3 + 2] = color.b * strength;
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeometry.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({
    size: 0.12,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  scene.add(dust);

  const floor = new THREE.GridHelper(260, 130, 0x328f86, 0x20464e);
  floor.position.set(0, -3.65, -56);
  floor.material.transparent = true;
  floor.material.opacity = 0.17;
  floor.material.depthWrite = false;
  scene.add(floor);

  const pathPoints = [];
  for (let step = 0; step <= 220; step += 1) {
    const z = 14 - step * 0.72;
    const x = Math.sin(step * 0.045) * 2.1;
    pathPoints.push(new THREE.Vector3(x, -3.61, z));
  }
  const path = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pathPoints),
    new THREE.LineBasicMaterial({ color: 0x73e1c4, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  scene.add(path);

  const portalGroup = new THREE.Group();
  for (let i = 0; i < 9; i += 1) {
    const z = -12 - i * 17;
    const radius = 7.4 + (i % 3) * 1.7;
    const color = i % 3 === 0 ? 0x6ee6c6 : i % 3 === 1 ? 0x65b5d0 : 0xb37cce;
    const portal = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.014, 5, 120),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false }),
    );
    portal.position.set(Math.sin(i * 0.82) * 2.1, 1.45 + Math.cos(i * 0.9) * 0.75, z);
    portal.rotation.y = Math.sin(i * 0.5) * 0.2;
    portal.rotation.z = Math.cos(i * 0.62) * 0.08;
    portalGroup.add(portal);

    const inner = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.81, 0.006, 4, 100),
      new THREE.MeshBasicMaterial({ color: 0x84dacf, transparent: true, opacity: 0.08, depthWrite: false }),
    );
    inner.position.copy(portal.position);
    inner.rotation.copy(portal.rotation);
    portalGroup.add(inner);
  }
  scene.add(portalGroup);

  const railMaterial = new THREE.MeshBasicMaterial({ color: 0x5dafa3, transparent: true, opacity: 0.24, depthWrite: false });
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 170), railMaterial);
    rail.position.set(side * 8.6, -3.56, -67);
    scene.add(rail);
  }

  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 128;
  haloCanvas.height = 128;
  const haloContext = haloCanvas.getContext('2d');
  const haloGradient = haloContext.createRadialGradient(64, 64, 0, 64, 64, 64);
  haloGradient.addColorStop(0, 'rgba(122,255,221,.38)');
  haloGradient.addColorStop(0.25, 'rgba(68,202,194,.12)');
  haloGradient.addColorStop(1, 'rgba(26,103,123,0)');
  haloContext.fillStyle = haloGradient;
  haloContext.fillRect(0, 0, 128, 128);
  const haloTexture = new THREE.CanvasTexture(haloCanvas);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.52 }));
  halo.position.set(0, 4, -28);
  halo.scale.set(24, 24, 1);
  scene.add(halo);

  return { stars, dust, portalGroup, halo };
}

const atmosphere = buildAtmosphere();

function drawMountainLayer(context, seed, baseY, amplitude, color, width, height) {
  const random = seededRandom(seed);
  context.beginPath();
  context.moveTo(0, height);
  context.lineTo(0, baseY);
  let x = 0;
  while (x < width) {
    x += 38 + random() * 84;
    const y = baseY - random() * amplitude;
    context.lineTo(Math.min(x, width), y);
  }
  context.lineTo(width, height);
  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function makeDemoArtwork(preset, index) {
  const artwork = document.createElement('canvas');
  artwork.width = 960;
  artwork.height = 610;
  const context = artwork.getContext('2d');
  const [top, middle, accent] = preset.colors;
  const random = seededRandom(92 + index * 83);
  const sky = context.createLinearGradient(0, 0, 0, artwork.height);
  sky.addColorStop(0, top);
  sky.addColorStop(0.58, middle);
  sky.addColorStop(1, '#101922');
  context.fillStyle = sky;
  context.fillRect(0, 0, artwork.width, artwork.height);

  const glow = context.createRadialGradient(675, 225, 8, 675, 225, 395);
  glow.addColorStop(0, `${accent}60`);
  glow.addColorStop(1, 'transparent');
  context.fillStyle = glow;
  context.fillRect(0, 0, artwork.width, artwork.height);

  if (preset.theme === 'city') {
    const moon = context.createRadialGradient(690, 165, 10, 690, 165, 104);
    moon.addColorStop(0, '#ffd7bb');
    moon.addColorStop(0.24, '#ef9fb0');
    moon.addColorStop(1, 'rgba(239,159,176,0)');
    context.fillStyle = moon;
    context.fillRect(560, 35, 260, 260);
    context.fillStyle = '#f1c6bd';
    context.beginPath();
    context.arc(690, 165, 46, 0, Math.PI * 2);
    context.fill();
    for (let building = 0; building < 25; building += 1) {
      const x = building * 41 - 10;
      const h = 95 + random() * 165;
      context.fillStyle = building % 3 === 0 ? '#17223c' : '#101b2b';
      context.fillRect(x, 445 - h, 33, h + 165);
      context.fillStyle = `rgba(255, ${190 + Math.floor(random() * 45)}, 149, .55)`;
      for (let wy = 465 - h; wy < 545; wy += 25) {
        for (let wx = x + 7; wx < x + 28; wx += 12) {
          if (random() > 0.48) context.fillRect(wx, wy, 3, 7);
        }
      }
    }
    context.fillStyle = 'rgba(40, 136, 149, .28)';
    context.fillRect(0, 477, 960, 133);
    context.fillStyle = 'rgba(248, 151, 139, .2)';
    context.fillRect(0, 512, 960, 3);
  } else if (preset.theme === 'sea') {
    const sun = context.createRadialGradient(650, 225, 9, 650, 225, 162);
    sun.addColorStop(0, '#f2e1bd');
    sun.addColorStop(0.2, '#c9ded0');
    sun.addColorStop(1, 'rgba(201,222,208,0)');
    context.fillStyle = sun;
    context.fillRect(450, 25, 410, 360);
    context.fillStyle = 'rgba(229, 219, 191, .78)';
    context.beginPath();
    context.arc(650, 220, 54, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#092a3b';
    context.fillRect(0, 366, 960, 244);
    for (let row = 0; row < 15; row += 1) {
      const y = 384 + row * 16;
      context.beginPath();
      for (let x = 0; x <= 960; x += 18) {
        const waveY = y + Math.sin(x * 0.015 + row * 0.62) * (3 + row * 0.17);
        if (x === 0) context.moveTo(x, waveY);
        else context.lineTo(x, waveY);
      }
      context.strokeStyle = `rgba(118, 211, 198, ${0.23 - row * 0.009})`;
      context.lineWidth = row % 4 === 0 ? 2 : 1;
      context.stroke();
    }
  } else if (preset.theme === 'forest') {
    const moon = context.createRadialGradient(682, 154, 5, 682, 154, 133);
    moon.addColorStop(0, 'rgba(220, 222, 177, .92)');
    moon.addColorStop(1, 'rgba(220, 222, 177, 0)');
    context.fillStyle = moon;
    context.fillRect(500, 0, 360, 330);
    for (let tree = 0; tree < 32; tree += 1) {
      const x = tree * 35 + random() * 20;
      const h = 145 + random() * 210;
      const base = 480 + random() * 40;
      context.fillStyle = tree % 2 ? '#0d2925' : '#15372f';
      context.beginPath();
      context.moveTo(x, base - h);
      context.lineTo(x - 58, base + 20);
      context.lineTo(x + 53, base + 20);
      context.closePath();
      context.fill();
      context.fillStyle = '#0b1f1d';
      context.fillRect(x - 4, base - 13, 8, 155);
    }
    for (let star = 0; star < 65; star += 1) {
      context.fillStyle = `rgba(183, 249, 211, ${random() * 0.66})`;
      context.fillRect(random() * 960, random() * 390, 2, 2);
    }
  } else if (preset.theme === 'horizon') {
    const sun = context.createRadialGradient(660, 260, 8, 660, 260, 175);
    sun.addColorStop(0, '#f8dcbb');
    sun.addColorStop(0.2, '#7caeaf');
    sun.addColorStop(1, 'rgba(124,174,175,0)');
    context.fillStyle = sun;
    context.fillRect(430, 30, 430, 410);
    context.fillStyle = '#cde2db';
    context.beginPath();
    context.arc(660, 247, 52, 0, Math.PI * 2);
    context.fill();
    drawMountainLayer(context, 101 + index, 412, 85, '#2f5260', 960, 610);
    drawMountainLayer(context, 206 + index, 476, 105, '#183746', 960, 610);
    drawMountainLayer(context, 307 + index, 524, 70, '#101f2d', 960, 610);
  } else if (preset.theme === 'sunset') {
    const sun = context.createRadialGradient(676, 289, 7, 676, 289, 215);
    sun.addColorStop(0, '#ffe0aa');
    sun.addColorStop(0.24, '#f99b78');
    sun.addColorStop(1, 'rgba(249,155,120,0)');
    context.fillStyle = sun;
    context.fillRect(420, 20, 480, 470);
    context.fillStyle = '#ffce9c';
    context.beginPath();
    context.arc(676, 285, 64, 0, Math.PI * 2);
    context.fill();
    drawMountainLayer(context, 308 + index, 426, 125, '#6b3548', 960, 610);
    drawMountainLayer(context, 412 + index, 493, 95, '#342336', 960, 610);
    drawMountainLayer(context, 515 + index, 546, 61, '#121e29', 960, 610);
  } else {
    const moon = context.createRadialGradient(686, 190, 7, 686, 190, 166);
    moon.addColorStop(0, '#dbd9c7');
    moon.addColorStop(0.22, '#92d4ca');
    moon.addColorStop(1, 'rgba(146,212,202,0)');
    context.fillStyle = moon;
    context.fillRect(475, 0, 420, 400);
    context.fillStyle = '#e2dfc9';
    context.beginPath();
    context.arc(686, 186, 50, 0, Math.PI * 2);
    context.fill();
    drawMountainLayer(context, 608 + index, 431, 140, '#174251', 960, 610);
    drawMountainLayer(context, 719 + index, 492, 119, '#102b39', 960, 610);
    drawMountainLayer(context, 821 + index, 546, 72, '#0b1a27', 960, 610);
  }

  // Fine light specks and a restrained film-frame treatment make the sample world feel tactile.
  for (let i = 0; i < 235; i += 1) {
    const x = random() * artwork.width;
    const y = random() * artwork.height * 0.75;
    const alpha = 0.08 + random() * 0.48;
    context.fillStyle = `rgba(220, 249, 232, ${alpha})`;
    context.fillRect(x, y, random() > 0.93 ? 2 : 1, random() > 0.93 ? 2 : 1);
  }
  const edgeShade = context.createLinearGradient(0, 0, 0, artwork.height);
  edgeShade.addColorStop(0, 'rgba(3, 9, 15, .23)');
  edgeShade.addColorStop(0.42, 'transparent');
  edgeShade.addColorStop(1, 'rgba(3, 8, 13, .48)');
  context.fillStyle = edgeShade;
  context.fillRect(0, 0, artwork.width, artwork.height);
  context.strokeStyle = 'rgba(226, 255, 241, .18)';
  context.lineWidth = 2;
  context.strokeRect(17, 17, artwork.width - 34, artwork.height - 34);

  const texture = new THREE.CanvasTexture(artwork);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  return { texture, artwork };
}

function makeLabelTexture(item, index) {
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 768;
  labelCanvas.height = 112;
  const context = labelCanvas.getContext('2d');
  context.clearRect(0, 0, 768, 112);
  context.fillStyle = 'rgba(167, 255, 228, .8)';
  context.font = '500 17px monospace';
  context.textBaseline = 'middle';
  context.fillText(`${String(index + 1).padStart(2, '0')}   /   ${item.kindLabel}`, 2, 30);
  context.fillStyle = '#e7f2ee';
  context.font = '600 30px sans-serif';
  const label = item.name.toUpperCase();
  context.fillText(label, 2, 77, 690);
  const texture = new THREE.CanvasTexture(labelCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function mediaPosition(index) {
  // Golden-angle distribution creates a readable spiral path without separating photos and video into silos.
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const radius = 4.65 + (index % 4) * 0.55;
  const angle = index * goldenAngle + 0.18;
  const x = Math.cos(angle) * radius;
  const y = 1.15 + Math.sin(index * 0.72 + 0.35) * 2.05;
  const z = -2.4 - index * 4.25;
  const facing = Math.atan2(-x, 13.5 - z);
  return { x, y, z, facing, roll: Math.sin(index * 1.21) * 0.028 };
}

function cardDimensions(aspect = 1.59) {
  const safeAspect = THREE.MathUtils.clamp(Number(aspect) || 1.59, 0.52, 2.45);
  const width = Math.min(3.15, 2.1 * safeAspect);
  return { width, height: width / safeAspect };
}

function resizeMediaCard(entry) {
  const { width, height } = cardDimensions(entry.item.aspect);
  entry.width = width;
  entry.height = height;
  entry.aura.geometry.dispose();
  entry.aura.geometry = new THREE.PlaneGeometry(width + 0.64, height + 0.64);
  entry.backing.geometry.dispose();
  entry.backing.geometry = new THREE.BoxGeometry(width + 0.16, height + 0.16, 0.105);
  entry.image.geometry.dispose();
  entry.image.geometry = new THREE.PlaneGeometry(width, height);
  entry.frame.geometry.dispose();
  entry.frame.geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(width + 0.18, height + 0.18, 0.12));
  entry.corners.forEach((corner) => {
    corner.position.x = Math.sign(corner.position.x) * (width / 2 + 0.055);
    corner.position.y = Math.sign(corner.position.y) * (height / 2 + 0.055);
  });
  entry.stem.geometry.dispose();
  entry.stem.geometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, -height / 2 - 0.12, -0.015),
    new THREE.Vector3(0, -height / 2 - 0.63, -0.015),
  ]);
  entry.marker.position.set(0, -height / 2 - 0.65, -0.015);
  entry.label.geometry.dispose();
  entry.label.geometry = new THREE.PlaneGeometry(width, 0.42);
  entry.label.position.set(-width / 2 + 0.04, -height / 2 - 0.35, 0.014);
}

function addMediaCard(item, index) {
  const position = mediaPosition(index);
  const { width, height } = cardDimensions(item.aspect);
  const root = new THREE.Group();
  root.position.set(position.x, position.y, position.z);
  root.rotation.set(0, position.facing, position.roll);
  root.userData.baseY = position.y;
  root.userData.baseRoll = position.roll;
  root.userData.phase = index * 1.17;

  const aura = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.64, height + 0.64),
    new THREE.MeshBasicMaterial({
      color: item.accent ?? 0x6ee5c6,
      transparent: true,
      opacity: 0.09,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  aura.position.z = -0.12;
  root.add(aura);

  const backing = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.16, height + 0.16, 0.105),
    new THREE.MeshStandardMaterial({
      color: 0x101d22,
      metalness: 0.69,
      roughness: 0.32,
      emissive: new THREE.Color(item.accent ?? 0x347e76).multiplyScalar(0.11),
      emissiveIntensity: 0.62,
    }),
  );
  backing.position.z = -0.065;
  root.add(backing);

  const texture = item.texture;
  const image = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture ?? null, color: texture ? 0xffffff : 0x263b40, side: THREE.FrontSide, toneMapped: false }),
  );
  image.position.z = 0.002;
  image.userData.entry = item;
  root.add(image);

  const frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(width + 0.18, height + 0.18, 0.12)),
    new THREE.LineBasicMaterial({ color: item.accent ?? 0x91f5d5, transparent: true, opacity: 0.56 }),
  );
  frame.position.z = 0;
  root.add(frame);

  const cornerMaterial = new THREE.MeshBasicMaterial({ color: item.accent ?? 0x91f5d5, transparent: true, opacity: 0.92 });
  const corners = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const corner = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.035), cornerMaterial);
      corner.position.set(sx * (width / 2 + 0.055), sy * (height / 2 + 0.055), 0.065);
      corners.push(corner);
      root.add(corner);
    }
  }

  const stem = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -height / 2 - 0.12, -0.015),
      new THREE.Vector3(0, -height / 2 - 0.63, -0.015),
    ]),
    new THREE.LineBasicMaterial({ color: item.accent ?? 0x79e6ce, transparent: true, opacity: 0.3 }),
  );
  root.add(stem);
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.14, 0.17, 32),
    new THREE.MeshBasicMaterial({ color: item.accent ?? 0x85e6ce, transparent: true, opacity: 0.44, side: THREE.DoubleSide, depthWrite: false }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.set(0, -height / 2 - 0.65, -0.015);
  root.add(marker);

  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(width, 0.42),
    new THREE.MeshBasicMaterial({ map: makeLabelTexture(item, index), transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  );
  label.position.set(-width / 2 + 0.04, -height / 2 - 0.35, 0.014);
  root.add(label);

  scene.add(root);
  const entry = { item, root, image, aura, backing, frame, corners, stem, marker, label, width, height, targetScale: 1, index, position };
  item.entry = entry;
  mediaEntries.push(entry);
  return entry;
}

function createDemoWorld() {
  demoPresets.forEach((preset, index) => {
    const artwork = makeDemoArtwork(preset, index);
    const item = {
      name: preset.name,
      type: preset.type.toLowerCase(),
      kindLabel: preset.type,
      isDemo: true,
      size: null,
      dimensions: null,
      url: null,
      previewUrl: artwork.artwork.toDataURL('image/jpeg', 0.88),
      aspect: artwork.artwork.width / artwork.artwork.height,
      texture: artwork.texture,
      video: null,
      accent: new THREE.Color(preset.colors[1]).getHex(),
      subtitle: preset.subtitle,
    };
    addMediaCard(item, index);
  });
  updateMediaCount();
}

function disposeMediaEntry(entry, revokeUrl = false) {
  if (entry.item.video) {
    entry.item.video.pause();
    entry.item.video.removeAttribute('src');
    entry.item.video.load();
  }
  if (revokeUrl && entry.item.url) URL.revokeObjectURL(entry.item.url);
  entry.root.traverse((object) => {
    object.geometry?.dispose();
    if (object.material) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        if (material.map) material.map.dispose();
        material.dispose();
      });
    }
  });
  scene.remove(entry.root);
}

function clearMediaEntries(revokeUserFiles = false) {
  mediaEntries.splice(0).forEach((entry) => disposeMediaEntry(entry, revokeUserFiles && !entry.item.isDemo));
  currentSelection = null;
  closeInspector();
}

function updateMediaCount() {
  const count = mediaEntries.length;
  const formatted = String(count).padStart(2, '0');
  if (worldIsUserCreated) {
    mediaCount.innerHTML = `MEDIJI V PROSTORU <span class="count-separator">/</span> <b>${formatted}</b>`;
    worldReadout.textContent = 'TVOJ SVET';
  } else {
    mediaCount.innerHTML = `DEMO PROSTOR <span class="count-separator">/</span> <b>${formatted}</b>`;
    worldReadout.textContent = 'DEMO SVET';
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes > 1024 * 1024 * 10 ? 0 : 1)} MB`;
}

function showInspector(item) {
  if (!item) return;
  currentSelection = item;
  const preview = document.querySelector('#inspector-preview');
  const kind = document.querySelector('#inspector-kind');
  const name = document.querySelector('#inspector-name');
  const detail = document.querySelector('#inspector-detail');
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

  kind.textContent = item.isDemo ? 'VZORČNI MOTIV' : (item.type === 'video' ? 'VIDEO' : 'FOTOGRAFIJA');
  name.textContent = item.name;
  const specs = [item.dimensions, item.size ? formatBytes(item.size) : ''].filter(Boolean).join('  ·  ');
  detail.textContent = item.isDemo
    ? 'Vzorčni medij v demonstracijskem svetu. Dodaj svoje fotografije ali videe in sestavi svojo različico.'
    : (specs ? `${specs} · vdelano neposredno v tvoj 3D prostor.` : 'Vdelano neposredno v tvoj 3D prostor.');
  inspector.classList.add('is-open');
  inspector.setAttribute('aria-hidden', 'false');
}

function closeInspector() {
  inspector.classList.remove('is-open');
  inspector.setAttribute('aria-hidden', 'true');
  currentSelection = null;
  mediaEntries.forEach((entry) => { entry.targetScale = 1; });
}

function showToast(message, duration = 3200) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), duration);
}

function setProcessing(isProcessing, message = 'Sestavljam tvoj prostor …') {
  document.querySelector('#processing-label').textContent = message;
  processing.classList.toggle('is-visible', isProcessing);
  processing.setAttribute('aria-hidden', String(!isProcessing));
}

function getImageTexture(url, item) {
  const loader = new THREE.TextureLoader();
  const texture = loader.load(
    url,
    (loaded) => {
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
      const source = loaded.image;
      if (source?.naturalWidth && source?.naturalHeight) {
        item.dimensions = `${source.naturalWidth} × ${source.naturalHeight}`;
        item.aspect = source.naturalWidth / source.naturalHeight;
        if (item.entry) resizeMediaCard(item.entry);
        if (currentSelection === item) showInspector(item);
      }
    },
    undefined,
    () => showToast(`Datoteke »${item.name}« ni bilo mogoče odpreti.`),
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function getMediaType(file) {
  const mimeType = (file.type || '').toLowerCase();
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (mimeType.startsWith('video/') || ['mp4', 'mov', 'm4v', 'webm', 'ogv'].includes(extension)) return 'video';
  if (mimeType.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'heic', 'heif'].includes(extension)) return 'image';
  return null;
}

function createFileItem(file, index) {
  const url = URL.createObjectURL(file);
  const isVideo = getMediaType(file) === 'video';
  const item = {
    name: file.name.replace(/\.[^.]+$/, '') || file.name,
    originalName: file.name,
    type: isVideo ? 'video' : 'image',
    kindLabel: isVideo ? 'VIDEO' : 'FOTOGRAFIJA',
    isDemo: false,
    size: file.size,
    dimensions: null,
    aspect: 1.59,
    url,
    previewUrl: url,
    texture: null,
    video: null,
    accent: index % 3 === 0 ? 0x8ff5d9 : index % 3 === 1 ? 0x81c8e0 : 0xc6a8f0,
  };

  if (isVideo) {
    const video = document.createElement('video');
    video.src = url;
    video.muted = true;
    video.loop = true;
    video.autoplay = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.addEventListener('loadedmetadata', () => {
      item.dimensions = `${video.videoWidth} × ${video.videoHeight}`;
      item.aspect = video.videoWidth / video.videoHeight;
      if (item.entry) resizeMediaCard(item.entry);
      if (currentSelection === item) showInspector(item);
    }, { once: true });
    video.addEventListener('error', () => showToast(`Videa »${item.name}« ni bilo mogoče predvajati.`), { once: true });
    item.video = video;
    item.texture = new THREE.VideoTexture(video);
    item.texture.colorSpace = THREE.SRGBColorSpace;
    item.texture.minFilter = THREE.LinearFilter;
    item.texture.magFilter = THREE.LinearFilter;
    item.texture.generateMipmaps = false;
    video.play().catch(() => {});
  } else {
    item.texture = getImageTexture(url, item);
  }
  addMediaCard(item, mediaEntries.length);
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
    clearMediaEntries(false);
    worldIsUserCreated = true;
    welcomeCard.classList.add('has-media');
    document.querySelector('#drop-title').textContent = 'Dodaj še medije';
    document.querySelector('#drop-subtitle').textContent = 'ali izberi nove datoteke';
  }

  setProcessing(true, 'Sestavljam tvoj 3D prostor …');
  statusLabel.textContent = 'MEDIJE RAZPOREJAM V PROSTOR';
  accepted.forEach((file) => createFileItem(file, mediaEntries.length));
  updateMediaCount();

  window.setTimeout(() => {
    setProcessing(false);
    statusLabel.textContent = 'TVOJ PROSTOR JE PRIPRAVLJEN';
    const count = accepted.length;
    const summary = count === 1
      ? 'Dodana je 1 datoteka'
      : count === 2
        ? 'Dodani sta 2 datoteki'
        : count < 5
          ? `Dodane so ${count} datoteke`
          : `Dodano je ${count} datotek`;
    showToast(`${summary} — razišči svoj 3D svet.`);
    window.setTimeout(() => {
      if (worldIsUserCreated) statusLabel.textContent = 'TVOJ PROSTOR JE PRIPRAVLJEN';
    }, 900);
  }, 900);

  if (rejected > 0) {
    window.setTimeout(() => showToast(`${rejected} datotek ni bilo fotografij ali videov.`, 3600), 1200);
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
document.querySelector('#reset-view').addEventListener('click', () => {
  camera.position.set(0, 1.55, 13.5);
  yaw = 0;
  pitch = 0;
  camera.rotation.set(pitch, yaw, 0);
  updateCompass();
  closeInspector();
  showToast('Pogled je ponastavljen.');
});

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

function setLook() {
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
    yaw -= dx * 0.0033;
    pitch = THREE.MathUtils.clamp(pitch - dy * 0.0027, -1.18, 1.18);
    setLook();
  }
  lastPointer = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener('pointerup', (event) => {
  if (!isPointerDown) return;
  isPointerDown = false;
  canvas.classList.remove('is-dragging');
  try { canvas.releasePointerCapture(event.pointerId); } catch { /* Pointer was already released. */ }
  const movedFromStart = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  if (movedFromStart < 6 && !pointerMoved) {
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const intersections = raycaster.intersectObjects(mediaEntries.map((entry) => entry.image), false);
    if (intersections.length) {
      const item = intersections[0].object.userData.entry;
      mediaEntries.forEach((entry) => { entry.targetScale = entry.item === item ? 1.045 : 1; });
      showInspector(item);
    } else if (!inspector.contains(event.target)) {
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
  const delta = THREE.MathUtils.clamp(event.deltaY * 0.008, -5, 5);
  camera.position.addScaledVector(forward, delta);
}, { passive: false });

window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  const key = event.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
    movementKeys.add(key);
    event.preventDefault();
  }
  if (key === 'escape') closeInspector();
  if (key === 'r' && !event.ctrlKey && !event.metaKey) document.querySelector('#reset-view').click();
});
window.addEventListener('keyup', (event) => movementKeys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => movementKeys.clear());

function moveCamera(deltaSeconds) {
  const direction = new THREE.Vector3();
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const speed = movementKeys.has('shift') ? 10 : 5.2;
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
  atmosphere.stars.rotation.y = Math.sin(time * 0.025) * 0.035;
  atmosphere.dust.rotation.y = time * 0.0013;
  atmosphere.portalGroup.children.forEach((portal, index) => {
    if (index % 2 === 0) portal.rotation.z += deltaSeconds * 0.0015;
  });
  atmosphere.halo.material.opacity = 0.45 + Math.sin(time * 0.45) * 0.08;

  for (const entry of mediaEntries) {
    const phase = time * 0.58 + entry.root.userData.phase;
    entry.root.position.y = entry.root.userData.baseY + Math.sin(phase) * 0.085;
    entry.root.rotation.z = entry.root.userData.baseRoll + Math.sin(phase * 0.62) * 0.009;
    const target = entry.targetScale;
    entry.root.scale.x = THREE.MathUtils.damp(entry.root.scale.x, target, 5, deltaSeconds);
    entry.root.scale.y = THREE.MathUtils.damp(entry.root.scale.y, target, 5, deltaSeconds);
    entry.root.scale.z = THREE.MathUtils.damp(entry.root.scale.z, target, 5, deltaSeconds);
  }

  updateUiReadouts(time);
}

function updateUiReadouts(time) {
  if (time - lastUiUpdate < 0.22) return;
  lastUiUpdate = time;
  const x = Math.round(camera.position.x);
  const y = Math.round(camera.position.y);
  const z = Math.round(-camera.position.z);
  positionReadout.textContent = `${x}, ${y}, ${z}`;
}

function render() {
  const deltaSeconds = Math.min(clock.getDelta(), 0.05);
  updateScene(clock.elapsedTime, deltaSeconds);
  renderer.render(scene, camera);
  requestAnimationFrame(render);
}

window.addEventListener('resize', () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.setSize(width, height);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) movementKeys.clear();
});

createDemoWorld();
render();
