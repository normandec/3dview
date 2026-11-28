import * as THREE from 'three';
import './style.css';

const FRAME_WIDTH = 800;
const FRAME_HEIGHT = 600;
const MAX_RECONSTRUCTION_FRAMES = 18;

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
const exportButton = document.querySelector('#export-ply');
const surfaceToggleButton = document.querySelector('#toggle-surface');
const surfaceToggleLabel = document.querySelector('#surface-toggle-label');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080d12);
scene.fog = new THREE.FogExp2(0x091217, 0.0028);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.08, 500);
camera.rotation.order = 'YXZ';

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.setClearColor(0x080d12, 1);
scene.add(new THREE.HemisphereLight(0xa6d8d3, 0x10101a, 1.7));
const keyLight = new THREE.PointLight(0x78f2d0, 19, 50, 1.7);
keyLight.position.set(3, 8, 8);
scene.add(keyLight);

const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const movementKeys = new Set();
let sceneGroup = null;
let surfaceMesh = null;
let surfaceVisible = false;
let atmosphere = null;
let selectedFiles = [];
let currentFrames = [];
let currentResult = null;
let cameraMarkers = [];
let isProcessing = false;
let isPointerDown = false;
let pointerMoved = false;
let pointerStart = { x: 0, y: 0 };
let lastPointer = { x: 0, y: 0 };
let dragDistance = 0;
let dragCounter = 0;
let dragDepth = 0;
let yaw = 0;
let pitch = 0;
let toastTimer;
let lastUiUpdate = 0;

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function buildAtmosphere() {
  const random = seededRandom(18);
  const count = 650;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [new THREE.Color(0x8ddacb), new THREE.Color(0xb7c9e6), new THREE.Color(0xf0c8a6)];
  for (let index = 0; index < count; index += 1) {
    const radius = 30 + random() * 100;
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    positions[index * 3] = Math.sin(phi) * Math.cos(theta) * radius;
    positions[index * 3 + 1] = Math.cos(phi) * radius * 0.72;
    positions[index * 3 + 2] = 14 - Math.sin(phi) * Math.sin(theta) * radius;
    const color = palette[Math.floor(random() * palette.length)];
    const gain = 0.22 + random() * 0.48;
    colors[index * 3] = color.r * gain;
    colors[index * 3 + 1] = color.g * gain;
    colors[index * 3 + 2] = color.b * gain;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const stars = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 0.06, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.36, depthWrite: false,
  }));
  scene.add(stars);
  return { stars };
}

atmosphere = buildAtmosphere();

function disposeGroup(group) {
  if (!group) return;
  group.traverse((object) => {
    object.geometry?.dispose();
    if (object.material) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    }
  });
  scene.remove(group);
}

