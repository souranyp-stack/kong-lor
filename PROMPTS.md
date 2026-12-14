# The prompts

Kong Lor was built in **Codex** with **GPT-6.3 Astra** and Three.js, from these 13 prompts and one rule. They are word for word, in order.

## Before you copy them

- They were written for my project, so swap in your own place, files and assets.
- They mention files that are not in this repo: reference pictures, 3D models, and notes such as `docs/REFERENCE_KONG_LOR.md`.
- The reference pictures came from Nano Banana, the 3D models from Tripo (cleaned up in Blender), and the textures and skies from Poly Haven.

## Prompt 1 · Plan only

No building yet. Codex checks the references and assets, then writes a build plan and a checklist.

```text
We're building KONG LOR — Journey Through the Hidden River, a cinematic interactive 3D boat ride through Kong Lor Cave in Laos. Stage 00, audit and plan only. Read docs/CLAUDE_MASTER_HANDOFF.md and inspect every reference image in reference/ (including reference/generated). Before editing anything, inspect this workspace: package files, dependencies, current state and the assets already in public/ (4K PBR textures, HDRIs, the long-tail boat, fish and boulder GLBs) and docs/ASSET_REGISTER.md. Do not overwrite or delete existing work. Create docs/BUILD_PLAN.md and docs/QA_CHECKLIST.md, and update docs/ASSET_REGISTER.md where it is missing anything. Include the scene sequence: Lao river approach → Kong Lor cave mouth → dark underground river → dramatic limestone chamber → green valley beyond. Confirm the vehicle is a traditional narrow motorized long-tail boat, not a modern kayak. Separate documentary-grounded details from creative enhancements. Identify what must be generated in Tripo/Meshy, modeled in Blender, sourced as 4K PBR, or built procedurally in Three.js. Recommend the smallest reliable technical stack. Do not begin implementation until the plan and asset list are ready for review.
```

## Prompt 2 · Get the assets ready

Lighter versions of the 3D models and textures, so the scene runs in real time.

```text
The plan is approved. Keep Vite + TypeScript + Three.js, and add GSAP later for the camera choreography. Stage 01, asset kit. Most sourcing is done, so this stage is about finishing and optimizing the kit, not downloading more. You already saw the stalactite cluster and the five ambience loops arrive during the audit. Make sure both are fully registered.

Then make the kit real-time ready. Blender is installed at ~/Applications/Blender.app/Contents/MacOS/Blender and runs headless with -b. Keep every 4K master untouched and write derivatives beside it:
1. Inspect the ORM red channel on the four generated GLBs and set up a proper occlusion binding if it holds AO.
2. Make a mobile LOD for each generated GLB (about a quarter of the triangles, 2K textures) and simplify the two island trees to a scatter budget.
3. Create the missing water normal maps and foliage cards procedurally or from CC0 sources, with OpenGL normals for Three.js. Document that choice.
4. Prepare 2K and 1K texture variants for distant and mobile surfaces from the 4K sets the plan actually uses.

Do not buy anything or accept paid upsells. No pagodas, temples or village props. Update the register's optimized column for every derivative you create, and report anything still missing honestly.
```

## Prompt 3 · Block out the ride in grey

The whole route in plain blocks first. The `?capture=1` mode renders the ride frame by frame.

```text
Stage 02, greybox the full journey. Scaffold the app now (Vite + TypeScript + Three.js, npm with a lockfile, Draco decoder served locally) and build a real 3D greybox of the whole route before any final materials: river valley with karst silhouettes, a thick cave mouth, the underground passage, one large chamber and the far-side valley exit. Put the real longtail_boat.glb on an arc-length spline at a believable waterline. Use grey materials only.

Make the guided camera a seated passenger in the boat: smooth ease-in and ease-out, no cuts or teleports, from the approach through the threshold, the passage and the chamber reveal out into daylight. Drive everything from one ride-progress value.

Add two developer modes now, because I'll need them for testing and capture:
1. ?debug=1 shows the whole route from above with the spline, the boat and the camera frustum.
2. ?capture=1 disables the real-time clock and exposes window.__ride.seek(seconds) and window.__ride.duration, so the ride renders deterministically frame by frame at any resolution.

Verify that the boat stays above the water, the camera never enters rock and the path is continuous. Run typecheck and build, start the dev server and check the greybox in the browser yourself. Fix what you find, then report what you saw.
```

## Prompt 4 · The Lao landscape, first pass

