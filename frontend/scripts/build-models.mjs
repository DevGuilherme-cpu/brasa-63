// Gera src/assets/burger.glb: pães, queijo e cebola feitos em código; carne, bacon, alface e tomate da Meshy.
// Os originais da Meshy ficam em ../modelos-originais, fora do Git. O site só depende do arquivo e dos nomes das peças.
import { writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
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

// A fonte das peças fica fora de frontend/: o three dela é resolvido a partir daqui.
registerHooks({
  resolve: (name, context, next) =>
    next(name, name.startsWith('three') ? { ...context, parentURL: import.meta.url } : context),
});
const THREE = await import('three');
const { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js');
const { CAMADAS } = await import('../../design/direcoes/src/burger.js');

const KEYS = ['bun_bottom', 'patty', 'cheese', 'bacon', 'lettuce', 'tomato', 'onion', 'bun_top'];
// Sem a camada de verniz do protótipo (cara na GPU), a rugosidade menor devolve o brilho.
const ROUGHNESS = {
  bun_bottom: 0.5,
  patty: 0.66,
  cheese: 0.3,
  bacon: 0.34,
  lettuce: 0.45,
  tomato: 0.2,
  onion: 0.24,
  bun_top: 0.36,
};

const mix = (a, b, k) => a.map((v, c) => v + (b[c] - v) * k);
const clamp = (v) => Math.min(1, Math.max(0, v));
/** Peças da Meshy: caixa final (mesmas medidas da peça que substituem) e correção de cor, quando a textura veio irreal. */
const MESHY = {
  patty: {
    file: 'carne-meshy.glb',
    min: [-1.12, -0.01, -1.12],
    max: [1.12, 0.37, 1.12],
    // Veio rosada, com cara de crua: vai do quase preto ao marrom assado.
    tint: (r, g, b) => mix([24, 11, 7], [122, 66, 40], clamp((0.3 * r + 0.59 * g + 0.11 * b) / 204)),
    // A brasa ilumina por baixo e deixava a borda vermelha: quanto mais a face olha para baixo, mais selada.
    seared: [0.07, 0.36, 0.48],
  },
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
    // A luz do site é quente e amarelava a folha.
    tint: (r, g, b) => [r * 0.62, g * 0.86, b * 0.8],
  },
  tomato: {
    file: 'tomate-meshy.glb',
    min: [-1.02, 0.02, -0.97],
    max: [1.02, 0.12, 0.97],
    // A casca veio laranja: só os tons saturados vão para o vermelho; miolo e sementes, claros, ficam.
    tint: (r, g, b) => mix([r, g, b], [r * 0.86, g * 0.22, b * 0.35], clamp((r - b) / 140 - 0.2)),
  },
};

function prepared(source, matrix, material) {
  const geometry = source.clone().applyMatrix4(matrix);
  geometry.deleteAttribute('uv');
  if (!geometry.attributes.color) {
    const { r, g, b } = material.color;
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return geometry;
}

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene();

KEYS.forEach((key, i) => {
  if (MESHY[key]) return;
  const root = new THREE.Group().add(CAMADAS[i][1]());
  root.updateMatrixWorld(true);
  const parts = [];
  root.traverse((node) => {
    if (!node.isMesh) return;
    for (let n = 0; n < (node.isInstancedMesh ? node.count : 1); n++) {
      const matrix = new THREE.Matrix4();
      if (node.isInstancedMesh) node.getMatrixAt(n, matrix);
      parts.push(prepared(node.geometry, matrix.premultiply(node.matrixWorld), node.material));
    }
  });
  const merged = mergeGeometries(parts);
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const primitive = doc
    .createPrimitive()
    .setIndices(accessor('SCALAR', new Uint32Array(merged.index.array)))
    .setAttribute('POSITION', accessor('VEC3', merged.attributes.position.array))
    .setAttribute('NORMAL', accessor('VEC3', merged.attributes.normal.array))
    .setAttribute('COLOR_0', accessor('VEC3', merged.attributes.color.array))
    .setMaterial(
      doc
        .createMaterial(key)
        .setRoughnessFactor(ROUGHNESS[key])
        .setMetallicFactor(0)
        .setDoubleSided(key === 'lettuce'),
    );
  scene.addChild(doc.createNode(key).setMesh(doc.createMesh(key).addPrimitive(primitive)));
});

const triangles = () =>
  doc
    .getRoot()
    .listMeshes()
    .reduce((sum, mesh) => sum + mesh.listPrimitives()[0].getIndices().getCount() / 3, 0);
const before = triangles();
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.002 }));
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

/** Escurece, por vértice, as faces viradas para baixo: a cor multiplica a textura. */
function sear(piece, mesh, color) {
  const primitive = mesh.listPrimitives()[0];
  const normal = primitive.getAttribute('NORMAL');
  const colors = new Float32Array(normal.getCount() * 3);
  for (let i = 0; i < normal.getCount(); i++) {
    const down = clamp((0.7 - normal.getElement(i, [])[1]) / 0.75);
    colors.set(mix([1, 1, 1], color, down), i * 3);
  }
  const accessor = piece.createAccessor().setType('VEC3').setArray(colors).setBuffer(normal.getBuffer());
  primitive.setAttribute('COLOR_0', accessor);
}

for (const [key, { file, min, max, upright, cut, tint, seared }] of Object.entries(MESHY)) {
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
  if (seared) sear(piece, mesh, seared);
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
