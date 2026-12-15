import assert from 'node:assert/strict'
import { Texture } from 'three'
import { landscape, shore, ground } from '../src/valley.ts'
import { riverPlants } from '../src/riparian.ts'
import { center } from '../src/route.ts'

const cinema = process.argv.includes('--cinema')
function inspect(geometry) {
  const count = geometry.attributes.position.count
  for (const attribute of Object.values(geometry.attributes)) {
    assert.equal(attribute.count, count)
    assert(attribute.array.every(Number.isFinite))
  }
  assert(geometry.index?.array.every((index) => index < count) ?? true)
}

// Shared ledge anchors must survive tessellation changes.
const { bank, ridges, crowns, scrub } = landscape(cinema ? 3 : 1)
inspect(bank)
inspect(ridges)
assert(crowns.length > 100)
assert(scrub.length > 0 && scrub.every((p) => p.y > 19 && p.z < -415))
if (cinema) {
  const { crowns: coarse, scrub: lowScrub } = landscape(1)
  assert.equal(lowScrub.length, scrub.length)
  assert(lowScrub.every((p, i) => p.distanceTo(scrub[i]) < 1e-5))
  assert.equal(coarse.length, crowns.length)
  assert(coarse.every((p, i) => p.distanceTo(crowns[i]) < 1e-5))
}
const inspected = new Set()
const plants = new Map()
function checkPlant(parts, pos, sx, sy, sz) {
  assert(sx > 0 && sy > 0 && sz > 0)
  const s = -pos.z,
    x = pos.x - center(s),
    u = Math.abs(x) - shore(s, Math.sign(x))
  assert(u > 0 && Math.abs(pos.y - ground(s, u)) < 0.1)
  const kind = parts.at(-1).material.name
  plants.set(kind, (plants.get(kind) ?? 0) + 1)
  if (['rice', 'tobacco', 'banana'].includes(kind)) assert(s > 381 && s < 444 && u > 2)
  for (const { geometry } of parts) {
    if (inspected.has(geometry)) continue
    inspect(geometry)
    inspected.add(geometry)
  }
}
riverPlants(checkPlant, () => {}, new Texture(), new Texture(), cinema, !cinema)
for (const kind of ['bamboo', 'fig', 'pandanus', 'rice', 'tobacco', 'banana']) assert(plants.has(kind))
console.log({ cinema, crowns: crowns.length, scrub: scrub.length, plants: Object.fromEntries(plants) })
