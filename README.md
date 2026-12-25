# Ukalo Orallo (उकालो ओरालो)

*Uphill, downhill.* A browser riding game set in Upper Mustang, Nepal. Take a motorbike or a scooter along 5.6 km of the real Beni–Lo Manthang road, past Chhusang and the red cliffs of the Kali Gandaki, or leave the road and explore.

**[Play it in your browser](https://masabinhok.github.io/ukalo-orallo/)** (made for desktop Chrome and other Chromium browsers)

![Title screen](docs/screenshots/title.jpg)

| | |
|---|---|
| ![Riding beside the Kali Gandaki](docs/screenshots/ride.jpg) | ![Chorten and prayer flags near Chhusang](docs/screenshots/chorten.jpg) |
| ![Time trial through the village](docs/screenshots/village.jpg) | ![Helmet view on the scooter](docs/screenshots/helmet.jpg) |

## What is in the game

- **Upper Mustang**, 4 × 4 km of terrain built from satellite elevation data, with the road, river and villages where they really are. The snow peaks on the horizon come from the same data.
- **Free ride** over the whole map, and a **time trial** with ten checkpoints. Your best time is saved in the browser for each vehicle.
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
| Chase or helmet view | C | Y |
| Pause | Esc or P | Start |
| Sound on or off | M | |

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
| `node scripts/build-level.mjs mustang` | Builds the terrain from elevation and map data |
| `blender --background --factory-startup --python scripts/blender/vehicles.py -- "$PWD"` | Builds the motorbike, scooter and rider (`props.py` for the village) |
| `node scripts/optimize-models.mjs` | Compresses the models |

Checks, using headless Chromium on the built game (`npx playwright install chromium-headless-shell` once, then `npm run build`):

| Command | Does |
|---|---|
| `node scripts/verify.mjs --level mustang --trial` | Rides the time trial on both vehicles |
| `node scripts/shell-check.mjs /tmp` | Clicks through every menu |

## How it is made

three.js with a custom terrain renderer, Rapier for physics, and models scripted in Blender. The design is in [PLAN.md](PLAN.md), choices made along the way in [docs/DECISIONS.md](docs/DECISIONS.md), and the rendering recipe in [.claude/skills/realistic-threejs](.claude/skills/realistic-threejs/SKILL.md).

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Elevation: Copernicus GLO-30 DEM, © DLR e.V. and Airbus Defence and Space GmbH, provided under Copernicus by the European Union and ESA. Sky and textures: [Poly Haven](https://polyhaven.com), CC0. The full list is in [CREDITS.md](CREDITS.md).

The code is under the [MIT licence](LICENSE).

## Next: Milestone 2

The BP Highway below Sindhuli Gadhi: a narrow paved road with hairpins through green forest. Later: a Kathmandu gully, Nagarkot, traffic and a level map of Nepal.
