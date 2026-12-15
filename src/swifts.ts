import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { smooth } from './route.ts'
import { type RidePose } from './motion.ts'

const V = T.Vector3
const { sin, cos } = Math
// Loops lie below the approach overhang and above the long-tail envelope.
// Stagger both orbital period and vertical excursion between individuals.
export function flight(i: number, time: number) {
  const a = time * (1.38 + i * 0.083) + 2.34 * i
  const f = i % 2 ? 1 : -1
  return new V(
    (i === 3 ? 6.68 : 4.2) + sin(a) * (6.4 - i * 0.32) + 1.04 * cos(a * 0.52 + i),
    4.42 + 0.84 * sin(a * 1.46 + i) + 0.65 * cos(0.77 * time + 3 * i) + 0.31 * i + (i === 1 ? 0.54 : 0),
    -65.5 + f * (5.58 * cos(a) + 1.32 * sin(1.57 * a + i)) + 0.84 * i,
  )
}
function body() {
  const parts: T.BufferGeometry[] = []
  function oval(x: number, y: number, z: number, l: number, h: number, w: number, color: number) {
    const geo = new T.SphereGeometry(1, 20, 14).scale(l, h, w).translate(x, y, z)
    const col = new T.Color(color)
    const rgb = []
    for (let i = 0; i < geo.attributes.position.count; i++) rgb.push(...col)
    geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    parts.push(geo)
  }
  oval(0.002, 0, 0, 0.054, 0.019, 0.018, 0x332f2d)
  oval(0.044, 0.007, 0, 0.021, 0.017, 0.016, 0x222127)
  oval(0.044, -0.004, 0, 0.016, 0.009, 0.012, 0xcac5b5)
  oval(0.064, 0.003, 0, 0.01, 0.004, 0.006, 0x181511)
  oval(-0.035, 0.005, 0, 0.016, 0.011, 0.014, 0xe5dfd5)
  for (const side of [-1, 1]) {
    oval(0.051, 0.009, 0.014 * side, 0.0034, 0.003, 0.0025, 0x070708)
    for (let i = 0; i < 5; i++) {
      const geo = parts.length
      oval(0, 0, 0, 0.024 + 0.001 * i, 0.0017, 0.0047, 0x29252a)
      parts[geo]
        .rotateY(side * (0.03 + 0.044 * i))
        .translate(-0.05 - i * 0.0014, 0.004, side * (0.002 + 0.0024 * i))
    }
  }
  return mergeGeometries(parts)
}
// Swept, cambered hand and short secondaries, with individual trailing vanes.
function wing() {
  const geo = new T.PlaneGeometry(1, 1, 42, 9)
  const pos = geo.getAttribute('position'),
    colors: number[] = []
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5,
      t = pos.getY(i) + 0.5
    const lead = 0.021 + 0.019 * sin(3.8 * u) - 0.066 * u ** 3
    const width = (0.055 + 0.012 * sin(u * 4.3)) * (1 - u ** 3.2) * (1 - 0.029 * t ** 6 * (i % 2))
    pos.setXYZ(
      i,
      lead - t * width,
      0.009 * sin(Math.PI * t) * (1 - u) + 0.009 * sin(3.5 * u),
      0.008 + u * 0.168,
    )
    const col = new T.Color(0x363439).lerp(new T.Color(0x16151a), 0.55 * u + 0.34 * (1 - t))
    colors.push(...col.multiplyScalar(1 + 0.16 * (i % 2) + 0.43 * t ** 5))
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}
export function swifts(scene: T.Scene) {
  const flock = new T.Group()
  scene.add(flock)
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: T.DoubleSide })
  const trunk = body(),
    pinion = wing()
  const birds = Array.from({ length: 6 }, (_, i) => {
    const bird = new T.Mesh(trunk, m)
    bird.scale.setScalar(0.94 + 0.052 * (i % 4))
    const pair = [-1, 1].map((side) => {
      const w = new T.Mesh(pinion, m)
      w.scale.z = side
      bird.add(w)
      return w
    })
    flock.add(bird)
    return { bird, pair }
  })
  return ({ time, s }: RidePose) => {
    flock.visible = s < 81
    if (!flock.visible) return
    birds.forEach(({ bird, pair }, i) => {
      bird.position.copy(flight(i, time))
      const next = flight(i, time + 0.025).sub(bird.position)
      const prev = bird.position.clone().sub(flight(i, time - 0.025))
      const turn = prev.normalize().cross(next.clone().normalize()).y / 0.025
      const bank = Math.atan((turn * next.length()) / 0.245)
      bird.rotation.set(
        -bank,
        Math.atan2(-next.z, next.x),
        Math.atan2(next.y, Math.hypot(next.x, next.z)),
        'YZX',
      )
      const pulse = (7.28 + i * 0.24) * Math.PI * 2 * time + i * 2.58
      const effort = smooth(sin(time * 3.55 + i * 2.12) + 0.36 * cos(time * 5.58 - i), -0.14, 0.68)
      const flap = 0.093 + effort * (0.64 * sin(pulse) - 0.088 * cos(2 * pulse))
      for (const w of pair) {
        w.rotation.x = -w.scale.z * flap
        w.rotation.z = effort * 0.16 * cos(pulse)
        w.rotation.y = -w.scale.z * (0.064 + effort * 0.15 * (1 + cos(pulse)))
      }
    })
  }
}