```text
The dev server is now running at http://127.0.0.1:5173, started outside your sandbox. Use it for the browser checks you couldn't do, and don't stop it. The greybox works: I rendered it frame by frame through ?capture=1 and the route, lamp and debug plan all behave. Before materials, three greybox fixes: lengthen the ride to about 180 seconds, with most of the extra time in the cave passage and the chamber; give the cave mouth one massive pale overhang with an undercut waterline, like reference_01; and stop the chamber lights clipping to pure white.

Stage 03, the Lao exterior. Replace the greybox exterior with a detailed central-Laos limestone karst river valley based on the references. Use several distinct peak silhouettes in layered distance, steep weathered cliff faces, dense humid broadleaf jungle, exposed roots, riverbank boulders, vines and ferns. It must feel like Khammouane's Phou Hin Poun karst, not a tropical beach or Vang Vieng.

Use the 4K PBR sets on hero surfaces and the 2K/1K derivatives for distance and mobile. Blend moss and damp areas with vertex colour or procedural masks. The bank boulders currently read as rows of identical spheres: vary scale, rotation, burial depth and the Tripo, Poly Haven and procedural sources. Use the scatter trees and leaf cards with instancing. Build depth with foreground framing, middle-ground cliffs and hazy distant peaks under warm humid daylight. Keep the river a continuous 3D surface with shoreline geometry and submerged stones in the shallows.

Check composition from the passenger seat and one brief external hero angle, render stills yourself, and fix what looks wrong before reporting.
```

## Prompt 5 · The boat and its motion

```text
The exterior is a big step up. I reviewed my own renders at 1080p and the cave mouth, banks and exit valley read well. Two exterior notes for later polish: the sky is a flat off-white, so use the kloofendal misty morning HDRI or a matching physical sky so there is real cloud depth; and the foliage reads a little painterly, so give leaves translucency and darker undersides.

Stage 04, the boat and ride motion. Keep the existing long-tail model: weathered timber, pointed bow, low cross-benches, stern engine. The Tripo model's drive shaft is short, so add a proper long-tail shaft running from the engine back into the water with a small propeller and a fine spray where it enters. Do not turn it into a kayak, canoe or speedboat.

Give the boat subtle bob, pitch, roll and yaw driven by the same water motion, calm and physically plausible. Add a soft V-shaped wake and small bow ripples tied to speed. The passenger camera should feel seated: stable, with gentle parallax and a little body sway, never robotic and never moving independently of the hull. Include one brief external or over-the-shoulder angle for coverage, then return to the seat.

Check for clipping through the hull, gaps between boat and water and exaggerated rocking. Review it in the browser at the dev server, render stills and a short motion check yourself, and fix what looks wrong before reporting.
```

## The rule · Sent while prompt 5 was running

The message that raised the bar for every stage after it.

```text
From now on, for this stage and every stage after it: make everything ultra-detailed in texture and ultra-realistic. Keep self-verifying in the browser, rendering stills and comparing against the references, and keep refining until it is perfect before you report. Quality matters more than speed here.
```

## Prompt 6 · "It still looks like a game"

The turning point: say exactly what looks fake, one part at a time.

```text
Good work on the long-tail shaft and wake: the coverage shot finally reads as a real Lao long-tail. Before the cave, a dedicated photorealism pass on everything we have, because right now the frame still looks like a game, not a film. Make everything ultra-detailed in texture and ultra-realistic. I rendered it myself at 1080p and these are the gaps:

1. Rendering pipeline: physically based lighting with ACES or AgX filmic tone mapping and correct sRGB output, the HDRI as image-based light, a real sun with soft shadow maps cascaded along the route, ambient occlusion (GTAO or SSAO), subtle bloom only on real highlights, gentle colour grading and a touch of atmospheric scattering. The current image is flat and evenly lit.
Foliage: the leaf cards read painterly and flat. Near the camera, use real leaf geometry and the full-resolution Poly Haven plant models, with alpha-to-coverage, subsurface translucency, darker undersides, wind sway and varied hue. Keep the cards only for distance.
Rocks: the bank boulders are faceted. Use the 4K Poly Haven rock scans and Tripo boulders near the boat with displacement or parallax detail and wet darkening at the waterline.
Water: the reflections show white sky blobs, and there is a stray white spray patch on the water beside the hull. Make the river read as clear green water with depth colour and soft, accurate reflections.

Render stills from the seat and the coverage angle at 4K, look at 100% crops, compare against the reference photos, and keep refining until it is perfect before you report. Quality matters more than speed. Keep 60 fps on desktop as the target, and use quality tiers rather than lowering the hero look.
```

## Prompt 7 · Water

From here, Codex scores every element out of 10 against real photos.