function makePlaceholder() {
  disposeGroup(sceneGroup);
  cameraMarkers = [];
  surfaceMesh = null;
  surfaceVisible = false;
  surfaceToggleButton.hidden = true;
  surfaceToggleButton.setAttribute('aria-pressed', 'false');
  surfaceToggleButton.setAttribute('aria-label', 'Pokaži grobo mrežo');
  surfaceToggleLabel.textContent = 'Pokaži mrežo';
  sceneGroup = new THREE.Group();

  const volume = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(10.5, 6.5, 9.5)),
    new THREE.LineBasicMaterial({ color: 0x5eaaa0, transparent: true, opacity: 0.28 }),
  );
  volume.position.set(0, 0, -2.4);
  sceneGroup.add(volume);

  const floor = new THREE.GridHelper(12, 24, 0x347d78, 0x1a3b43);
  floor.position.set(0, -3.28, -2.4);
  floor.material.transparent = true;
  floor.material.opacity = 0.18;
  floor.material.depthWrite = false;
  sceneGroup.add(floor);

  const cameraPoints = [
    new THREE.Vector3(-3.1, -0.3, 5.5),
    new THREE.Vector3(2.7, 1.15, 4.8),
    new THREE.Vector3(3.0, -1.4, -4.4),
    new THREE.Vector3(-2.5, 1.25, -5.7),
  ];
  const path = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(cameraPoints),
    new THREE.LineBasicMaterial({ color: 0x8ef5d9, transparent: true, opacity: 0.22 }),
  );
  sceneGroup.add(path);

  const ghostPoints = [];
  const random = seededRandom(92);
  for (let index = 0; index < 220; index += 1) {
    const face = Math.floor(random() * 6);
    const x = (random() - 0.5) * 9.8;
    const y = (random() - 0.5) * 5.8;
    const z = -2.4 + (random() - 0.5) * 8.8;
    if (face === 0) ghostPoints.push(-5.15, y, z);
    else if (face === 1) ghostPoints.push(5.15, y, z);
    else if (face === 2) ghostPoints.push(x, -3.15, z);
    else if (face === 3) ghostPoints.push(x, 3.15, z);
    else if (face === 4) ghostPoints.push(x, y, -7.15);
    else ghostPoints.push(x, y, 2.35);
  }
  const pointGeometry = new THREE.BufferGeometry();
  pointGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ghostPoints, 3));
  sceneGroup.add(new THREE.Points(pointGeometry, new THREE.PointsMaterial({
    color: 0x78e4cf, size: 0.035, sizeAttenuation: true, transparent: true, opacity: 0.42,
  })));

  cameraPoints.forEach((point, index) => {
    const marker = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.095, 1),
      new THREE.MeshBasicMaterial({ color: index % 2 ? 0xb4e9dc : 0x75f3d2, transparent: true, opacity: 0.85 }),
    );
    marker.position.copy(point);
    sceneGroup.add(marker);
  });

  scene.add(sceneGroup);
  camera.position.set(0, 1.5, 15);
  yaw = 0;
  pitch = -0.025;
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  updateCompass();
  worldReadout.textContent = 'ČAKA NA POSNETKE';
  positionReadout.textContent = '0, 0, 0';
  exportButton.hidden = true;
}

function srgbToLinear(channel) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function cvPointToThree(point, center, scale) {
  return new THREE.Vector3(
    (point[0] - center[0]) * scale,
    -(point[1] - center[1]) * scale,
    -(point[2] - center[2]) * scale,
  );
}

