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

## Scope of this run (Milestone 1)
1. PLAN.md Phase 0 — clean start, git, public GitHub repo.
2. Phase 1 — vehicle controller (motorbike + scooter presets), free ride, race mode.
3. Phase 2 — motorbike, scooter and rider models.
4. Phase 3 — Upper Mustang level with free ride and one time-trial route.
5. Game shell — title screen, mode select (Free Ride / Time Trial), vehicle select,
   pause menu, results screen with best times, controls help, settings (graphics quality
   low/medium/high, volume). Engine and wind sound.
6. Deploy to GitHub Pages with a GitHub Actions workflow; the README links to the
   playable URL.
7. Create the `realistic-threejs` skill with the `skill-creator` skill, recording the
   rendering settings that were actually used (renderer, color space, tone mapping,
   lighting, shadows, post, texture sources, export rules).

Phases 4–6 of PLAN.md (other locations, traffic, more levels) are **not** in this run.

## Git and GitHub
- Phase 0: `git init -b main`, then create the repo with
  `gh repo create ukalo-orallo --public --source . --remote origin --push`
  (the GitHub CLI is already logged in). Add an MIT `LICENSE` for the code.
- Do **not** rename this folder (it would break the running session). Rename only
  `package.json`, the page title and any text references.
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
- Before finishing, play through: start a time trial with each vehicle, pass all
  checkpoints with a scripted input sequence, confirm the results screen and best time.

## Blender (via Blender MCP)
- Use the `blender` MCP tools for models. Start with `get_scene_info` to check the
  connection. (`get_addon_status` has a known bug in this version; ignore its error.)
- Safe mode is on: scripts may only use `bpy`, `bmesh`, `mathutils` and pure stdlib.
  Export with `bpy.ops.export_scene.gltf` straight into `public/assets/`.
- Save the source `.blend` files to `art/` (committed if under 50 MB).
- If Blender is not reachable, do not wait. Build the models procedurally in three.js
  (or from CC0 models) instead, note it in `docs/DECISIONS.md`, and continue.

## Data and assets
- Mustang terrain: Copernicus GLO-30 DEM from the public AWS bucket, no login needed:
  `https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N28_00_E083_00_DEM/Copernicus_DSM_COG_10_N28_00_E083_00_DEM.tif`
  (and the `N29_00_E083_00` tile). Kagbeni is about 28.84 N, 83.78 E; Lo Manthang about
  29.18 N, 83.96 E. Process with the `geotiff` npm package in a Node script under
  `scripts/` (GDAL is not installed). Pick one playable area of roughly 4 × 4 km around a
  real stretch of the Kali Gandaki / Upper Mustang road.
- Use only CC0 (Poly Haven, ambientCG) or CC-BY assets. Record every asset, texture,
  HDRI and dataset in `CREDITS.md` with source URL and licence, including the
  Copernicus attribution and "© OpenStreetMap contributors" if OSM is used.
- No real brand names or logos on vehicles or signs.
- Treat temples, chortens and mani walls respectfully: they are obstacles to ride around,
  never things to smash or score points from.

## Finish
When Milestone 1 is done, the final commit updates `README.md` with: what the game is,
the playable GitHub Pages link, screenshots, controls, how to run locally, credits, and
what Milestone 2 would add. Then print the repo URL and Pages URL.
