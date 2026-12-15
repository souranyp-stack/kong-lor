import { installSound } from './sound.ts'
import { boatman } from './boatman.ts'
import { swifts } from './swifts.ts'
import { fish } from './fish.ts'
import { cavern } from './cavern.ts'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { makeOverview } from './debug.ts'
import { center, duration, smooth } from './route.ts'
import { makeTerrain } from './terrain.ts'
import { landscape, shore } from './valley.ts'
import { jungle } from './jungle.ts'
import { surfaces, dressPortal } from './surfaces.ts'
import { rideAt, viewAt } from './motion.ts'
import { dressBoat } from './timber.ts'
import { fitDrive } from './drive.ts'
import { skyDome, sunlight, type Quality } from './daylight.ts'
import { film } from './film.ts'
import { shallows } from './shallows.ts'
import { makeWater } from './water.ts'

declare global {
  interface Window {
    __ride?: { readonly duration: number; seek(seconds: number): void }
  }
}
const params = new URLSearchParams(location.search)
const capture = params.get('capture') === '1'
const debug = params.get('debug') === '1'
const status = document.querySelector<HTMLElement>('#status')!
const canvas = document.querySelector('canvas')!

// An inspection camera must never expose the wide-shot figure up close.
const coverage = params.get('hero') !== '0' && !(capture && params.has('study'))
const tier = params.get('quality')
const quality: Quality =
  tier === 'cinema' ||
  tier === 'mobile' ||
  tier === 'hero' ||
  tier === 'balanced' ||
  tier === 'performance'
    ? tier
    : matchMedia('(pointer:coarse)').matches
      ? 'mobile'
      : capture
        ? 'hero'
        : 'performance'
const mobile = quality === 'mobile'
const cinema = quality === 'cinema'
const hero = quality === 'hero' || cinema
async function loadBoat() {
  const draco = new DRACOLoader().setDecoderPath(import.meta.env.BASE_URL + 'draco/')
  const loader = new GLTFLoader().setDRACOLoader(draco)
  // Skip the embedded boat maps in plan view.
  if (debug)
    loader.register(() => ({
      name: 'GreyboxBoat',
      loadMaterial: async () => new T.MeshLambertMaterial({ color: 0x252525, side: T.DoubleSide }),
    }))
  try {
    const { scene } = await loader.loadAsync(
      mobile || quality === 'performance'
        ? (await import('../public/models/boat/longtail_boat_mobile.glb?url')).default
        : import.meta.env.BASE_URL + 'models/boat/longtail_boat.glb',
    )
    if (debug)
      scene.traverse((o) => {
        if (o instanceof T.Mesh) o.renderOrder = 13
      })
    return scene
  } finally {
    draco.dispose()
  }
}

