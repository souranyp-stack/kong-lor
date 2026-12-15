import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three'
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js'
import { center, smooth, chamber } from './route.ts'
import { seeded } from './valley.ts'

const { sin, cos, PI, abs, max, min, exp } = Math
const tau = PI * 2
const noise = new SimplexNoise({ random: seeded(461) })
const n = (x: number, y: number, z: number) => noise.noise3d(x, y, z)
const axes = Array.from({ length: 351 }, (_, i) => center(i))
function axis(s: number) {
  const i = Math.floor(s)
  return T.MathUtils.lerp(axes[i], axes[i + 1], s - i)
}

// A growth surface can turn back on itself. Ring indices wrap without a
// duplicate vertex so a wet highlight crosses the seam without interruption.
class Growth {
  xyz: number[] = []
  scale: number[] = []
  triangles: number[] = []
  grid(rows: number, steps: number, wrap: boolean, point: (u: number, v: number) => void) {
    const stride = steps + (wrap ? 0 : 1)
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i < stride; i++) {
        const k = this.xyz.length / 3
        point(i / steps, j / rows)
        if (j && i < steps) {
          const b = i === stride - 1 ? k - i : k + 1
          this.triangles.push(k - stride, k, b, b, b - stride, k - stride)
        }
      }
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3))
    if (this.scale.length) {
      while (this.scale.length < this.xyz.length / 3) this.scale.push(1)
      g.setAttribute('growth', new T.Float32BufferAttribute(this.scale, 1))
      this.scale = []
    }
    g.setIndex(this.triangles)
    g.computeVertexNormals()
    this.xyz = []
    this.triangles = []
    return g
  }
}

export function margin(s: number, sign: number) {
  return (
    5.9 +
    1.64 * sin(0.187 * s + sign * 2) +
    0.63 * sin(0.48 * s + 0.8 * sign) +
    0.28 * sin(0.82 * s) +
    chamber(s) * 1.22
  )
}
export function sediment(s: number, x: number) {
  const d = abs(x) - margin(s, Math.sign(x))
  const shelf =
    0.18 * d +
    0.095 * sin(0.65 * s + 0.71 * x) +
    0.064 * n(x * 0.76, s * 0.72, 2) +
    0.022 * n(x * 3, s * 3, 1)
  return min(1.38 + 0.5 * sin(0.17 * s + x * 0.25), shelf) - 2.5 * (1 - smooth(d, -2.8, -0.34))
}

// Broken blocks, gravel and small water-rounded clasts share a few eroded
// prototypes. Vary the fracture plane, orientation and burial independently.
const terraces = [
  [208, 1],
  [220, -1],
  [235, 1],
  [246, -1],
]
function rubble(detail: number, blocks: T.BufferGeometry[]) {
  const rnd = seeded(111)
  const groups = []
  for (let i = 0; i < 10; i++) {
    const big = i < 5
    const base = new T.IcosahedronGeometry(1, big ? detail * 6 + 1 : detail === 1 ? 1 : 2)
    base.deleteAttribute('uv')
    base.deleteAttribute('normal')
    const g = mergeVertices(base)
    const pos = g.getAttribute('position')
    const p = new T.Vector3()
    for (let j = 0; j < pos.count; j++) {
      p.fromBufferAttribute(pos, j)
      const f = big ? 0.79 : 0.9
      const r =
        1 +
        0.25 * n(p.x * 1.6, p.y, p.z + i * 9) +
        0.11 * n(p.x * 3, p.y * 3, p.z * 3 + i) +
        0.06 * n(p.y * 8, p.x * 6, p.z * 8) +
        0.023 * n(p.x * 12, p.z * 11, p.y * 17)
      const curve = (v: number) => Math.sign(v) * abs(v) ** f
      const chip =
        0.77 - 0.21 * p.x + 0.1 * p.z + 0.117 * n(p.z * 4, p.x * 5, i) + 0.057 * n(p.z * 9, p.x * 11, i)
      pos.setXYZ(j, curve(p.x) * r, min(curve(p.y) * r, chip), curve(p.z) * r)
    }
    g.computeVertexNormals()
    const count = big ? 93 : 651 * detail
    const matrices = []
    const o = new T.Object3D()
    for (let j = 0; j < count; j++) {
      const s = rnd(83, 317),
        sign = rnd() < 0.5 ? -1 : 1
      const r = big ? 0.18 + 1.44 * rnd() ** 3 : 0.018 + 0.15 * rnd() ** 3
      const x = sign * max(3.18 + 1.82 * r, margin(s, sign) + rnd(-0.96, 3.1) + 0.82 * r)
      o.position.set(axis(s) + x, sediment(s, x) - (big ? 0.21 : 0.06) * r, -s)
      o.rotation.set(rnd(-0.8, 0.8), rnd(0, tau), rnd(-0.55, 0.55))
      o.scale.set(r * rnd(0.7, 1.19), r * rnd(0.38, 1.08), r * rnd(0.71, 1.22))
      o.updateMatrix()
      if (!terraces.some(([mid, side]) => side === sign && abs(s - mid) < 4.15 + r && abs(x) < 11.7 + r))
        matrices.push(o.matrix.clone())
    }
    // The valley kit already holds these Poly Haven scans. Reuse a
    // centered copy of the rock shape with cave-specific mineral shading.
    const source = blocks[i * 2]
    if (big && source) {
      const block = source.clone().center()
      const extent = block.boundingBox!.getSize(new T.Vector3())
      block.scale(2 / extent.x, 2 / extent.y, 2 / extent.z)
      // Contain even the longest corner in the tested unit envelope.
      block.computeBoundingSphere()
      const radius = block.boundingSphere!.radius + block.boundingSphere!.center.length()
      block.scale(1.31 / radius, 1.31 / radius, 1.31 / radius)
      groups.push({ g: block, matrices, big })
    } else groups.push({ g, matrices, big })
  }
  return groups
}

