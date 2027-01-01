// Gera src/assets/burger.glb: pães, carne, queijo, tomate e cebola feitos em código; bacon e alface da Meshy.
// Os originais da Meshy ficam em ../modelos-originais, fora do Git. O site só depende do arquivo e dos nomes das peças.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Document, getBounds, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  flatten,
  mergeDocuments,
  meshopt,
  prune,
  simplify,
  transformMesh,
  unpartition,
  weld,
} from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Ray, Vector3 } from 'three';
import { stack } from '../src/three/burger.ts';
import * as pieces from './pieces.mjs';

const ROUGHNESS = {
  bun_bottom: 0.82,
  bun_top: 0.68,
  seeds: 0.62,
  patty: 0.52,
  cheese: 0.42,
  bacon: 0.4,
  lettuce: 0.55,
  tomato: 0.36,
  onion: 0.3,
};

const mix = (a, b, k) => a.map((v, c) => v + (b[c] - v) * k);
const clamp = (v) => Math.min(1, Math.max(0, v));
/** Peças da Meshy: caixa final (mesmas medidas da peça que substituem) e correção de cor, quando a textura veio irreal. */
const MESHY = {
  bacon: {
    file: 'bacon-meshy.glb',
    min: [-1.23, -0.08, -0.78],
    max: [1.23, 0.14, 0.78],
    upright: true,
    // As tiras vieram coladas numa placa lisa, que ocupa os 10% de baixo.
    cut: 0.11,
    // Veio vermelho e amarelo puros: o amarelo vira gordura dourada, o vermelho vira carne frita.
    tint: (r, g, b) => {
      const color = mix([126, 38, 22], [222, 158, 104], clamp((g / Math.max(r, 1) - 0.2) / 0.5));
      return color.map((v) => v * (0.35 + (0.65 * Math.max(r, g, b)) / 255));
    },
  },
  lettuce: {
    file: 'alface-meshy.glb',
    min: [-1.24, -0.15, -1.2],
    max: [1.24, 0.13, 1.2],
    // Veio verde-limão: escurece e puxa para o verde de folha, mantendo claros os talos.
    tint: (r, g, b) => {
      const light = clamp((0.3 * r + 0.59 * g + 0.11 * b) / 225);
      return mix(mix([38, 66, 16], [112, 146, 48], light), [206, 214, 150], clamp((light - 0.72) / 0.28) * 0.8);
    },
  },
};

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene();
const texture = async (data, width, height, quality, scale = 1) =>
  doc
    .createTexture()
    .setMimeType('image/webp')
    .setImage(
      await sharp(data, { raw: { width, height, channels: 3 } })
        .resize(Math.round(width * scale))
        .webp({ quality })
        .toBuffer(),
    );

function primitive(geometry, material) {
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const result = doc.createPrimitive().setMaterial(material.setMetallicFactor(0));
  result.setIndices(accessor('SCALAR', new Uint32Array(geometry.index.array)));
  for (const [name, semantic, type] of [
    ['position', 'POSITION', 'VEC3'],
    ['normal', 'NORMAL', 'VEC3'],
    ['color', 'COLOR_0', 'VEC3'],
    ['uv', 'TEXCOORD_0', 'VEC2'],
  ])
    if (geometry.attributes[name]) result.setAttribute(semantic, accessor(type, geometry.attributes[name].array));
  return result;
}
const matte = (name) => doc.createMaterial(name).setRoughnessFactor(ROUGHNESS[name]);

async function baked(name, { geometry, color, normals, width, height, seeds }) {
  const material = matte(name)
    .setBaseColorTexture(await texture(color, width, height, 80))
    .setNormalTexture(await texture(normals, width, height, 62, 2 / 3));
  const mesh = doc.createMesh(name).addPrimitive(primitive(geometry, material));
  if (seeds) mesh.addPrimitive(primitive(seeds, matte('seeds')));
  scene.addChild(doc.createNode(name).setMesh(mesh));
}
await baked('bun_bottom', pieces.bunBottom());
const meat = pieces.patty();
await baked('patty', meat);
await baked('bun_top', pieces.bunTop());
// Três fatias diferentes, uma apoiada na outra.
const slices = doc.createNode('tomato');
for (const [n, [x, y, z, lean]] of [
  [-0.42, 0, -0.27, 0],
  [0.44, 0.015, -0.22, 0.03],
  [0.02, 0.05, 0.43, -0.07],
].entries()) {
  const { geometry, color, normals, width, height } = pieces.tomatoSlice(n);
  geometry.rotateX(lean).translate(x, y, z);
  const material = doc
    .createMaterial('tomato')
    .setRoughnessFactor(ROUGHNESS.tomato)
    .setBaseColorTexture(await texture(color, width, height, 80))
    .setNormalTexture(await texture(normals, width, height, 62, 2 / 3));
  slices.addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(primitive(geometry, material))));
}
scene.addChild(slices);
for (const [name, geometry, material] of [
  // Um fio de luz própria: imita a luz que atravessa a fatia.
  [
    'cheese',
    pieces.cheese(meat, stack(['patty', 'cheese']).bases[1]),
    matte('cheese').setEmissiveFactor([0.035, 0.016, 0.002]),
  ],
])
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive(geometry, material))));

