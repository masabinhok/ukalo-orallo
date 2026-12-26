# Ukalo Orallo (उकालो ओरालो)

*Uphill, downhill.* A browser game set in Nepal. Walk and ride through an open Kathmandu with missions, street races, gunfights and police, or take a motorbike, a scooter or a jeep along four real roads: past the red cliffs of the Kali Gandaki in Upper Mustang, up the forest hairpins of the BP Highway, to the viewpoint of Nagarkot, or over the snow of Thorong La.

**[Play it in your browser](https://masabinhok.github.io/ukalo-orallo/)** (made for desktop Chrome and other Chromium browsers; phones and tablets get touch controls, tested on a simulated phone only)

![Title screen](docs/screenshots/title.jpg)

| | |
|---|---|
| ![A street in Kathmandu](docs/screenshots/city-street.jpg) | ![Riding through Kathmandu at night](docs/screenshots/city-night.jpg) |
| ![A gunfight at the storehouse](docs/screenshots/city-fight.jpg) | ![Riding beside the Kali Gandaki](docs/screenshots/ride.jpg) |
| ![Chorten and prayer flags near Chhusang](docs/screenshots/chorten.jpg) | ![A hairpin on the BP Highway](docs/screenshots/highway-hairpin.jpg) |
| ![Climbing towards Sindhuli Gadhi](docs/screenshots/highway-ride.jpg) | ![Tea house and fort ruins at the pass](docs/screenshots/highway-fort.jpg) |
| ![BP Highway in the menu](docs/screenshots/highway-title.jpg) | ![Time trial through the village](docs/screenshots/village.jpg) |
| ![Helmet view on the scooter](docs/screenshots/helmet.jpg) | ![Durbar Square](docs/screenshots/durbar-square.jpg) |
| ![The road to Nagarkot](docs/screenshots/nagarkot.jpg) | ![Snow on Thorong La](docs/screenshots/thorong-la.jpg) |
| ![The city map with a route](docs/screenshots/map-route.jpg) | ![Touch controls](docs/screenshots/touch-ride.jpg) |

## What is in the game

- **Kathmandu**, an open world of 6 × 6 km with 112,000 buildings and 910 km of streets from OpenStreetMap. The outer parts load while you move. Walk, run, take any motorbike, scooter, taxi, microbus, truck or jeep in the street, talk to people. Ten story missions about an invented gang, deliveries, three street races, gang corners to free, and shops for food, weapons, clothes, paint and a room of your own. Fists, pistol, shotgun and rifle; opponents take cover; the police look for you in five levels. One hour in the city takes a minute, with dusk, street lamps and lit windows. Everything is saved in the browser. A large map finds the closest shop and shows the way. Temples and stupas are quiet places: weapons stay away there, and on the whole of **Durbar Square**, whose temples stand where they really are and can be climbed.
- **Upper Mustang**, 4 × 4 km of terrain built from satellite elevation data, with the road, river and villages where they really are. The snow peaks on the horizon come from the same data.
- **The BP Highway**, another 4 × 4 km square: a narrow paved road that climbs 275 m through pine and broadleaf forest, between stone walls and tea houses, to the fort ruins at the pass. Road and houses follow OpenStreetMap; the ruins are imagined and stand where you can see them from the road.
- **Nagarkot**: the forest road up to the ridge above the valley.
- **Thorong La**: a trail over the 5,416 m pass, through snow and ice with little grip.
- **Free ride** over the whole map of every place, and a **time trial** with ten checkpoints. Your best time is saved in the browser for each vehicle.
- **Three vehicles** with different handling. The motorbike is faster and steadier on dirt. The scooter pulls away quicker, turns tighter and slides more. The jeep is heavy and hard to upset. Hitting things and other vehicles has consequences.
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

On a phone or tablet, hold it sideways. The left thumb steers or walks, pulled further it runs; the pedals and the other buttons are on the right; a finger anywhere else looks around. A tap on the small map opens the large one. The buttons come with the first touch.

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
| `node scripts/build-level.mjs mustang` (or `bp-highway`, `nagarkot`, `thorong-la`, `kathmandu`) | Builds the terrain from elevation and map data |
| `blender --background --factory-startup --python scripts/blender/vehicles.py -- "$PWD"` | Builds the motorbike, scooter and rider (`supercar.py`, `jeep.py` and `city_cars.py` for the cars, then `traffic.py` for their light versions, `props.py` for Mustang, `highway_props.py` for the forest and the highway, `hill_props.py` for Nagarkot and Thorong La, `durbar_props.py` for Durbar Square, `people.py` and `traffic.py` for Kathmandu) |
| `node scripts/optimize-models.mjs` | Compresses the models |

Checks, using headless Chromium on the built game (`npx playwright install chromium-headless-shell` once, then `npm run build`):

| Command | Does |
|---|---|
| `node scripts/verify.mjs --level mustang --trial` | Rides the time trial; `--only --vehicle jeep` picks one vehicle |
| `node scripts/shell-check.mjs /tmp` | Clicks through every menu |
| `node scripts/story-check.mjs` | Plays all ten missions, a delivery, a gang corner and the shops |
| `node scripts/map-check.mjs /tmp` | Uses the map and the horn |
| `node scripts/tiles-check.mjs` | Rides into the outer city and looks whether it loads in time |
| `node scripts/square-check.mjs` | Climbs the temples of Durbar Square and tries to fight there |
| `node scripts/drive-check.mjs cars` (or `police`, `flank`, `race:0` to `race:2`) | Cars, police jeeps, enemies, street races |
| `node scripts/crash-check.mjs`, `feel-check.mjs`, `street-check.mjs` | Collisions, handling, life in the street |
| `node scripts/touch-check.mjs` | Plays with fingers on a simulated phone |
| `node scripts/handling-check.mjs` | Measures pick-up, braking distance and U-turns of every vehicle against real ones |
| `node scripts/save-check.mjs` | Starts the city from saved games at every part of the day |
| `node scripts/night-check.mjs` | Looks at many places by day and night |

Set `CHROME` to a full Chromium to let the checks draw on an NVIDIA card, and run `node scripts/perf.mjs` to measure frame rates or `node scripts/hitch.mjs` to find slow frames.

## Frame rate

Measured at 1920 × 1080 on one laptop, in live play. The percentage is the resolution the game settles at to keep its pace.

| | Upper Mustang | BP Highway | Nagarkot | Thorong La | Kathmandu, open world |
|---|---|---|---|---|---|
| RTX 4060, High | 60 fps, 100 % | 60 fps, 100 % | 60 fps, 100 % | 60 fps, 100 % | 60 fps, 90–100 % |
| Intel UHD, Low | 60 fps, 90 % | 60 fps, 90 % | 60 fps, 90 % | 60 fps, 100 % | 60 fps, 80–100 % |
| Intel UHD, Medium | 60 fps, 70 % | 59–60 fps, 60–70 % | 58–60 fps, 70–80 % | 60 fps, 70 % | 55–60 fps, 60–70 % |

## How it is made

three.js with a custom terrain renderer, Rapier for physics, and models scripted in Blender. The design is in [PLAN.md](PLAN.md), choices made along the way in [docs/DECISIONS.md](docs/DECISIONS.md), and the rendering recipe in [.claude/skills/realistic-threejs](.claude/skills/realistic-threejs/SKILL.md).

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Elevation: Copernicus GLO-30 DEM, © DLR e.V. and Airbus Defence and Space GmbH, provided under Copernicus by the European Union and ESA. Sky and textures: [Poly Haven](https://polyhaven.com), CC0. The full list is in [CREDITS.md](CREDITS.md).

The code is under the [MIT licence](LICENSE).
