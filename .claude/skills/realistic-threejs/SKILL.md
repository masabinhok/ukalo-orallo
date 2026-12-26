---
name: realistic-threejs
description: Proven recipe for realistic outdoor rendering in three.js (r188, WebGL2, postprocessing), taken from the Upper Mustang level of Ukalo Orallo. Covers renderer and post chain, HDRI and sun, cascaded shadows, baked terrain light, aerial haze, heightfield terrain shading, props, Blender export and headless visual checks. Use it whenever you add or change a level, terrain, sky, lighting, fog, shadows, materials, props, vegetation or models in a three.js scene, and whenever a three.js picture looks flat, washed out, plastic, tiled, noisy or too slow, even if nobody says "realistic".
---

# Realistic outdoor scenes in three.js

These settings are in use in this repository and were checked by looking at rendered frames. Start from them, change one thing at a time, and look at the result (see "Check by looking").

What made the most difference, in order: aerial haze, a sun that matches the sky with baked terrain shadows, large-scale colour variation on the ground, then everything else.

## Renderer and post chain (`src/core/engine.js`)

| Setting | Value | Why |
|---|---|---|
| `antialias`, `depth`, `stencil` | `false` | The composer owns the buffers; SMAA does the edges |
| Buffer type | `HalfFloatType` | Keeps values above 1 for bloom and tone mapping |
| `outputColorSpace` | `SRGBColorSpace` | |
| `renderer.toneMapping` | `NoToneMapping` | AgX runs once, at the end of the post chain |
| Pixel ratio cap | 1 / 1.25 / 1.75 (low / medium / high) | The cheapest quality control |
| Camera near / far | 0.25 / 7000 | Works because the far mountains are drawn separately |

Pass order: backdrop scene → main scene (clears depth only) → N8AO → bloom + AgX + grading + vignette → SMAA.

- N8AO: `aoRadius 1.6`, `intensity 2.4`, half resolution on medium, off on low.
- Bloom: `intensity 0.35`, `luminanceThreshold 1.6`, mipmap blur. Only the sun, chrome and lamps should reach it.
- AgX is soft and slightly grey. Follow it with saturation `+0.24`, contrast `+0.2`, vignette darkness `0.42`.
- Exposure is per level: 0.92 in Mustang.

Peaks 30 km away and a bike 4 m away do not fit one depth buffer. Draw sky and far mountains in a second scene at 1:20 scale with a copied camera, then clear depth. This keeps ambient occlusion working, which a logarithmic depth buffer breaks.

`postprocessing` 6.39.6 declares `three < 0.188` but works with r188; `.npmrc` sets `legacy-peer-deps`.

## Sky, sun and shadows (`src/core/environment.js`)

1. Use a Poly Haven "pure sky" HDRI (2K). It has no ground, so real terrain can meet the horizon.
2. Find the brightest pixel to get the sun. Roll the pixel columns to turn the sky; it avoids the sign confusion of `backgroundRotation`.
3. Make two copies. For reflections (PMREM), clamp values at 9, because the directional light already is the sun, and fill the lower half with ground colour × 1.7 as bounce light. For the background, clamp at 40 and fill the lower half with the haze colour.
4. Sun: `CSM` lights, intensity 4.6, colour `0xfff0dc`. Sky (`environmentIntensity`): 0.8. That ratio gives crisp daylight with readable shade.

Cascades: 3 × 2048, range 160 m (medium) or 240 m (high), `practical` split, fade on, bias `-0.00025`, normal bias 0.03. Call `updateFrustums()` when the field of view changes by more than about 0.6°.

Do not put terrain in the shadow maps. Bake sun and sky visibility per height cell (`bakeLight` in `src/levels/fields.js`) and multiply them into **every** lit material, so a house in a mountain's shadow goes dark too. The bake and the real-time sun must share one direction: `src/levels/sun.js`.

Every lit material goes through `env.patch(material)`. One that is missed gets lit three times, once per cascade light, and has no haze.

Redraw the first cascade every frame, the second every 2nd and the third every 3rd (`shadow.autoUpdate = false`, then `needsUpdate`), and all of them after a camera jump. A skipped cascade keeps its old matrix, so the shadows stay in place.

## Aerial haze

Replace three's fog. In `applyHaze`:

- exponential density with height falloff, integrated along the ray: density `0.00005`/m, falloff `0.00032`/m in the thin air of Mustang; `0.0004` and `0.002` in a small basin
- extinction per channel `(0.72, 1.0, 1.45)`, so distance turns blue before it fades
- haze colour averaged from the HDRI horizon, tinted `(0.62, 0.76, 0.98)`, and warmer towards the sun

