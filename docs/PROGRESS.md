# Progress: Milestone 1

- [x] Phase 0: clean start, git, GitHub repo
- [x] Phase 1: vehicle controller, free ride, race mode
- [x] Phase 2: motorbike, scooter and rider models
- [x] Phase 3: Upper Mustang level, free ride and time trial
- [x] Game shell: menus, settings, results, sound
- [x] GitHub Pages deployment
- [x] `realistic-threejs` skill
- [x] Final play-through and README

Milestone 1 finished on 2026-12-25. Playable at https://masabinhok.github.io/ukalo-orallo/

## After the owner's first ride (2026-12-25)

- [x] Braking in corners, acceleration, camera and speed feel
- [x] New engine sound; separate engine and surroundings volume
- [x] New menus and riding display; keys can be changed
- [x] 60 fps on Intel UHD graphics at Low and Medium (1080p, adaptive resolution)

## Not tested

- The sound by ear, a physical gamepad, and Firefox.

# Milestone 2: BP Highway

- [x] A. Check the tools and measure the baseline: Upper Mustang at 1080p gives 60 fps on the RTX 4060 (High, full resolution); on Intel UHD 54 (Low) and 59 (Medium), both at the 60 % resolution floor, and 30 in one Medium run while other programs used the chip. No headroom on Intel, so the forest must be light.
- [x] B. Terrain and road: `build-level.mjs` builds any level; asphalt, edge line, drains, retaining walls, guard stones, parapets
- [x] C. Models and forest: two broadleaf trees and a pine in three detail levels, undergrowth, hill houses, tea house, distance stones, fort ruins
- [x] D. The ride: `paved` surface, ten checkpoints. Autopilot times: motorbike 5:15.2, scooter 5:51.1, no resets; slowest point in any bend 26 and 23 km/h
- [x] E. Menus, birdsong, checks, documents, deployment

Milestone 2 finished on 2026-12-25. Final frame rates at 1080p are in the README. The skipped hidden mountains and simpler sky reflection also lifted Upper Mustang on Intel from the 60 % floor to 90 % (Low) and 70 % (Medium).

## Not tested

- Birdsong and tyre sound by ear, the highway ridden by hand, a physical gamepad, and Firefox.
- Medium on Intel is at its limit on the highway: it holds 70 % at first and drops to 60 % after a dense stretch.

# Milestone 3: Kathmandu open world

- [x] A. City: 53,189 houses and 408 km of streets, shops, temples, poles and cables, rivers, parks; a 6 km time trial. Intel Low 60 fps at full resolution, Medium 60 at 60 %, RTX 4060 High 60
- [x] B. On foot (walk, run, jump, crouch, mouse camera), and on and off the motorbike and scooter
- [x] C. People and traffic: crowds that walk, talk, flee and cower; traffic on the left; any motorbike or scooter can be taken
  - Measured alone later: Medium on the Intel chip holds 60 fps at 70 %
- [x] D. Fighting: fists, pistol, shotgun, rifle; health; opponents that take cover; police with five levels; quiet temple grounds
- [x] E. Ten story missions, deliveries, six gang corners, shops (food, weapons, clothes, paint, room), saving; `scripts/story-check.mjs` plays all of them
- [x] F. Day and night with lamps and lit windows, city sound, menus, checks, documents, deployment

# Milestone 4: finish everything (PLAN.md section 9)

- [x] A. Full-screen map with routes, horn that people and drivers react to; `scripts/map-check.mjs`
- [x] B. Vehicle collisions: struck vehicles are pushed, spin and drive on or are left; riders fall off; dents, smoke, repairs; `scripts/crash-check.mjs`. Police vehicles do not exist yet, they come with the cars in D
- [x] C. Smoother feel: starts, stops, jumps and landings; animated getting on and off; the camera flies instead of cutting; mouse look while riding; aim help and rumble for gamepads; everything that moves is drawn between steps; house details are built in portions. `scripts/feel-check.mjs`, `scripts/hitch.mjs`: no frame over 26 ms in 1,200 on Intel Low
- [x] D. Cars, races and smarter enemies: taxi, microbus, truck and jeep with four wheels on the ground and their own handling (the jeep is in the menus for every level); police jeeps that bring officers; three street races against three others; opponents that come round the side. `scripts/drive-check.mjs cars|police|flank|race:0..2`; jeep trials: Mustang 335.9 s, highway 362.5 s, Kathmandu 352.5 s; 60 fps on Intel Low and RTX High, no frame over 26 ms
- [x] E. Better people and street life: new bodies with modelled faces, hands and shoulders, soft joints, two more kinds of clothes, a walk whose feet hold the ground (slip under 0.3 m/s while walking), both hands on the weapon; cows and dogs that traffic, racers and pedestrians go round and that nothing can hurt. `scripts/street-check.mjs animals|dogs|walk`. Frame times on Intel Low were measured in turn with the previous version while the owner's browser was busy: medians 17.0/17.3 and 18.1/18.1 ms; to be measured again on a quiet machine
- [x] F. New places
  - [x] Nagarkot: 4.7 km up the real road, forest, hotels, view tower, the Himalaya behind. Trials: motorbike 355.4 s, scooter 393.2 s, jeep 408.5 s. Intel Low 60 fps at 90 %, RTX 4060 High 60 at 100 %
  - [x] Thorong La: 4.4 km over snow from High Camp to the pass, snow and ice with their own grip, blowing snow. Trials: 283.8 / 303.7 / 327.5 s. Intel Low and RTX 4060 High 60 fps at 100 %
  - [x] Durbar Square: 16 models on their mapped outlines (Taleju, Maju Dega, Kasthamandap, Basantapur tower, Gaddi Baithak and others), steps that can be climbed on foot, brick paving, tiled eaves on the old town, pigeons, no weapons or harm anywhere on the square. `scripts/square-check.mjs`. Intel Low 60 fps at 100 %, RTX 4060 High 60 at 90 %
  - [x] Larger Kathmandu: 6 x 6 km, 112,000 houses, 910 km of streets. The middle 4 km comes first, 20 parts of about 0.33 MB follow as you move. `scripts/tiles-check.mjs`. RTX 4060 High 60 fps at 100 %, no slow frame while parts load. Riding on Intel at Low: 60 fps at 90 %
- [x] G. Touch controls (`src/ui/touch.js`, `scripts/touch-check.mjs`), a Phone quality that phones get by themselves, pages that fit a phone held sideways, all checks, README. Only tried on a simulated phone

## Milestone 5: driving, models and look (2026-12-26)
- [x] Tyre model, gears, tight turns, measured by handling-check
- [x] Supercar, superbike, detailed jeep, renewed motorbike
- [x] Painted houses, Nepali signs, awnings, prayer flags, Himalaya skyline
- [x] Detailed taxi, microbus, decorated lorry and scooter (`scripts/blender/city_cars.py`); traffic uses thinned versions of the same models
- [x] Street marks, kerbs, worn paint, warmer light, moving clouds, better faces and cloth
- [x] Crash check that failed once: 48 contact points and 28 repeats all pass; the failure could not be reproduced and its cause is unknown
- [x] The picture gets sharper again after a slow second; Medium on the Intel chip moves between 60 and 70 %
