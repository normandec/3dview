import cvModule from '@techstark/opencv-js';
import Delaunator from 'delaunator';

const FRAME_WIDTH = 800;
const FRAME_HEIGHT = 600;
const FOCAL = 740;
const CX = FRAME_WIDTH / 2;
const CY = FRAME_HEIGHT / 2;
const RANSAC_ITERATIONS = 260;
const SAMPSON_LIMIT = (4.0 / FOCAL) ** 2;

async function getOpenCV() {
  let cv = cvModule;
  if (cv?.Mat) return cv;
  if (!cv) throw new Error('OpenCV ni na voljo v tem brskalniku.');

  if (typeof cv.then === 'function') {
    let timer;
    try {
      cv = await Promise.race([
        cv,
        new Promise((_, reject) => {
          timer = window.setTimeout(() => reject(new Error('OpenCV se ni uspel zagnati.')), 30_000);
        }),
      ]);
    } finally {
      window.clearTimeout(timer);
    }
  } else if (!cv.Mat) {
    await new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('OpenCV se ni uspel zagnati.')), 30_000);
      const previous = cv.onRuntimeInitialized;
      cv.onRuntimeInitialized = () => {
        window.clearTimeout(timer);
        previous?.();
        resolve();
      };
    });
  }

  if (!cv?.Mat) throw new Error('OpenCV ni bil pravilno inicializiran.');
  return cv;
}

const identity3 = () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const transpose = (matrix) => matrix[0].map((_, column) => matrix.map((row) => row[column]));
const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
const norm = (vector) => Math.sqrt(dot(vector, vector));
const normalize = (vector) => {
  const length = norm(vector) || 1;
  return vector.map((value) => value / length);
};
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const multiply = (a, b) => a.map((row) => b[0].map((_, column) => row.reduce((sum, value, index) => sum + value * b[index][column], 0)));
const multiplyVector = (matrix, vector) => matrix.map((row) => dot(row, vector));
const determinant3 = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
  - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
  + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
const matrixFromColumns = (a, b, c) => [[a[0], b[0], c[0]], [a[1], b[1], c[1]], [a[2], b[2], c[2]]];

function jacobiSymmetric(input) {
  const matrix = input.map((row) => row.slice());
  const size = matrix.length;
  const vectors = Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => row === column ? 1 : 0));
  const maxIterations = size * size * 24;

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    let p = 0;
    let q = 1;
    let largest = 0;
    for (let row = 0; row < size; row += 1) {
      for (let column = row + 1; column < size; column += 1) {
        const magnitude = Math.abs(matrix[row][column]);
        if (magnitude > largest) {
          largest = magnitude;
          p = row;
          q = column;
        }
      }
    }
    if (largest < 1e-11) break;

    const app = matrix[p][p];
    const aqq = matrix[q][q];
    const apq = matrix[p][q];
    const angle = 0.5 * Math.atan2(2 * apq, aqq - app);
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);

    for (let index = 0; index < size; index += 1) {
      if (index === p || index === q) continue;
      const aip = matrix[index][p];
      const aiq = matrix[index][q];
      matrix[index][p] = matrix[p][index] = cosine * aip - sine * aiq;
      matrix[index][q] = matrix[q][index] = sine * aip + cosine * aiq;
    }
    matrix[p][p] = cosine * cosine * app - 2 * sine * cosine * apq + sine * sine * aqq;
    matrix[q][q] = sine * sine * app + 2 * sine * cosine * apq + cosine * cosine * aqq;
    matrix[p][q] = 0;
    matrix[q][p] = 0;

    for (let row = 0; row < size; row += 1) {
      const vip = vectors[row][p];
      const viq = vectors[row][q];
      vectors[row][p] = cosine * vip - sine * viq;
      vectors[row][q] = sine * vip + cosine * viq;
    }
  }
  return { values: matrix.map((row, index) => row[index]), vectors };
}

function smallestRightSingularVector(rows, columns) {
  const normal = Array.from({ length: columns }, () => Array(columns).fill(0));
  rows.forEach((row) => {
    for (let left = 0; left < columns; left += 1) {
      for (let right = left; right < columns; right += 1) normal[left][right] += row[left] * row[right];
    }
  });
  for (let row = 0; row < columns; row += 1) {
    for (let column = 0; column < row; column += 1) normal[row][column] = normal[column][row];
  }
  const eigensystem = jacobiSymmetric(normal);
  let smallest = 0;
  for (let index = 1; index < columns; index += 1) {
    if (eigensystem.values[index] < eigensystem.values[smallest]) smallest = index;
  }
  return eigensystem.vectors.map((row) => row[smallest]);
}

