// Compresses the GLB files that Blender wrote to data/build into public/assets/models.
// Usage: node scripts/optimize-models.mjs
import fs from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
await fs.mkdir('public/assets/models', { recursive: true });
for (const file of (await fs.readdir('data/build')).filter((f) => f.endsWith('.glb'))) {
  const doc = await io.read(`data/build/${file}`);
  // Nodes without a mesh are pivots the game looks up by name, so keep them.
  await doc.transform(dedup(), prune({ keepLeaves: true }), weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`public/assets/models/${file}`, doc);
  const [a, b] = await Promise.all([`data/build/${file}`, `public/assets/models/${file}`].map((f) => fs.stat(f)));
  console.log(file, `${(a.size / 1024).toFixed(0)} KB -> ${(b.size / 1024).toFixed(0)} KB`);
}
