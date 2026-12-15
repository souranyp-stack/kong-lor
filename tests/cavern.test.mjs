import assert from 'node:assert/strict'
import { rideAt, viewAt } from '../src/motion.ts'
import { Mesh, MeshBasicMaterial, DoubleSide, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three'
import { makeTerrain } from '../src/terrain.ts'
import { deposits } from '../src/deposits.ts'
import { center, startCave, endCave } from '../src/route.ts'

// Check measured vertices rather than constants used to generate the bell.
const detail = process.argv.includes('--cinema') ? 3 : 1
const { walls, roof, abutment } = makeTerrain(detail === 3 ? 4 : 1)
const p = walls.attributes.position
assert.equal(p, roof.attributes.position)
const middle = new Map()
for (let i = 0; i < p.count; i++) {
  const s = -p.getZ(i)
  if (s < 204 || s > 257) continue
  if (!middle.has(s)) middle.set(s, [Infinity, -Infinity, -Infinity])
  const row = middle.get(s)
  row[0] = Math.min(row[0], p.getX(i))
  row[1] = Math.max(row[1], p.getX(i))
  row[2] = Math.max(row[2], p.getY(i))
}
const sections = [...middle.values()]
const width = Math.max(...sections.map(([l, r]) => r - l))
const height = Math.max(...sections.map((row) => row[2]))
assert(width >= 89.9 && width <= 90.001)
assert(height >= 99.9 && height <= 100.001)
const { bed, calcite, rubble, pools } = deposits(detail)
const axes = Array.from({ length: 360 }, (_, i) => center(i))
const v = new Vector3()
let nearest = Infinity,
  blockMargin = Infinity
function measure(pos, i, matrix) {
  v.fromBufferAttribute(pos, i)
  if (matrix) v.applyMatrix4(matrix)
  assert(Number.isFinite(v.x + v.y + v.z))
  if (v.y > 2.35 || v.y < -0.67) return
  const s = -v.z,
    k = Math.floor(s)
  if (s < startCave - 5 || s > endCave + 5) return
  const dx = Math.abs(v.x - axes[k] - (axes[k + 1] - axes[k]) * (s - k))
  nearest = Math.min(nearest, dx)
}
for (const g of [walls, abutment, calcite, bed, pools]) {
  const pos = g.attributes.position
  for (let i = 0; i < pos.count; i++) measure(pos, i)
}
for (const { g, matrices, big } of rubble)
  for (const m of matrices) {
    if (big) {
      const pos = new Vector3().setFromMatrixPosition(m)
      const radius = 1.31 * m.getMaxScaleOnAxis()
      const margin = Math.abs(pos.x - center(-pos.z)) - radius * 1.4
      blockMargin = Math.min(blockMargin, margin)
    }
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) measure(pos, i, m)
  }
assert.equal(calcite.attributes.growth.count, calcite.attributes.position.count)
console.log({ detail, width, height, nearest, blockMargin })
assert(blockMargin > 1.7)
assert(nearest > 1.7, 'Cave bank enters central navigation lane')

// Regress the paper-thin outer edge in the passenger's upper left at 160 s.
// The two hits must enclose metres of stone along the ray.
const view = viewAt(rideAt(160), false, 16 / 9)
const camera = new PerspectiveCamera(view.fov, 16 / 9, 0.055, 600)
camera.position.copy(view.eye)
camera.lookAt(view.target)
camera.rotateZ(view.bank)
camera.updateMatrixWorld()
const ray = new Raycaster()
ray.setFromCamera(new Vector2(135 / 1920 - 1, 1 - 200 / 1080), camera)
const faces = ray.intersectObject(new Mesh(abutment, new MeshBasicMaterial({ side: DoubleSide })))
assert(faces.length >= 2)
const raySpan = faces.at(-1).distance - faces[0].distance
assert(raySpan > 2)

// The basin attribute is the water column above the calcite floor, in metres.
const depth = pools.getAttribute('growth')
assert.equal(depth.count, pools.attributes.position.count)
let deepest = 0
const stages = new Set()
for (let i = 0; i < depth.count; i++) {
  const h = depth.getX(i)
  assert(h >= 0 && h < 0.25)
  deepest = Math.max(deepest, h)
  stages.add(pools.attributes.position.getY(i))
}
assert(deepest > 0.14 && stages.size >= 28)
console.log({ raySpan, deepest, levels: stages.size })