const triangles = () =>
  doc
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())
    .reduce((sum, item) => sum + item.getIndices().getCount() / 3, 0);
const before = triangles();
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.002 }));
// Depois da simplificação, que deixava os anéis facetados.
const rings = matte('onion').setAlphaMode('BLEND').setAlpha(0.92).setEmissiveFactor([0.09, 0.088, 0.08]);
scene.addChild(doc.createNode('onion').setMesh(doc.createMesh('onion').addPrimitive(primitive(pieces.onion(), rings))));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
});

async function image(texture, size, tint) {
  const { data, info } = await sharp(texture.getImage())
    .removeAlpha()
    .resize(size)
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (tint)
    for (let i = 0; i < data.length; i += 3) data.set(tint(data[i], data[i + 1], data[i + 2]).map(Math.round), i);
  texture.setImage(await sharp(data, { raw: info }).webp({ quality: 82 }).toBuffer()).setMimeType('image/webp');
}

/** Tira os triângulos da fração de baixo da peça. */
function cutBelow(mesh, fraction) {
  const primitive = mesh.listPrimitives()[0];
  const position = primitive.getAttribute('POSITION');
  const [low, high] = [position.getMin([])[1], position.getMax([])[1]];
  const indices = primitive.getIndices();
  const y = (i) => position.getElement(i, [])[1];
  const kept = [];
  const all = indices.getArray();
  for (let i = 0; i < all.length; i += 3) {
    const triangle = all.slice(i, i + 3);
    if (triangle.reduce((sum, v) => sum + y(v), 0) / 3 > low + (high - low) * fraction) kept.push(...triangle);
  }
  indices.setArray(new Uint32Array(kept));
}

/** Folha: mais fina, com o fundo erguido para não furar o que está embaixo, e verde que varia de um lado a outro. */
function leaf(piece, mesh) {
  const item = mesh.listPrimitives()[0];
  const [position, normal] = [item.getAttribute('POSITION'), item.getAttribute('NORMAL')];
  const points = Float32Array.from(position.getArray());
  const corners = item.getIndices().getArray();
  // A emenda da textura repete vértices: com a mesma normal, ela não abre.
  const shared = new Map();
  const keys = [];
  for (let i = 0; i < position.getCount(); i++) {
    const key = [0, 1, 2].map((c) => Math.round(points[i * 3 + c] * 1e4)).join();
    keys.push(key);
    const sum = shared.get(key) ?? shared.set(key, [0, 0, 0]).get(key);
    normal.getElement(i, []).forEach((v, c) => (sum[c] += v));
  }
  for (const sum of shared.values()) sum.splice(0, 3, ...sum.map((v) => v / (Math.hypot(...sum) || 1)));
  // Triângulos por quadrado do chão, para achar rápido o outro lado da folha.
  const cell = 0.08;
  const grid = new Map();
  for (let t = 0; t < corners.length; t += 3) {
    const at = (c) => [0, 1, 2].map((k) => Math.floor(points[corners[t + k] * 3 + c] / cell));
    const [xs, zs] = [at(0), at(2)];
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++)
      for (let z = Math.min(...zs); z <= Math.max(...zs); z++) {
        const name = `${x},${z}`;
        (grid.get(name) ?? grid.set(name, []).get(name)).push(t);
      }
  }
  const [origin, way, hit] = [new Vector3(), new Vector3(), new Vector3()];
  const triangle = [new Vector3(), new Vector3(), new Vector3()];
  const ray = new Ray(origin, way);
  const thinned = new Map();
  for (const [i, key] of keys.entries()) {
    if (thinned.has(key)) continue;
    origin.fromArray(points, i * 3);
    way.fromArray(shared.get(key)).negate();
    const start = origin.clone();
    origin.addScaledVector(way, 0.002);
    let thickness = 0.12;
    const [cx, cz] = [Math.floor(start.x / cell), Math.floor(start.z / cell)];
    const seen = new Set();
    for (let x = cx - 1; x <= cx + 1; x++)
      for (let z = cz - 1; z <= cz + 1; z++)
        for (const t of grid.get(`${x},${z}`) ?? []) {
          if (seen.has(t)) continue;
          seen.add(t);
          triangle.forEach((v, k) => v.fromArray(points, corners[t + k] * 3));
          if (ray.intersectTriangle(...triangle, false, hit)) thickness = Math.min(thickness, hit.distanceTo(start));
        }
    // Sem outro lado por perto não há o que afinar.
    thinned.set(key, { start, way: way.clone(), depth: thickness < 0.12 ? thickness * 0.34 : 0 });
  }
  // Suaviza entre vizinhos: um salto de espessura viraria um dente na beira.
  const near = new Map([...thinned.keys()].map((key) => [key, new Set()]));
  for (let t = 0; t < corners.length; t += 3)
    for (let k = 0; k < 3; k++) near.get(keys[corners[t + k]]).add(keys[corners[t + ((k + 1) % 3)]]);
  for (let pass = 0; pass < 4; pass++) {
    const next = [...thinned].map(([key, { depth }]) => {
      const around = [...near.get(key)].map((other) => thinned.get(other).depth);
      return [key, Math.min(depth, (depth + around.reduce((a, b) => a + b, 0)) / (around.length + 1))];
    });
    for (const [key, depth] of next) thinned.get(key).depth = depth;
  }
  for (const [key, { start, way: inward, depth }] of thinned) thinned.set(key, start.addScaledVector(inward, depth));
  // Fundo da folha por distância ao centro: o miolo sobe até apoiar, a beira continua caindo.
  const BINS = 14;
  const floor = Array(BINS + 1).fill(0);
  for (const p of thinned.values()) {
    const bin = Math.min(BINS, Math.round((Math.hypot(p.x, p.z) / 1.05) * BINS));
    floor[bin] = Math.min(floor[bin], p.y);
  }
  const colors = new Float32Array(position.getCount() * 3);
  keys.forEach((key, i) => {
    const p = thinned.get(key);
    const r = Math.hypot(p.x, p.z);
    const at = Math.min(BINS - 1e-6, (r / 1.05) * BINS);
    const low = floor[Math.floor(at)] + (floor[Math.floor(at) + 1] - floor[Math.floor(at)]) * (at % 1);
    points.set([p.x, p.y - low * (1 - clamp((r - 0.85) / 0.25)), p.z], i * 3);
    // Manchas largas: do verde fechado ao amarelado, com a beira mais escura num trecho e queimada em outro.
    const patch = pieces.fractal(p, 1.5, 120);
    const border = clamp((r - 0.8) / 0.4);
    const tone = mix([0.72, 0.8, 0.62], [1, 0.98, 0.72], clamp(0.5 + patch * 0.95));
    colors.set(mix(tone, [0.5, 0.62, 0.4], border * clamp(0.35 - patch)), i * 3);
  });
  position.setArray(points);
  const accessor = piece.createAccessor().setType('VEC3').setArray(colors).setBuffer(position.getBuffer());
  item.setAttribute('COLOR_0', accessor);
}

