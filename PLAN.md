# Ukalo Orallo (उकालो ओरालो) — game plan

A realistic browser riding game set in Nepal. The player rides a motorbike through
places that feel real: a Kathmandu gully, Durbar Square, the Nagarkot hill road,
Sindhuli Gadhi on the BP Highway, Manang/Mustang and the high Himalaya.

Stack (already installed in this repo): **Vite + three.js r188 + `postprocessing` +
Rapier physics**. Assets are built in **Blender 5.3 through Blender MCP**, exported as
glTF and loaded by three.js.

---

## 1. Core decisions (make these once, before building)

| Decision | Recommendation | Why |
|---|---|---|
| Vehicle | Generic 150–350cc motorbike (no real brand names or logos). Add a jeep later for Mustang. | Bikes are how people actually move through gullies; they fit every location. |
| Physics feel | **Arcade**, not simulation. Rapier rigid body plus raycast wheels; lean is visual, not physics. | True two-wheeler balance physics is hard to make fun. |
| Camera | Third person chase cam with speed-based FOV, plus an optional helmet cam. | The helmet cam sells realism in tight gullies. |
| Game loop | Free-ride first, then checkpoints/time trials per location. | A ride you enjoy is the core; rules come after. |
| World size | One location = one level, loaded separately. | Keeps each level within a browser memory budget. |
| Target | Desktop Chrome/Firefox, 60 fps on a mid-range GPU. Mobile later. | Realism costs GPU; pick a floor early. |

## 2. Locations: what each one needs

Ordered from easiest to hardest to build.

| Location | Look | Main building work | Data sources |
|---|---|---|---|
| **Upper Mustang / Manang** | Arid canyons, red-brown cliffs, dirt road, whitewashed houses, chortens, mani walls, prayer flags, Annapurna in the distance | Terrain is most of the work; few buildings | Real elevation (DEM) |
| **Nagarkot** | Ridge road, terraced fields, pine forest, sunrise over the Himalaya skyline | Terrain + road + vegetation scatter | DEM, OSM roads |
| **Sindhuli Gadhi (BP Highway)** | Hairpin mountain road, dense green forest, river valley, fort ruins on top | Spline road with banking, forest scatter | DEM, OSM road line |
| **Himalaya (high pass)** | Snow, ice, rock, thin light, strong blue sky | Snow shading, terrain, wind/snow particles | DEM |
| **Kathmandu gully** | Narrow brick lanes, Newari carved windows, tangled electric wires, shop shutters, potholes, dust, dogs, scooters | Many modular buildings and props | OSM street layout |
| **Durbar Square** (Basantapur/Patan/Bhaktapur) | Multi-tier pagoda temples, stone plinths, open brick plaza, pigeons, crowds | Detailed hero temples, the most art-heavy level | OSM footprints, your own reference photos |

**Recommended first level: Mustang.** It shows off realism (light, terrain, distance)
with the least modelling. Do the **Kathmandu gully** second; its building kit is then
reused for Durbar Square.

## 3. Pipeline

### 3a. Terrain (Mustang, Nagarkot, Sindhuli, Himalaya)
1. Download real elevation: **Copernicus GLO-30 DEM** (free, 30 m, attribution required)
   for the area you want. Crop it to roughly 4×4 km per level.
2. In Blender (via MCP): turn the heightmap into a mesh, add hand-sculpted detail
   near the road, carve the road in.
3. Export the height data for three.js as a 16-bit heightmap PNG plus a splat map
   (rock / dirt / grass / snow weights). In three.js, build the terrain in chunks with LOD.
4. Rapier: a heightfield collider from the same heightmap, so physics matches visuals.
5. Distant mountains: a separate low-poly ring or a painted backdrop beyond the play area.

### 3b. Roads
- Draw the road as a spline (from the OSM road line where it exists).
- Generate the road mesh from the spline in code or in Blender: width, banking,
  shoulders, decals (potholes, tyre tracks, puddles).
- Flatten the terrain under the road using the same spline.

### 3c. Buildings and props (Kathmandu gully, Durbar Square, villages)
Build a **modular kit** in Blender, not unique buildings. Each piece is a glTF:
- Newari house kit: brick wall segments (1–4 floors), carved wooden windows
  (*ankhi jhyal*, *sanjhyal*), doors, shop shutters, roof edges and eaves,
  modern concrete add-on floors (very typical of real gullies).
- Street clutter: electric poles with wire tangles, signboards (made-up shop names),
  water tanks on roofs, satellite dishes, laundry, potted plants, bricks, sand piles.
- Religious: small shrines, chortens, mani walls, prayer flags, prayer wheels.
- Hero pieces (Durbar Square only): two or three multi-tier pagoda temples. These are
  hand-modelled and the most work in the whole project.
- Then in three.js, place the kit pieces procedurally along OSM street footprints, with
  random variation (floors, window types, paint, damage).

### 3d. Asset sources (check every licence)
- **Poly Haven:** CC0 HDRIs, textures and some models. Safe to use anywhere.
  Search and import directly with Blender MCP's `search_assets`.
