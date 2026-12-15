import { riverPlants } from './riparian.ts'
import * as T from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { center } from './route.ts'
import { banks, ground, seeded, shore } from './valley.ts'
import tripo from '../public/models/rocks/karst_boulders_tripo_mobile.glb?url'
import stones from '../public/models/rocks/rock_moss_set_01_bank.glb?url'
import crag from '../public/models/rocks/rock_face_01_bank.glb?url'
import root from '../public/models/vegetation/root_cluster_01_bank.glb?url'
import cards from '../public/models/vegetation/broadleaf_cards.glb?url'
import fullPendant from '../public/models/cave/stalactite_cluster.glb?url'
import pendant from '../public/models/cave/stalactite_cluster_mobile.glb?url'
import bankTree from '../public/models/vegetation/island_tree_02_bank.glb?url'
import islandA from '../public/models/vegetation/island_tree_01_scatter.glb?url'
import islandB from '../public/models/vegetation/island_tree_02_scatter.glb?url'

import { type Part, foliage, limestone, scan, transition } from './bankMaterials.ts'
import type { Quality } from './daylight.ts'
import fullBoulder from '../public/models/rocks/karst_boulders_tripo.glb?url'

const V = T.Vector3
const { sin, cos, PI } = Math
type Instance = { matrix: T.Matrix4; color: T.Color }