/** As pontas do bacon caem com o próprio peso, para fora da carne. */
function droop(mesh) {
  const position = mesh.listPrimitives()[0].getAttribute('POSITION');
  for (let i = 0; i < position.getCount(); i++) {
    const [x, y, z] = position.getElement(i, []);
    position.setElement(i, [x, y - Math.max(0, Math.abs(x) - 0.8) ** 1.5 * 0.42, z]);
  }
}

for (const [key, { file, min, max, upright, cut, tint }] of Object.entries(MESHY)) {
  const piece = await io.read(fileURLToPath(new URL(`../../modelos-originais/${file}`, import.meta.url)));
  await piece.transform(flatten());
  const node = piece
    .getRoot()
    .listNodes()
    .find((n) => n.getMesh());
  const mesh = node.getMesh().setName(key);
  transformMesh(mesh, node.getWorldMatrix());
  if (upright) transformMesh(mesh, [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1]);
  node.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).setName(key);
  if (cut) cutBelow(mesh, cut);
  await piece.transform(weld(), prune());
  const box = getBounds(node);
  const [sx, sy, sz] = [0, 1, 2].map((c) => (max[c] - min[c]) / (box.max[c] - box.min[c]));
  const move = [sx, sy, sz].map((s, c) => min[c] - box.min[c] * s);
  transformMesh(mesh, [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, ...move, 1]);
  const material = mesh.listPrimitives()[0].getMaterial().setName(key);
  material.setMetallicFactor(0).setRoughnessFactor(ROUGHNESS[key]).setMetallicRoughnessTexture(null);
  material.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]).setOcclusionTexture(null);
  await image(material.getBaseColorTexture(), 1024, tint);
  if (material.getNormalTexture()) await image(material.getNormalTexture(), 512);
  await piece.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.55, error: 0.0015 }), prune());
  if (key === 'lettuce') leaf(piece, mesh);
  if (key === 'bacon') droop(mesh);
  mergeDocuments(doc, piece);
}
const [first, ...others] = doc.getRoot().listScenes();
for (const other of others) {
  for (const node of other.listChildren()) first.addChild(node);
  other.dispose();
}
await doc.transform(prune(), unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));

const bytes = await io.writeBinary(doc);
writeFileSync(new URL('../src/assets/burger.glb', import.meta.url), bytes);
console.log(`${before} -> ${triangles()} triângulos, ${(bytes.length / 1024).toFixed(0)} KB`);