- **ambientCG:** CC0 PBR textures (brick, plaster, dirt, asphalt).
- **Sketchfab:** many Nepal temples and props, but licences vary.
  Only use CC0 or CC-BY, and keep a credits list.
- **Your own photos:** the best source for Nepal-specific details (wood carvings,
  shop fronts, signage). Photograph textures straight on, in even light.
- **OpenStreetMap:** street layouts and building footprints. ODbL licence, so credit
  "© OpenStreetMap contributors".
- Do **not** use Google Street View, Google Earth or random web photos as textures.

### 3e. Export rules (Blender → three.js)
- Format: **glTF binary (.glb)**, Y-up, metres, apply transforms.
- Geometry: **meshopt** compression. Textures: **KTX2** (Basis) via `gltf-transform`.
- Textures: base color in sRGB; normal/roughness/metal/AO in linear, ORM packed.
- Budgets per level: under 150 MB download, under 1.5M visible triangles,
  under 300 draw calls (use instancing for repeated kit pieces and vegetation).

## 4. Realistic rendering setup (lock this in during Phase 1)

These are the settings the **realistic-threejs** skill will record once they're proven in
the Mustang level.

- Renderer: `WebGLRenderer` with `antialias: false` (SMAA in post handles AA),
  pixel ratio capped at 1.5–2. Try `WebGPURenderer` later; don't start with it.
- Color: `outputColorSpace = SRGBColorSpace`; textures tagged correctly (see 3e).
- Tone mapping: **AgX** (or ACES Filmic), exposure tuned per location.
- Lighting: one **HDRI per location** through PMREM for sky and reflections, plus one
  directional sun matched to the HDRI sun.
- Shadows: **cascaded shadow maps** (`three/addons/csm`) for long views; soft
  shadows from a small sun angle.
- Post (`postprocessing`): N8AO or SSAO, subtle bloom, SMAA, slight vignette;
  depth of field only in the photo mode.
- Atmosphere: height fog / aerial perspective. This is the biggest realism win in the
  mountains. Dust particles in the gully, snow in the Himalaya.
- Materials: `MeshStandardMaterial` / `MeshPhysicalMaterial`; detail normal maps on
  terrain; decals for dirt, wet patches and tyre marks.

## 5. Phases

Each phase ends with something you can ride. Paste the prompt into Claude Code in this
folder.

**Phase 0 — Clean start (½ day)**
Rename the project, remove the Vite template, `git init`, set up folders
(`src/core`, `src/vehicle`, `src/levels`, `public/assets`), add a Rapier world and an
empty three.js scene with an orbit camera.
> *Prompt:* "Read PLAN.md. Do Phase 0: replace the Vite template with an empty
> three.js + Rapier scene using the rendering setup in section 4. Init git."

**Phase 1 — Ride on a flat test ground (1–2 days)**
Placeholder vehicle (a box), arcade physics with raycast wheels, chase cam, keyboard and
gamepad input, a speedometer. One vehicle controller with two tuning presets
(motorbike, scooter). Free-ride mode plus a race mode: start line, checkpoints, lap
timer, best time saved in localStorage. Lock in the rendering setup with a Poly Haven HDRI.
> *Prompt:* "Do Phase 1 from PLAN.md, including both modes and both vehicle presets.
> Keep handling arcade-style; lean is visual only."

**Phase 2 — Vehicle models (2–3 days)**
Model a generic motorbike, a generic scooter and a rider in Blender via MCP (or start
from CC0/CC-BY models and adapt them). Wheels and handlebar as separate nodes so they
can spin and steer.
> *Prompt:* "Do Phase 2. Use Blender MCP to build a generic 150cc motorbike and a
> generic 110cc scooter, no branding. Export to public/assets/ following section 3e."

**Phase 3 — Mustang vertical slice (1 week)**
DEM terrain, dirt road spline, chortens, mani walls, a small village, prayer flags in
wind, a Mustang HDRI, fog. One time-trial route with checkpoints along the dirt road,
and free ride over the whole map. Then: make the **realistic-threejs** skill with
`skill-creator`, recording the settings that worked.
> *Prompt:* "Do Phase 3. Start with terrain from the Copernicus DEM tile I put in
> data/mustang/. Then build the props in Blender via MCP."

**Phase 4 — Kathmandu gully (1–2 weeks)**
The Newari modular building kit, wire tangles, shop shutters, procedural street
placement from an OSM extract, dust, ambient sound (horns, temple bells, dogs).

**Phase 5 — More levels**
Nagarkot and Sindhuli Gadhi reuse the terrain and road tools. Durbar Square reuses the
gully kit plus hero temples. Himalaya adds snow shading.

**Phase 6 — Game layer**
Level select map of Nepal, checkpoints/time trials, traffic (scooters, microbuses,
tempos, cows and dogs as obstacles), day/night, sound and music, settings menu.

## 6. Risks

- **Durbar Square temples are very detailed.** Budget the most time there, or use
  CC-BY models from Sketchfab with credit.
- **Browser memory.** Real terrain plus dense buildings adds up fast; stick to the
  budgets in 3e and stream one level at a time.
- **Bike physics feel.** Expect to tune it repeatedly; keep all tuning values in one
  config file.