function svd3(matrix) {
  const normal = multiply(transpose(matrix), matrix);
  const eigensystem = jacobiSymmetric(normal);
  const order = eigensystem.values.map((value, index) => ({ value: Math.max(0, value), index }))
    .sort((a, b) => b.value - a.value);
  let vColumns = order.map(({ index }) => eigensystem.vectors.map((row) => row[index]));
  const singular = order.map(({ value }) => Math.sqrt(value));
  const u0 = normalize(multiplyVector(matrix, vColumns[0]));
  const rawU1 = multiplyVector(matrix, vColumns[1]);
  const u1 = normalize(rawU1.map((value, index) => value - dot(rawU1, u0) * u0[index]));
  const u2 = normalize(cross(u0, u1));
  let v = matrixFromColumns(vColumns[0], vColumns[1], vColumns[2]);
  if (determinant3(v) < 0) {
    vColumns[2] = vColumns[2].map((value) => -value);
    v = matrixFromColumns(vColumns[0], vColumns[1], vColumns[2]);
  }
  return { u: matrixFromColumns(u0, u1, u2), v, singular };
}

function enforceEssential(matrix) {
  const { u, v, singular } = svd3(matrix);
  const average = (singular[0] + singular[1]) * 0.5;
  return multiply(multiply(u, [[average, 0, 0], [0, average, 0], [0, 0, 0]]), transpose(v));
}

function normalizeImagePoints(points, xKey, yKey) {
  const centerX = points.reduce((sum, point) => sum + point[xKey], 0) / points.length;
  const centerY = points.reduce((sum, point) => sum + point[yKey], 0) / points.length;
  const meanDistance = points.reduce((sum, point) => sum + Math.hypot(point[xKey] - centerX, point[yKey] - centerY), 0) / points.length;
  if (meanDistance < 1e-9) return null;
  const scale = Math.SQRT2 / meanDistance;
  return {
    points: points.map((point) => ({
      x: (point[xKey] - centerX) * scale,
      y: (point[yKey] - centerY) * scale,
    })),
    transform: [[scale, 0, -scale * centerX], [0, scale, -scale * centerY], [0, 0, 1]],
  };
}

function estimateEssential(points) {
  if (points.length < 8) return null;
  const first = normalizeImagePoints(points, 'x1', 'y1');
  const second = normalizeImagePoints(points, 'x2', 'y2');
  if (!first || !second) return null;
  const rows = points.map((_, index) => {
    const point1 = first.points[index];
    const point2 = second.points[index];
    return [
      point2.x * point1.x, point2.x * point1.y, point2.x,
      point2.y * point1.x, point2.y * point1.y, point2.y,
      point1.x, point1.y, 1,
    ];
  });
  const vector = smallestRightSingularVector(rows, 9);
  const normalizedEssential = [vector.slice(0, 3), vector.slice(3, 6), vector.slice(6, 9)];
  const essential = multiply(multiply(transpose(second.transform), normalizedEssential), first.transform);
  return enforceEssential(essential);
}

function sampsonError(essential, point) {
  const { x1, y1, x2, y2 } = point;
  const e0 = essential[0][0] * x1 + essential[0][1] * y1 + essential[0][2];
  const e1 = essential[1][0] * x1 + essential[1][1] * y1 + essential[1][2];
  const e2 = essential[2][0] * x1 + essential[2][1] * y1 + essential[2][2];
  const et0 = essential[0][0] * x2 + essential[1][0] * y2 + essential[2][0];
  const et1 = essential[0][1] * x2 + essential[1][1] * y2 + essential[2][1];
  const residual = x2 * e0 + y2 * e1 + e2;
  const denominator = e0 * e0 + e1 * e1 + et0 * et0 + et1 * et1;
  return denominator > 1e-12 ? (residual * residual) / denominator : Infinity;
}

