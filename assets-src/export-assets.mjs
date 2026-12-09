#!/usr/bin/env node
/**
 * Procedural glTF 2.0 (.glb) 3D asset generator for Pass Go — Veridian Bay.
 * Generates 100% original chibi vinyl-toy figurines (each with 7 animation clips:
 * idle, hop, land, pay, celebrate, sad, jailed), plus house, hotel, die, and card models.
 */
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const OUT_DIR = join(process.cwd(), 'web/public/assets/models');
mkdirSync(OUT_DIR, { recursive: true });

function hexToRgba(hex, alpha = 1) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [
    Math.pow(((n >> 16) & 255) / 255, 2.2),
    Math.pow(((n >> 8) & 255) / 255, 2.2),
    Math.pow((n & 255) / 255, 2.2),
    alpha,
  ];
}

// --- Smooth primitive geometry builders returning { positions, normals, indices } ---

function transformGeo(geo, { tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0 } = {}) {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  const rot = (x, y, z) => {
    // Z -> X -> Y Euler
    let x1 = x * cz - y * sz;
    let y1 = x * sz + y * cz;
    let z1 = z;

    let y2 = y1 * cx - z1 * sx;
    let z2 = y1 * sx + z1 * cx;
    let x2 = x1;

    let x3 = x2 * cy + z2 * sy;
    let z3 = -x2 * sy + z2 * cy;
    let y3 = y2;

    return [x3, y3, z3];
  };

  const positions = new Array(geo.positions.length);
  const normals = new Array(geo.normals.length);
  for (let i = 0; i < geo.positions.length; i += 3) {
    const [px, py, pz] = rot(geo.positions[i], geo.positions[i + 1], geo.positions[i + 2]);
    positions[i] = px + tx;
    positions[i + 1] = py + ty;
    positions[i + 2] = pz + tz;

    const [nx, ny, nz] = rot(geo.normals[i], geo.normals[i + 1], geo.normals[i + 2]);
    const len = Math.hypot(nx, ny, nz) || 1;
    normals[i] = nx / len;
    normals[i + 1] = ny / len;
    normals[i + 2] = nz / len;
  }
  return { positions, normals, indices: [...geo.indices] };
}

function makeBox(w, h, d, ox = 0, oy = 0, oz = 0) {
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const faces = [
    { n: [1, 0, 0], v: [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]] },
    { n: [-1, 0, 0], v: [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]] },
    { n: [0, 1, 0], v: [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]] },
    { n: [0, -1, 0], v: [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]] },
    { n: [0, 0, 1], v: [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]] },
    { n: [0, 0, -1], v: [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]] },
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  let idx = 0;
  for (const f of faces) {
    for (const [x, y, z] of f.v) {
      positions.push(x + ox, y + oy, z + oz);
      normals.push(f.n[0], f.n[1], f.n[2]);
    }
    indices.push(idx, idx + 1, idx + 2, idx, idx + 2, idx + 3);
    idx += 4;
  }
  return { positions, normals, indices };
}

function makeCylinder(rTop, rBot, h, segs = 16, ox = 0, oy = 0, oz = 0) {
  const positions = [];
  const normals = [];
  const indices = [];
  const hh = h / 2;
  const slopeY = (rBot - rTop) / h;

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const l0 = Math.hypot(c0, slopeY, s0) || 1;
    const l1 = Math.hypot(c1, slopeY, s1) || 1;
    const base = positions.length / 3;
    positions.push(
      ox + c0 * rBot, oy - hh, oz + s0 * rBot,
      ox + c1 * rBot, oy - hh, oz + s1 * rBot,
      ox + c1 * rTop, oy + hh, oz + s1 * rTop,
      ox + c0 * rTop, oy + hh, oz + s0 * rTop,
    );
    normals.push(
      c0 / l0, slopeY / l0, s0 / l0,
      c1 / l1, slopeY / l1, s1 / l1,
      c1 / l1, slopeY / l1, s1 / l1,
      c0 / l0, slopeY / l0, s0 / l0,
    );
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  if (rTop > 0.001) {
    const center = positions.length / 3;
    positions.push(ox, oy + hh, oz);
    normals.push(0, 1, 0);
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      positions.push(ox + Math.cos(a) * rTop, oy + hh, oz + Math.sin(a) * rTop);
      normals.push(0, 1, 0);
    }
    for (let i = 0; i < segs; i++) {
      indices.push(center, center + 1 + ((i + 1) % segs), center + 1 + i);
    }
  }

  if (rBot > 0.001) {
    const center = positions.length / 3;
    positions.push(ox, oy - hh, oz);
    normals.push(0, -1, 0);
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      positions.push(ox + Math.cos(a) * rBot, oy - hh, oz + Math.sin(a) * rBot);
      normals.push(0, -1, 0);
    }
    for (let i = 0; i < segs; i++) {
      indices.push(center, center + 1 + i, center + 1 + ((i + 1) % segs));
    }
  }

  return { positions, normals, indices };
}