```text
Now a refinement phase before any final footage. Every element must reach at least 9/10 realism: ultra-detailed texture, material, shape and light, self-verified until it is perfect. I researched the real Kong Lor cave and wrote docs/REFERENCE_KONG_LOR.md. The full plan and scoring rubric are in docs/REFINEMENT_PLAN.md. Read both first, and look up real photos of Kong Lor and of clear tropical rivers yourself.

Start with R1, the water, which must be as realistic as possible, and add the cinema quality tier for offline capture. Create docs/REALISM_SCORECARD.md and score every element honestly against the references, using 4K stills and 100% crops saved in docs/refine/. Keep refining the water until it scores at least 9/10, then report with the scorecard so I can review it before R2.

Sound rule for every pass: this Mac must never make a sound. Keep sound off by default, never press play in a visible browser, launch scripted browsers with --mute-audio, and verify audio only by rendering it offline to a WAV and analysing it.
```

## Prompt 8 · Rebuild the cave

```text
Great R1, and an honest scorecard. I rendered the cinema tier at 4K myself and score the outside water 8, not 9, for three reasons. Fix them alongside R2:
1. The open water reads slightly milky and too evenly saturated. Add the angle-dependent Fresnel gradient: clearer and darker green near the boat, more sky and canopy reflection toward the distance. Lower the saturation a touch and let the deep channel go darker.
Propeller: a real long-tail throws a rooster-tail spray plume up and back at speed, and leaves a churned white trail with foam patches that spread and fade. Ours is a thin sparkle line.
Bow: let the water pile up slightly at the bow and peel off along the hull.

Now R2, the cave, which is the heart of the video and currently scores 2 to 3. Rebuild the whole interior from docs/REFERENCE_KONG_LOR.md and real Kong Lor photos:
- true scale, up to 90 m wide and 100 m high;
- scalloped, bedded limestone with the tan mud band at the flood line and darker rock above;
- wet cream-white calcite formations with drip tips, columns, flowstone curtains and soda straws;
- sand bars, gravel beaches and rocky shallows;
- the boatmen's headlamps as the main light, with volumetric beams in damp air and true black beyond;
- the lit chamber with warm, tasteful fixtures and rimstone pools;
- the bright mouth seen from inside.
No faceted greybox may remain anywhere.

Make everything ultra-detailed in texture, material, shape and light. Score it against the photos at 4K with 100% crops, and keep refining until every cave row reaches at least 9/10. Then report with the updated scorecard. Same silent sound rule as before.
```

## Prompt 9 · Cave fixes, cliffs and jungle

```text
Huge step: the cave finally feels like Kong Lor. The mouth with the sand banks and mud band, and the lit chamber's scale, are excellent. My own 4K cinema check puts the cave at about 8, so fix these first:
1. Headlamps: the light pool has a hard circular cutoff and no visible beam. Give it a soft penumbra and falloff, visible volumetric beams in the damp air, and a little sway with the boatman's head. At 40 s there is also a soft grey disc artifact left of the formations.
Lit chamber: the rimstone slab on the right is blocky, flat-topped and overexposed, and the light fixture reads like a paddle stuck in it. Shape real terraced rimstone with scalloped dams and shallow pools, expose it properly, and make the fixtures small, plausible lamps that are partly hidden.
Formations: the vertical streaking is too uniform, like dripping wax. Vary the scale and direction, and add crisp drip tips, smoother flowstone sheets and some broken, older surfaces.

Then R3, the landscape: the karst mountains, rocks, trees, leaves and bamboo, from the plan and real photos of the Nam Hinboun valley. Give the karst towers near-vertical faces with grey and orange streaking, black run-off stripes, overhangs and vegetated ledges, and break up the triangular peaks. Add chips, mineral flecks and varied moss to the rocks. Add fig and banyan trees with tangled aerial roots, dense leaning bamboo clumps over the water, pandanus and lianas, and less repetition between tree crowns. Give the leaves translucency, waxy undersides and wind that varies by species. Give the sky a wider brightness range, and add rice and tobacco fields in the exit valley.

Keep everything ultra-detailed and self-verify at 4K with 100% crops until every row is at least 9/10, then report with the scorecard. Same silent sound rule.
```

## Prompt 10 · Finish the landscape