function estimateEssentialRansac(matches, seed) {
  if (matches.length < 12) return null;
  let state = seed >>> 0;
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  let bestInliers = [];
  let bestError = Infinity;
  const indices = new Set();

  for (let iteration = 0; iteration < RANSAC_ITERATIONS; iteration += 1) {
    indices.clear();
    while (indices.size < 8) indices.add(Math.floor(random() * matches.length));
    const candidate = estimateEssential(Array.from(indices, (index) => matches[index]));
    if (!candidate) continue;
    const inliers = [];
    let totalError = 0;
    matches.forEach((match) => {
      const error = sampsonError(candidate, match);
      if (error < SAMPSON_LIMIT) {
        inliers.push(match);
        totalError += error;
      }
    });
    if (inliers.length > bestInliers.length || (inliers.length === bestInliers.length && totalError < bestError)) {
      bestInliers = inliers;
      bestError = totalError;
    }
    if (bestInliers.length > matches.length * 0.72 && iteration > 36) break;
  }

  if (bestInliers.length < 10) return null;
  let refined = estimateEssential(bestInliers);
  for (let pass = 0; pass < 2; pass += 1) {
    const next = matches.filter((match) => sampsonError(refined, match) < SAMPSON_LIMIT);
    if (next.length < 10) break;
    bestInliers = next;
    refined = estimateEssential(bestInliers);
  }
  return { essential: refined, inliers: bestInliers };
}

function triangulateRay(point, rotation, translation) {
  const inverseRotation = transpose(rotation);
  const camera2Center = multiplyVector(inverseRotation, translation).map((value) => -value);
  const direction1 = normalize([point.x1, point.y1, 1]);
  const direction2 = normalize(multiplyVector(inverseRotation, normalize([point.x2, point.y2, 1])));
  const cosine = dot(direction1, direction2);
  const denominator = 1 - cosine * cosine;
  if (denominator < 1e-6) return null;
  const along1 = dot(direction1, camera2Center);
  const along2 = dot(direction2, camera2Center);
  const distance1 = (along1 - cosine * along2) / denominator;
  const distance2 = (cosine * along1 - along2) / denominator;
  if (distance1 <= 0 || distance2 <= 0) return null;
  const point1 = direction1.map((value) => value * distance1);
  const point2 = camera2Center.map((value, index) => value + direction2[index] * distance2);
  const midpoint = point1.map((value, index) => (value + point2[index]) * 0.5);
  const inCamera2 = multiplyVector(rotation, point1).map((value, index) => value + translation[index]);
  if (inCamera2[2] <= 0) return null;
  const reprojectionX = inCamera2[0] / inCamera2[2];
  const reprojectionY = inCamera2[1] / inCamera2[2];
  const reprojectionError = Math.hypot(reprojectionX - point.x2, reprojectionY - point.y2) * FOCAL;
  if (reprojectionError > 5.5 || norm(point1) > 70) return null;
  return { point: midpoint, depth1: distance1, depth2: distance2 };
}

function poseCandidates(essential) {
  const { u, v } = svd3(essential);
  const w = [[0, -1, 0], [1, 0, 0], [0, 0, 1]];
  const wt = transpose(w);
  const r1 = multiply(multiply(u, w), transpose(v));
  const r2 = multiply(multiply(u, wt), transpose(v));
  const direction = [u[0][2], u[1][2], u[2][2]];
  return [
    { rotation: r1, translation: direction },
    { rotation: r1, translation: direction.map((value) => -value) },
    { rotation: r2, translation: direction },
    { rotation: r2, translation: direction.map((value) => -value) },
  ];
}

function choosePose(essential, inliers) {
  const sample = inliers.length > 120 ? inliers.filter((_, index) => index % Math.ceil(inliers.length / 120) === 0) : inliers;
  let best = null;
  for (const candidate of poseCandidates(essential)) {
    let positive = 0;
    for (const point of sample) {
      if (triangulateRay(point, candidate.rotation, candidate.translation)) positive += 1;
    }
    if (!best || positive > best.positive) best = { ...candidate, positive };
  }
  if (!best || best.positive < Math.max(6, sample.length * 0.18)) return null;
  return best;
}

function cameraPointToWorld(point, pose) {
  const shifted = point.map((value, index) => value - pose.translation[index]);
  return multiplyVector(transpose(pose.rotation), shifted);
}