function makeEllipsoid(rx, ry, rz, ox = 0, oy = 0, oz = 0, rings = 10, segs = 16) {
  const positions = [];
  const normals = [];
  const indices = [];

  for (let y = 0; y <= rings; y++) {
    const v = y / rings;
    const phi = v * Math.PI;
    for (let x = 0; x <= segs; x++) {
      const u = x / segs;
      const theta = u * Math.PI * 2;
      const sx = Math.sin(phi) * Math.cos(theta);
      const sy = Math.cos(phi);
      const sz = Math.sin(phi) * Math.sin(theta);

      positions.push(ox + sx * rx, oy + sy * ry, oz + sz * rz);
      const nx = sx / rx;
      const ny = sy / ry;
      const nz = sz / rz;
      const len = Math.hypot(nx, ny, nz) || 1;
      normals.push(nx / len, ny / len, nz / len);
    }
  }

  const stride = segs + 1;
  for (let y = 0; y < rings; y++) {
    for (let x = 0; x < segs; x++) {
      const a = y * stride + x;
      const b = a + stride;
      indices.push(a, a + 1, b);
      indices.push(a + 1, b + 1, b);
    }
  }
  return { positions, normals, indices };
}

function makeTorus(R, r, radSegs = 16, tubSegs = 10, ox = 0, oy = 0, oz = 0) {
  const positions = [];
  const normals = [];
  const indices = [];

  for (let j = 0; j <= radSegs; j++) {
    const u = (j / radSegs) * Math.PI * 2;
    const cu = Math.cos(u), su = Math.sin(u);
    for (let i = 0; i <= tubSegs; i++) {
      const v = (i / tubSegs) * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);

      const x = (R + r * cv) * cu;
      const y = r * sv;
      const z = (R + r * cv) * su;
      positions.push(ox + x, oy + y, oz + z);

      const nx = cv * cu;
      const ny = sv;
      const nz = cv * su;
      normals.push(nx, ny, nz);
    }
  }

  const stride = tubSegs + 1;
  for (let j = 0; j < radSegs; j++) {
    for (let i = 0; i < tubSegs; i++) {
      const a = j * stride + i;
      const b = (j + 1) * stride + i;
      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }
  return { positions, normals, indices };
}

function mergeGeos(geos) {
  const positions = [];
  const normals = [];
  const indices = [];
  let offset = 0;
  for (const g of geos) {
    for (let i = 0; i < g.positions.length; i++) positions.push(g.positions[i]);
    for (let i = 0; i < g.normals.length; i++) normals.push(g.normals[i]);
    for (let i = 0; i < g.indices.length; i++) indices.push(g.indices[i] + offset);
    offset += g.positions.length / 3;
  }
  return { positions, normals, indices };
}

// --- GLB binary serializer ---