function fitAndDrawResult(result, frames) {
  disposeGroup(sceneGroup);
  cameraMarkers = [];
  sceneGroup = new THREE.Group();

  const bounds = new THREE.Box3();
  result.points.forEach((point) => bounds.expandByPoint(new THREE.Vector3(...point.position)));
  result.cameras.forEach((capture) => bounds.expandByPoint(new THREE.Vector3(...capture.center)));
  const centerVector = bounds.getCenter(new THREE.Vector3());
  const center = [centerVector.x, centerVector.y, centerVector.z];
  const size = bounds.getSize(new THREE.Vector3());
  const maxExtent = Math.max(size.x, size.y, size.z, 0.2);
  const scale = 14 / maxExtent;

  const positions = [];
  const colors = [];
  result.points.forEach(({ position, color }) => {
    const point = cvPointToThree(position, center, scale);
    positions.push(point.x, point.y, point.z);
    colors.push(srgbToLinear(color[0]), srgbToLinear(color[1]), srgbToLinear(color[2]));
  });

  const cloudGeometry = new THREE.BufferGeometry();
  cloudGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  cloudGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const cloud = new THREE.Points(cloudGeometry, new THREE.PointsMaterial({
    size: 0.055, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.98, toneMapped: false,
  }));
  sceneGroup.add(cloud);

  if (result.faces?.length) {
    const meshGeometry = new THREE.BufferGeometry();
    meshGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    meshGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    meshGeometry.setIndex(result.faces.flat());
    meshGeometry.computeVertexNormals();
    surfaceMesh = new THREE.Mesh(meshGeometry, new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      toneMapped: false,
    }));
    surfaceMesh.visible = surfaceVisible;
    sceneGroup.add(surfaceMesh);
  }

  const cameraPositions = result.cameras.map((capture) => cvPointToThree(capture.center, center, scale));
  if (cameraPositions.length > 1) {
    const route = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(cameraPositions),
      new THREE.LineBasicMaterial({ color: 0x9affdc, transparent: true, opacity: 0.3 }),
    );
    sceneGroup.add(route);
  }

  const cameraSphere = new THREE.SphereGeometry(0.065, 12, 10);
  const cameraUp = new THREE.Vector3(0, 1, 0);
  const cameraPalette = [0xf4dfaa, 0x93ffe0, 0x9bbcff, 0xffa7b8, 0xd3a8ff, 0xffc18b];
  result.cameras.forEach((capture, index) => {
    const location = cameraPositions[index];
    const color = cameraPalette[index % cameraPalette.length];
    const marker = new THREE.Mesh(cameraSphere, new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    marker.position.copy(location);
    marker.userData.frameIndex = capture.index;
    sceneGroup.add(marker);
    cameraMarkers.push(marker);

    const cameraDirection = new THREE.Vector3(
      capture.rotation[2][0],
      -capture.rotation[2][1],
      -capture.rotation[2][2],
    ).normalize();
    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.042, 0.16, 4),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7 }),
    );
    arrow.position.copy(location).addScaledVector(cameraDirection, 0.09);
    arrow.quaternion.setFromUnitVectors(cameraUp, cameraDirection);
    arrow.userData.frameIndex = capture.index;
    sceneGroup.add(arrow);
    cameraMarkers.push(arrow);
  });

  const grid = new THREE.GridHelper(16, 32, 0x3f8580, 0x1e3e46);
  grid.material.transparent = true;
  grid.material.opacity = 0.17;
  grid.material.depthWrite = false;
  grid.position.y = -Math.max(size.y * scale * 0.5 + 1.2, 1.8);
  sceneGroup.add(grid);

  scene.add(sceneGroup);
  const distance = Math.max(15, maxExtent * scale * 1.35);
  result.viewDistance = distance;
  camera.position.set(0, 2.1, distance);
  yaw = 0;
  pitch = -0.045;
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  updateCompass();
  currentResult = result;
  currentFrames = frames;
  exportButton.hidden = false;
  surfaceToggleButton.hidden = !surfaceMesh;
  surfaceToggleButton.setAttribute('aria-pressed', 'false');
  surfaceToggleButton.setAttribute('aria-label', 'Pokaži grobo mrežo');
  surfaceToggleLabel.textContent = 'Pokaži mrežo';
  welcomeCard.classList.toggle('is-reconstructed', result.faces.length >= 40);
  statusLabel.textContent = '3D REKONSTRUKCIJA JE PRIPRAVLJENA';
  mediaCount.innerHTML = `POGLEDI <span class="count-separator">/</span> <b>${String(result.connectedFrames).padStart(2, '0')}</b>`;
  worldReadout.textContent = `${result.points.length.toLocaleString('sl-SI')} 3D TOČK · ${result.faces.length.toLocaleString('sl-SI')} PLOSKVI`;
  const summary = result.faces.length === 0
    ? 'Točkovni oblak je zelo redek; mreže ni bilo mogoče sestaviti. Dodaj več prekrivajočih se pogledov.'
    : result.faces.length < 40
      ? 'Rekonstrukcija je redka — dodaj več prekrivajočih se pogledov. Grobo mrežo lahko vklopiš zgoraj.'
      : `${result.points.length.toLocaleString('sl-SI')} 3D točk. Grobo mrežo lahko po želji vklopiš zgoraj. Merilo ni metrično.`;
  showToast(summary, 6500);
}

function frameCanvasFromSource(source, name, sourceKind = 'image') {
  const sourceWidth = source.videoWidth || source.naturalWidth || source.width;
  const sourceHeight = source.videoHeight || source.naturalHeight || source.height;
  if (!sourceWidth || !sourceHeight) throw new Error(`Datoteke »${name}« ni bilo mogoče prebrati.`);
  const frameCanvas = document.createElement('canvas');
  frameCanvas.width = FRAME_WIDTH;
  frameCanvas.height = FRAME_HEIGHT;
  const context = frameCanvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#101820';
  context.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  const scale = Math.min(FRAME_WIDTH / sourceWidth, FRAME_HEIGHT / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  context.drawImage(source, (FRAME_WIDTH - width) / 2, (FRAME_HEIGHT - height) / 2, width, height);
  return {
    name,
    sourceKind,
    canvas: frameCanvas,
    imageData: context.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT),
  };
}