function composePose(basePose, relativeRotation, relativeTranslation) {
  return {
    rotation: multiply(relativeRotation, basePose.rotation),
    translation: multiplyVector(relativeRotation, basePose.translation)
      .map((value, index) => value + relativeTranslation[index]),
  };
}

function ratioMatchMap(cv, matcher, query, train) {
  const vector = new cv.DMatchVectorVector();
  try {
    matcher.knnMatch(query, train, vector, 2);
    const matches = new Map();
    for (let index = 0; index < vector.size(); index += 1) {
      const neighbours = vector.get(index);
      if (neighbours.size() < 2) {
        neighbours.delete();
        continue;
      }
      const best = neighbours.get(0);
      const runnerUp = neighbours.get(1);
      const candidate = {
        queryIdx: best.queryIdx,
        trainIdx: best.trainIdx,
        distance: best.distance,
        runnerUpDistance: runnerUp.distance,
      };
      neighbours.delete();
      if (candidate.distance < candidate.runnerUpDistance * 0.84 && candidate.distance <= 104) {
        matches.set(candidate.queryIdx, candidate);
      }
    }
    return matches;
  } finally {
    vector.delete();
  }
}

function matchPair(cv, matcher, first, second) {
  if (!first.descriptors.rows || !second.descriptors.rows) return null;
  const forward = ratioMatchMap(cv, matcher, first.descriptors, second.descriptors);
  const reverse = ratioMatchMap(cv, matcher, second.descriptors, first.descriptors);
  const matches = [];
  for (const candidate of forward.values()) {
    const backMatch = reverse.get(candidate.trainIdx);
    if (!backMatch || backMatch.trainIdx !== candidate.queryIdx) continue;
    const keypoint1 = first.keypoints[candidate.queryIdx];
    const keypoint2 = second.keypoints[candidate.trainIdx];
    if (!keypoint1 || !keypoint2) continue;
    const pixel1 = keypoint1.pt;
    const pixel2 = keypoint2.pt;
    matches.push({
      x1: (pixel1.x - CX) / FOCAL,
      y1: (pixel1.y - CY) / FOCAL,
      x2: (pixel2.x - CX) / FOCAL,
      y2: (pixel2.y - CY) / FOCAL,
      px1: pixel1.x,
      py1: pixel1.y,
      px2: pixel2.x,
      py2: pixel2.y,
      distance: candidate.distance,
    });
  }
  matches.sort((a, b) => a.distance - b.distance);
  return matches.length > 600 ? matches.slice(0, 600) : matches;
}

function estimatePair(cv, matcher, frames, firstIndex, secondIndex, seed) {
  const first = frames[firstIndex];
  const second = frames[secondIndex];
  const matches = matchPair(cv, matcher, first, second);
  if (!matches || matches.length < 12) return null;
  const estimated = estimateEssentialRansac(matches, seed);
  if (!estimated) return null;
  const pose = choosePose(estimated.essential, estimated.inliers);
  if (!pose) return null;
  return {
    a: firstIndex,
    b: secondIndex,
    rotation: pose.rotation,
    translation: pose.translation,
    inliers: estimated.inliers,
    inlierCount: estimated.inliers.length,
  };
}

function rgbAt(frame, x, y) {
  const px = Math.max(0, Math.min(FRAME_WIDTH - 1, Math.round(x)));
  const py = Math.max(0, Math.min(FRAME_HEIGHT - 1, Math.round(y)));
  const offset = (py * FRAME_WIDTH + px) * 4;
  const data = frame.imageData.data;
  return [data[offset], data[offset + 1], data[offset + 2]];
}

function triangulateEdgePoints(edge, pose, frameA) {
  const points = [];
  const sampleStep = Math.max(1, Math.ceil(edge.inliers.length / 500));
  edge.inliers.forEach((match, index) => {
    if (index % sampleStep !== 0) return;
    const triangulated = triangulateRay(match, edge.rotation, edge.translation);
    if (!triangulated) return;
    const position = cameraPointToWorld(triangulated.point, pose);
    if (!position.every(Number.isFinite)) return;
    points.push({
      position,
      color: rgbAt(frameA, match.px1, match.py1),
      px: match.px1,
      py: match.py1,
    });
  });
  return points;
}

function estimateCameraCenter(pose) {
  return multiplyVector(transpose(pose.rotation), pose.translation).map((value) => -value);
}

