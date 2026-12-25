# Ukalo Orallo (उकालो ओरालो)

*Uphill, downhill.* A browser game set in Nepal. Walk and ride through an open Kathmandu with missions, gunfights and police, or take a motorbike or a scooter along two real roads: past Chhusang and the red cliffs of the Kali Gandaki in Upper Mustang, or up the forest hairpins of the BP Highway to Sindhuli Gadhi.

**[Play it in your browser](https://masabinhok.github.io/ukalo-orallo/)** (made for desktop Chrome and other Chromium browsers)

![Title screen](docs/screenshots/title.jpg)

| | |
|---|---|
| ![A street in Kathmandu](docs/screenshots/city-street.jpg) | ![Riding through Kathmandu at night](docs/screenshots/city-night.jpg) |
| ![A gunfight at the storehouse](docs/screenshots/city-fight.jpg) | ![Riding beside the Kali Gandaki](docs/screenshots/ride.jpg) |
| ![Chorten and prayer flags near Chhusang](docs/screenshots/chorten.jpg) | ![A hairpin on the BP Highway](docs/screenshots/highway-hairpin.jpg) |
| ![Climbing towards Sindhuli Gadhi](docs/screenshots/highway-ride.jpg) | ![Tea house and fort ruins at the pass](docs/screenshots/highway-fort.jpg) |
| ![BP Highway in the menu](docs/screenshots/highway-title.jpg) | ![Time trial through the village](docs/screenshots/village.jpg) |
| ![Helmet view on the scooter](docs/screenshots/helmet.jpg) | |

## What is in the game

- **Kathmandu**, an open world of 4 × 4 km with 53,000 buildings and 408 km of streets from OpenStreetMap. Walk, run, take any motorbike or scooter in the street, talk to people. Ten story missions about an invented gang, deliveries, gang corners to free, and shops for food, weapons, clothes, paint and a room of your own. Fists, pistol, shotgun and rifle; opponents take cover; the police look for you in five levels. One hour in the city takes a minute, with dusk, street lamps and lit windows. Everything is saved in the browser. Temples and stupas are quiet places: weapons stay away there.
- **Upper Mustang**, 4 × 4 km of terrain built from satellite elevation data, with the road, river and villages where they really are. The snow peaks on the horizon come from the same data.
- **The BP Highway**, another 4 × 4 km square: a narrow paved road that climbs 275 m through pine and broadleaf forest, between stone walls and tea houses, to the fort ruins at the pass. Road and houses follow OpenStreetMap; the ruins are imagined and stand where you can see them from the road.
- **Free ride** over the whole map of every place, and a **time trial** with ten checkpoints. Your best time is saved in the browser for each vehicle.
- **Two vehicles** with different handling. The motorbike is faster and steadier on dirt. The scooter pulls away quicker, turns tighter and slides more.
- **A practice ground**: a small made-up dirt circuit with jumps.

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Accelerate | W or ↑ | Right trigger |
| Brake, then reverse | S or ↓ | Left trigger |
| Steer | A D or ← → | Left stick |
| Slide the rear wheel | Space | A |
| Back to the road | R | X |
| Chase or helmet view | V | Y |
| Pause | Esc or P | Start |
| Horn | H | Left stick button |
| Map: click to set a route | M | Back |
| Sound on or off | N | |

On foot in Kathmandu:

| Action | Keyboard and mouse | Gamepad |
|---|---|---|
| Walk, look around | W A S D, mouse | Left stick, right stick |
| Run, jump, crouch | Left Shift, Space, C | Left shoulder, A, right stick button |
| Shoot or punch, aim | Left button, right button | Right trigger, left trigger |
| Reload, next weapon | R, Q or the wheel | X, right shoulder |
| Get on or off, talk, enter a shop | E | B |

These are the starting keys; change them under Settings → Keys. The arrow keys always work.

The game picks a graphics quality for your computer and lowers the resolution when it slows down. If your laptop has two graphics chips, set your browser to use the faster one.

## Run it locally

Needs Node 22 or newer.

```bash
npm install
npm run dev
```

Everything the game needs is in the repository. These scripts recreate the assets from their sources:

| Command | Does |
|---|---|
| `node scripts/fetch-assets.mjs` | Downloads and converts the sky and textures |
| `node scripts/build-level.mjs mustang` (or `bp-highway`, `kathmandu`) | Builds the terrain from elevation and map data |
| `blender --background --factory-startup --python scripts/blender/vehicles.py -- "$PWD"` | Builds the motorbike, scooter and rider (`props.py` for Mustang, `highway_props.py` for the forest and the highway, `people.py` and `traffic.py` for Kathmandu) |
| `node scripts/optimize-models.mjs` | Compresses the models |

Checks, using headless Chromium on the built game (`npx playwright install chromium-headless-shell` once, then `npm run build`):

| Command | Does |
|---|---|
| `node scripts/verify.mjs --level mustang --trial` | Rides the time trial on both vehicles |
| `node scripts/shell-check.mjs /tmp` | Clicks through every menu |
| `node scripts/story-check.mjs` | Plays all ten missions, a delivery, a gang corner and the shops |
| `node scripts/night-check.mjs` | Looks at many places by day and night |

Set `CHROME` to a full Chromium to let the checks draw on an NVIDIA card, and run `node scripts/perf.mjs` to measure frame rates.

## Frame rate

Measured at 1920 × 1080 on one laptop, in live play. The percentage is the resolution the game settles at to keep its pace.

| | Upper Mustang | BP Highway | Kathmandu, open world |
|---|---|---|---|
| RTX 4060, High | 60 fps, 100 % | 60 fps, 100 % | 60 fps, 100 % |
| Intel UHD, Low | 60 fps, 90 % | 60 fps, 90 % | 60 fps, 70–90 % |
| Intel UHD, Medium | 60 fps, 70 % | 60 fps, 60–70 % | 60 fps, 70 % |

## How it is made

three.js with a custom terrain renderer, Rapier for physics, and models scripted in Blender. The design is in [PLAN.md](PLAN.md), choices made along the way in [docs/DECISIONS.md](docs/DECISIONS.md), and the rendering recipe in [.claude/skills/realistic-threejs](.claude/skills/realistic-threejs/SKILL.md).

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Elevation: Copernicus GLO-30 DEM, © DLR e.V. and Airbus Defence and Space GmbH, provided under Copernicus by the European Union and ESA. Sky and textures: [Poly Haven](https://polyhaven.com), CC0. The full list is in [CREDITS.md](CREDITS.md).

The code is under the [MIT licence](LICENSE).

## Next: Milestone 3

Buses, trucks and motorbikes to share the BP Highway with, and a third place: a Kathmandu gully or the road to Nagarkot. Later: a map of Nepal to choose places from.