function loadEvent(target, eventName, errorName, timeout = 18_000) {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => finish(new Error('Čakanje na dekodiranje posnetka je trajalo predolgo.')), timeout);
    const onSuccess = () => finish();
    const onError = () => finish(new Error('Datoteke ni bilo mogoče dekodirati v tem brskalniku.'));
    function finish(error) {
      window.clearTimeout(timer);
      target.removeEventListener(eventName, onSuccess);
      target.removeEventListener(errorName, onError);
      if (error) reject(error);
      else resolve();
    }
    target.addEventListener(eventName, onSuccess, { once: true });
    target.addEventListener(errorName, onError, { once: true });
  });
}

async function decodePhoto(file) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    try {
      return frameCanvasFromSource(bitmap, file.name, 'image');
    } finally {
      bitmap.close?.();
    }
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    if (image.decode) await image.decode();
    else await loadEvent(image, 'load', 'error');
    return frameCanvasFromSource(image, file.name, 'image');
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function decodeVideoFrames(file, requestedCount) {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;
  try {
    const metadataReady = loadEvent(video, 'loadedmetadata', 'error');
    video.load();
    await metadataReady;
    if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error(`Video »${file.name}« nima uporabnega trajanja.`);
    const frameCount = Math.min(requestedCount, Math.max(3, Math.ceil(video.duration / 2.4)));
    const frames = [];
    for (let index = 0; index < frameCount; index += 1) {
      const inset = Math.min(0.04, video.duration * 0.04);
      const time = frameCount === 1 ? 0 : inset + (video.duration - inset * 2) * ((index + 0.5) / frameCount);
      if (Math.abs(video.currentTime - time) > 0.015) {
        const seeked = loadEvent(video, 'seeked', 'error');
        video.currentTime = time;
        await seeked;
      }
      frames.push(frameCanvasFromSource(video, `${file.name} · kader ${index + 1}/${frameCount}`, 'video'));
    }
    return frames;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

function sampleEvenly(items, maxCount) {
  if (items.length <= maxCount) return items;
  if (maxCount <= 1) return [items[Math.floor(items.length / 2)]];
  return Array.from({ length: maxCount }, (_, index) => items[Math.round(index * (items.length - 1) / (maxCount - 1))]);
}

function planFrames(files) {
  const videos = files.filter((file) => getMediaType(file) === 'video');
  const images = files.filter((file) => getMediaType(file) === 'image');
  const chosenVideos = sampleEvenly(videos, 3);
  const videoFramesEach = chosenVideos.length === 1 ? 6 : chosenVideos.length > 1 ? 4 : 0;
  const videoBudget = chosenVideos.length * videoFramesEach;
  const imageBudget = Math.max(0, MAX_RECONSTRUCTION_FRAMES - videoBudget);
  const chosenImages = sampleEvenly(images, imageBudget);
  const chosen = new Set([...chosenVideos, ...chosenImages]);
  return files.filter((file) => chosen.has(file)).map((file) => ({
    file,
    frameCount: getMediaType(file) === 'video' ? videoFramesEach : 1,
  }));
}

function getMediaType(file) {
  const mimeType = (file.type || '').toLowerCase();
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (mimeType.startsWith('video/') || ['mp4', 'mov', 'm4v', 'webm', 'ogv'].includes(extension)) return 'video';
  if (mimeType.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'heic', 'heif'].includes(extension)) return 'image';
  return null;
}

async function prepareFrames(files) {
  const plan = planFrames(files);
  const frames = [];
  for (let index = 0; index < plan.length; index += 1) {
    const entry = plan[index];
    statusLabel.textContent = `PRIPRAVLJAM POSNETEK ${index + 1}/${plan.length}`;
    document.querySelector('#processing-label').textContent = `Izluščam poglede iz ${entry.file.name} …`;
    if (getMediaType(entry.file) === 'video') frames.push(...await decodeVideoFrames(entry.file, entry.frameCount));
    else frames.push(await decodePhoto(entry.file));
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  }
  return frames;
}

function updateMediaCount() {
  const count = String(selectedFiles.length).padStart(2, '0');
  mediaCount.innerHTML = `DATOTEKE <span class="count-separator">/</span> <b>${count}</b>`;
}

function showToast(message, duration = 3600) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), duration);
}

