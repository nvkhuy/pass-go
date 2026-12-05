#!/usr/bin/env node
/**
 * Procedural glTF 2.0 (.glb) 3D asset generator for Pass Go — Veridian Bay.
 * Generates 100% original stylized low-poly characters (each with 7 animation clips:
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

// --- Primitive geometry builders returning { positions, normals, indices } ---

function makeBox(w, h, d, ox = 0, oy = 0, oz = 0) {
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const faces = [
    // +X
    { n: [1, 0, 0], v: [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]] },
    // -X
    { n: [-1, 0, 0], v: [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]] },
    // +Y
    { n: [0, 1, 0], v: [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]] },
    // -Y
    { n: [0, -1, 0], v: [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]] },
    // +Z
    { n: [0, 0, 1], v: [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]] },
    // -Z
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

function makeCylinder(rTop, rBot, h, segs = 12, ox = 0, oy = 0, oz = 0) {
  const positions = [];
  const normals = [];
  const indices = [];
  const hh = h / 2;

  // Side quads
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const base = positions.length / 3;
    positions.push(
      ox + c0 * rBot, oy - hh, oz + s0 * rBot,
      ox + c1 * rBot, oy - hh, oz + s1 * rBot,
      ox + c1 * rTop, oy + hh, oz + s1 * rTop,
      ox + c0 * rTop, oy + hh, oz + s0 * rTop,
    );
    normals.push(c0, 0, s0, c1, 0, s1, c1, 0, s1, c0, 0, s0);
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  // Top cap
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

  // Bottom cap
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

function makeOctaSphere(r, ox = 0, oy = 0, oz = 0) {
  const rings = 6;
  const segs = 10;
  const positions = [];
  const normals = [];
  const indices = [];

  for (let y = 0; y <= rings; y++) {
    const v = y / rings;
    const phi = v * Math.PI;
    for (let x = 0; x <= segs; x++) {
      const u = x / segs;
      const theta = u * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);
      positions.push(ox + nx * r, oy + ny * r, oz + nz * r);
      normals.push(nx, ny, nz);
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
    asset: { version: '2.0', generator: 'PassGo Procedural Exporter' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    meshes: gltfMeshes,
    materials: materials.map((m) => ({
      name: m.name,
      pbrMetallicRoughness: {
        baseColorFactor: hexToRgba(m.color),
        metallicFactor: m.metallic ?? 0.1,
        roughnessFactor: m.roughness ?? 0.45,
      },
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
  jsonChunkHdr.writeUInt32LE(0x4e4f534a, 4); // JSON

  const binChunkHdr = Buffer.alloc(8);
  binChunkHdr.writeUInt32LE(binBuffer.byteLength, 0);
  binChunkHdr.writeUInt32LE(0x004e4942, 4); // BIN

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
  { id: 'pip', primary: '#d97706', accent: '#fef3c7', rim: '#f59e0b', feature: 'owl' },
  { id: 'mochi', primary: '#0ea5e9', accent: '#e0f2fe', rim: '#38bdf8', feature: 'otter' },
  { id: 'bram', primary: '#16a34a', accent: '#dcfce7', rim: '#22c55e', feature: 'knight' },
  { id: 'zuzu', primary: '#ec4899', accent: '#fce7f3', rim: '#f472b6', feature: 'crane' },
  { id: 'koda', primary: '#ef4444', accent: '#fee2e2', rim: '#f87171', feature: 'fox' },
  { id: 'vesper', primary: '#8b5cf6', accent: '#ede9fe', rim: '#a78bfa', feature: 'moth' },
  { id: 'tango', primary: '#14b8a6', accent: '#ccfbf1', rim: '#2dd4bf', feature: 'frog' },
  { id: 'nori', primary: '#6366f1', accent: '#e0e7ff', rim: '#818cf8', feature: 'cat' },
];

function buildCharacterGlb(ch) {
  const baseGeo = makeCylinder(0.25, 0.29, 0.09, 14, 0, 0.045, 0);
  const bodyGeo = makeCylinder(0.15, 0.2, 0.3, 12, 0, 0.24, 0);
  const headGeo = makeOctaSphere(0.16, 0, 0, 0);
  const eyesGeo = mergeGeos([
    makeOctaSphere(0.026, -0.055, 0.02, 0.138),
    makeOctaSphere(0.026, 0.055, 0.02, 0.138),
  ]);

  // Distinct original silhouette hat/wings/ears per character
  let crestGeo;
  switch (ch.feature) {
    case 'owl':
      crestGeo = mergeGeos([
        makeCylinder(0.01, 0.05, 0.1, 6, -0.1, 0.14, 0),
        makeCylinder(0.01, 0.05, 0.1, 6, 0.1, 0.14, 0),
        makeBox(0.05, 0.04, 0.07, 0, -0.02, 0.16),
      ]);
      break;
    case 'otter':
      crestGeo = mergeGeos([
        makeCylinder(0.17, 0.17, 0.04, 14, 0, -0.12, 0),
        makeOctaSphere(0.045, -0.13, 0.1, 0),
        makeOctaSphere(0.045, 0.13, 0.1, 0),
      ]);
      break;
    case 'knight':
      crestGeo = mergeGeos([
        makeCylinder(0.04, 0.18, 0.14, 10, 0, 0.16, 0),
        makeCylinder(0.02, 0.02, 0.09, 6, 0, 0.25, 0),
      ]);
      break;
    case 'crane':
      crestGeo = mergeGeos([
        makeBox(0.36, 0.03, 0.14, 0, -0.14, -0.04),
        makeCylinder(0.01, 0.04, 0.14, 6, 0, 0.02, 0.17),
      ]);
      break;
    case 'fox':
      crestGeo = mergeGeos([
        makeCylinder(0.01, 0.06, 0.14, 5, -0.09, 0.16, 0),
        makeCylinder(0.01, 0.06, 0.14, 5, 0.09, 0.16, 0),
        makeBox(0.06, 0.05, 0.12, 0, -0.04, 0.14),
      ]);
      break;
    case 'moth':
      crestGeo = mergeGeos([
        makeBox(0.18, 0.2, 0.03, -0.18, -0.12, -0.1),
        makeBox(0.18, 0.2, 0.03, 0.18, -0.12, -0.1),
        makeOctaSphere(0.04, 0, 0.19, 0.04),
      ]);
      break;
    case 'frog':
      crestGeo = mergeGeos([
        makeOctaSphere(0.06, -0.08, 0.14, 0.06),
        makeOctaSphere(0.06, 0.08, 0.14, 0.06),
      ]);
      break;
    default:
      crestGeo = mergeGeos([
        makeOctaSphere(0.07, -0.1, 0.13, 0),
        makeOctaSphere(0.07, 0.1, 0.13, 0),
        makeOctaSphere(0.08, 0, 0.16, -0.04),
      ]);
      break;
  }

  // Node hierarchy: 0=root -> 1=body -> 2=head
  const nodes = [
    { name: 'root', children: [1] },
    { name: 'body', mesh: 0, translation: [0, 0, 0], children: [2] },
    { name: 'head', mesh: 1, translation: [0, 0.52, 0] },
  ];

  const materials = [
    { name: 'rim', color: ch.rim, metallic: 0.3, roughness: 0.35 },
    { name: 'primary', color: ch.primary, metallic: 0.08, roughness: 0.45 },
    { name: 'accent', color: ch.accent, metallic: 0.05, roughness: 0.4 },
    { name: 'eyes', color: '#0f172a', metallic: 0.1, roughness: 0.2 },
  ];

  const meshes = [
    {
      name: 'BodyMesh',
      primitives: [
        { geo: baseGeo, material: 0 },
        { geo: bodyGeo, material: 1 },
      ],
    },
    {
      name: 'HeadMesh',
      primitives: [
        { geo: headGeo, material: 2 },
        { geo: crestGeo, material: 1 },
        { geo: eyesGeo, material: 3 },
      ],
    },
  ];

  // All 7 required animation clips
  const animations = [
    {
      name: 'idle',
      tracks: [
        {
          node: 2,
          path: 'translation',
          type: 'VEC3',
          times: [0, 0.7, 1.4],
          values: [0, 0.52, 0, 0, 0.555, 0, 0, 0.52, 0],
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
          times: [0, 0.12, 0.25],
          values: [1.1, 0.86, 1.1, 0.9, 1.16, 0.9, 1, 1, 1],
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
          times: [0, 0.1, 0.25],
          values: [1, 1, 1, 1.16, 0.82, 1.16, 1, 1, 1],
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
          times: [0, 0.2, 0.4, 0.6],
          values: [...quatZ(0), ...quatZ(0.28), ...quatZ(-0.28), ...quatZ(0)],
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
          times: [0, 0.2, 0.4, 0.6, 0.8],
          values: [0, 0, 0, 0, 0.26, 0, 0, 0, 0, 0, 0.22, 0, 0, 0, 0],
        },
        {
          node: 1,
          path: 'rotation',
          type: 'VEC4',
          times: [0, 0.4, 0.8],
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
          values: [...quatX(0), ...quatX(0.35), ...quatX(0.3)],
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
          values: [...quatY(0), ...quatY(0.45), ...quatY(-0.45), ...quatY(0)],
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
      { name: 'walls', color: '#10b981', roughness: 0.45 },
      { name: 'roof', color: '#065f46', roughness: 0.55 },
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
      { name: 'tower', color: '#dc2626', roughness: 0.38, metallic: 0.12 },
      { name: 'crown', color: '#f59e0b', roughness: 0.3, metallic: 0.4 },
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
    materials: [{ name: 'ivory', color: '#fffdf7', roughness: 0.32 }],
    nodes: [{ name: 'die', mesh: 0 }],
    meshes: [{ name: 'DieMesh', primitives: [{ geo: makeBox(0.56, 0.56, 0.56), material: 0 }] }],
  });
}

function buildCardGlb() {
  return buildGlb({
    materials: [{ name: 'card', color: '#fffdf7', roughness: 0.4 }],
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
  `Exported ${CHARACTERS.length} rigged animated characters + ${props.length} prop GLBs to ${OUT_DIR} (${(totalBytes / 1024).toFixed(1)} KB total).`,
);
