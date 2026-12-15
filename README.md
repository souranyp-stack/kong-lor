# Kong Lor: Journey Through the Hidden River

A realistic 3D boat ride through Kong Lor Cave in Laos, built in Codex with GPT-6.3 Astra and Three.js. You start on the river, go into the mountain in the dark with a headlamp, and come out in a green valley on the other side.

- **Ride it live:** https://souranyp-stack.github.io/kong-lor/
- **Every prompt, word for word:** [PROMPTS.md](PROMPTS.md)
- **One prompt that rebuilds it:** [ONE_SHOT_PROMPT.md](ONE_SHOT_PROMPT.md)

Best in desktop Chrome. It loads a lot of 4K detail, so give it a moment. Sound is off until you press the button.

## Run it yourself

```bash
npm ci
npm run dev
```

Then open the address it prints. To build the site: `npm run build`.

| Add to the address | What it does |
|---|---|
| `?quality=hero` | Full detail. Also `balanced`, `performance` (the desktop default) and `mobile` |
| `?hero=0` | Stay in the passenger seat the whole ride |
| `?capture=1` | Fixed clock for rendering: `window.__ride.seek(seconds)` and `window.__ride.duration` |
| `?debug=1` | The route from above, with the boat and the camera |
| `?stats=1` | Frame rate, draw calls and triangles |

## What it's made of

- **Code:** everything in `src/`, written by Codex (GPT-6.3 Astra) with Three.js, Vite and TypeScript. The cave formations, water, jungle, engine, boatman, birds and lights are built in code.
- **Textures, sky, plants and rocks:** [Poly Haven](https://polyhaven.com), CC0. Marble cliff 05, mossy rock, brown mud rocks 01, Ganges river pebbles, weathered brown planks, the Kloofendal misty morning sky, island trees 01 and 02, fern 02, calathea orbifolia 01, pachira aquatica 01, root cluster 01, rock moss sets 01 and 02, and rock face 01.
- **Boat, fish, boulders and stalactites:** made with [Tripo](https://www.tripo3d.ai) from Nano Banana reference pictures, then cleaned up in Blender.
- **River, motor and cave sounds:** AI-generated, mixed in `scripts/`.

It's a creative interpretation of Kong Lor, not an exact copy of the cave.

Made by [Sourany Phomhome](https://x.com/SouranyPhomhome).