function buildGlb({ materials, nodes, meshes, animations }) {
  const chunks = [];
  let byteOffset = 0;
  const bufferViews = [];
  const accessors = [];

  function appendTypedArray(arr, target) {
    const pad = (4 - (byteOffset % 4)) % 4;
    if (pad > 0) {
      chunks.push(Buffer.alloc(pad));
      byteOffset += pad;
    }
    const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const viewIndex = bufferViews.length;
    const view = {
      buffer: 0,
      byteOffset,
      byteLength: buf.byteLength,
    };
    if (target) view.target = target;
    bufferViews.push(view);
    chunks.push(buf);
    byteOffset += buf.byteLength;
    return viewIndex;
  }

  function addAccessor(arr, componentType, type, target, computeMinMax = false) {
    const bv = appendTypedArray(arr, target);
    const comps = type === 'SCALAR' ? 1 : type === 'VEC3' ? 3 : 4;
    const count = arr.length / comps;
    const acc = { bufferView: bv, componentType, count, type };
    if (computeMinMax) {
      const min = Array(comps).fill(Infinity);
      const max = Array(comps).fill(-Infinity);
      for (let i = 0; i < count; i++) {
        for (let c = 0; c < comps; c++) {
          const val = arr[i * comps + c];
          if (val < min[c]) min[c] = val;
          if (val > max[c]) max[c] = val;
        }
      }
      acc.min = min;
      acc.max = max;
    }
    const idx = accessors.length;
    accessors.push(acc);
    return idx;
  }

  const gltfMeshes = meshes.map((m) => ({
    name: m.name,
    primitives: m.primitives.map((p) => {
      const posAcc = addAccessor(
        new Float32Array(p.geo.positions),
        5126,
        'VEC3',
        34962,
        true,
      );
      const normAcc = addAccessor(new Float32Array(p.geo.normals), 5126, 'VEC3', 34962, false);
      const idxAcc = addAccessor(new Uint16Array(p.geo.indices), 5123, 'SCALAR', 34963, false);
      return {
        attributes: { POSITION: posAcc, NORMAL: normAcc },
        indices: idxAcc,
        material: p.material,
      };
    }),
  }));

  const gltfAnimations = (animations || []).map((anim) => {
    const samplers = [];
    const channels = [];
    for (const track of anim.tracks) {
      const inAcc = addAccessor(new Float32Array(track.times), 5126, 'SCALAR', undefined, true);
      const outAcc = addAccessor(
        new Float32Array(track.values),
        5126,
        track.type,
        undefined,
        false,
      );
      const samplerIdx = samplers.length;
      samplers.push({ input: inAcc, interpolation: 'LINEAR', output: outAcc });
      channels.push({
        sampler: samplerIdx,
        target: { node: track.node, path: track.path },
      });
    }
    return { name: anim.name, samplers, channels };
  });

  const padBin = (4 - (byteOffset % 4)) % 4;
  if (padBin > 0) {
    chunks.push(Buffer.alloc(padBin));
    byteOffset += padBin;
  }
  const binBuffer = Buffer.concat(chunks);

  const gltf = {
    asset: { version: '2.0', generator: 'PassGo Chibi Toy Exporter' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    meshes: gltfMeshes,
    materials: materials.map((m) => ({
      name: m.name,
      pbrMetallicRoughness: {
        baseColorFactor: hexToRgba(m.color),
        metallicFactor: m.metallic ?? 0.05,
        roughnessFactor: m.roughness ?? 0.32,
      },
      ...(m.emissive ? { emissiveFactor: hexToRgba(m.emissive).slice(0, 3) } : {}),
    })),
    buffers: [{ byteLength: binBuffer.byteLength }],
    bufferViews,
    accessors,
    ...(gltfAnimations.length > 0 ? { animations: gltfAnimations } : {}),
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonBuf.byteLength % 4)) % 4;
  if (jsonPad > 0) {
    jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  }

  const totalLen = 12 + 8 + jsonBuf.byteLength + 8 + binBuffer.byteLength;
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonChunkHdr = Buffer.alloc(8);
  jsonChunkHdr.writeUInt32LE(jsonBuf.byteLength, 0);
  jsonChunkHdr.writeUInt32LE(0x4e4f534a, 4);

  const binChunkHdr = Buffer.alloc(8);
  binChunkHdr.writeUInt32LE(binBuffer.byteLength, 0);
  binChunkHdr.writeUInt32LE(0x004e4942, 4);

  return Buffer.concat([header, jsonChunkHdr, jsonBuf, binChunkHdr, binBuffer]);
}

function quatY(rad) {
  return [0, Math.sin(rad / 2), 0, Math.cos(rad / 2)];
}
function quatZ(rad) {
  return [0, 0, Math.sin(rad / 2), Math.cos(rad / 2)];
}
function quatX(rad) {
  return [Math.sin(rad / 2), 0, 0, Math.cos(rad / 2)];
}

const CHARACTERS = [
  { id: 'pip', primary: '#e07a16', secondary: '#7c3f12', accent: '#fff4dc', rim: '#f59e0b', gold: '#fbbf24', feature: 'owl' },
  { id: 'mochi', primary: '#1ba3e8', secondary: '#e8f6ff', accent: '#f7dec3', rim: '#38bdf8', gold: '#f59e0b', feature: 'otter' },
  { id: 'bram', primary: '#1da851', secondary: '#8b4d24', accent: '#fde5c4', rim: '#22c55e', gold: '#fbbf24', feature: 'knight' },
  { id: 'zuzu', primary: '#ec4899', secondary: '#ffffff', accent: '#fce7f3', rim: '#f472b6', gold: '#fbbf24', feature: 'crane' },
  { id: 'koda', primary: '#ef4444', secondary: '#fff7ed', accent: '#fed7aa', rim: '#f87171', gold: '#fbbf24', feature: 'fox' },
  { id: 'vesper', primary: '#7c3aed', secondary: '#c4b5fd', accent: '#f5f3ff', rim: '#a78bfa', gold: '#fbbf24', feature: 'moth' },
  { id: 'tango', primary: '#14b8a6', secondary: '#99f6e4', accent: '#d1fae5', rim: '#2dd4bf', gold: '#fbbf24', feature: 'frog' },
  { id: 'nori', primary: '#6366f1', secondary: '#ffffff', accent: '#eef2ff', rim: '#818cf8', gold: '#fbbf24', feature: 'cat' },
];