async function start() {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: debug,
    preserveDrawingBuffer: capture,
    powerPreference: 'high-performance',
  })
  renderer.outputColorSpace = T.SRGBColorSpace
  if (!debug) renderer.toneMapping = T.ACESFilmicToneMapping
  const scene = new T.Scene()
  const sky = new T.Color()
  scene.background = sky
  const haze = new T.FogExp2(0xffffff, 0.008)
  if (!debug) scene.fog = haze
  const passenger = new T.PerspectiveCamera(61, 1, 0.055, 600)
  const valley = landscape(debug ? 1 : cinema ? 3 : hero ? 2 : 1),
    terrain = makeTerrain(debug ? 1 : cinema ? 4 : hero ? 3 : quality === 'balanced' ? 2 : 1)
  const [boat, kit, water, skyLight, shoals] = await Promise.all([
    loadBoat(),
    debug ? null : surfaces(mobile, hero, cinema),
    debug ? null : makeWater(quality),
    debug ? null : skyDome(scene, renderer, hero, cinema),
    debug ? null : fish(quality, scene),
  ])
  const boatLight = { value: 1 }
  if (!debug) await dressBoat(boat, quality, boatLight)
  const forest = kit
    ? await jungle(
        scene,
        valley.crowns,
        valley.scrub,
        terrain.portal,
        kit.moss,
        kit.relief,
        quality,
        boatLight,
        water!.obstacles,
      )
    : null
  renderer.shadowMap.enabled = !debug
  renderer.shadowMap.type = T.PCFShadowMap
  boat.traverse((obj) => {
    obj.receiveShadow = true
    obj.castShadow = true
  })
  const updateDrive = fitDrive(boat, scene, debug)
  scene.add(boat)
  const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  const land = new T.Mesh(valley.bank, kit?.soil ?? material)
  const cliff = new T.Mesh(valley.ridges, kit?.cliff ?? material)
  land.receiveShadow = cliff.receiveShadow = true
  cliff.castShadow = land.castShadow = !mobile && quality !== 'performance'
  scene.add(land, cliff)
  if (debug)
    scene.add(
      new T.Mesh(terrain.walls, new T.MeshLambertMaterial({ color: 0x69655f, side: T.DoubleSide })),
    )
  else {
    for (const rock of [terrain.portal, terrain.abutment]) {
      dressPortal(rock, hero)
      const portal = new T.Mesh(rock, kit!.lip)
      portal.receiveShadow = portal.castShadow = true
      scene.add(portal)
    }
  }
  const banks = kit && water ? await shallows(scene, quality, kit.soil, water.obstacles) : null
  if (banks && shoals) shoals.caustics.value = banks.caustics
  const cave =
    kit && banks
      ? await cavern(
          scene,
          terrain,
          kit,
          quality,
          boatLight,
          banks,
          forest!.blocks,
          water!.plane.material as T.ShaderMaterial,
        )
      : null
  water?.bakeFlow()
  const overview = debug ? makeOverview(scene, passenger) : null

  if (water) {
    passenger.layers.enable(1)
    if (!cinema) passenger.layers.enable(5)
    const mirrorCamera = water.plane.getReflectionCamera(passenger)
    mirrorCamera.layers.set(0)
    mirrorCamera.layers.enable(cinema ? 1 : 2)
    scene.add(water.plane)
  } else {
    const river = new T.Mesh(new T.PlaneGeometry(480, 760), new T.MeshBasicMaterial({ color: 0x626262 }))
    river.rotation.x = -Math.PI / 2
    river.position.z = -190
    scene.add(river)
    canvas.setAttribute('aria-label', 'Overhead cutaway showing the spline, boat and passenger frustum')
  }

  const sun = debug ? new T.DirectionalLight(0xffffff, 2.1) : null
  if (sun) {
    sun.position.set(-38, 84, 32)
    scene.add(sun)
  }
  const crew = !debug && coverage ? boatman(boat) : null
  const birds = debug ? null : swifts(scene)
  const updateSun = debug ? null : sunlight(scene, passenger, quality)
  const finish = debug
    ? null
    : film(
        renderer,
        passenger,
        quality,
        water!.plane.material as T.ShaderMaterial,
        cave!.lamps,
        cave!.fixtures,
        shoals!,
      )
  const fill = new T.HemisphereLight(0xffffff, 0x777777, 1.2)
  scene.add(fill)
  if (cinema && !debug) {
    // The second pass sees the same light uniforms and resolved opaque depth.
    scene.traverse((obj) => {
      if (obj instanceof T.Light) {
        obj.layers.enable(3)
        obj.layers.enable(4)
      }
      if (obj === land) obj.layers.enable(4)
      if (obj === water?.plane || obj instanceof T.Points) obj.layers.set(3)
    })
  }
  let seconds = 0
  function seek(time: number) {
    if (!Number.isFinite(time)) throw new RangeError('Expected finite seconds')
    seconds = T.MathUtils.clamp(time, 0, duration)
    const pose = rideAt(seconds)
    const view = viewAt(pose, coverage, passenger.aspect)
    boat.position.copy(pose.hull)
    boat.quaternion.copy(pose.rotation)
    updateDrive(pose, canvas.height, view.blend)
    passenger.position.copy(view.eye)
    passenger.lookAt(view.target)
    passenger.rotateZ(view.bank)
    if (passenger.fov !== view.fov) {
      passenger.fov = view.fov
      passenger.updateProjectionMatrix()
    }
    // Capture-only inspection angle across the submerged shelf, off the ride.
    const study = capture && !debug && params.get('study') === 'bank'
    if (study) {
      const x = center(27) - shore(27, -1)
      passenger.position.set(x + 5.9, 1.55, -25)
      passenger.lookAt(x + 2.5, -0.18, -28)
    }
    if (capture && !debug && params.get('study') === 'shoal') {
      const exit = seconds > 100
      const s = exit ? 343 : 27
      const x = center(s) + (exit ? 5.86 : -7.25)
      passenger.position.set(x + (exit ? -1 : 1) * 0.85, 1.36, -s + 0.96)
      passenger.lookAt(x, -0.18, -s)
    }
    // Off-ride inspection of the mount and coupling. Seat-only mode
    // keeps the driver out, as in all other off-route studies.
    if (capture && !debug && params.get('study') === 'motor') {
      passenger.position.copy(
        new T.Vector3(-5.66, 1.48, -1.49).applyQuaternion(pose.rotation).add(pose.hull),
      )
      passenger.lookAt(new T.Vector3(-3.8, 0.84, -0.06).applyQuaternion(pose.rotation).add(pose.hull))
    }
    // Inspect the terrace water from above the boat without changing
    // the guided ride, camera timing or lighting.
    if (capture && !debug && params.get('study') === 'gours') {
      passenger.position.set(center(215) - 1.9, 3.16, -215)
      passenger.lookAt(center(220) - 7, 0.94, -220)
    }
    // Both bends occlude the banks in the unlit reach. Restore all
    // exterior batches before the sky starts to brighten at station 264.
    const outside = debug || study || hero || pose.s <= 110 || pose.s >= 260
    land.visible = cliff.visible = outside
    forest?.update(study ? 26 : pose.s, seconds, outside)
    const daylight = debug ? 1 : pose.daylight
    boatLight.value = daylight
    updateSun?.(daylight)
    fill.color.set(0xdaeeff).lerp(new T.Color(0xffffff), 1 - daylight)
    fill.groundColor.set(0x878563)
    fill.intensity = debug ? 1.85 : daylight * 0.53
    cave?.update(pose)
    const beyond = smooth(pose.s, 264, 292)
    if (skyLight) skyLight.value = Math.max(daylight, beyond)
    sky.setScalar(0).lerp(new T.Color(0xe4f3f5), Math.max(daylight, beyond))
    haze.color.setScalar(0).lerp(new T.Color(0x9bbabd), daylight * (1 - smooth(pose.s, 4, 70) + beyond))
    haze.density = 0.028 - 0.02435 * daylight - 0.009 * pose.reveal - 0.009 * beyond * (1 - daylight)
    banks?.update(pose)
    crew?.(pose, view.blend > 0)
    birds?.(pose)
    shoals?.update(pose)
    water?.update(pose)
    overview?.update(pose.p, pose.progress, seconds)
    if (finish) finish.render(scene, daylight, seconds)
    else renderer.render(scene, overview!.camera)
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setPixelRatio(
      capture
        ? window.devicePixelRatio
        : Math.min(hero ? 1.75 : mobile ? 1.2 : 1, window.devicePixelRatio),
    )
    renderer.setSize(w, h, false)
    passenger.aspect = w / h
    passenger.fov = viewAt(rideAt(seconds), coverage, passenger.aspect).fov
    passenger.updateProjectionMatrix()
    overview?.resize(passenger.aspect)
    const ratio = cinema ? 1 : hero ? 0.5 : mobile || quality === 'performance' ? 0.25 : 0.3
    water?.plane
      .getRenderTarget()
      .setSize(Math.ceil(canvas.width * ratio), Math.ceil(canvas.height * ratio))
    finish?.resize(canvas.width, canvas.height)
    seek(seconds)
  }
  // The stern, propeller spray and both banks first appear together
  // partway into the move. Warm that view before the playback clock starts.
  if (!capture && !cinema && coverage && finish && water) {
    passenger.aspect = 16 / 9
    finish.resize(192, 108)
    water.plane.getRenderTarget().setSize(96, 54)
    seek(12)
    seconds = 0
  }
  resize()
  window.addEventListener('resize', resize)
  status.hidden = true
  if (capture) {
    // Published only once the GLB, decoder and initial frame are ready.
    window.__ride = Object.freeze({ duration, seek })
    if (Number(params.get('t'))) seek(Number(params.get('t')))

    return
  }
  const syncSound = debug ? null : installSound(document.querySelector<HTMLButtonElement>('#sound')!, () => seconds)
  const meter = params.get('stats') === '1' && !debug ? document.querySelector('#info') : null
  if (meter) renderer.info.autoReset = false
  let last = performance.now(),
    start = last,
    frames = 0
  const tick = (now: number) => {
    const delta = Math.max(0, Math.min((now - last) / 1000, 0.1))
    last = now
    if (meter) renderer.info.reset()
    seek(seconds + delta)
    syncSound?.()
    if (meter) {
      frames++
      if (now - start >= 1000) {
        const { calls, triangles } = renderer.info.render
        meter.textContent =
          quality +
          ' · ' +
          canvas.width +
          ' × ' +
          canvas.height +
          ' · ' +
          seconds.toFixed(1) +
          ' s\n' +
          ((1000 * frames) / (now - start)).toFixed(1) +
          ' fps · ' +
          calls +
          ' draws · ' +
          (triangles / 1e6).toFixed(2) +
          ' M triangles'
        frames = 0
        start = now
      }
    }
    if (seconds < duration) requestAnimationFrame(tick)
  }
  document.addEventListener('visibilitychange', () => {
    last = performance.now()
  })
  requestAnimationFrame(tick)
}
start().catch((error) => {
  console.error(error)
  status.hidden = false
  status.textContent =
    'Unable to load the ride. Check WebGL2 and the local boat and Draco files, then reload.'
})