```text
The workspace is back, so please finish and sign off R3. I rendered the cinema tier at 4K myself. The bamboo, the approach and the headlamp beam are big wins. Three things still read as fake at 100%:
1. Exit at 160 s, top left: the rock lip of the mouth looks like a thin crumpled sheet of paper, with a straight pole through it. Give it real thickness and volume, with a broken limestone edge, and drop or re-root the pole.
Lit chamber at 98 s: the rimstone pools are flat, milky planes with jagged black rims, like cut-out decals. Rimstone dams are rounded, smooth cream calcite lips. The pools should be clear, shallow water over the calcite floor, with depth, refraction and soft reflections.
Exit valley at 175 s: the distant ridges are soft rounded hills. Make them steep karst towers and cliffs like the rest of the Nam Hinboun valley, with sheer grey faces and forest only on the ledges and tops.

Check these and every other row again at 4K with 100% crops, keep refining until each is truly 9/10, then sign off R3 with the updated scorecard. Same silent sound rule.
```

## Prompt 11 · Fish, birds and boatman

```text
R3 is a big win: the valley is now real sheer karst, the exit lip has volume, and the rimstone dams are proper rounded calcite. One small fix: the water in the rimstone pools glows pale cyan, as if it reflected a sky. Underground it should be clear and warm-tinted, showing the calcite floor beneath, and lit only by the chamber lamps.

Then R4, fish and wildlife, from docs/REFINEMENT_PLAN.md and the reference notes:
- Fish: schools of small silver barbs in the clear water near the entrance and in the exit-valley shallows, plus a few larger bronze-olive carp-like fish with reddish fins. Give them a spine-wave swim cycle, boids schooling and a scatter as the boat passes. They should be seen through refraction and depth colour, never floating on top. Remember that the fish GLB faces −X.
- Swifts or swallows darting around the cave mouth in daylight.
- Optionally, a water buffalo cooling in the exit shallows.
- Crew: a stern boatman visible only in the coverage shot.
Add a creature or person only if it reaches 9/10 at 4K. Otherwise leave it out of frame and say so in the scorecard.

Same bar as before: ultra-detailed, self-verified at 4K with 100% crops until every row is at least 9/10, then report with the scorecard. Same silent sound rule.
```

## Prompt 12 · Fix the fish and the engine

```text
Good progress. The schooling motion, the scatter and the warm pool water work well. My own 4K review at 100% scores two rows lower than the scorecard does:
1. Fish (about 7): from above, the barbs look like flat, pale-white stickers sitting on the surface. Real barbs seen from a boat show dark olive-grey backs, with silver only flashing when they turn. Fade them with depth: the deeper the fish, the greener and dimmer. Spread them over a range of depths, add soft caustic light and a faint shadow on the riverbed, and let the ripples break up their outline. They should be hard to see until they move.
2. Boatman and motor (about 5): at 6 and 15 s he reads as a mannequin. His sleeves are knitted tubes, he has no neck, his hands are hidden and the pose is stiff. The engine is a toy-like cream box. A real long-tail has an exposed, greasy, weathered car engine block on a pivot, with a rusty shaft, belts and a radiator. Rebuild the engine to that standard. For the boatman, either reach 9/10 with real anatomy, cloth folds, hands on the tiller and subtle motion, or frame the coverage shot only where he reads as a distant figure, as in the 12 s wide shot, and cut the close angles. Do not keep any close view below 9/10.

Re-verify at 4K with 100% crops, update the scorecard honestly, then report. Same silent sound rule.
```

## Prompt 13 · Sound

```text
R4 is signed off from my side. The fish are now properly subtle with dark backs, and the rusty engine with its radiator works. The boatman holds up in the wide shot only, so keep him there.

Now R5, the sound, following the R5 section of docs/REFINEMENT_PLAN.md: smooth river water, the long-tail motor, hull lap, birds in the valley, and the cave interior with echoing drips. The motor's pitch and gain follow the boat's speed and it echoes inside the cave. Use a convolution reverb that crossfades in as the daylight falls, and add soft swells when the boat passes through the shallows. It must sound smooth and real, with no audible loop seams.

Strict rule: this Mac must never make a sound. Sound is off by default and turns on only from a visible toggle. Never press it in a visible browser, launch any scripted browser with --mute-audio, and never play a file. Verify only offline: render the full 180 s mix to a WAV in docs/refine/audio/ and check the levels, the loop seams and the spectrum by analysis. Then add a row for each sound to the scorecard and report.
```

## What to steal from this workflow

1. **Plan first.** The first prompt builds nothing.
2. **Grey blocks before detail.** Fix the route and the pacing while it is cheap.
3. **One subject per prompt.** Water, then cave, then landscape.
4. **Review like a critic.** Name the moment, the place and what looks fake.
5. **Set a pass mark.** 9 out of 10 at 4K, or it is not in the frame.