function setProcessing(active, message = 'Računam 3D rekonstrukcijo …') {
  isProcessing = active;
  processing.classList.toggle('is-visible', active);
  processing.setAttribute('aria-hidden', String(!active));
  document.querySelector('#processing-label').textContent = message;
  document.querySelector('#header-upload').disabled = active;
  dropzone.disabled = active;
}

function showCameraInspector(frameIndex) {
  const frame = currentFrames[frameIndex];
  if (!frame) return;
  const preview = document.querySelector('#inspector-preview');
  preview.querySelectorAll('video').forEach((video) => video.pause());
  preview.replaceChildren();
  const image = document.createElement('img');
  image.src = frame.canvas.toDataURL('image/jpeg', 0.84);
  image.alt = frame.name;
  preview.append(image);
  document.querySelector('#inspector-kind').textContent = frame.sourceKind === 'video' ? 'IZLUŠČEN VIDEO KADER' : 'FOTOGRAFSKI POGLED';
  document.querySelector('#inspector-name').textContent = frame.name;
  document.querySelector('#inspector-detail').textContent = 'Položaj kamere je ocenjen iz skupnih značilnih točk. Merilo rekonstrukcije je relativno, ne metrično.';
  inspector.classList.add('is-open');
  inspector.setAttribute('aria-hidden', 'false');
}

function closeInspector() {
  inspector.classList.remove('is-open');
  inspector.setAttribute('aria-hidden', 'true');
}

document.querySelector('#close-inspector').addEventListener('click', closeInspector);

dropzone.addEventListener('click', () => fileInput.click());
document.querySelector('#header-upload').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', (event) => {
  processFiles(event.target.files);
  fileInput.value = '';
});

async function processFiles(fileList) {
  if (isProcessing) return;
  const accepted = Array.from(fileList ?? []).filter((file) => getMediaType(file));
  if (!accepted.length) {
    showToast('Izberi fotografije ali videe v običajnem formatu (JPG, PNG, MP4, MOV …).');
    return;
  }
  const keys = new Set(selectedFiles.map((file) => `${file.name}:${file.size}:${file.lastModified}`));
  accepted.forEach((file) => {
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    if (!keys.has(key)) {
      keys.add(key);
      selectedFiles.push(file);
    }
  });
  if (!selectedFiles.length) return;
  welcomeCard.classList.add('has-media');
  document.querySelector('#drop-title').textContent = 'Dodaj še posnetkov';
  document.querySelector('#drop-subtitle').textContent = 'ali izberi dodatne datoteke';
  updateMediaCount();
  currentResult = null;
  exportButton.hidden = true;
  welcomeCard.classList.remove('is-reconstructed');
  closeInspector();
  makePlaceholder();
  setProcessing(true, 'Pripravljam posnetke za analizo …');

  try {
    const frames = await prepareFrames(selectedFiles);
    if (frames.length < 3) {
      throw new Error('Za pravo 3D rekonstrukcijo potrebuješ vsaj tri poglede istega prostora. En sam posnetek ne vsebuje globine.');
    }
    currentFrames = frames;
    statusLabel.textContent = 'IŠČEM SKUPNE TOČKE';
    document.querySelector('#processing-label').textContent = 'Zaznavam in povezujem značilne točke …';
    const { reconstructSpace } = await import('./sfm.js');
    const result = await reconstructSpace(frames, ({ message, phase }) => {
      statusLabel.textContent = phase === 'matching' ? 'POVEZUJEM POGLEDE' : 'IŠČEM ZNAČILNE TOČKE';
      document.querySelector('#processing-label').textContent = message;
    });
    fitAndDrawResult(result, frames);
  } catch (error) {
    statusLabel.textContent = 'ČAKA NA BOLJŠE POGLEDE';
    showToast(error?.message || 'Rekonstrukcije ni bilo mogoče izračunati.', 6500);
  } finally {
    setProcessing(false);
  }
}

