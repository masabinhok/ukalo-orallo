# Decisions

- 2026-12-25 — Keep three r188 with postprocessing 6.39.6 although its peer range ends at 0.187: PLAN.md fixes the stack and no newer stable release exists. `.npmrc` sets `legacy-peer-deps`; every phase is checked by rendering it.
- 2026-12-25 — The Blender MCP server was running but its tools were not exposed to the build session. Models are built by Python scripts in `scripts/blender/` run with the installed Blender 5.3 in background mode, limited to `bpy`, `bmesh`, `mathutils` and the standard library, the same as MCP safe mode.
- 2026-12-25 — Sky and far mountains render in their own 1:20 scene with depth cleared before the play area, instead of a logarithmic depth buffer: good depth precision without breaking the AO pass.
- 2026-12-25 — Textures ship as WebP and JPEG, not KTX2: no KTX2 encoder is installed, and the terrain packs its layers into two array textures (about 45 MB on the GPU), so the saving would be small.
- 2026-12-25 — The bike's heading and pitch are set through angular velocity and lean is visual only, so it can never fall over (PLAN.md: arcade, not simulation).
- 2026-12-25 — The flat Phase 1 test ground became a small made-up basin with a dirt circuit. It runs on the same terrain code as Mustang and stays in the game as "Practice ground".
- 2026-12-25 — Terrain does not cast real-time shadows. Its sun and sky visibility are baked into a map that every material reads; cascaded shadow maps cover the bike and props.
- 2026-12-25 — Sky: Poly Haven "Kloofendal 48d Partly Cloudy (Pure Sky)", because it has no ground, clear contrast and a sun high enough to light the canyon floor.
- 2026-12-25 — Rider arms are posed by two-bone IK in the game instead of a skinned armature: the hands stay exactly on the grips at any steering angle and the model stays a plain glTF.
- 2026-12-25 — The vehicles use plain PBR materials without image textures; form, clear coat and ambient occlusion carry the look, and each model stays under 600 KB.
- 2026-12-25 — Play area: 4.1 × 4.1 km around Chhusang (28.9125 N, 83.816 E). It holds 5.6 km of the real Beni–Lo Manthang road, the Kali Gandaki, layered red cliffs and a village.
- 2026-12-25 — The terrain is built by a Node script instead of in Blender: it is repeatable, and it can cut the road, terraces and riverbed from the OSM lines. A 30 m DEM has no cliffs or gullies, so those are added as noise on the steep slopes only; the large shapes are the real ones.
- 2026-12-25 — Road grade is limited to 13 %; steeper steps along the OSM line are DEM noise.
- 2026-12-25 — The far mountains are the same DEM out to 32 km, at 128 m spacing, so the snow peaks stand where they really are.
- 2026-12-25 — No separate road mesh: the terrain shader paints the road from a distance field, which avoids flicker between two surfaces and gives soft edges.
- 2026-12-25 — Chortens and mani walls are solid and stand clear of the road. They give no points and cannot be damaged.
- 2026-12-25 — Sound is synthesised with Web Audio (engine, wind, tyres, chimes): nothing to download or credit, and the engine follows the revs exactly.
- 2026-12-25 — Changing the graphics quality rebuilds the level and restores the rider's place and the running race, because shadow cascades and scatter density are fixed when a level loads.
