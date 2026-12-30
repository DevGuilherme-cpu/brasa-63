// Gera public/models/burger.glb com as 8 peças provisórias. Sai na etapa 4, quando chegam os GLB da Meshy:
// o site só depende do arquivo e dos nomes das peças.
import { registerHooks } from 'node:module';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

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
  patty: 0.48,
  cheese: 0.3,
  bacon: 0.34,
  lettuce: 0.45,
  tomato: 0.2,
  onion: 0.24,
  bun_top: 0.36,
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
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
await doc.transform(
  weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.002 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
});
const bytes = await io.writeBinary(doc);
(await import('node:fs')).writeFileSync(new URL('../public/models/burger.glb', import.meta.url), bytes);
console.log(`${before} -> ${triangles()} triângulos, ${(bytes.length / 1024).toFixed(0)} KB`);