function buildCharacterGlb(ch) {
  // Glossy coin base with crisp white inner disc + player-colored outer rim
  const coinInner = makeCylinder(0.24, 0.25, 0.055, 20, 0, 0.028, 0);
  const coinRim = makeTorus(0.245, 0.032, 20, 10, 0, 0.03, 0);

  // Cute stubby feet & chibi arms
  const feetGeo = mergeGeos([
    makeEllipsoid(0.068, 0.048, 0.088, -0.09, 0.082, 0.04, 8, 12),
    makeEllipsoid(0.068, 0.048, 0.088, 0.09, 0.082, 0.04, 8, 12),
  ]);

  // Plump toy torso + little belly patch
  const torsoGeo = makeEllipsoid(0.185, 0.175, 0.17, 0, 0.23, 0, 10, 16);
  const bellyGeo = makeEllipsoid(0.12, 0.115, 0.08, 0, 0.22, 0.115, 8, 12);
  const armsGeo = mergeGeos([
    transformGeo(makeEllipsoid(0.055, 0.1, 0.055, 0, 0, 0, 8, 10), { rz: 0.45, tx: -0.19, ty: 0.24, tz: 0.02 }),
    transformGeo(makeEllipsoid(0.055, 0.1, 0.055, 0, 0, 0, 8, 10), { rz: -0.45, tx: 0.19, ty: 0.24, tz: 0.02 }),
  ]);

  // Big adorable vinyl-toy chibi head
  const headGeo = makeEllipsoid(0.215, 0.195, 0.2, 0, 0, 0, 12, 18);

  // Shiny expressive dark eyes + bright white catchlights + rosy cheeks
  const eyeY = ch.feature === 'frog' ? 0.12 : 0.02;
  const eyeZ = ch.feature === 'frog' ? 0.15 : 0.178;
  const eyeX = ch.feature === 'frog' ? 0.095 : 0.075;
  const eyeR = ch.feature === 'frog' ? 0.042 : 0.036;

  const eyesGeo = mergeGeos([
    makeEllipsoid(eyeR, eyeR * 1.12, eyeR * 0.85, -eyeX, eyeY, eyeZ, 8, 10),
    makeEllipsoid(eyeR, eyeR * 1.12, eyeR * 0.85, eyeX, eyeY, eyeZ, 8, 10),
  ]);
  const eyeGlintGeo = mergeGeos([
    makeEllipsoid(0.013, 0.014, 0.01, -eyeX + 0.012, eyeY + 0.014, eyeZ + eyeR * 0.72, 6, 8),
    makeEllipsoid(0.013, 0.014, 0.01, eyeX + 0.012, eyeY + 0.014, eyeZ + eyeR * 0.72, 6, 8),
  ]);
  const cheeksGeo = mergeGeos([
    makeEllipsoid(0.038, 0.022, 0.016, -0.125, -0.028, 0.155, 6, 10),
    makeEllipsoid(0.038, 0.022, 0.016, 0.125, -0.028, 0.155, 6, 10),
  ]);

  // Species-specific sculptural accessories (split into primary, secondary, and gold metal parts)
  const bodyPrimaryExtras = [];
  const bodySecondaryExtras = [];
  const bodyGoldExtras = [];
  const headPrimaryExtras = [];
  const headSecondaryExtras = [];
  const headGoldExtras = [];

  switch (ch.feature) {
    case 'owl': {
      // Feathered ear tufts
      headPrimaryExtras.push(
        transformGeo(makeCylinder(0.008, 0.055, 0.12, 10), { rz: 0.35, tx: -0.14, ty: 0.17, tz: -0.02 }),
        transformGeo(makeCylinder(0.008, 0.055, 0.12, 10), { rz: -0.35, tx: 0.14, ty: 0.17, tz: -0.02 }),
      );
      // Little owl beak + brass steampunk goggles on forehead
      headGoldExtras.push(
        transformGeo(makeCylinder(0.006, 0.042, 0.08, 8), { rx: Math.PI / 2, tx: 0, ty: -0.025, tz: 0.215 }),
        transformGeo(makeTorus(0.058, 0.016, 14, 8), { rx: Math.PI / 2 - 0.35, tx: -0.072, ty: 0.135, tz: 0.155 }),
        transformGeo(makeTorus(0.058, 0.016, 14, 8), { rx: Math.PI / 2 - 0.35, tx: 0.072, ty: 0.135, tz: 0.155 }),
        makeBox(0.05, 0.018, 0.018, 0, 0.135, 0.16),
      );
      headSecondaryExtras.push(
        // Goggle strap + glass lenses
        transformGeo(makeTorus(0.205, 0.016, 18, 8), { rx: -0.22, tx: 0, ty: 0.1, tz: 0 }),
        makeEllipsoid(0.046, 0.046, 0.016, -0.072, 0.135, 0.152, 6, 10),
        makeEllipsoid(0.046, 0.046, 0.016, 0.072, 0.135, 0.152, 6, 10),
      );
      // Brass clockwork wind-up key on back + side wings
      bodyGoldExtras.push(
        makeBox(0.024, 0.024, 0.1, 0, 0.25, -0.2),
        transformGeo(makeTorus(0.052, 0.015, 12, 8), { rz: Math.PI / 2, tx: 0, ty: 0.295, tz: -0.25 }),
        transformGeo(makeTorus(0.052, 0.015, 12, 8), { rz: Math.PI / 2, tx: 0, ty: 0.205, tz: -0.25 }),
      );
      bodySecondaryExtras.push(
        transformGeo(makeEllipsoid(0.055, 0.12, 0.1, 0, 0, 0, 8, 10), { rz: 0.3, tx: -0.21, ty: 0.24, tz: -0.03 }),
        transformGeo(makeEllipsoid(0.055, 0.12, 0.1, 0, 0, 0, 8, 10), { rz: -0.3, tx: 0.21, ty: 0.24, tz: -0.03 }),
      );
      break;
    }
    case 'otter': {
      // Round otter ears + cream muzzle + dark nose
      headPrimaryExtras.push(
        makeEllipsoid(0.052, 0.052, 0.038, -0.175, 0.13, -0.01, 8, 10),
        makeEllipsoid(0.052, 0.052, 0.038, 0.175, 0.13, -0.01, 8, 10),
      );
      headSecondaryExtras.push(
        // Crisp white astronaut helmet collar & upper brow rim
        makeTorus(0.215, 0.026, 18, 10, 0, -0.145, 0),
        transformGeo(makeTorus(0.215, 0.022, 18, 10), { rx: Math.PI / 2 - 0.18, tx: 0, ty: 0.03, tz: 0.04 }),
      );
      headGoldExtras.push(
        makeEllipsoid(0.034, 0.024, 0.025, 0, -0.02, 0.208, 6, 8),
        makeCylinder(0.01, 0.01, 0.11, 8, 0.19, 0.22, -0.04),
        makeEllipsoid(0.026, 0.026, 0.026, 0.19, 0.28, -0.04, 6, 8),
      );
      // Twin thruster jetpack on back
      bodySecondaryExtras.push(
        makeCylinder(0.052, 0.052, 0.18, 12, -0.068, 0.26, -0.17),
        makeCylinder(0.052, 0.052, 0.18, 12, 0.068, 0.26, -0.17),
      );
      bodyGoldExtras.push(
        makeCylinder(0.032, 0.048, 0.05, 10, -0.068, 0.15, -0.17),
        makeCylinder(0.032, 0.048, 0.05, 10, 0.068, 0.15, -0.17),
      );
      break;
    }
    case 'knight': {
      // Iconic Acorn-cap knight helmet + curved stem + golden crown band
      headSecondaryExtras.push(
        makeEllipsoid(0.245, 0.14, 0.235, 0, 0.135, 0, 10, 16),
        transformGeo(makeCylinder(0.022, 0.036, 0.11, 10), { rz: -0.25, tx: 0.02, ty: 0.28, tz: 0 }),
      );
      headGoldExtras.push(
        makeTorus(0.225, 0.022, 18, 8, 0, 0.075, 0),
        makeEllipsoid(0.035, 0.045, 0.02, 0, 0.11, 0.22, 6, 8),
      );
      // Little knight buckler shield + mini green cape
      bodyGoldExtras.push(
        transformGeo(makeCylinder(0.115, 0.115, 0.03, 14), { rz: Math.PI / 2, tx: -0.235, ty: 0.22, tz: 0.04 }),
        makeEllipsoid(0.04, 0.04, 0.03, -0.255, 0.22, 0.04, 6, 8),
      );
      bodyPrimaryExtras.push(
        transformGeo(makeBox(0.24, 0.22, 0.04, 0, 0, 0), { rx: 0.22, tx: 0, ty: 0.22, tz: -0.17 }),
      );
      break;
    }
    case 'crane': {
      // Origami crest + sleek golden beak
      headPrimaryExtras.push(
        transformGeo(makeCylinder(0.008, 0.048, 0.13, 4), { rx: -0.45, tx: 0, ty: 0.21, tz: -0.02 }),
      );
      headGoldExtras.push(
        transformGeo(makeCylinder(0.006, 0.042, 0.14, 4), { rx: Math.PI / 2 + 0.12, tx: 0, ty: -0.015, tz: 0.24 }),
      );
      // Graceful swept-back origami paper wings + folded tail
      bodySecondaryExtras.push(
        transformGeo(makeBox(0.32, 0.035, 0.18, 0, 0, 0), { rz: 0.32, ry: -0.25, tx: -0.26, ty: 0.28, tz: -0.04 }),
        transformGeo(makeBox(0.32, 0.035, 0.18, 0, 0, 0), { rz: -0.32, ry: 0.25, tx: 0.26, ty: 0.28, tz: -0.04 }),
        transformGeo(makeBox(0.12, 0.035, 0.2, 0, 0, 0), { rx: 0.55, tx: 0, ty: 0.22, tz: -0.22 }),
      );
      break;
    }
    case 'fox': {
      // Big pointed fox ears + snout
      headPrimaryExtras.push(
        transformGeo(makeCylinder(0.01, 0.072, 0.18, 10), { rz: 0.24, tx: -0.12, ty: 0.21, tz: -0.01 }),
        transformGeo(makeCylinder(0.01, 0.072, 0.18, 10), { rz: -0.24, tx: 0.12, ty: 0.21, tz: -0.01 }),
        makeEllipsoid(0.068, 0.05, 0.085, 0, -0.04, 0.195, 8, 10),
      );
      headSecondaryExtras.push(
        transformGeo(makeCylinder(0.006, 0.042, 0.12, 8), { rz: 0.24, tx: -0.12, ty: 0.2, tz: 0.025 }),
        transformGeo(makeCylinder(0.006, 0.042, 0.12, 8), { rz: -0.24, tx: 0.12, ty: 0.2, tz: 0.025 }),
      );
      headGoldExtras.push(
        // Little teapot-lid beret & brass knob on top of head!
        makeCylinder(0.095, 0.12, 0.032, 14, 0, 0.2, -0.01),
        makeEllipsoid(0.032, 0.032, 0.032, 0, 0.235, -0.01, 8, 10),
      );
      // Teapot spout + curved handle + big fluffy fox tail!
      bodySecondaryExtras.push(
        makeEllipsoid(0.075, 0.075, 0.09, 0.08, 0.24, -0.32, 8, 10),
      );
      bodyPrimaryExtras.push(
        transformGeo(makeEllipsoid(0.095, 0.095, 0.15, 0, 0, 0, 8, 12), { rx: 0.35, ry: 0.2, tx: 0.04, ty: 0.18, tz: -0.21 }),
      );
      bodyGoldExtras.push(
        transformGeo(makeCylinder(0.022, 0.038, 0.14, 10), { rz: 0.78, tx: -0.23, ty: 0.26, tz: 0.05 }),
        transformGeo(makeTorus(0.065, 0.018, 12, 8), { rx: Math.PI / 2, tx: 0.21, ty: 0.24, tz: 0 }),
      );
      break;
    }
    case 'moth': {
      // Feathery moth antennae
      headGoldExtras.push(
        transformGeo(makeCylinder(0.018, 0.008, 0.15, 8), { rz: 0.45, rx: 0.25, tx: -0.1, ty: 0.21, tz: 0.06 }),
        transformGeo(makeCylinder(0.018, 0.008, 0.15, 8), { rz: -0.45, rx: 0.25, tx: 0.1, ty: 0.21, tz: 0.06 }),
        makeEllipsoid(0.03, 0.03, 0.03, -0.15, 0.27, 0.09, 6, 8),
        makeEllipsoid(0.03, 0.03, 0.03, 0.15, 0.27, 0.09, 6, 8),
      );
      // Big sculptural double-layered moth wings + glowing amber lantern orb on chest!
      bodySecondaryExtras.push(
        transformGeo(makeEllipsoid(0.18, 0.15, 0.028, 0, 0, 0, 8, 12), { ry: -0.35, rz: 0.2, tx: -0.24, ty: 0.31, tz: -0.14 }),
        transformGeo(makeEllipsoid(0.18, 0.15, 0.028, 0, 0, 0, 8, 12), { ry: 0.35, rz: -0.2, tx: 0.24, ty: 0.31, tz: -0.14 }),
      );
      bodyPrimaryExtras.push(
        transformGeo(makeEllipsoid(0.12, 0.1, 0.026, 0, 0, 0, 8, 10), { ry: -0.35, rz: -0.15, tx: -0.2, ty: 0.17, tz: -0.15 }),
        transformGeo(makeEllipsoid(0.12, 0.1, 0.026, 0, 0, 0, 8, 10), { ry: 0.35, rz: 0.15, tx: 0.2, ty: 0.17, tz: -0.15 }),
      );
      bodyGoldExtras.push(
        // Glowing lantern orb + wing moon-spots
        makeEllipsoid(0.065, 0.075, 0.065, 0, 0.23, 0.21, 8, 10),
        makeEllipsoid(0.045, 0.045, 0.02, -0.27, 0.33, -0.11, 6, 8),
        makeEllipsoid(0.045, 0.045, 0.02, 0.27, 0.33, -0.11, 6, 8),
      );
      break;
    }
    case 'frog': {
      // Big joyful raised frog eye domes + crown
      headPrimaryExtras.push(
        makeEllipsoid(0.078, 0.078, 0.075, -0.095, 0.135, 0.09, 10, 12),
        makeEllipsoid(0.078, 0.078, 0.075, 0.095, 0.135, 0.09, 10, 12),
      );
      // Golden explorer compass badge on chest + cute tiny golden crown
      bodyGoldExtras.push(
        transformGeo(makeCylinder(0.075, 0.075, 0.028, 14), { rx: Math.PI / 2, tx: 0, ty: 0.23, tz: 0.175 }),
        makeEllipsoid(0.026, 0.026, 0.026, 0, 0.23, 0.195, 6, 8),
      );
      headGoldExtras.push(
        makeCylinder(0.068, 0.056, 0.055, 8, 0, 0.215, -0.02),
      );
      break;
    }
    default: {
      // Cloud Cat (Nori): pointed ears + fluffy cloud collar + puffy cloud tail + golden bell
      headPrimaryExtras.push(
        transformGeo(makeCylinder(0.012, 0.068, 0.15, 10), { rz: 0.22, tx: -0.125, ty: 0.19, tz: 0 }),
        transformGeo(makeCylinder(0.012, 0.068, 0.15, 10), { rz: -0.22, tx: 0.125, ty: 0.19, tz: 0 }),
      );
      bodySecondaryExtras.push(
        // Fluffy cloud collar ring of puffs
        makeEllipsoid(0.075, 0.06, 0.075, -0.13, 0.36, 0.08, 8, 10),
        makeEllipsoid(0.075, 0.06, 0.075, 0.13, 0.36, 0.08, 8, 10),
        makeEllipsoid(0.08, 0.06, 0.075, 0, 0.36, 0.14, 8, 10),
        makeEllipsoid(0.08, 0.06, 0.075, -0.14, 0.36, -0.07, 8, 10),
        makeEllipsoid(0.08, 0.06, 0.075, 0.14, 0.36, -0.07, 8, 10),
        makeEllipsoid(0.08, 0.06, 0.075, 0, 0.36, -0.14, 8, 10),
        // Cloud-puff tail
        makeEllipsoid(0.08, 0.08, 0.08, 0, 0.2, -0.22, 8, 10),
        makeEllipsoid(0.07, 0.07, 0.07, 0, 0.29, -0.28, 8, 10),
      );
      bodyGoldExtras.push(
        makeEllipsoid(0.042, 0.042, 0.042, 0, 0.31, 0.2, 8, 10),
      );
      break;
    }
  }

  const bodyPrimaryGeo = mergeGeos([torsoGeo, armsGeo, ...bodyPrimaryExtras]);
  const bodySecondaryGeo = mergeGeos([coinInner, bellyGeo, ...bodySecondaryExtras]);
  const bodyGoldGeo = bodyGoldExtras.length > 0 ? mergeGeos(bodyGoldExtras) : null;

  const headPrimaryGeo = headPrimaryExtras.length > 0 ? mergeGeos(headPrimaryExtras) : null;
  const headSecondaryGeo = headSecondaryExtras.length > 0 ? mergeGeos(headSecondaryExtras) : null;
  const headGoldGeo = headGoldExtras.length > 0 ? mergeGeos(headGoldExtras) : null;

  // Materials:
  // 0: rim (glossy player color)
  // 1: primary (smooth vinyl toy color)
  // 2: secondary (crisp light/contrast trim)
  // 3: accent (face/skin/cream tone)
  // 4: eyes (glossy jet black)
  // 5: white (eye catchlight)
  // 6: cheeks (rosy coral)
  // 7: gold (warm satin brass/gold)
  const materials = [
    { name: 'rim', color: ch.rim, metallic: 0.18, roughness: 0.25 },
    { name: 'primary', color: ch.primary, metallic: 0.04, roughness: 0.32 },
    { name: 'secondary', color: ch.secondary, metallic: 0.04, roughness: 0.34 },
    { name: 'accent', color: ch.accent, metallic: 0.02, roughness: 0.38 },
    { name: 'eyes', color: '#111827', metallic: 0.12, roughness: 0.1 },
    { name: 'glint', color: '#ffffff', metallic: 0.0, roughness: 0.1, emissive: '#ffffff' },
    { name: 'cheeks', color: '#fb7185', metallic: 0.0, roughness: 0.45 },
    { name: 'gold', color: ch.gold, metallic: 0.55, roughness: 0.24 },
  ];

  const bodyPrims = [
    { geo: coinRim, material: 0 },
    { geo: bodyPrimaryGeo, material: 1 },
    { geo: bodySecondaryGeo, material: 2 },
    { geo: feetGeo, material: 0 },
  ];
  if (bodyGoldGeo) bodyPrims.push({ geo: bodyGoldGeo, material: 7 });

  const headPrims = [
    { geo: headGeo, material: 3 },
    { geo: eyesGeo, material: 4 },
    { geo: eyeGlintGeo, material: 5 },
    { geo: cheeksGeo, material: 6 },
  ];
  if (headPrimaryGeo) headPrims.push({ geo: headPrimaryGeo, material: 1 });
  if (headSecondaryGeo) headPrims.push({ geo: headSecondaryGeo, material: 2 });
  if (headGoldGeo) headPrims.push({ geo: headGoldGeo, material: 7 });

  const nodes = [
    { name: 'root', children: [1] },
    { name: 'body', mesh: 0, translation: [0, 0, 0], children: [2] },
    { name: 'head', mesh: 1, translation: [0, 0.52, 0] },
  ];

  const meshes = [
    { name: 'BodyMesh', primitives: bodyPrims },
    { name: 'HeadMesh', primitives: headPrims },
  ];

  const animations = [
    {
      name: 'idle',
      tracks: [
        {
          node: 2,
          path: 'translation',
          type: 'VEC3',
          times: [0, 0.75, 1.5],
          values: [0, 0.52, 0, 0, 0.558, 0, 0, 0.52, 0],
        },
        {
          node: 2,
          path: 'rotation',
          type: 'VEC4',
          times: [0, 0.75, 1.5],
          values: [...quatZ(-0.04), ...quatZ(0.04), ...quatZ(-0.04)],
        },
      ],
    },
    {
      name: 'hop',
      tracks: [
        {
          node: 1,
          path: 'scale',
          type: 'VEC3',
          times: [0, 0.1, 0.24],
          values: [1.14, 0.84, 1.14, 0.88, 1.18, 0.88, 1, 1, 1],
        },
      ],
    },
    {
      name: 'land',
      tracks: [
        {
          node: 1,
          path: 'scale',
          type: 'VEC3',
          times: [0, 0.1, 0.26],
          values: [1, 1, 1, 1.18, 0.8, 1.18, 1, 1, 1],
        },
      ],
    },
    {
      name: 'pay',
      tracks: [
        {
          node: 2,
          path: 'rotation',
          type: 'VEC4',
          times: [0, 0.18, 0.36, 0.55],
          values: [...quatZ(0), ...quatZ(0.3), ...quatZ(-0.3), ...quatZ(0)],
        },
      ],
    },
    {
      name: 'celebrate',
      tracks: [
        {
          node: 1,
          path: 'translation',
          type: 'VEC3',
          times: [0, 0.18, 0.38, 0.58, 0.78],
          values: [0, 0, 0, 0, 0.32, 0, 0, 0, 0, 0, 0.25, 0, 0, 0, 0],
        },
        {
          node: 1,
          path: 'rotation',
          type: 'VEC4',
          times: [0, 0.38, 0.78],
          values: [...quatY(0), ...quatY(Math.PI), ...quatY(Math.PI * 2)],
        },
      ],
    },
    {
      name: 'sad',
      tracks: [
        {
          node: 2,
          path: 'rotation',
          type: 'VEC4',
          times: [0, 0.35, 0.7],
          values: [...quatX(0), ...quatX(0.38), ...quatX(0.32)],
        },
      ],
    },
    {
      name: 'jailed',
      tracks: [
        {
          node: 2,
          path: 'rotation',
          type: 'VEC4',
          times: [0, 0.5, 1.0, 1.5],
          values: [...quatY(0), ...quatY(0.5), ...quatY(-0.5), ...quatY(0)],
        },
      ],
    },
  ];

  return buildGlb({ materials, nodes, meshes, animations });
}

