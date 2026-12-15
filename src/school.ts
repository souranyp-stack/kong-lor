import { Vector3, type Object3D } from 'three'
import { center, smooth } from './route.ts'
import { rideAt } from './motion.ts'
import { bedHeight, seeded } from './valley.ts'

// Metres in world space. Local shoals live on the shelf and across the
// channel drop-off, never inside the unlit reach.
const reaches = [
  // station, lateral offset, number of barbs, larger fish, closest pass
  [3.87, -1.76, 17, 2, 4.7],
  [27, -7.25, 16, 2, 10.5],
  [37, 3.4, 14, 1, 13],
  [58.7, 1.66, 20, 2, 19],
  [68.3, -2.37, 15, 1, 21.5],
  [331, -2.11, 17, 1, 163],
  [343, 5.86, 19, 2, 166.5],
  [350.1, 2.5, 21, 2, 168.7],
  [365, -2.3, 14, 1, 172.7],
  [381.55, 2.06, 20, 2, 180],
]
const V = Vector3
const hz = 24
const span = 18
export function makeSchools() {
  const random = seeded(83)
  return reaches.map(([s, offset, count, adults, pass], group) => {
    const side = Math.sign(offset)
    const start = Math.max(0, pass - span)
    const end = Math.min(180, pass + span)
    const anchor = new V(center(s) + offset, 0, -s)
    const shelf = Math.abs(offset) > 5
    const members = Array.from({ length: count + adults }, (_, i) => {
      const big = i >= count
      const length = big ? random(0.294, 0.399) : random(0.116, 0.18)
      const p = anchor.clone().add(new V(random(-0.9, 0.9), -random(0.17, 0.36), random(-1.25, 1.25)))
      const v = new V(side * 0.12, 0, -0.15)
      return {
        p,
        v,
        length,
        big,
        phase: random(0, 6.28),
        depth: random(0.155, shelf ? 0.42 : 0.69) + (big ? 0.054 : 0),
        track: new Float32Array((Math.ceil((end - start) * hz) + 1) * 7),
      }
    })
    const aim = new V(),
      push = new V(),
      diff = new V(),
      ahead = new V(),
      fromHull = new V()
    const delta = members.map(() => new V())
    // Pre-roll from a deterministic seed. All neighbours read the same tick.
    // Store short tracks, so reverse seeks never replay or depend on wall time.
    for (let tick = -hz * 4; tick <= Math.ceil((end - start) * hz); tick++) {
      const t = start + tick / hz
      const boat = rideAt(t)
      const beat = t * 0.47 + group * 2.3
      aim.set(anchor.x + 0.93 * Math.sin(beat), 0, anchor.z + 0.9 * Math.cos(beat * 0.75))
      ahead.copy(boat.p).addScaledVector(boat.heading, 3.6)
      members.forEach(({ p, v, phase, big, depth, length }, i) => {
        const a = delta[i].subVectors(aim, p).multiplyScalar(0.46)
        a.y = 0
        let n = 0
        push.setScalar(0)
        for (const other of members) {
          if (other === members[i]) continue
          diff.subVectors(other.p, p)
          const r = diff.length(),
            personal = (length + other.length) * 0.81
          if (r < personal * 1.6)
            a.addScaledVector(diff, (-4.9 * Math.max(0, 1.6 - r / personal)) / Math.max(0.01, r))
          if (r > 1.13) continue
          push.addScaledVector(diff, 0.61).addScaledVector(other.v, 1.32)
          n++
        }
        if (n) a.addScaledVector(push, 1 / n).addScaledVector(v, -1.32)
        a.x += 0.49 * Math.cos(beat * 2.2 + phase) + 0.37 * Math.cos(beat)
        a.z += 0.43 * Math.sin(beat * 2.8 + phase) - 0.34 * Math.sin(beat * 0.75)
        const along = diff.subVectors(p, ahead).dot(boat.heading)
        fromHull.copy(diff).addScaledVector(boat.heading, -Math.max(-10, Math.min(1.4, along)))
        fromHull.y = 0
        const alarm = (1 - smooth(fromHull.length(), 1.25, 4.25)) * (0.15 + 0.85 * boat.power)
        a.addScaledVector(fromHull.normalize(), alarm * (3.6 + 0.67 * Math.sin(phase)))
        a.y += (-depth - 0.071 * Math.sin(t * 1.47 + phase) - 0.126 * alarm - p.y) * 7.8 - v.y * 3
        const predicted = a.multiplyScalar(1 / hz).add(v)
        const limit = (big ? 0.57 : 0.46) + alarm * 0.94
        predicted.clampLength(0, limit)
        // Limit turn rate during a startle and retain forward momentum.
        const heading = Math.atan2(v.z, v.x)
        const angle = Math.atan2(predicted.z, predicted.x) - heading
        const step = (2.9 + alarm * 3) / hz
        const next =
          heading + Math.max(-step, Math.min(step, Math.atan2(Math.sin(angle), Math.cos(angle))))
        const speed = Math.max(0.112, Math.hypot(predicted.x, predicted.z))
        const climb = Math.min(0.18, speed * 0.19)
        a.set(
          speed * Math.cos(next),
          Math.max(-climb, Math.min(climb, predicted.y)),
          speed * Math.sin(next),
        )
      })
      members.forEach((m, i) => {
        m.v.copy(delta[i])
        m.p.addScaledVector(m.v, 1 / hz)
        const bottom = bedHeight(-m.p.z, m.p.x - center(-m.p.z))
        const headroom = 0.307 * m.length
        m.p.y = Math.min(
          -0.054 - headroom,
          Math.max(bottom + 0.15 + headroom, shelf ? -0.5 : -0.96, m.p.y),
        )
        m.phase += (8.7 + (4.12 * m.v.length()) / m.length) / hz
        if (tick >= 0) {
          const k = tick * 7
          m.p.toArray(m.track, k)
          m.v.toArray(m.track, k + 3)
          m.track[k + 6] = m.phase
        }
      })
    }
    return { anchor, start, end, members }
  })
}
export type Schools = ReturnType<typeof makeSchools>
export function sampleFish(
  school: Schools[number],
  time: number,
  m: Schools[number]['members'][number],
  p: Vector3,
  v: Vector3,
) {
  const f = Math.max(0, Math.min((time - school.start) * hz, m.track.length / 7 - 1))
  const i = Math.min(Math.floor(f), m.track.length / 7 - 2),
    k = i * 7
  const at = (j: number) => m.track[k + j] + (m.track[k + j + 7] - m.track[k + j]) * (f - i)
  p.set(at(0), at(1), at(2))
  v.set(at(3), at(4), at(5))
  return at(6)
}

const front = new Vector3(-1, 0, 0)
export function orientFish(obj: Object3D, v: Vector3, phase: number) {
  // Keep the dorsal fin upright, including turns through +X.
  obj.rotation.set(0, Math.atan2(v.z, -v.x), -Math.atan2(v.y, Math.hypot(v.x, v.z)), 'YZX')
  obj.rotateOnAxis(front, 0.091 * Math.sin(phase * 0.5))
}