## Terrain and props

Read `references/terrain-and-props.md` before working on terrain, ground materials, scatter, vegetation, cloth or instancing.

## Cities, crowds and night

- Draw all houses with one material; the shader makes windows, shutters and signs from wall coordinates. Branch per surface and use `textureGrad` inside branches, or Intel chips pay for every texture on every pixel.
- One instanced draw per kind of person; bone matrices and clothes sit in one float texture, a row per person. Model files are quantised to -1..1: write positions out as floats before applying a matrix (`unpacked` in `bodies.js`).
- Two shadow cascades at 70 % of the usual distance are enough between houses.
- Night (`src/world/day.js`): street lamps and the headlight are uniforms in the shared patch (`lamps` in the level's `sky`), not lights. The sky picture is turned with the sun and its own sun is replaced.

## Models from Blender

Read `references/blender-export.md` before modelling or exporting.

## Budgets

Under 1.5 M visible triangles, 300 draw calls and 150 MB per level; the Mustang level downloads about 17 MB of assets. `renderer.info` counts shadow passes as well, so a cascade multiplies whatever casts shadows. When the count explodes, look at shadow casters first: letting only props within about 120 m cast shadows took the village from 7.3 M to 2.1 M.

Savings that did not change the picture, found by switching off one part at a time on the Intel chip:

- Draw no backdrop triangles under the playable square, props before terrain, and props nearest first.
- On very rough surfaces take the sky reflection from the ambient light (`matt` in `env.patch`).
- Cast tree shadows with the middle detail level (`withShadowShape` in `instances.js`).
- Give distant trees a material without `discard`: with it, the chip cannot skip hidden pixels.

Adaptive resolution (`keepPace` in `engine.js`) lowers the pixel ratio in steps of 0.1–0.2, down to 60 %, when a second averages over 18.5 ms. It never climbs back to a size that was too slow. On Intel UHD at 1080p this took Medium from 29 to 60 fps at 70 %. Laptops with two chips often give the browser the slow one, so measure on both with `scripts/perf.mjs`.

## Check by looking

A build that passes says nothing about the picture. After each visual change:

```bash
npm run build
node scripts/look.mjs out.jpg --query '?play&level=mustang&quality=high' --view=0,2.2,-5,0,1.2,3,60   # relative to the vehicle
node scripts/look.mjs out.jpg --query '?play&level=mustang' --view=w560,70,140,500,0,-150,60           # world position, height above ground
node scripts/verify.mjs --level mustang --trial   # ridden time trials, console errors, blank canvas
```

Open the image. Check one view from riding height, one from the air (tiling and seams show there) and one towards the horizon.

| What you see | Usual cause and fix |
|---|---|
| Washed out, pale | Albedo too bright. Keep dry ground at 0.2–0.45 linear before touching the lights |
| Pinkish slopes | AgX on bright red albedo. Darken it and shift towards orange |
| Visible tiling from above | Fade the texture to its mean with distance and let large noise carry the colour |
| Fine stripes on smooth ground | Height steps too coarse. Use about 1 cm (16-bit range over 800 m) |
| Contour-line ripples on hills | Rock ledges applied everywhere. Limit them to steep, noise-chosen faces with strong warping |
| Hard edge where the play area ends | Blend added detail back to the raw elevation over the last 200 m |
| Whole picture black for some views | One invalid pixel, spread by the bloom. Hide groups one by one, then look for `normalize` of a zero vector or an unclamped normal; `scripts/night-check.mjs` sweeps for it |
| Material three times too bright | It was not passed through `env.patch()` |

## Maps larger than one download

Kathmandu does this in `src/levels/tiles.js`; the terrain part is `Terrain.patch()`.

- Keep one full-size height, mask and light texture. Fill the outside from a rough grid (every 8th cell) and overwrite squares with `renderer.copyTextureToTexture()` from a plain `DataTexture`: only that square is uploaded.
- Fetch further ahead than anything is drawn, and build each part in a generator with about 2.5 ms per frame. That gave no frame over 26 ms on the RTX.
- Give the ground collider one heightfield per part and replace it only after the new one exists.
- Small props that were scattered over the rough ground are in the wrong places: clear those cells when the part arrives.
- Measure frame rates while riding too. Standing still says little, and any other program on the same chip spoils the numbers.
