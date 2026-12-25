# Decisions

- 2026-12-25 — Keep three r188 with postprocessing 6.39.6 although its peer range ends at 0.187: PLAN.md fixes the stack and no newer stable release exists. `.npmrc` sets `legacy-peer-deps`; every phase is checked by rendering it.
- 2026-12-25 — The Blender MCP server was running but its tools were not exposed to the build session. Models are built by Python scripts in `scripts/blender/` run with the installed Blender 5.3 in background mode, limited to `bpy`, `bmesh`, `mathutils` and the standard library, the same as MCP safe mode.
- 2026-12-25 — Sky and far mountains render in their own 1:20 scene with depth cleared before the play area, instead of a logarithmic depth buffer: good depth precision without breaking the AO pass.
