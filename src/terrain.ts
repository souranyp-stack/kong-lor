import { SimplexNoise } from 'three/addons/math/SimplexNoise.js'
import { seeded } from './valley.ts'
import { CatmullRomCurve3, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { center, chamber, startCave, endCave, smooth } from './route.ts'

const { sin, cos, PI, pow, abs } = Math
const V = Vector3

// The exterior escarpment is sampled by the jungle scatterer.
class Stone {
  points: number[] = []
  shades: number[] = []
  tri(a: Vector3, b: Vector3, c: Vector3, shade: number) {
    for (const p of [a, b, c]) {
      this.points.push(p.x, p.y, p.z)
      this.shades.push(shade, shade, shade)
    }
  }
  join(a: Vector3[], b: Vector3[], tone: number) {
    for (let i = 1; i < a.length; i++) {
      this.tri(a[i - 1], a[i], b[i], tone)
      if (!b[i].equals(b[i - 1])) this.tri(a[i - 1], b[i], b[i - 1], tone)
    }
  }
  geometry() {
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(this.points, 3))
    geo.setAttribute('color', new Float32BufferAttribute(this.shades, 3))
    geo.computeVertexNormals()
    return geo
  }
}

// Shared indexed grids keep the shading continuous, even across the cutaway
// boundary. The first and last cross-sections match the escarpments exactly.
export function makeTerrain(detail = 1) {
  const portal = new Stone()
  let seed = 900858629
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const range = (a: number, b: number) => a + (b - a) * random()

  const steps = 38
  function section(s: number) {
    const x = center(s),
      hall = chamber(s)
    const mouth = 1 - smooth(s, startCave, startCave + 26) + smooth(s, endCave - 23, endCave)
    const w = 9.6 + 1.5 * sin(0.135 * s) + 0.75 * cos(0.29 * s) + hall * 15 + mouth * 6
    const h = 10 + 1.65 * sin(0.18 * s) + hall * 22 + mouth * 5
    const arch: Vector3[] = []
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        a = PI * t
      const fracture =
        0.051 * sin(i * 1.44 + s * 0.21) + 0.063 * cos(i * 0.78 - s * 0.083) + range(-0.042, 0.042)
      const dx = w * cos(a) * (1 + fracture) + 1.4 * sin(a) * sin(0.1 * s)
      const y = -2.7 + (h + 2.7) * pow(sin(a), 0.76) * (1 + fracture + 0.11 * cos(3 * a + s * 0.086))
      const stagger = (2.1 * sin(i * 0.3) + 1.1 * cos(i * 0.61)) * mouth
      arch.push(new V(x + dx, y, -s + stagger))
    }
    return arch
  }
  const rims: Vector3[][] = []
  const noise = new SimplexNoise({ random: seeded(3827) })
  const n = (x: number, y: number, z: number) => noise.noise3d(x, y, z)
  // Preserve the overhang profile but round its control polygon and break
  // the long crosswise edges into continuous, weathered shelves.
  const divisions = steps * detail * 2
  function refine(ring: Vector3[]) {
    const points = new CatmullRomCurve3(ring, false, 'catmullrom', 0.39).getPoints(divisions)
    for (const p of points) {
      const { x, y, z } = p
      const q =
        smooth(y, -2, 1) *
        (0.51 * n(x * 0.48, y * 0.72, z * 0.38) +
          0.184 * n(x * 1.15, y * 1.41, z * 1.13) +
          0.079 * n(x * 3.18, y * 3.46, z * 3.11))
      p.x += q * 0.72
      p.y += q
      p.z -= q * 0.83
    }
    return points
  }
  for (let s = startCave; s <= endCave; s++) {
    const ring = section(s)
    if (s === startCave || s === endCave) {
      rims.push(refine(ring))
      // A continuous asymmetric lip, flared at the base by river erosion.
      // Interpolate from the tunnel ring to the opening and up the escarpment.
      const sign = s === startCave ? 1 : -1
      let last = rims[rims.length - 1]
      for (let j = 1; j <= 52; j++) {
        const f = smooth(j, 0, 10),
          climb = Math.max(0, (j - 10) / 42)
        const next = ring.map((v, i) => {
          const angle = (PI * i) / steps,
            t = cos(angle),
            left = smooth(-t, -0.15, 0.85)
          const height =
            pow(sin(angle), 0.61) *
            (14 + 3 * t + 1.3 * sin(angle * 5) + climb * (29 + 6 * cos(angle * 7) + 5 * sin(angle * 13)))
          const y = -2.7 + height + climb * 8 * pow(sin(angle), 0.25)
          const lip = smooth(y, 0.3, 4) * (1 - smooth(y, 7, 17))
          const extend = climb * 54
          const x = center(s) + t * (14 + extend) + left * (3 + lip * 3.8) + 0.75 * sin(y * 0.72 + i * 0.7)
          const depth =
            4 +
            left * 8 +
            lip * 3 +
            1.3 * cos(i * 0.75) +
            2 * sin(y * 0.3 + i * 0.41) -
            climb * 17 +
            climb * (3 * cos(angle * 17) + 2 * sin(angle * 25))
          const r = range(-0.27, 0.27) * smooth(y, 0, 4)
          return v.clone().lerp(new V(x + r, y + r, -s + sign * (depth + r)), f)
        })
        const refined = refine(next)
        const shade = 0.15 + 0.65 * smooth(j, 6, 12)
        if (sign < 0 && j >= 3 && j <= 14) {
          let prev = last
          for (let k = 1; k < detail; k++) {
            const u = k / detail
            const mid = last.map((pt, index) => {
              const q = pt.clone().lerp(refined[index], u)
              const wear = sin(PI * u) * smooth(q.y, 3, 8)
              q.y += wear * (0.22 * n(q.x * 0.87, q.z * 1.26, q.y) + 0.113 * n(q.x * 3, q.z * 3, q.y))
              q.x += wear * 0.21 * n(q.z, q.y, q.x)
              return q
            })
            portal.join(prev, mid, shade)
            prev = mid
          }
          portal.join(prev, refined, shade)
        } else portal.join(last, refined, shade)
        last = refined
      }
    }
  }
  const rows = (endCave - startCave) * detail * 2,
    cols = steps * detail * 2
  const vertices = new Float32Array(3 * (rows + 1) * (cols + 1))
  const sides: number[] = [],
    top: number[] = []
  const point = new V(),
    rim = new V()
  for (let row = 0; row <= rows; row++) {
    const s = startCave + row / (2 * detail),
      cx = center(s),
      hall = chamber(s)
    const border = Math.min(s - startCave, endCave - s),
      blend = smooth(border, 0, 10)
    const edge = rims[s < 200 ? 0 : 1]
    // Abrupt changes in passage section, asymmetric solution notches,
    // a high central bell, then a second constriction before daylight.
    const w =
      (10.8 + 2.6 * sin(0.134 * s) + 1.5 * cos(0.267 * s)) * (1 - hall) + hall * (44 - 4 * cos(0.24 * s))
    const h =
      (12.4 + 4 * sin(0.158 * s) + 1.35 * cos(0.33 * s)) * (1 - hall) +
      hall * (91 + 10 * cos(0.22 * (s - 230)))
    for (let j = 0; j <= cols; j++) {
      const u = j / cols,
        a = PI * u,
        side = cos(a),
        crown = sin(a)
      const x = w * side,
        y = -3.2 + (h + 3.2) * pow(crown, 0.84)
      const tilt = 0.067 * x + 0.04 * s + sin(0.16 * s) * 0.38
      const level = y + tilt + 0.16 * n(x * 0.37, y * 0.32, s * 0.36)
      const fault = abs(n(x * 0.092 + y * 0.013, y * 0.024, s * 0.134))
      const seam = abs(sin(level * 1.67 + 0.47 * sin(level * 1.7) + n(x * 0.1, y * 0.11, s * 0.09)))
      const bedding = 0.36 * sin(level * 2.3) + 0.4 * sin(level * 0.82) + 0.29 * Math.exp(-12 * seam)
      const erosion =
        n(x * 0.12, y * 0.13, s * 0.105) * 1.63 +
        0.67 * n(x * 0.32, y * 0.41, s * 0.29) -
        0.46 * abs(n(x * 0.62, y * 0.93, s * 0.54)) +
        0.079 * n(x * 2, y * 2, s * 2)
      const breakage = (erosion + 0.84 * Math.exp(-10 * fault)) * (1 + hall * 2.75)
      const dx =
        side * (w + breakage + bedding + 1.5 * Math.exp(-0.9 * (y - 0.52) ** 2)) +
        crown * (1.7 * sin(0.17 * s) + hall * 6 * sin(0.088 * s + 2 * a))
      const dy = y + crown * (breakage * 0.98 + 1.14 * sin(x * 0.56 + 0.08 * s) + 0.54 * bedding)
      point.set(cx + Math.max(-45, Math.min(45, dx)), Math.min(100, dy), -s)
      if (blend < 1) {
        rim.copy(edge[j])
        rim.z -= s - (s < 200 ? startCave : endCave)
        point.lerp(rim, 1 - blend)
        const q =
          smooth(border, 0, 1.23) *
          (1 - blend) *
          (0.45 * n(point.x * 0.62, point.y * 0.93, s * 0.81) +
            0.16 * n(point.x * 2, point.y * 2, s * 1.54))
        point.x += side * q
        point.y += 0.65 * q
        point.z += 0.17 * q
      }
      const i = row * (cols + 1) + j
      point.toArray(vertices, i * 3)
      if (row && j) {
        const k = i - cols - 1
        const batch = u <= 0.16 || u > 0.84 ? sides : top
        batch.push(k - 1, k, i, k - 1, i, i - 1)
      }
    }
  }
  const shell = new BufferGeometry()
  shell.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  shell.setIndex(sides.concat(top))
  shell.computeVertexNormals()
  const cut = (indices: number[]) => {
    const geo = new BufferGeometry()
    geo.setAttribute('position', shell.getAttribute('position'))
    geo.setAttribute('normal', shell.getAttribute('normal'))
    geo.setIndex(indices)
    return geo
  }
  // Successive beds in the western abutment of the Ban Natan opening.
  // Each is a closed return into the cliff. The lower bed recesses to leave
  // an undercut above the beach. Keep separate from the vine scatter surface.
  const abutment = new Stone()
  function bed(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, angle: number) {
    const count = detail * 42,
      levels = detail * 15
    let previous: Vector3[] = []
    const power = (x: number) => Math.sign(x) * pow(abs(x), 0.57)
    for (let j = 0; j <= levels; j++) {
      const t = PI * (j / levels - 0.5),
        v = power(sin(t))
      const ring: Vector3[] = []
      for (let i = 0; i <= count; i++) {
        const a = (2 * PI * (i % count)) / count
        const u = j === 0 || j === levels ? 0 : pow(cos(t), 0.51)
        const dx = power(cos(a)) * rx * u,
          dz = power(sin(a)) * rz * u
        const x = cx + cos(angle) * dx - sin(angle) * dz,
          z = cz + cos(angle) * dz + sin(angle) * dx
        const y = cy + ry * v + 0.14 * dx - 0.075 * dz
        const seam =
          0.69 * n(x * 0.48, y * 0.31, z * 0.48) +
          0.21 * n(x * 1.6, y * 1.9, z * 1.63) +
          0.075 * n(x * 4.1, y * 4, z * 3)
        const crack = abs(sin(x * 0.86 + z * 1.77 + 0.18 * y + 0.2 * seam))
        const step = 0.12 * Math.tanh(5 * sin(7.4 * (y - 0.14 * x + 0.075 * z) + seam))
        const wear = seam - 0.41 * Math.exp(-crack * 8) + step
        ring.push(new V(x + wear * u * 0.6, y + 0.27 * seam + 0.11 * wear * v, z - 0.45 * wear * u))
      }
      if (j) abutment.join(previous, ring, 0.37 + 0.27 * smooth(v, -0.8, 0.22))
      previous = ring
    }
  }
  bed(-21.9, 3.48, -326.8, 4.63, 1.4, 6.4, -0.23)
  bed(-21.4, 5.65, -327.52, 5.98, 1.51, 6.05, -0.09)
  bed(-21.5, 8.41, -326.22, 6.61, 2.1, 6.98, 0.15)
  bed(-22.5, 12.05, -324.82, 7.21, 3.32, 7.3, 0.21)
  const escarpment = portal.geometry()
  escarpment.userData.stride = 2 * detail
  return { abutment: abutment.geometry(), portal: escarpment, walls: cut(sides), roof: cut(top) }
}