function buildTracks(edges, frameCount) {
  const weightedDegree = Array(frameCount).fill(0);
  edges.forEach((edge) => {
    weightedDegree[edge.a] += edge.inlierCount;
    weightedDegree[edge.b] += edge.inlierCount;
  });
  let root = 0;
  for (let index = 1; index < frameCount; index += 1) {
    if (weightedDegree[index] > weightedDegree[root]) root = index;
  }
  const poses = Array(frameCount).fill(null);
  poses[root] = { rotation: identity3(), translation: [0, 0, 0] };
  const selectedEdges = [];
  const remaining = new Set(Array.from({ length: frameCount }, (_, index) => index).filter((index) => index !== root));

  while (remaining.size) {
    let best = null;
    let knownIndex = -1;
    let unknownIndex = -1;
    for (const edge of edges) {
      const aKnown = Boolean(poses[edge.a]);
      const bKnown = Boolean(poses[edge.b]);
      if (aKnown === bKnown) continue;
      if (!best || edge.inlierCount > best.inlierCount) {
        best = edge;
        knownIndex = aKnown ? edge.a : edge.b;
        unknownIndex = aKnown ? edge.b : edge.a;
      }
    }
    if (!best) break;

    if (knownIndex === best.a) {
      poses[unknownIndex] = composePose(poses[knownIndex], best.rotation, best.translation);
    } else {
      const inverseRotation = transpose(best.rotation);
      const inverseTranslation = multiplyVector(inverseRotation, best.translation).map((value) => -value);
      poses[unknownIndex] = composePose(poses[knownIndex], inverseRotation, inverseTranslation);
    }
    remaining.delete(unknownIndex);
    selectedEdges.push(best);
  }
  return { poses, root, selectedEdges };
}

function pointCellKey(position) {
  return position.map((value) => Math.round(value / 0.012)).join(':');
}

function deduplicatePoints(records) {
  const cells = new Map();
  records.forEach(({ position, color }) => {
    const key = pointCellKey(position);
    const cell = cells.get(key);
    if (cell) {
      cell.position[0] += position[0];
      cell.position[1] += position[1];
      cell.position[2] += position[2];
      cell.color[0] += color[0];
      cell.color[1] += color[1];
      cell.color[2] += color[2];
      cell.count += 1;
    } else {
      cells.set(key, { position: position.slice(), color: color.slice(), count: 1 });
    }
  });
  const pointIndexByCell = new Map();
  const points = [];
  for (const [key, cell] of cells) {
    pointIndexByCell.set(key, points.length);
    points.push({
      position: cell.position.map((value) => value / cell.count),
      color: cell.color.map((value) => value / cell.count),
    });
  }
  return { points, pointIndexByCell };
}

function triangulateSurface(perEdgeRecords, pointIndexByCell) {
  const faces = [];
  const uniqueFaces = new Set();
  perEdgeRecords.forEach((records) => {
    if (records.length < 3) return;
    const delaunay = Delaunator.from(records, (point) => point.px, (point) => point.py);
    const triangles = delaunay.triangles;
    for (let offset = 0; offset < triangles.length; offset += 3) {
      const a = records[triangles[offset]];
      const b = records[triangles[offset + 1]];
      const c = records[triangles[offset + 2]];
      const imageEdges = [
        Math.hypot(a.px - b.px, a.py - b.py),
        Math.hypot(b.px - c.px, b.py - c.py),
        Math.hypot(c.px - a.px, c.py - a.py),
      ];
      if (Math.max(...imageEdges) > 118) continue;
      const ab = b.position.map((value, index) => value - a.position[index]);
      const ac = c.position.map((value, index) => value - a.position[index]);
      const area = norm(cross(ab, ac)) * 0.5;
      if (area < 0.00015 || Math.max(norm(ab), norm(ac)) > 8) continue;
      const face = [a, b, c].map((point) => pointIndexByCell.get(pointCellKey(point.position)));
      if (face.some((index) => index === undefined) || new Set(face).size < 3) continue;
      const sortedKey = face.slice().sort((left, right) => left - right).join(':');
      if (uniqueFaces.has(sortedKey)) continue;
      uniqueFaces.add(sortedKey);
      faces.push(face);
    }
  });
  return faces;
}

