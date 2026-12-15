import { Vector3 as V, BufferGeometry, Float32BufferAttribute, Color } from 'three'
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js'
import { center, smooth } from './route.ts'

export function seeded(seed: number) {
  return (low = 0, high = 1) =>
    low + (high - low) * ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
}
const { sin, cos, PI, abs, exp } = Math
export const banks = [
  [-24, 82],
  [317, 492],
]
export function shore(s: number, d: number) {
  return (
    12.8 +
    2.8 * sin(s * 0.089 + d * 1.6) +
    1.7 * sin(s * 0.194 + d) +
    0.58 * cos(0.55 * s - d) +
    5 * smooth(s, 58, 79) * (1 - smooth(s, 320, 338)) +
    3 * smooth(s, 350, 407)
  )
}
export function farmland(s: number) {
  return smooth(s, 381, 392) * (1 - smooth(s, 429, 444))
}
export function ground(s: number, u: number) {
  const plain = farmland(s) * smooth(u, 0, 2)
  const natural =
    0.24 * u +
    0.19 * sin(0.56 * s + 0.74 * u) +
    0.12 * sin(s * 1.4 - u) +
    smooth(u, 6, 26) * (4.5 + 3 * sin(0.09 * s))
  return natural * (1 - plain) + plain * (0.3 + 0.089 * u + 0.27 * Math.floor(Math.max(0, u - 1) / 6))
}

