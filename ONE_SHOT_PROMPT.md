# One prompt that rebuilds the ride

The real ride took 13 prompts and many review rounds (all in [PROMPTS.md](PROMPTS.md)). This page puts all of it into one prompt.

**Be honest with yourself about the result.** An AI model never builds the same thing twice, so this gets you close, not identical. The exact ride is the code in this repo.

## How to use it

1. Clone this repo and delete the `src/` folder. Keep `public/`: it has the boat, fish, rocks, plants, textures, sky and sounds.
2. Open the folder in Codex with GPT-6.3 Astra and paste the prompt below.
3. Let it run. It checks its own renders and keeps going until it's happy, so it takes a while.

```text
Build KONG LOR — Journey Through the Hidden River: a cinematic, ultra-realistic 3D boat ride through Kong Lor Cave in Khammouane Province, central Laos, that runs in the browser. Use Vite + TypeScript + Three.js with npm and a lockfile. Every asset you need is already in public/: the long-tail boat, river barb fish, Tripo karst boulders, stalactite cluster, Poly Haven CC0 textures (marble_cliff_05, mossy_rock, brown_mud_rocks_01, ganges_river_pebbles, weathered_brown_planks) at 4K, 2K and 1K, the Kloofendal misty morning sky, Poly Haven plants and rocks, water normal maps and the sound mix. Don't download or buy anything else.

The ride is about 180 seconds, driven by one ride-progress value: a karst river valley with steep pale limestone cliffs and dense humid jungle → one massive pale overhang at the cave mouth with an undercut waterline → the dark underground river, lit only by headlamps → a wide limestone chamber with stalactites, columns, curtains and rimstone pools, lit by warm lamps one formation at a time → out into a bright green valley on the far side. It must feel like Phou Hin Poun karst, not Vang Vieng or a tropical beach. No temples, villages, crystals or sunbeams through solid rock.

The boat is a narrow wooden motorized long-tail with low cross-benches, a pointed bow and an exposed rusty stern engine with a long shaft, a propeller and fine spray where it enters the water. Never a kayak, canoe or speedboat. The camera is a seated passenger: smooth, gentle sway, never moving apart from the hull, with one short rear-quarter shot from 8 to 14 seconds that shows the driver at the stern. The boat bobs, pitches and rolls with the water and leaves a soft V wake.

Make the water the hero: real reflections, depth colour from the banks, refraction over the shallows and riverbed stones. Vary every boulder (scale, rotation, burial). Give leaves translucency and dark undersides. Add small schools of fish with dark backs in both daylight reaches, a few swifts at the cave mouth, and fine drips and wet calcite in the cave. Sound is off by default and starts only from a visible "Sound" button: river, motor that follows the boat's speed, hull lap, birds in the valleys, and cave reverb with echoing drips.

Add quality tiers (?quality=hero|balanced|performance|mobile), ?hero=0 to stay seated, ?debug=1 for the route from above, ?stats=1, and ?capture=1 with window.__ride.seek(seconds) and window.__ride.duration so it renders frame by frame. Keep the build relative (base './') so it works from any folder.

Make everything ultra-detailed in texture and ultra-realistic. Keep self-verifying in the browser: render stills at 4K, compare them with real photos of Kong Lor, score every element out of 10 and keep refining until each one is a 9 before you report. Quality matters more than speed.
```
