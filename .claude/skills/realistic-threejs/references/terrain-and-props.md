# Terrain and props

## Height data (`scripts/build-level.mjs`)

- Source: Copernicus GLO-30 (30 m), resampled bicubic to a 2 m grid, 2049². Large shapes stay real.
- A 30 m grid has no gullies or cliffs. Add them where the slope allows: ridged noise (up to 34 m) above a slope of 0.22, and rock ledges 38–64 m apart on steep, noise-selected faces.
- Cut roads with a smoothed height profile and a distance field. Widen the cut with the height difference, so slopes stay believable.
- Paved roads need a level strip wider than the asphalt: one 2 m grid triangle spans almost 3 m, so slopes that start at the edge poke through drains and walls. Where hairpin arms run close, narrow it. Solve the slopes between fixed road heights with relaxation instead of blending by distance.
- Read the deltas as signed numbers, or heights end at 65,535 steps. Use 5 mm steps for smooth asphalt; coarser ones show as ripples.
- Ship heights as 16-bit row deltas with split bytes, gzipped: 4 MB for 4.2 M samples. Decode with `DecompressionStream`. Derive normals on load.

## Drawing it (`src/levels/terrain.js`)

- Flat 64 × 64 cell chunks, instanced, one `InstancedMesh` per detail level. The vertex shader lifts them with `texelFetch` from a float height texture, so the terrain is four draw calls.
- Detail steps 1, 2, 4, 8 at 260, 750 and 1700 m. Skirts hide the cracks.
- Physics uses the same samples in a Rapier heightfield (column-major: `h[x * n + z]`).

## Ground shaders (`src/levels/looks.js`)

- Layers in two array textures: colour (sRGB), and normal XY + roughness. Five layers cost two texture units; WebGL2 only guarantees 16.
- Take **detail** from the texture's brightness and **colour** from large-scale noise and height bands. Photo colours mixed directly look like patchwork.
- Sample every layer at two unrelated scales and mix them, more of the large one with distance.
- Project cliffs from the side (x and z planes), so rock layers run level.
- Paint roads from the distance field: brighter smooth wheel tracks at ±1.15 m, stony soil between and beside them, edges shifted by noise. No second mesh, so no flicker.
- Shallow water is the same surface with roughness 0.09, a silt colour and two scrolling noise normals.

## Props (`src/levels/props.js`, `src/levels/instances.js`)

- Merge all primitives of a prop into one solid and one soft geometry. Colour, texture layer, roughness and metalness become vertex attributes, so every prop shares two materials.
- Add surface detail by triplanar mapping in object space with a per-instance offset. Buildings need no UVs.
- Limewash looks right with three things: rain streaks below the roof, mud splashed up to about a metre, and slow brightness noise.
- Soft parts move in the vertex shader. The weight is the distance from the pole for cloth and small for leaves. Add 22 % of the colour as emission in sunlight to fake light passing through.
- Instances: near set (full detail, casts shadows, about 85–160 m) and far set (firewood removed, a quarter of the leaves at 1.9 × size, no shadows).
- Fill small scatter (pebbles, scrub) per 64 m cell when the camera comes near, from a hash, so it is the same every time.
- Fade one-pixel lines such as power cables out by distance; they do not get thinner.

## Forest

- A crown is a few lumpy balls plus leaf sprays, all opaque geometry. A tiling texture of painted leaves with holes covers both; the holes close between 45 and 95 m.
- Normals must point away from the middle of the crown, whatever the mesh says. Inward ones cancel out and show as streaks and dark trees.
- Darken towards the inside and the bottom, and vary the green per tree.
- Three detail levels (about 2,000, 400 and 90 triangles, switching at 34 and 95 m). Beyond 260–420 m the forest ground itself rises 9 m and is painted as a canopy.
- Fill tree cells out to the full view distance, at most two new cells per frame.