export function deposits(detail: number, blocks: T.BufferGeometry[] = []) {
  const rand = seeded(3840)
  const bed = new Growth(),
    calc = new Growth(),
    pools = new Growth()
  const size = detail === 1 ? 0.278 : detail === 2 ? 0.64 : 1
  // Sample across the mobile sediment tongue densely near the channel.
  for (const side of [-1, 1]) {
    bed.grid(490 * detail, 44 * detail, false, (u, v) => {
      const s = 81 + 237 * v,
        x = side * (u * 13 + u ** 5 * 37)
      bed.xyz.push(axis(s) + x, sediment(s, x), -s)
    })
  }
  // Calcite accretes in lobes. A common fluted core carries secondary
  // crenellations, stepped collars and long preferential drainage tracks.
  function grow(
    x: number,
    s: number,
    y: number,
    h: number,
    r: number,
    kind: 'shaft' | 'drop' | 'boss' | 'straw',
    stretch = 1,
  ) {
    // Keep the apron behind the spillways. A broken basal spur in
    // front of them reads as a rectangular block under the uplight.
    if (kind === 'boss' && s > 230 && s < 239 && x > axis(s) + 4 && x < axis(s) + 10.7) x += 4.28
    const phase = rand(0, tau),
      lean = rand(-0.25, 0.25),
      lobes = Math.floor(rand(5, 13))
    const shaft = kind === 'shaft',
      drop = kind === 'drop',
      straw = kind === 'straw'
    // Old deposits have truncated tips and eroded faces. Young ones
    // inherit fine drainage channels from a wandering fracture.
    const old = !straw && !shaft && cos(phase * 7.5) > 0.54
    const sheet = 0.5 + 0.5 * cos(phase * 3)
    const twist = 0.64 * sin(phase * 4.1)
    const steps = straw ? 6 : Math.ceil(size * (r > 1 ? (drop ? 66 : 104) : r > 0.28 ? 42 : 18))
    const rows = straw
      ? 3
      : Math.ceil(size * min(drop ? 132 : shaft ? 360 : 120, 12 + abs(h) * (shaft ? 5 : 8)))
    while (calc.scale.length < calc.xyz.length / 3) calc.scale.push(1)
    calc.grid(rows, steps, true, (u, v) => {
      const a = u * tau,
        ca = cos(a),
        sa = sin(a)
      const height = h * (shaft ? v * (0.31 + 0.69 * v) : v)
      const broad = r > 1 ? 1 : 0
      const k = height / (1 + 0.86 * r)
      const weathering = n(ca * 2 + phase, k * 0.44, sa * 2)
      const flute =
        a * lobes +
        phase +
        twist * k +
        1.38 * sin(k * 0.83 + phase) +
        0.56 * sin(a * 4 + phase) +
        0.94 * weathering
      const body = old ? v * 0.81 : v
      const profile = shaft
        ? 0.39 +
          0.71 * exp(-height * 0.29) +
          1.51 * exp(-(1 - v) * 6) +
          0.13 * sin(9 * v + phase) +
          0.114 * sin(k * 0.87 + phase)
        : straw
          ? 1
          : drop
            ? (1 - body) ** 1.31 * 0.91 + 0.081 * (1 - body) ** 0.65
            : (0.55 + 0.55 * exp(-v * 5)) * (1 - body ** 3) ** 0.4
      const rough = straw ? 0 : n(ca * 1.6, sa * 1.6 + phase, k * 0.74)
      const crown = sin(k * 6.3 + phase + rough * 1.4 + 0.47 * sin(a * 5))
      const runner = max(0, cos(flute)) ** 3 * smooth(weathering + 0.24 * sheet, -0.68, 0.46)
      const stalk = drop ? smooth(v, 0, 0.194) : 1
      const crust = kind === 'boss' ? 0.16 * max(0, sin(height * 4.83 + rough * 2 + phase)) ** 2 : 0
      const fracture = old ? smooth(v, 0.89, 1) : 0
      const broken = old
        ? 0.16 * n(ca * 3, sa * 3 + phase, k * 3.4) - 0.24 * max(0, cos(2 * a + phase + k * 0.23)) ** 4
        : 0
      const radius =
        r *
        (1 - fracture ** 5) *
        profile *
        stalk *
        (straw
          ? 1
          : 1 +
            0.15 * cos(3 * a + phase) +
            (0.043 + 0.19 * sheet) * runner +
            broken +
            0.033 * sin(a * lobes * 2 + phase + 0.14 * k + weathering * 2) +
            (0.1 + 0.154 * sheet) * rough +
            (0.024 + 0.073 * sheet) * crown +
            crust +
            0.067 * n(ca * 6, sa * 6, k * 1.64) +
            0.035 * broad * n(ca * 14, sa * 14, k * 4))
      const bend =
        lean * v * r +
        0.085 * r * sin(v * 6 + phase) +
        (kind === 'boss' ? 0.146 * r * cos(phase + v * 4) : 0) +
        (shaft ? 0.22 * r * sin(k * 0.45) : 0)
      const xx = x + ca * radius + bend,
        z = -s + sa * radius * stretch
      // Preserve a clear corridor through the moving water.
      const yy =
        y +
        height * (old ? 1 - 0.068 * fracture : 1) +
        r * profile * (0.093 * rough + fracture * 0.27 * (ca + 0.4 * sa) * (1 - fracture ** 5))
      const edge = axis(-z)
      const sign = Math.sign(x - axis(s))
      const clamped = xx + sign * max(0, 3.12 - (xx - edge) * sign) * (1 - smooth(yy, 3.45, 4.74))
      calc.scale.push(straw ? 0 : smooth(radius, 0, 0.2) * (old ? 1.42 : 0.24 + sheet * 0.73))
      calc.xyz.push(clamped, yy, z)
    })
  }
  // Scalloped sheets drape along an oblique fracture. Each low point
  // carries pendant fingers and an irregular fringe of finer soda straws.
  function drape(s: number, side: number, offset: number, span: number, lip: number, ceiling: number) {
    const phase = rand(0, tau),
      base = axis(s) + side * offset
    const broad = ceiling > 35
    const rise = broad ? min(26, ceiling - lip) : ceiling - lip
    const shoulder = broad ? 4.8 : 1.6
    function hem(u: number) {
      const f = u * span
      return {
        x:
          base +
          side * (0.38 * f + 0.72 * sin(0.81 * f + phase) + 0.36 * sin(f * 3 + phase) + 0.088 * sin(f * 9)),
        station: s + f,
        y:
          lip +
          1.16 * sin(f * 1.42) +
          0.3 * sin(f * 5.13 + phase) +
          0.39 * n(f, lip, phase) +
          (broad ? 3.1 * u + 2.2 * sin(f * 0.46 + phase) : 0.52),
      }
    }
    // Fold the outside of the sheet back into the parent rock. The
    // drop roots swell into a curving ledge rather than ending on a line.
    const ledge = (f: number) => hem(0.5 + 0.5 * cos(f))
    calc.grid(Math.ceil((broad ? 118 : 71) * size), Math.ceil(span * size * 38), true, (u, v) => {
      const a = tau * u,
        p = ledge(a),
        f = (0.5 + 0.5 * cos(a)) * span
      const y =
        p.y + v * rise - (0.29 + 0.43 * abs(sin(f * 3.85 + phase)) + 0.23 * abs(sin(10 * f))) * exp(-v * 7)
      const scallop = n(f * 0.54, y * 0.33, phase)
      const taper = smooth(v, 0, broad ? 0.14 : 0.23) ** 0.48
      const thickness =
        taper *
        (0.21 + shoulder * (0.19 * exp(-v * 9) + v * 0.36 + v * v * 2.4)) *
        (1 + 0.28 * scallop) *
        sin(a)
      const ribbon = f + 0.18 * sin(y * 0.71 + phase + f * 0.4) + v * 0.87 * cos(phase)
      const folds =
        0.096 * sin(ribbon * 11 + v * 2) + 0.018 * cos(ribbon * 24 - v) + 0.077 * n(f * 2, v * 14, phase)
      while (calc.scale.length < calc.xyz.length / 3) calc.scale.push(1)
      calc.scale.push(0.23 + 0.1 * scallop)
      const flow = shoulder * (v ** 1.6 * 2.7 + 0.56 * v * sin(f * 0.57 + phase) + 0.24 * v * scallop)
      calc.xyz.push(
        p.x + side * (folds + flow + thickness),
        y - 0.43 * scallop,
        -p.station + 0.16 * cos(f * 3 + phase) + 0.72 * v * sin(y * 0.52 + phase),
      )
    })
    // Tall lateral shelves grow out of the side walls below the central bell.
    if (broad) {
      for (let j = 0; j < 6; j++) {
        const f = (span * (j + 0.5)) / 6,
          p = hem(f / span)
        const r = rand(2.2, 4.1)
        grow(p.x + side * 4.65, p.station, ceiling, -(ceiling - p.y - 1), r, 'drop', 1.32)
      }
    }
    for (let f = 0.05; f < span; f += rand(0.11, 0.37)) {
      const p = hem(f / span)
      const z = p.station - 0.16 * cos(f * 3 + phase)
      const h = 0.6 + rand() ** 1.5 * 2.48
      grow(p.x, z, p.y + 1.13, -1.13 - h, rand(0.27, 0.61), 'drop')
      for (let k = 0; k < 3; k++)
        grow(
          p.x + rand(-0.09, 0.09),
          z + rand(-0.09, 0.09),
          p.y - 0.11,
          -rand(0.82, 1.92),
          rand(0.007, 0.013),
          'straw',
        )
    }
  }
  for (const [s, side, offset, span, lip, roof] of [
    [90, -1, 4, 7, 7.6, 19],
    [106, 1, 4, 6, 5.4, 16],
    [122, -1, 4.5, 8, 6.6, 18],
    [146, 1, 4.2, 8, 5.7, 19],
    [158, -1, 3.9, 7, 6.3, 20],
    [173, 1, 4.5, 8, 5.1, 18],
    [187, -1, 4, 7, 5.9, 51],
    [201, 1, 6, 11, 8, 89],
    [212, -1, 10, 12, 10, 102],
    [232, 1, 8, 13, 8, 103],
    [247, -1, 7, 10, 7, 103],
    [260, 1, 5, 8, 6, 69],
    [278, -1, 4, 8, 5.4, 21],
    [295, 1, 5, 6, 6, 19],
    [305, -1, 5, 7, 7.1, 21],
  ])
    drape(s, side, offset, span, lip, roof)
  for (const [s, d, r, h] of [
    [115, -7, 1, 21],
    [139, 8, 1.15, 19],
    [171, -7, 1.35, 21],
    [194, 8, 1.65, 41],
    [207, -10, 2.3, 91],
    [217, 11, 2.85, 104],
    [224, -19, 3.8, 104],
    [232, -11, 1.65, 105],
    [239, 14, 3.75, 105],
    [247, -13, 2.25, 103],
    [253, 8, 1.32, 94],
    [266, -8, 1.5, 59],
    [292, 9, 1.24, 21],
  ]) {
    const x = axis(s) + d
    grow(x, s, -2, h, r, 'shaft', 1.23)
    for (let i = 0; i < 7; i++) {
      const a = (tau * i) / 7,
        rr = r * rand(0.44, 0.84)
      grow(x + r * cos(a) * 0.81, s + r * sin(a) * 1.1, -1, rand(3.4, 16.9), rr, 'boss')
    }
    for (let i = 0; i < 36; i++) {
      const a = rand(0, tau),
        q = rand(0.97, 1.86)
      grow(
        x + r * cos(a) * q,
        s + r * sin(a) * q * 1.51,
        -1.12,
        rand(1.8, 3.5) + rand() ** 3 * 5,
        rand(0.08, 0.43) * r,
        'boss',
      )
    }
  }
  // Spillways advance down the shelf in overlapping lobes. Trace the
  // outside toe, undercut, rolled crest and inside of each dam separately
  // from the level pool. A shallow saddle drops to its water surface.
  const rim = seeded(473)
  function gour(s: number, side: number, d: number, h: number, span: number, depth: number, small = false) {
    const x = axis(s) + side * d,
      phase = rim(0, tau)
    // Each horizontal section is star-shaped. Scale the whole contour
    // to form the return so the crest cannot fold over at a tight bend.
    const steps = Math.ceil((small ? 150 : 332) * size)
    const relief = small ? 0.69 : 1
    const points = Array.from({ length: steps }, (_, i) => {
      const a = (tau * i) / steps
      const wave = sin(a * 5 + phase + 0.8 * sin(a * 3))
      const q =
        1 +
        0.124 * cos(3 * a + phase) +
        0.06 * wave +
        0.039 * sin(9 * a + phase) +
        0.015 * sin(17 * a + phase) +
        0.006 * sin(29 * a + phase)
      const dx = cos(a) * q * depth,
        dz = sin(a) * q * span
      const crest = relief * (0.044 + 0.012 * wave + 0.007 * sin(12 * a) + 0.006 * n(dx * 4, dz * 4, phase))
      return { dx, dz, crest }
    })
    const profile = (i: number, r: number) => {
      const { dx, dz } = points[i]
      const sand = n(dx * r * 6, dz * r * 6, phase)
      return (
        relief * (0.152 + 0.029 * sand + 0.014 * sin(dx * 16 * r + phase)) * (1 - smooth(r, 0.55, 0.92))
      )
    }
    const floorRows = detail * 4
    const rows = detail * 6
    const curl = detail * 5
    // From the talus to the vertical spillway, over a half-round crest
    // and down the submerged wall to a contiguous, uneven calcite floor.
    const total = rows + curl + floorRows
    calc.grid(total, steps, true, (u, v) => {
      const i = Math.round(u * steps),
        j = Math.round(v * total)
      const { dx, dz, crest } = points[i]
      let r, y
      if (j < rows) {
        const t = j / rows
        const ripple = n(dx * 6, dz * 6, t * 2.4 + phase)
        r =
          1.06 +
          0.32 * (1 - t) ** 3 +
          sin(PI * t) * (0.063 * ripple + 0.021 * cos(9 * tau * u + phase) - 0.024) +
          0.011 * n(dx * 15, dz * 15, t * 4) * sin(PI * t)
        y = h - (h + 0.24) * (1 - t) ** 1.25 + crest - 0.066 * relief
      } else if (j <= rows + curl) {
        const a = (PI * (j - rows)) / curl
        r = 0.98 + 0.08 * cos(a)
        y = h + crest + 0.066 * relief * (sin(a) - 1)
      } else {
        r = (0.9 * (total - j)) / floorRows
        y = h - profile(i, r)
      }
      calc.scale.push(-0.034)
      calc.xyz.push(x + dx * r, y, -s + dz * r)
    })
    // Encode the true vertical water column at each sample for the
    // refracted ray. The outer vertices meet rock below the rolled lip.
    pools.grid(floorRows, steps, true, (u, v) => {
      const i = Math.round(u * steps),
        { dx, dz } = points[i]
      const r = 0.944 * v
      pools.scale.push(profile(i, r))
      pools.xyz.push(x + dx * r, h, -s + dz * r)
    })
  }
  for (const [s, side] of terraces) {
    for (let j = 0; j < 7; j++) {
      const d = 4.65 + j * 0.91
      const y = 0.169 + j * 0.119 + rim(-0.033, 0.033)
      const station = s + sin(j * 2.78) * 0.47
      gour(station, side, d, y, rim(1.34, 1.91), rim(0.68, 0.92))
      for (const dir of [-1, 1])
        gour(
          station + dir * rim(1.57, 2.08),
          side,
          d - 0.17,
          y - 0.058,
          rim(0.55, 1.14),
          rim(0.42, 0.81),
          true,
        )
    }
  }
  // Knobbed coral and young calcite fingers occupy the apron of larger masses.
  const buds = seeded(425)
  for (const [s, d] of [
    [208, -8],
    [218, 8],
    [225, -13],
    [233, -9],
    [240, 9],
    [247, -9],
    [253, 7],
  ]) {
    for (let k = 0; k < 9; k++) {
      const a = buds(0, tau),
        r = buds(0.63, 2.16)
      const x = axis(s) + d + cos(a) * r,
        z = s + sin(a) * r,
        height = buds(1.6, 4.3)
      for (let i = 0; i < (detail === 1 ? 4 : 12); i++) {
        const phi = buds(0, tau),
          span = buds(0.1, 0.83)
        grow(
          x + cos(phi) * span,
          z + sin(phi) * span,
          -0.58,
          height * buds(0.64, 1.25),
          buds(0.125, 0.52),
          'boss',
        )
      }
    }
  }
  return {
    bed: bed.geometry(),
    calcite: calc.geometry(),
    pools: pools.geometry(),
    rubble: rubble(detail, blocks),
  }
}
