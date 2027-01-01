// Gera src/assets/burger-celular.glb a partir do burger.glb: as mesmas peças, com menos triângulos e texturas menores.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
});
const doc = await io.read(fileURLToPath(new URL('../src/assets/burger.glb', import.meta.url)));

await doc.transform(weld());
let triangles = 0;
for (const mesh of doc.getRoot().listMeshes())
  for (const item of mesh.listPrimitives()) {
    simplifyPrimitive(item, { simplifier: MeshoptSimplifier, ratio: 0.35, error: 0.01 });
    triangles += item.getIndices().getCount() / 3;
  }

const normals = new Set(doc.getRoot().listMaterials().map((material) => material.getNormalTexture()));
for (const texture of doc.getRoot().listTextures()) {
  const { width } = await sharp(texture.getImage()).metadata();
  const image = sharp(texture.getImage()).resize(Math.round(width / 2));
  texture.setImage(await image.webp({ quality: normals.has(texture) ? 60 : 78 }).toBuffer());
}
await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));

const bytes = await io.writeBinary(doc);
writeFileSync(new URL('../src/assets/burger-celular.glb', import.meta.url), bytes);
console.log(`${triangles} triângulos, ${(bytes.length / 1024).toFixed(0)} KB`);