function buildHouseGlb() {
  const walls = makeBox(0.24, 0.18, 0.22, 0, 0.09, 0);
  const roof = makeCylinder(0.01, 0.19, 0.12, 4, 0, 0.24, 0);
  return buildGlb({
    materials: [
      { name: 'walls', color: '#10b981', roughness: 0.4 },
      { name: 'roof', color: '#065f46', roughness: 0.45 },
    ],
    nodes: [{ name: 'house', mesh: 0 }],
    meshes: [
      {
        name: 'HouseMesh',
        primitives: [
          { geo: walls, material: 0 },
          { geo: roof, material: 1 },
        ],
      },
    ],
  });
}

function buildHotelGlb() {
  const tower = makeBox(0.42, 0.42, 0.28, 0, 0.21, 0);
  const crown = makeBox(0.46, 0.08, 0.32, 0, 0.45, 0);
  return buildGlb({
    materials: [
      { name: 'tower', color: '#ef4444', roughness: 0.35, metallic: 0.1 },
      { name: 'crown', color: '#fbbf24', roughness: 0.25, metallic: 0.45 },
    ],
    nodes: [{ name: 'hotel', mesh: 0 }],
    meshes: [
      {
        name: 'HotelMesh',
        primitives: [
          { geo: tower, material: 0 },
          { geo: crown, material: 1 },
        ],
      },
    ],
  });
}