function yieldToBrowser() {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

export async function reconstructSpace(frames, onProgress = () => {}) {
  if (frames.length < 3) throw new Error('Za pravo rekonstrukcijo potrebuješ vsaj tri poglede istega prostora.');
  const cv = await getOpenCV();
  const orb = new cv.ORB(2200, 1.2, 8, 31, 0, 2, cv.ORB_HARRIS_SCORE, 31, 10);
  const matcher = new cv.BFMatcher(cv.NORM_HAMMING, false);
  const features = [];
  const emptyMask = new cv.Mat();

  try {
    for (let index = 0; index < frames.length; index += 1) {
      onProgress({ phase: 'features', progress: (index + 1) / frames.length, message: `Iščem podrobnosti na pogledu ${index + 1} od ${frames.length} …` });
      const rgba = cv.matFromImageData(frames[index].imageData);
      const gray = new cv.Mat();
      const keypointVector = new cv.KeyPointVector();
      const descriptors = new cv.Mat();
      try {
        cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
        orb.detectAndCompute(gray, emptyMask, keypointVector, descriptors);
        const keypoints = [];
        for (let keypointIndex = 0; keypointIndex < keypointVector.size(); keypointIndex += 1) {
          const keypoint = keypointVector.get(keypointIndex);
          try {
            keypoints.push({ pt: { x: keypoint.pt.x, y: keypoint.pt.y } });
          } finally {
            keypoint.delete?.();
          }
        }
        features.push({ keypoints, descriptors });
      } catch (error) {
        descriptors.delete();
        throw error;
      } finally {
        rgba.delete();
        gray.delete();
        keypointVector.delete();
      }
      await yieldToBrowser();
    }

    const edges = [];
    const pairCount = (frames.length * (frames.length - 1)) / 2;
    let processedPairs = 0;
    for (let first = 0; first < frames.length; first += 1) {
      for (let second = first + 1; second < frames.length; second += 1) {
        processedPairs += 1;
        onProgress({ phase: 'matching', progress: processedPairs / pairCount, message: `Primerjam poglede ${processedPairs} od ${pairCount} …` });
        try {
          const edge = estimatePair(cv, matcher, features, first, second, (first + 1) * 92821 + (second + 1) * 71237);
          if (edge && edge.inlierCount >= 10) edges.push(edge);
        } catch (error) {
          console.warn('Par pogledov ni uspel:', first, second, error);
        }
        await yieldToBrowser();
      }
    }

    if (!edges.length) {
      throw new Error('Ne najdem dovolj skupnih točk. Posnemi isti prostor z več prekrivajočimi se pogledi.');
    }

    const { poses, root, selectedEdges } = buildTracks(edges, frames.length);
    const connectedCount = poses.filter(Boolean).length;
    if (connectedCount < 3 || selectedEdges.length < 2) {
      throw new Error('Pogledi niso dovolj povezani. Posnemi isti prostor z več prekrivanja.');
    }

    const triangulated = [];
    const perEdgeRecords = selectedEdges.map((edge) => {
      if (!poses[edge.a]) return [];
      const records = triangulateEdgePoints(edge, poses[edge.a], frames[edge.a]);
      triangulated.push(...records);
      return records;
    });
    const { points, pointIndexByCell } = deduplicatePoints(triangulated);
    const faces = triangulateSurface(perEdgeRecords, pointIndexByCell);
    if (points.length < 12) {
      throw new Error('Ujemanja so našla premalo globinskih točk. Potrebujemo več teksture in prekrivanja med posnetki.');
    }

    const cameras = poses.map((pose, index) => pose ? ({
      index,
      name: frames[index].name,
      center: estimateCameraCenter(pose),
      rotation: pose.rotation,
      isRoot: index === root,
    }) : null).filter(Boolean);

    onProgress({ phase: 'complete', progress: 1, message: `Rekonstrukcija pripravljena · ${points.length.toLocaleString('sl-SI')} 3D točk.` });
    return {
      points,
      faces,
      cameras,
      connectedFrames: connectedCount,
      inputFrames: frames.length,
      pairCount: selectedEdges.length,
      inlierCount: selectedEdges.reduce((sum, edge) => sum + edge.inlierCount, 0),
    };
  } finally {
    emptyMask.delete();
    orb.delete();
    matcher.delete();
    features.forEach((feature) => feature.descriptors.delete());
  }
}