function downloadPly() {
  if (!currentResult?.points?.length) return;
  const lines = [
    'ply',
    'format ascii 1.0',
    'comment Sfera sparse multi-view photogrammetry reconstruction',
    'comment Scale is relative and uncalibrated; coordinates are not metric',
    `element vertex ${currentResult.points.length}`,
    'property float x',
    'property float y',
    'property float z',
    'property uchar red',
    'property uchar green',
    'property uchar blue',
    `element face ${currentResult.faces.length}`,
    'property list uchar int vertex_indices',
    'end_header',
  ];
  currentResult.points.forEach(({ position, color }) => {
    lines.push(`${position[0].toFixed(6)} ${position[1].toFixed(6)} ${position[2].toFixed(6)} ${Math.round(color[0])} ${Math.round(color[1])} ${Math.round(color[2])}`);
  });
  currentResult.faces.forEach((face) => lines.push(`3 ${face[0]} ${face[1]} ${face[2]}`));
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'application/octet-stream' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'sfera-rekonstrukcija.ply';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

exportButton.addEventListener('click', downloadPly);
surfaceToggleButton.addEventListener('click', () => {
  if (!surfaceMesh) return;
  surfaceVisible = !surfaceVisible;
  surfaceMesh.visible = surfaceVisible;
  surfaceToggleButton.setAttribute('aria-pressed', String(surfaceVisible));
  surfaceToggleLabel.textContent = surfaceVisible ? 'Skrij mrežo' : 'Pokaži mrežo';
  surfaceToggleButton.setAttribute('aria-label', surfaceVisible ? 'Skrij grobo mrežo' : 'Pokaži grobo mrežo');
  surfaceToggleButton.title = surfaceVisible ? 'Skrij grobo triangulirano mrežo' : 'Pokaži grobo triangulirano mrežo';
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

function updateLook() {
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  updateCompass();
}

function resetView(showMessage = true) {
  closeInspector();
  if (currentResult) {
    camera.position.set(0, 2.1, Math.max(15, currentResult.viewDistance || 18));
    yaw = 0;
    pitch = -0.045;
  } else {
    camera.position.set(0, 1.5, 15);
    yaw = 0;
    pitch = -0.025;
  }
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  updateCompass();
  if (showMessage) showToast('Pogled je ponastavljen.');
}

document.querySelector('#reset-view').addEventListener('click', () => resetView(true));

canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  isPointerDown = true;
  pointerMoved = false;
  dragDistance = 0;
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
  dragDistance = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  if (dragDistance < 6 && !pointerMoved && cameraMarkers.length) {
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(cameraMarkers, false)[0];
    if (hit?.object.userData.frameIndex !== undefined) showCameraInspector(hit.object.userData.frameIndex);
    else closeInspector();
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
  if (key === 'r' && !event.ctrlKey && !event.metaKey) resetView(true);
});
window.addEventListener('keyup', (event) => movementKeys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => movementKeys.clear());

function moveCamera(deltaSeconds) {
  const direction = new THREE.Vector3();
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const speed = movementKeys.has('shift') ? 7 : 3.2;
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
  if (atmosphere) atmosphere.stars.rotation.y = Math.sin(time * 0.025) * 0.026;
  if (time - lastUiUpdate > 0.22) {
    lastUiUpdate = time;
    positionReadout.textContent = `${Math.round(camera.position.x)}, ${Math.round(camera.position.y)}, ${Math.round(-camera.position.z)}`;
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

makePlaceholder();
render();