function buildDieGlb() {
  return buildGlb({
    materials: [{ name: 'ivory', color: '#fffdf7', roughness: 0.25 }],
    nodes: [{ name: 'die', mesh: 0 }],
    meshes: [{ name: 'DieMesh', primitives: [{ geo: makeBox(0.56, 0.56, 0.56), material: 0 }] }],
  });
}

function buildCardGlb() {
  return buildGlb({
    materials: [{ name: 'card', color: '#fffdf7', roughness: 0.35 }],
    nodes: [{ name: 'card', mesh: 0 }],
    meshes: [{ name: 'CardMesh', primitives: [{ geo: makeBox(1.4, 0.03, 0.9), material: 0 }] }],
  });
}

let totalBytes = 0;
for (const ch of CHARACTERS) {
  const buf = buildCharacterGlb(ch);
  const outPath = join(OUT_DIR, `char-${ch.id}.glb`);
  writeFileSync(outPath, buf);
  totalBytes += statSync(outPath).size;
}

const props = [
  ['house.glb', buildHouseGlb()],
  ['hotel.glb', buildHotelGlb()],
  ['die.glb', buildDieGlb()],
  ['card.glb', buildCardGlb()],
];

for (const [name, buf] of props) {
  const outPath = join(OUT_DIR, name);
  writeFileSync(outPath, buf);
  totalBytes += statSync(outPath).size;
}

console.log(
  `Exported ${CHARACTERS.length} chibi vinyl-toy characters + ${props.length} prop GLBs to ${OUT_DIR} (${(totalBytes / 1024).toFixed(1)} KB total).`,
);