// Rows follow the flood line, including a shallow shelf below the visible water.
export function landscape(detail = 1) {
  const rand = seeded(1178),
    trees = seeded(88)
  function surface() {
    const pts: number[] = [],
      cols: number[] = [],
      uv: number[] = []
    function emit(p: V, col: Color, u: number, v: number) {
      pts.push(...p)
      cols.push(col.r, col.g, col.b)
      uv.push(u, v)
    }
    function geometry() {
      const g = new BufferGeometry()
      g.setAttribute('position', new Float32BufferAttribute(pts, 3))
      g.setAttribute('color', new Float32BufferAttribute(cols, 3))
      g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
      g.computeVertexNormals()
      return g
    }
    return { emit, geometry }
  }
  const bank = surface()
  type Node = [V, Color, number, number]
  const stitch = (a: Node[], b: Node[], out: typeof bank) => {
    for (let j = 1; j < a.length; j++)
      for (const v of [a[j - 1], a[j], b[j], b[j], b[j - 1], a[j - 1]]) out.emit(...v)
  }
  for (const [a, b] of banks)
    for (const side of [-1, 1]) {
      let prev: Node[] = []
      for (let s = a - 5; s <= b + 5; s += 0.75) {
        const x = center(s),
          w = shore(s, side)
        const row: Node[] = []
        for (const u of [
          -9, -5, -3, -2, -1, 0, 0.75, 1.5, 2.5, 3.5, 5, 7, 9, 12, 16, 22, 31, 45, 65, 110,
        ]) {
          const p = new V(x + side * (w + u), ground(s, u) + rand(-0.085, 0.085), -s)
          const col = new Color(0x534e39)
            .lerp(new Color(0x506136), smooth(u, 0, 5))
            .multiplyScalar(rand(0.46, 1.1))
          row.push([p, col, p.x / 4, s / 4])
        }
        stitch(prev, row, bank)
        prev = row
      }
    }
  // Individual limestone towers. Vertical fluting persists through strata,
  // while shelf heights, taper, broken summits and bedding vary per massif.
  const crowns: V[] = []
  // Place scrub directly on exposed ridge vertices with a separate random
  // stream so changes to the skyline cannot move the riverbank specimens.
  const scrub: V[] = []
  const growth = seeded(3921)
  const xyz: number[] = [],
    tint: number[] = [],
    tex: number[] = [],
    indices: number[] = []
  const limestone = new SimplexNoise({ random: seeded(821) })
  const noise = (x: number, y: number, z: number) => limestone.noise3d(x, y, z)
  function tower(
    x: number,
    s: number,
    rx: number,
    rz: number,
    h: number,
    kind: number,
    distant = false,
  ) {
    const phase = rand(0, 6),
      lean = rand(-0.21, 0.21)
    // Leave a strip of arable floodplain along the last bend.
    if (s > 365 && s < 448 && abs(x - 20) < 42 + rx) x = 20 + Math.sign(x - 20) * (43 + rx)
    const escarpment = s > 440
    if (escarpment) {
      s += 28 + (s - 440) * 0.31
      h *= 0.83
      rx *= 0.78
      rz *= 0.77
    }
    const steps = (escarpment ? 59 : distant ? 42 : 54) * detail,
      rows = (escarpment ? 46 : distant ? 31 : 35) * detail
    const begin = xyz.length / 3,
      moss = new Color(0x314d24),
      rock = new Color(0xd9d5ce)
    const anchor = new Color()
    for (let k = 0; k <= rows; k++) {
      const t = k / rows,
        cap = smooth(t, 0.76, 1)
      for (let j = 0; j <= steps; j++) {
        const a = (2 * PI * (j % steps)) / steps,
          c = cos(a),
          b = sin(a)
        const groove = noise(c * 3 + phase, t * 1.45, b * 3) + 0.37 * noise(c * 8, phase + t * 3, b * 8)
        const bedding = sin(phase + t * 25 + 1.46 * c + 0.82 * b + groove * 0.57)
        const slope = escarpment ? 0.04 + kind * 0.018 : [0.18, 0.066, 0.26, 0.105][kind]
        const band = smooth(t, 0.22, 0.37) * (1 - smooth(t, 0.4, 0.51))
        const support = 1 - slope * t - 0.16 * band + 0.07 * smooth(t, 0.49, 0.53)
        const dome = escarpment
          ? (1 - smooth(t, 0.852 + 0.042 * sin(phase), 1)) ** 0.34
          : (1 - smooth(t, 0.77 + 0.072 * sin(phase), 1)) ** 0.56
        const fracture =
          0.057 * noise(c * 13 + phase, t * 13, b * 13) + 0.021 * noise(c * 27, t * 34, b * 27)
        // Vertical solution flutes run through multiple dipping beds.
        const flutes = escarpment
          ? 0.136 * noise(5 * c + phase, t * 0.54, b * 5) +
            0.065 * noise(12 * c + phase, t * 1.15, 12 * b)
          : 0
        const r =
          support *
          dome *
          (1 +
            (escarpment ? 0.107 : 0.172) * groove +
            flutes +
            0.036 * bedding +
            0.026 * Math.tanh(5 * bedding) +
            fracture +
            0.079 * cos(4 * a + phase + t * 3))
        const y =
          h *
            t *
            (1 +
              cap *
                ((escarpment ? 0.089 : 0.085) * noise(c * dome * 1.32, phase, b * dome * 1.32) +
                  (escarpment ? 0.036 : 0.024) * noise(c * dome * 4, phase + 1, b * dome * 4)) +
              0.032 * dome * fracture) -
          5
        const px = x + rx * (c * r + t * lean),
          pz = -s + rz * b * r
        const ledge = smooth(bedding, 0.56, 1) * 0.57
        const green = escarpment
          ? Math.max(
              1 - smooth(t, 0.14, 0.29),
              smooth(t + 0.046 * groove, 0.816, 0.934),
              smooth(ledge + 0.26 * groove + 0.14 * sin(a * 5 + phase), 0.568, 0.79),
            )
          : Math.max(
              1 - smooth(t, 0.16, 0.38),
              smooth(t, 0.58, 0.81),
              smooth(0.61 * groove + ledge + 0.36 * sin(a * 3 + phase), 0.12, 0.69),
            )
        anchor
          .copy(rock)
          .lerp(moss, green)
          .multiplyScalar(0.78 + 0.26 * t + 0.12 * groove)
        xyz.push(px, y, pz)
        tint.push(...anchor)
        tex.push((j * rx * 0.41) / steps, y / 13)
        if (k && j) {
          const v = begin + k * (steps + 1) + j
          indices.push(v - steps - 2, v - 1, v, v, v - steps - 1, v - steps - 2)
        }
        if (
          k % detail === 0 &&
          j % detail === 0 &&
          green > 0.5 &&
          y > 3 &&
          j < steps &&
          trees() < (escarpment ? 0.245 : distant ? 0.15 : 0.155) &&
          (!escarpment || t < 0.995)
        )
          crowns.push(new V(px, y, pz))
        if (
          escarpment &&
          j < steps &&
          !(j % detail) &&
          !(k % detail) &&
          y > 19 &&
          green > 0.54 &&
          (t < 1 || j === 0) &&
          growth() < (t > 0.89 ? 0.88 : 0.52)
        )
          scrub.push(new V(px, y, pz))
      }
    }
  }
  for (const [a, b] of banks)
    for (const side of [-1, 1]) {
      for (let i = 0, s = a + rand(5, 18); s < b; s += rand(20, 36), i++) {
        const r = rand(12, 25)
        tower(center(s) + side * (rand(23, 39) + r), s, r, rand(15, 27), rand(29, 72), i % 4)
      }
      for (let s = a - 25; s < b + 60; s += rand(22, 48)) {
        tower(
          center(s) + side * rand(79, 137),
          s,
          rand(21, 47),
          rand(21, 47),
          rand(54, 122),
          Math.floor(rand(0, 4)),
          true,
        )
      }
    }
  for (let i = 0; i < 13; i++)
    tower(-144 + i * 24, rand(467, 555), rand(17, 43), rand(14, 35), rand(45, 103), i % 4, true)
  // Frame the near view with staggered shoulders and break up the far skyline.
  tower(-38, 56, 18, 23, 54, 1)
  tower(50, 61, 25, 25, 46, 3)
  tower(34, 373, 13, 18, 48, 0)
  tower(-22, 403, 19, 28, 75, 1)
  tower(-16, 466, 23, 21, 73, 2)
  tower(59, 478, 22, 27, 66, 3)
  tower(20, 463, 15, 23, 82, 1)
  tower(36, 472, 11, 15, 58, 2)
  tower(78, 466, 17, 24, 74, 0)
  const ridges = new BufferGeometry()
  ridges.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  ridges.setAttribute('color', new Float32BufferAttribute(tint, 3))
  ridges.setAttribute('uv', new Float32BufferAttribute(tex, 2))
  ridges.setIndex(indices)
  ridges.computeVertexNormals()
  return { bank: bank.geometry(), ridges, crowns, scrub }
}

// Near-shore bars widen on alternate bends. Keep a deep centre lane
// clear of even the lowest blade tip along the complete guided route.
export function bedHeight(s: number, lateral: number) {
  const side = Math.sign(lateral) || 1
  const width = shore(s, side)
  const u = width - abs(lateral)
  const shoal = 0.5 + 0.25 * cos(0.185 * s + side * 1.7) + 0.25 * sin(0.39 * s + side)
  const bar = side < 0 ? exp(-(((s - 26) / 11) ** 2)) : exp(-(((s - 345) / 10) ** 2))
  const shallow =
    -0.083 - 0.105 * u + 0.056 * sin(s * 0.83 + lateral * 0.84) + 0.035 * cos(2.8 * lateral - s)
  const drop = smooth(u, 1.6 + shoal * 2 + bar * 3.2, 6.4 + shoal * 2.4 + bar * 2.7)
  const channel = 1 - smooth(abs(lateral), 2.45, 4.7)
  return shallow - Math.max(drop, channel) * 2.3
}