- **Licences.** Keep `CREDITS.md` from day one: every model, texture, HDRI and dataset.
- **Respect for real places.** Temples and stupas are sacred; avoid gameplay like
  crashing through shrines. Ride around them.

## 7. Decisions (2026-12-25)

1. **First location: Upper Mustang.**
2. **Modes from the start: both free ride and races/time trials.** Phase 1 already
   includes a start line, checkpoints and a lap timer on the flat test ground, so the
   race code is in place before Mustang. Mustang ships with free ride plus at least one
   time-trial route (for example Jomsom → Kagbeni → Lo Manthang dirt road).
3. **Vehicles: motorbike and scooter** (both generic, no brands). They share one
   arcade vehicle controller with separate tuning: the scooter accelerates faster off
   the line but has a lower top speed, smaller wheels and worse grip on dirt. Phase 2
   builds both models. Jeep stays a later idea.
4. **Name: Ukalo Orallo** (उकालो ओरालो, "uphill, downhill"). Package/folder name
   `ukalo-orallo`; Phase 0 renames package.json, the page title and the GitHub repo.
   The local folder keeps its old name during the build and can be renamed afterwards.

## 8. Milestone 3: Kathmandu open world (2026-12-25)

One seamless city level, `kathmandu`, with its own mode. Mustang and the highway stay as rides.

**World.** 4 x 4 km around Thamel, Ratna Park, the Bagmati and north Patan. Streets and building
outlines come from OpenStreetMap, ground from the Copernicus DEM. Buildings are generated from
their outlines in 128 m blocks (brick, plaster and concrete fronts, shutters, roof tanks), near
blocks in detail and far ones plain. The rest of the valley and the Himalaya are the backdrop.
A larger part of the valley can follow by loading squares, once this one runs well.

**Player.** On foot: walk, run, jump, crouch, aim. On vehicles: the existing controller, with the
handling the owner approved. Any motorbike or scooter in the street can be taken.

**People.** Up to 60 around the player on High, 25 on Low, drawn from a few shared animated bodies
with different clothes. They walk the pavements, gather at shops, run from gunfire, call the
police. They appear and vanish out of sight.

**Fighting.** Fists, pistol, shotgun, rifle. Hits are rays with recoil and spread; hurt people
stumble, fall and stay down. No gore. Enemies take cover, flank and miss often enough to be fair.
Hurting bystanders raises a wanted level of one to five; hiding lowers it. At zero health the
player wakes at a hospital and loses some money.

**Money and missions.** Rupees from missions, deliveries and races; spent on weapons, clothes,
repairs and a room that saves the game. About ten story missions about an invented gang, plus
endless side jobs. Everything is kept in `localStorage`.

**Performance.** The budgets in section 3e hold. Crowds use instancing with baked animation, and
people far away think less often.

## 9. Milestone 4: finish everything (2026-12-25)

The owner asked for a map, a horn, vehicle collisions, a smoother feel and everything that was left.
Approved plan; each phase is playable, checked and pushed before the next one starts.
### A. Map and horn
- Full-screen map on **M** (gamepad: Back): streets, you, missions, shops, gang corners, temples. Zoom, drag, and click to set a route. The game pauses while it is open.
- Horn on **H** (gamepad: left stick button), with its own sound for each vehicle. People step aside, and drivers ahead pull over or honk back.
- Sound on/off moves from M to **N**. All three keys can be changed in the settings.

### B. Vehicle collisions
- Today traffic follows fixed paths and does not react when hit. Struck vehicles will be shoved, spin, stop, and drive on or be abandoned.
- Hard crashes throw you off the bike and cost health; light ones only scrape and wobble.
- Dents, smoke and a repair price at the workshop. Crash sounds, sparks and a short camera shake. Hitting a police vehicle raises the wanted level.

### C. Smoother feel
- On foot: gentler starts, stops and turns, better jumps and landings, no sticking on kerbs and corners.
- Getting on and off is animated, and the camera glides between walking, riding and aiming.
- Clearer hit feedback, light gamepad aim help, gamepad rumble. I will also measure and remove frame hitches, not only average fps.
- Calm corner braking, 0–50 in about 3.5 s and the engine sound stay as you approved them.

### D. Cars, races and smarter enemies
- Drive taxis, microbuses, trucks and a new jeep, each with its own handling. The jeep also works in Mustang.
- Street races for money, and enemies that flank you.

### E. Better people and street life
- Rounder bodies, real shoulders and hands, better faces, smoother walking, more clothes.
- Cows and dogs in the road. Everyone steers around them, and they cannot be hurt.

### F. New places
- Nagarkot, then a snowy Himalayan pass: each with free ride and a time trial.
- Durbar Square in detail, for walking and riding only: no weapons, missions or damage near the temples.
- A larger Kathmandu, loaded in pieces as you move. This is the riskiest part: the city already downloads 21 MB of its 25 MB limit.

### G. Phones and finish
- Touch controls and a lighter phone setting. I can only simulate a phone here, so you would need to try a real one.
- All old checks plus new ones for crashes, map, horn, cars and races; 60 fps targets unchanged; README updated.

