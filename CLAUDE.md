# Ukalo Orallo — rules for the autonomous build

This folder is being turned into **Ukalo Orallo**, a realistic browser riding game set in
Nepal. `PLAN.md` is the spec. Read it fully before doing anything.

The owner starts one session with one prompt and expects to come back to a finished,
deployed game. So:

## Work without stopping
- Do not ask the owner questions. When something is unclear, choose the option that best
  fits PLAN.md, record it in `docs/DECISIONS.md` (one line: date, decision, reason) and
  continue.
- If a step fails three times in a row, write the problem to `docs/DECISIONS.md`, take the
  simplest fallback that still gives a playable result, and move on. Never leave the
  game broken at the end of a phase.
- Work through the milestone in order (see "Scope" below). Keep a running checklist in
  `docs/PROGRESS.md` and update it after every phase, so a resumed or compacted session
  knows where it is.

## Scope of this run (Milestone 2)
Milestone 1 (Upper Mustang, both vehicles, menus, deployment) is finished and live. This run
adds **one level: the BP Highway below Sindhuli Gadhi**. Nothing else from PLAN.md phases 4–6
(no Kathmandu, no other levels, no traffic, no day and night).

- **A. Check and measure.** Build, run all checks below, and record the frame rate of Upper
  Mustang as the baseline. Check whether the `blender` MCP tools are available.
- **B. Terrain and road.** Find Sindhuli Gadhi and the BP Highway (Banepa–Bardibas) in
  OpenStreetMap, and pick about 4 × 4 km with the best run of hairpins. Take coordinates from
  the map data, not from memory. Make `scripts/build-mustang.mjs` work for any level. The road
  is paved and narrow: asphalt with worn edges, a painted edge line, drains, retaining walls
  and guard stones on the outside of bends. Height noise must not make the asphalt bumpy.
- **C. Models and forest.** Broadleaf and pine trees, undergrowth, stone retaining walls,
  roadside tea houses, distance stones, and the fort ruins on the hill. Trees need near, far
  and flat distant versions: overdraw from leaves is the main performance risk.
- **D. The ride.** Free ride and one time trial with 8–12 checkpoints. Add a `paved` surface
  to `tuning.js`. Every hairpin must be rideable on both vehicles without stopping.
- **E. Finish.** Add the place to the menus, with its own light, haze and birdsong or river
  sound. Run every check, update README, CREDITS and the skill, deploy, and play the live site.

## Feel: decided by the owner, do not undo
- **Braking in a corner must stay calm.** The line may only tighten slowly while the brake is
  on (`curvature` in `controller.js`). Accelerating stays believable: 0–50 km/h in about 3.5 s.
- **The engine is made of single exhaust strokes** at real firing rates (12–72 per second),
  not of steady oscillators, which sounded like a buzzer. Never louder or brighter than now.
- **The interface has one idea:** the live scene fills the screen, and the road's real climb
  profile is the signature. Deep sky blue, snow white, poplar yellow for the one thing to
  press. Khand for display, Mukta for text, Yatra One for the Devanagari name. No panels,
  cards, glass effects or cream backgrounds. A new level shows its own profile.
- **Keys can be changed** in the settings. New actions go in `BINDABLE` in `input.js`.

## Performance
- Target: 60 fps at 1920 × 1080 on the laptop's Intel graphics at Low and Medium with adaptive
  resolution, and at High on the RTX 4060. Measure with `scripts/perf.mjs`, alone, with
  nothing else running. If the scale sits at 0.6, the level is too heavy: fix the level.
- Budgets per level: 300 draw calls, 1.5 M triangles, 25 MB download.

## Git and GitHub
- The repo is `masabinhok/ukalo-orallo`; every push to `main` deploys to GitHub Pages.
- Do **not** rename this folder (it would break the running session).
- Commit in small, meaningful steps: one logical change per commit, every commit builds.
  Use Conventional Commits: `feat(vehicle): add raycast wheel suspension`,
  `fix(camera): stop chase cam clipping into terrain`, `chore: ...`, `docs: ...`,
  `perf: ...`, `art(mustang): add chorten and mani wall models`.
  Subject line under 72 characters; a body explaining *why* when it isn't obvious.
- Push after every phase (`git push`).
- Never commit `node_modules`, raw downloads (DEM `.tif` files), `.env` files or secrets.
  Raw data goes in `data/` (gitignored) and is re-created by a script in `scripts/`.
- Keep every committed file under 50 MB; keep the total repo small. Compress assets
  (see PLAN.md 3e) instead of using Git LFS.

## Verification (every phase)
- `npm run build` must pass before each commit that touches code.
- Check the game actually renders: use Playwright (dev dependency) with headless
  Chromium (`--use-angle=swiftshader --enable-unsafe-swiftshader`) to load the dev or
  preview server, wait for the scene, take a screenshot into `docs/screenshots/`, and
  fail if the console shows errors or the canvas is blank. Look at the screenshot
  yourself and fix what looks wrong.
- Run independent checks at the same time, and give each one a time limit of about a minute:
  `node scripts/shell-check.mjs <folder> menus`, the same with `ride`, and
  `node scripts/verify.mjs --level <id> --trial --only --vehicle <id>` for each vehicle.
- Before finishing, play through: start a time trial with each vehicle, pass all
  checkpoints with a scripted input sequence, confirm the results screen and best time.

## Blender (via Blender MCP)
- If the `blender` MCP tools are missing, run the installed Blender headless instead, as
  `scripts/blender/*.py` do; that is how every model so far was made. Do not touch the
  owner's open Blender window without its tools.
- With the tools, start with `get_scene_info` to check the connection. (`get_addon_status` has a known bug in this version; ignore its error.)
- Safe mode is on: scripts may only use `bpy`, `bmesh`, `mathutils` and pure stdlib.
  Export with `bpy.ops.export_scene.gltf` straight into `public/assets/`.
- Save the source `.blend` files to `art/` (committed if under 50 MB).

## Data and assets
- Terrain: Copernicus GLO-30 DEM from the public AWS bucket, no login needed. Tiles are named
  by their south-west corner, for example
  `https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N27_00_E085_00_DEM/Copernicus_DSM_COG_10_N27_00_E085_00_DEM.tif`.
  Sindhuli Gadhi lies near 86° E, so the `N27_00_E086_00` tile is probably needed as well.
  Process with the `geotiff` npm package under `scripts/` (GDAL is not installed). The DEM
  measures treetops, not ground: smooth forest noise out of the road and its edges.
- Use only CC0 (Poly Haven, ambientCG) or CC-BY assets. Record every asset, texture,
  HDRI and dataset in `CREDITS.md` with source URL and licence, including the
  Copernicus attribution and "© OpenStreetMap contributors" if OSM is used.
- No real brand names or logos on vehicles or signs.
- Treat temples, chortens and mani walls respectfully: they are obstacles to ride around,
  never things to smash or score points from.

## Finish
When Milestone 2 is done, the final commit updates `README.md` (new level, screenshots, what
Milestone 3 would add). Then print the repo URL, the Pages URL, the measured frame rates and
what could not be checked.