// A folded blade on either side of each arcing rachis. The individual
// pinnae leave gaps in the silhouette even at oblique viewing angles.
function fern() {
  const vertices: number[] = [],
    colors: number[] = []
  for (let f = 0; f < 9; f++) {
    const a = f * 2.4,
      dir = new V(cos(a), 0, sin(a)),
      side = new V(-dir.z, 0, dir.x)
    const stem = (t: number) =>
      dir
        .clone()
        .multiplyScalar((0.45 + 0.08 * f) * t)
        .setY((1.7 - 0.09 * f) * t - 0.95 * t * t + 0.05)
    for (let k = 0; k < 14; k++) {
      const t = k / 14,
        b = stem(t),
        tip = stem(t + 1 / 14)
      const w = 0.014 * (1 - t),
        l = 0.13 * sin(PI * (t + 0.04)) ** 0.65
      for (const d of [-1, 1]) {
        const base = b.clone().addScaledVector(side, w * d)
        const end = stem(t + 0.14).addScaledVector(side, l * d)
        for (const v of [b, tip, base, base, tip, end]) {
          vertices.push(...v)
          const light = 0.35 + 0.65 * t
          colors.push(0.17 * light, 0.38 * light, 0.045 * light)
        }
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return new T.Mesh(g, new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }))
}

export async function jungle(
  scene: T.Scene,
  crowns: T.Vector3[],
  scrub: T.Vector3[],
  lip: T.BufferGeometry,
  moss: T.MeshStandardMaterial,
  relief: T.Texture,
  quality: Quality,
  day: { value: number },
  obstacles: T.Vector3[],
) {
  const cinema = quality === 'cinema'
  const speed = quality === 'performance',
    mobile = quality === 'mobile',
    hero = quality === 'hero' || cinema
  let rng = seeded(419)
  const draco = new DRACOLoader().setDecoderPath(import.meta.env.BASE_URL + 'draco/')
  const loader = new GLTFLoader().setDRACOLoader(draco)
  async function parts(url: string) {
    const group = (await loader.loadAsync(url)).scene,
      meshes: Part[] = []
    group.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      meshes.push(o as Part)
    })
    return meshes
  }
  const [
    treesA,
    treesB,
    leaves,
    rocks,
    boulder,
    roots,
    formations,
    faces,
    treeKit,
    boulderProxy,
    ferns,
    plants,
    saplings,
    slabs,
    blocks,
    rootScan,
  ] = await Promise.all(
    [islandA, islandB, cards, stones, hero ? fullBoulder : tripo, root, cinema ? fullPendant : pendant]
      .map(parts)
      .concat(
        [cinema ? scan(loader, 'rock_face_01') : parts(crag)],
        [
          mobile ? Promise.resolve([]) : cinema ? scan(loader, 'island_tree_02') : parts(bankTree),
          hero ? parts(tripo) : Promise.resolve([]),
        ],
        [
          'fern_02',
          'calathea_orbifolia_01',
          'pachira_aquatica_01',
          'rock_moss_set_01',
          'rock_moss_set_02',
          'root_cluster_01',
        ].map((id) =>
          mobile || (!hero && id.startsWith('root')) || (speed && id.startsWith('rock'))
            ? Promise.resolve([])
            : scan(loader, id),
        ),
      ),
  )
  const tallTree = cinema ? await scan(loader, 'island_tree_01') : []
  draco.dispose()
  const trees = [treesA, treesB]
  const dense = fern()
  const time = { value: 0 }
  const wind = foliage(time, day, hero && !cinema)
  for (const p of [
    ...treesA,
    ...treesB,
    ...leaves,
    ...ferns,
    ...plants,
    ...saplings.slice(4),
    ...treeKit,
    ...tallTree,
    dense,
  ]) {
    if (p.material.alphaTest || p === dense || p.material.name === 'crown' || saplings.includes(p))
      wind(
        p,
        p === dense || ferns.includes(p)
          ? 'fern'
          : plants.includes(p) || saplings.includes(p)
            ? 'broadleaf'
            : 'crown',
      )
  }
  const detail = seeded(849)
  const climber = new T.Mesh(
    new T.OctahedronGeometry(1).scale(0.091, 0.025, 0.17),
    new T.MeshLambertMaterial({ color: 0x446925, side: T.DoubleSide }),
  )
  wind(climber, 'liana')
  const high = new Set([
    ...ferns,
    ...plants,
    ...saplings,
    ...slabs,
    ...blocks,
    ...treeKit,
    ...tallTree,
    ...rootScan,
    ...(hero ? boulder : []),
  ])
  const twig = treeKit.find((m) => m.material.name === 'twigs')?.geometry.getAttribute('position')
  const stationUniform = { value: 0 }
  const range = hero ? 65 : speed ? 25 : 32
  const proxies = new Map<Part, Part>()
  function proxy(p: Part) {
    if (!proxies.has(p)) {
      const mat = p.material.clone()
      mat.onBeforeCompile = p.material.onBeforeCompile
      mat.customProgramCacheKey = p.material.customProgramCacheKey
      transition(mat, false, range, stationUniform)
      const standIn = new T.Mesh(p.geometry, mat)
      standIn.customDepthMaterial = p.customDepthMaterial
      proxies.set(p, standIn)
    }
    return proxies.get(p)!
  }
  const low = new Set<Part>()
  // Live tiers share a cheaper silhouette for mirror and shadow passes.
  // Cinema keeps the same specimens across all three views.
  function batch(
    parts: Part[],
    p: T.Vector3,
    sx: number,
    sy: number,
    sz: number,
    color: T.Color,
    angle: number,
    tilt: number,
    roll: number,
    standIn = false,
  ) {
    dummy.position.copy(p)
    dummy.rotation.set(tilt, angle, roll, 'YXZ')
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    for (const item of parts) {
      const part = standIn ? proxy(item) : item
      if (standIn) low.add(part)
      const tile = Math.floor(-p.z / (high.has(part) || standIn ? 16 : 48))
      if (!batches.has(part)) batches.set(part, new Map())
      const groups = batches.get(part)!
      if (!groups.has(tile)) groups.set(tile, [])
      const tint =
        part.material.name === 'bark' || part.material.name === 'twigs'
          ? new T.Color(0.67, 0.59, 0.45)
          : color
      groups.get(tile)!.push({ matrix: dummy.matrix.clone(), color: tint })
    }
  }
  const batches = new Map<Part, Map<number, Instance[]>>()
  const dummy = new T.Object3D()
  function put(
    parts: Part[],
    p: T.Vector3,
    sx: number,
    sy = sx,
    sz = sx,
    color = new T.Color(1, 1, 1),
    angle = rng(0, 6.28),
    tilt = 0,
    roll = 0,
  ) {
    // Reserve the cutouts for the distant slope. Match the old cluster
    // footprints, with smaller broad leaves emerging through the fern layer.
    const station = -p.z,
      dist = Math.abs(p.x - center(station)),
      d = p.x > center(station) ? 1 : -1
    if (station > 386 && station < 435 && dist < shore(station, d) + 27 && p.y < 21) return
    if (parts === faces && p.y > -2 && dist < shore(station, d) + 3) {
      sy *= 0.81
      p = p.clone().setY(p.y - 0.59)
      p.x += d * 3.6
      if ((station > 53 && station < 84) || station > 314) p.x += d * 6.4
    }
    if (!hero && parts === leaves && p.y > 7 && sx < 0.5) return
    if (speed && parts === leaves && sx < 0.5 && dist > shore(station, d) + 3) return
    if (parts === roots) {
      if (cinema || (hero && sx === 1.5)) parts = rootScan
      color = new T.Color(0.29, 0.36, 0.27)
      sy *= 0.74
      sx *= 0.83
      p = p.clone().setY(p.y - 0.11)
    }
    if (!mobile && station < 425 && station > -14 && dist < shore(station, d) + 5.9 && p.y < 8) {
      if (parts === leaves || parts[0] === dense) {
        const isFern = parts[0] === dense
        if (!isFern && sx < 0.5) {
          // Tiny, sparse climbing leaves along each vine.
          parts = [climber]
        } else {
          const sample = isFern ? ferns[Math.floor(detail(0, 2))] : plants[Math.floor(detail(0, 3))]
          parts = [sample]
          sx *= isFern ? 1.54 : 1.23
          sz *= isFern ? 1.54 : 1.23
          sy *= isFern ? 1.62 : 1.03
        }
        color = color.clone().multiplyScalar(detail(0.69, 0.98))
      } else if (trees.includes(parts)) {
        if (sy === 3.65 || (!speed && (sy > 3.65 || detail() < 0.31))) {
          parts = treeKit
          color = color.clone().multiplyScalar(1.55)
        } else {
          parts = [saplings[1], saplings[5]]
          sx *= 3.25
          sz *= 3.25
          sy *= 2.76
          color = color.clone().multiplyScalar(0.89)
        }
      } else if (canopy.includes(parts)) {
        // Ground the understory and break up repeated vertical silhouettes.
        p = p.clone().setY(ground(station, dist - shore(station, d)) - 0.09)
        parts = [saplings[1], saplings[5]]
        sx *= 3.04
        sz *= 3.04
        sy *= 2.3
        roll += detail(-0.44, 0.44)
      }
    }
    if (cinema && trees.includes(parts)) parts = parts === treesA ? tallTree : treeKit
    if (
      (blocks.includes(parts[0]) ||
        slabs.includes(parts[0]) ||
        rocks.includes(parts[0]) ||
        parts === boulder) &&
      p.y < 0.45 &&
      p.y + sy * 0.68 > -0.15 &&
      sx > 0.38
    ) {
      obstacles.push(new V(p.x, p.z, sx * 0.84))
    }
    if (!cinema && high.has(parts[0])) {
      const k = slabs.indexOf(parts[0])
      if (parts === rootScan) batch(roots, p, sx, sy, sz, color, angle, tilt, roll, true)
      else if (parts === boulder) batch(boulderProxy, p, sx, sy, sz, color, angle, tilt, roll, true)
      else if (k >= 0 || blocks.includes(parts[0]))
        batch([rocks[k < 0 ? 2 : k]], p, sx, sy, sz, color, angle, tilt, roll, true)
      else if (parts === treeKit) batch(treesB, p, sx, sy, sz, color, angle, tilt, roll, true)
      else if (saplings.includes(parts[0]))
        batch(leaves, p, sx, sy * 1.36, sz, color, angle, tilt, roll, true)
      else if (sx > 0.6) batch([dense], p, sx * 0.42, sy * 0.41, sz * 0.42, color, angle, tilt, roll, true)
    }
    batch(parts, p, sx, sy, sz, color, angle, tilt, roll)
  }
  function green() {
    return new T.Color()
      .setRGB(rng(0.61, 1.12), rng(0.81, 1.13), rng(0.43, 0.85))
      .multiplyScalar(rng(0.65, 1.65))
  }
  // Compact canopy-only cards fill ledges and distant forest without drawing trunks there.
  const canopy = trees.map((tree) => tree.filter((p) => p.material.alphaTest > 0))
  function tuft(p: T.Vector3, r: number) {
    const part = canopy[rng() < 0.5 ? 0 : 1]
    put(part, p.clone().add(new V(0, -r * 1.9, 0)), r, r, r, green(), rng(0, 6.28), rng(-0.23, 0.23))
  }
  // Crown count varies with erosion. Keep the bank scatter independent.
  const ledges = seeded(178)
  for (const p of crowns) {
    const r = ledges(0.47, 1.56)
    tuft(p, p.z < -448 ? r * 0.58 : r)
  }
  rng = seeded(806290298)
  const chips: Part[] = Array.from({ length: 4 }, (_, k) => {
    const geo = new T.DodecahedronGeometry(1, 1)
    const a = geo.getAttribute('position')
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i),
        y = a.getY(i),
        z = a.getZ(i)
      const r = 1 + 0.16 * sin(5 * x + k) * cos(4 * z) + 0.13 * sin(6 * y + 2 * k)
      a.setXYZ(i, x * r + 0.27 * y, Math.min(0.65, y * r) * 0.74, z * r)
    }
    geo.computeVertexNormals()
    return new T.Mesh(geo, moss)
  })
  limestone(
    [...chips, ...rocks, ...slabs, ...blocks, ...faces, ...boulder, ...boulderProxy, ...rootScan],
    moss.map!,
    relief,
  )
  if (!cinema)
    for (const m of new Set([...high].map((part) => part.material)))
      transition(m, true, range, stationUniform)
  const vineMaterial = new T.MeshLambertMaterial({ color: 0x443923 })
  const vineShapes = Array.from({ length: 4 }, (_, k) => {
    const path = new T.CatmullRomCurve3(
      Array.from({ length: 9 }, (_, i) => new V(0.045 * sin(i * 0.83 + k), -i / 8, 0.023 * cos(i + k))),
    )
    return new T.Mesh(new T.TubeGeometry(path, 13, 0.007, 4, false), vineMaterial)
  })
  function vine(p: T.Vector3, h: number) {
    const shape = vineShapes[Math.floor(rng(0, 4))]
    if (p.z < -308 && p.z > -334 && p.y > 7) h *= 0.54
    put([shape], p, h * 0.58, h, h * 0.58)
    const transform = dummy.matrix.clone()
    for (let t = 0.12; t < 0.96; t += rng(0.12, 0.28)) {
      const scale = rng(0.18, 0.47)
      const at = shape.geometry.parameters.path.getPointAt(t).applyMatrix4(transform)
      put(leaves, at, scale, scale, scale, green(), rng(0, 6), rng(0.5, 1.5))
    }
  }
  const white = new T.Color()
  for (const [a, b] of banks)
    for (const d of [-1, 1]) {
      const end = Math.min(478, b)
      const point = (s: number, u: number, drop = 0) =>
        new V(center(s) + d * (shore(s, d) + u), ground(s, u) - drop, -s)
      for (let s = a; s < end; s += rng(1.6, 4)) {
        for (const u of [rng(1.2, 6), rng(7, 15), rng(16, 26)]) {
          const tree = Math.floor(rng(0, 2)),
            size = rng(0.91, 2.38) * (1 + u * 0.035)
          const p = point(s, u, 0.42)
          if (u < 9 && s < 415) {
            put(
              trees[tree],
              p,
              size * 0.85,
              size * rng(1.27, 1.71),
              size * 0.85,
              green(),
              rng(0, 6.28),
              rng(-0.14, 0.14),
              d * rng(-0.12, 0.27),
            )
            if (u < 4.6 && rng() < 0.56) put(roots, point(s, 0.24, 0.22), 1.18, 1.48, 1.2, white, -d * 1.57)
            // Keep the liana attached to a trunk fork.
            if (rng() < 0.32) vine(p.clone().add(new V(0, size * 1.22, 0)), size * rng(0.71, 1.18))
          }
          tuft(point(s + 0.7, u + 2, -size * 1.44), size * 0.91)
          tuft(point(s - 0.7, u + 0.5, -0.87), rng(0.45, 1.07))
        }
      }
      // Leave breaks between gravel bars. Mix submerged scree, slabs, scans and clusters.
      for (let s = a + 3; s < end; s += rng(6, 15)) {
        const scale = rng(0.5, 1.37)
        if (rng() < 0.28 && s < 393)
          put(
            boulder,
            point(s, rng(-0.5, 0.6), 0.45),
            scale,
            scale * rng(0.64, 1.1),
            scale * 0.88,
            white,
            rng(0, 6),
            rng(-0.3, 0.3),
          )
        else if (rng() < 0.55)
          put(faces, point(s, 1.6, 1.12), scale, scale * 0.9, scale, white, rng(0, 6), rng(-0.4, 0.4))
        for (let j = 0; j < 12; j++) {
          const station = s + rng(-3.8, 3.8),
            u = rng(-3.65, 1.2),
            r = rng(0.13, 1.42) * scale
          const tint = new T.Color().setScalar(rng(0.46, 1.14))
          const full =
            !mobile && !speed && station < 425 && station > -14 && r > (cinema ? 0 : hero ? 0.3 : 1.03)
          const rock =
            rng() < 0.43
              ? (full ? slabs : rocks)[Math.floor(rng(0, 3))]
              : (full ? blocks : chips)[Math.floor(rng(0, 4))]
          put(
            [rock],
            point(station, u, rng(-0.09, 0.25) * r),
            r,
            r * rng(0.54, 1.39),
            r * rng(0.67, 1.45),
            tint,
            rng(0, 6.28),
            rng(-0.5, 0.5),
            rng(-0.4, 0.4),
          )
        }
      }
      for (let s = a; s < end; s += rng(0.34, 1.3)) {
        const r = rng(0.64, 2.58)
        put(
          leaves,
          point(s, rng(0.38, 2.8), 0.06),
          r,
          r * rng(1.2, 2.5),
          r,
          green(),
          rng(0, 6.28),
          rng(-0.4, 0.4),
        )
        if (rng() < 0.54) put([dense], point(s, rng(0.35, 2.1), 0.03), r * 0.69, r, r * 0.69, green())
      }
    }
  // Large fractured blocks knit each bank to the recessed lip.
  for (const [s, sign] of [
    [85, -1],
    [314, 1],
  ])
    for (const d of [-1, 1]) {
      for (let j = 0; j < 31; j++) {
        const away = rng(24, 43),
          h = rng(7, 33)
        const p = new V(center(s) + d * away, -3, -s - sign * rng(1, 9))
        put(
          faces,
          p,
          rng(1.9, 3.4),
          h / 4,
          rng(1.6, 3),
          new T.Color(1.49, 1.5, 1.4),
          sign < 0 ? 0 : PI,
          rng(-0.09, 0.09),
        )
        tuft(p.clone().setY(h * 0.54), rng(1.4, 2.6))
        tuft(p.clone().setY(h * 0.72 - 4), rng(1.3, 2.8))
      }
    }
  // Fern banks and arching clusters on the foreground side of each bend.
  for (const [s, d] of [
    [7, -1],
    [16, 1],
    [25, -1],
    [42, 1],
    [56, -1],
    [66, 1],
    [332, -1],
    [339, 1],
    [353, -1],
    [367, 1],
    [393, -1],
    [407, 1],
  ]) {
    const edge = center(s) + shore(s, d) * d
    put(roots, new V(edge, -0.34, -s), 1.5, 1.5, 1.4, white, -d * 1.57)
    // Leave room for the brief port-side camera pass under the first crown.
    const setback = s === 7 ? 1.7 : 0.6
    put(
      trees[1],
      new V(edge + d * setback, -0.33, -s),
      2.5,
      3.65,
      2.8,
      green(),
      (-d * PI) / 2,
      0,
      d * (s === 7 ? 0.12 : 0.32),
    )
    const treeMatrix = dummy.matrix.clone()
    for (let i = 0; i < 9; i++) {
      const pos = new V(edge + rng(-0.8, 1.4), 0.29, -s + rng(-2, 2))
      put([dense], pos, rng(1, 2), rng(1.5, 2.9), 1.6, green())
    }
    const twigs = twig
    for (let i = 0; i < 4; i++) {
      const target = new V(edge - d * rng(1.5, 3.3), 6.1, -s + rng(-2, 2))
      let anchor = target
      if (twigs) {
        let best = Infinity
        const point = new V()
        for (let j = i; j < twigs.count; j += 17) {
          point.fromBufferAttribute(twigs, j).applyMatrix4(treeMatrix)
          if (point.distanceToSquared(target) < best) {
            best = point.distanceToSquared(target)
            anchor = point.clone()
          }
        }
      }
      vine(anchor, rng(2, 4.7))
    }
  }
  // Mossy terrace tree lines at the turn beyond the playable channel.
  for (let i = 0; i < 250; i++) {
    const x = rng(-49, 80),
      s = rng(425, 466)
    tuft(new V(x, rng(0, 12), -s), rng(1.1, 3.5))
  }
  // Cluster creepers on actual vertices of the weathered lip. Keep
  // hanging ends out of the navigable opening even on the inward curl.
  for (const [s, sign] of [
    [85, -1],
    [314, 1],
  ])
    for (const d of [-1, 1]) {
      const sideX = center(s) + d * 14
      for (let i = 0; i < 9; i++) {
        const r = rng(1.3, 2.65)
        const p = new V(sideX + rng(-1.7, 3), rng(-0.4, 0.22), -s - sign * rng(1, 9))
        put(
          [(mobile || speed ? rocks : slabs)[i % 3]],
          p,
          r * 0.87,
          r * 1.25,
          r,
          white,
          rng(0, 6),
          rng(-0.5, 0.5),
        )
      }
    }
  const rim = lip.getAttribute('position')
  for (let i = 0; i < rim.count; i += 6 * lip.userData.stride) {
    const p = new V().fromBufferAttribute(rim, i)
    const edge = Math.abs(p.x - center(-p.z))
    if (p.y < 8 || rng() > 0.24) continue
    if (p.y > 20 || edge > 17) {
      tuft(p, rng(0.48, 1.72))
      if (p.y > 31) tuft(p, rng(1.3, 2.4))
    }
    if (p.z < -316 && p.x < -13 && p.y < 15) continue
    if (edge > 5 && rng() < 0.34) {
      put(leaves, p, 1.7, 2.3, 1.7, green(), rng(0, 6), rng(-1, 1))
      vine(p, rng(1.8, 4.7))
    }
  }
  // Limestone pendants just under the inner rim. Keep the lowest tips
  // well above the eye and the transom, even at the largest scale.
  for (const s of [89, 94, 303, 309]) {
    for (const x of [-5.2, 0.3, 5.7]) {
      put(
        formations,
        new V(center(s) + x, 16.55 - Math.abs(x) * 0.19, -s),
        detail(0.92, 1.37),
        detail(1.35, 1.84),
        1.29,
        new T.Color(0.29, 0.28, 0.24),
        detail(0, 6.28),
      )
    }
  }
  // Low fern colonies follow shaded hollows behind the exposed roots.
  if (!speed && !mobile)
    for (const [start, end] of banks)
      for (const side of [-1, 1]) {
        for (let s = start; s < Math.min(427, end); s += detail(1.3, 3.6)) {
          const offset = detail(1.2, 6.9)
          for (let j = 0; j < (hero ? 7 : 4); j++) {
            const z = s + detail(-1.9, 1.9),
              u = offset + detail(-1, 1)
            const scale = detail(0.54, 1.6)
            const at = new V(center(z) + side * (shore(z, side) + u), ground(z, u) - 0.075, -z)
            const scanned = hero && u < 5.4
            const width = scanned ? scale * 1.66 : scale
            batch(
              scanned ? [ferns[j % 2]] : [dense],
              at,
              width,
              scale * detail(0.63, 1.38) * (scanned ? 1.78 : 1),
              width,
              new T.Color(0.77, 0.67, 0.41).multiplyScalar(detail(0.43, 1.03)),
              detail(0, 6.28),
              detail(-0.2, 0.2),
              -side * 0.22,
            )
          }
        }
      }
  const bark = (treesB.find((m) => m.material.name === 'bark')?.material as T.MeshStandardMaterial)?.map
  riverPlants(batch, wind, moss.map!, bark ?? moss.map!, hero, speed || mobile)
  const copse = seeded(135)
  for (const p of scrub) {
    const r = copse(0.28, 0.72)
    const species = copse() < 0.6 ? 0 : 1
    const tint = new T.Color(0.82, 0.93, 0.56).multiplyScalar(copse(0.62, 1.49))
    batch(
      canopy[species], p.clone().setY(p.y - r * (species ? 1.85 : 2.12)),
      r * 1.48, r, r * 1.29, tint, copse(0, 6.28), copse(-0.24, 0.24), copse(-0.22, 0.22),
    )
  }
  const ledgeGrowth = seeded(218)
  for (const p of crowns) {
    if (-p.z < 311 || -p.z > 532 || ledgeGrowth() > 0.53) continue
    const part = canopy[ledgeGrowth() < 0.47 ? 0 : 1],
      r = ledgeGrowth(0.55, 1.39) * (p.z < -448 ? 0.57 : 1)
    batch(
      part,
      p.clone().add(new V(0, -r * 1.72, 0)),
      r * 1.37,
      r,
      r,
      new T.Color(0.67, 0.84, 0.41),
      ledgeGrowth(0, 6.28),
      0.25,
      0.19,
    )
  }
  // Leafy lianas in the fissures. Branch nodes share the path so
  // climber leaves don't hover beside the supporting stem.
  const tendril = seeded(7001)
  for (const p of crowns) {
    if (p.y < 8 || p.y > 31 || -p.z > 470 || tendril() > 0.12) continue
    const h = tendril(2.2, 6.41)
    const shape = vineShapes[Math.floor(tendril(0, 4))]
    batch([shape], p, h * 0.59, h, h * 0.59, white, tendril(0, 6.28), 0, 0)
    const matrix = dummy.matrix.clone()
    for (let t = 0.052; t < 1; t += tendril(0.022, 0.074)) {
      const point = shape.geometry.parameters.path.getPointAt(t).applyMatrix4(matrix)
      batch([climber], point, tendril(0.6, 1.05), 1, tendril(0.7, 1.43), white, tendril(-3, 3), 0.56, 0.25)
    }
  }
  // Spatial batches bound the amount of foliage drawn in each reflection.
  const tiles: { mesh: T.InstancedMesh; s: number; near: boolean; fine: boolean; proxy: boolean }[] = []
  const smallParts = new Set<Part>([
    climber,
    ...formations,
    dense,
    ...leaves,
    ...roots,
    ...boulder,
    ...chips,
  ])
  for (const [part, groups] of batches)
    for (const [tile, items] of groups) {
      const mesh = new T.InstancedMesh(part.geometry, part.material, items.length)
      const near = smallParts.has(part)
      if (
        speed &&
        (part.material.name === 'bark' ||
          part.material.name === 'broadleaf' ||
          faces.includes(part) ||
          chips.includes(part))
      )
        mesh.layers.set(1)
      if (
        !hero &&
        (part === dense ||
          leaves.includes(part) ||
          formations.includes(part) ||
          roots.includes(part) ||
          part === climber ||
          vineShapes.some((v) => v === part))
      )
        mesh.layers.set(1)
      items.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, color)
      })
      const fine = high.has(part),
        standIn = low.has(part)
      mesh.customDepthMaterial = part.customDepthMaterial
      const shadow = part.material.name
      mesh.castShadow =
        !mobile &&
        !fine &&
        (shadow === 'canopy' ||
          (hero && (shadow === 'bark' || shadow === 'rock_moss_set_01')) ||
          boulderProxy.some((p) => p.geometry === part.geometry) ||
          boulder.includes(part) ||
          (hero && faces.includes(part)))
      if (cinema && fine) mesh.castShadow = true
      if (hero && ['woody', 'fig', 'pandanus', 'bamboo', 'tobacco', 'rice', 'banana'].includes(shadow))
        mesh.castShadow = true
      if (
        cinema &&
        (slabs.includes(part) || blocks.includes(part) || boulder.includes(part) || rocks.includes(part))
      )
        mesh.layers.enable(4)
      if (fine) mesh.layers.set(1)
      mesh.receiveShadow = true
      scene.add(mesh)
      tiles.push({
        mesh,
        s: (tile + 0.5) * (fine || standIn ? 16 : 48),
        near: near || standIn,
        fine,
        proxy: standIn,
      })
    }
  const update = (s: number, t: number, outside: boolean) => {
    time.value = t
    stationUniform.value = s
    for (const tile of tiles) {
      if (!outside) {
        tile.mesh.visible = false
        continue
      }
      const delta = tile.s - s
      const full = delta > -18 && delta < (cinema ? 142 : range + 8)
      // Keep the skyline intact as the boat turns out of the portal.
      const far = s > 260 && tile.s > 448 && (tile.mesh.material as T.Material).name === 'canopy'
      const rangeEnd = tile.near ? (hero ? 102 : 74) : far ? 352 : 204
      tile.mesh.visible = tile.fine ? full : delta > -32 && delta < rangeEnd
      if (tile.proxy) tile.mesh.layers.set(delta < range - 18 ? 2 : 0)
    }
  }
  return { update, blocks: [...slabs, ...blocks].map((part) => part.geometry) }
}
