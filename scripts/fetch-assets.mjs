// Downloads the CC0 Poly Haven assets the game uses and converts them for the web.
// Usage: node scripts/fetch-assets.mjs
// Raw files are cached in data/polyhaven (gitignored); results go to public/assets.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const RAW = 'data/polyhaven';
const OUT = 'public/assets';
const HDRIS = { sky: 'kloofendal_48d_partly_cloudy_puresky', morning: 'qwantani_mid_morning_puresky' };
// `size` is the edge length in pixels of the converted maps.
const TEXTURES = {
  rocky_trail: { size: 1024 },
  gravelly_sand: { size: 1024 },
  ganges_river_pebbles: { size: 1024 },
  cliff_side: { size: 1024 },
  rustic_stone_wall: { size: 1024 },
  forest_leaves_02: { size: 1024 },
  asphalt_02: { size: 1024 },
  leafy_grass: { size: 1024 },
  brown_mud_rocks_01: { size: 1024 },
  red_brick_03: { size: 1024 },
  plastered_wall: { size: 1024 },
  brick_pavement_02: { size: 1024 },
};

async function cached(url, file) {
  const target = path.join(RAW, file);
  try { return await fs.readFile(target); } catch { /* not downloaded yet */ }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const data = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(target, data);
  return data;
}
const files = async (id) => (await fetch(`https://api.polyhaven.com/files/${id}`)).json();

await fs.mkdir(RAW, { recursive: true });
await fs.mkdir(`${OUT}/textures`, { recursive: true });
await fs.mkdir(`${OUT}/hdri`, { recursive: true });

for (const [name, id] of Object.entries(HDRIS)) {
  const { url } = (await files(id)).hdri['2k'].hdr;
  await fs.writeFile(`${OUT}/hdri/${name}.hdr`, await cached(url, `${id}_2k.hdr`));
}

for (const [id, { size }] of Object.entries(TEXTURES)) {
  const f = await files(id);
  const get = (map, name) => cached(f[map]['2k'].jpg.url, `${id}_${name}.jpg`);
  const [color, normal, rough] = [await get('Diffuse', 'color'), await get('nor_gl', 'normal'), await get('Rough', 'rough')];
  await sharp(color).resize(size, size).webp({ quality: 82 }).toFile(`${OUT}/textures/${id}_color.webp`);
  // Normal X and Y stay in R and G; Z is rebuilt in the shader, so B can hold roughness.
  const n = await sharp(normal).resize(size, size).removeAlpha().raw().toBuffer();
  const r = await sharp(rough).resize(size, size).greyscale().raw().toBuffer();
  for (let i = 0; i < size * size; i++) n[i * 3 + 2] = r[i];
  await sharp(n, { raw: { width: size, height: size, channels: 3 } })
    .jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(`${OUT}/textures/${id}_nr.jpg`);
  console.log(id);
}
