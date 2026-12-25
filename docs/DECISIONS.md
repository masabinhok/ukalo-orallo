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
