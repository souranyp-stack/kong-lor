// Node only. No media playback or audio device.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { controls, impulse, rate, frames } from '../scripts/soundtrack.mjs'
import { rideAt } from '../src/motion.ts'
import { duration, startCave, endCave, riffles } from '../src/route.ts'
const report = JSON.parse(readFileSync('docs/refine/audio/analysis.json', 'utf8'))
assert.equal(report.frames, frames)
assert.equal(report.rate, rate)
assert.equal(report.duration, duration)
const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
assert.equal(hash('public/audio/ride-r5.mp3'), report.encoded.sha256)
assert.equal(hash('docs/refine/audio/Kong-Lor-R5.wav'), report.wav.sha256)
for (const file of [report.wav, report.encoded]) {
  assert.equal(file.clipped, 0)
  assert(file.truePeak <= -1.5 && file.LUFS >= -24 && file.LUFS <= -18)
}
assert.equal(new Set(report.seams.map((e) => e.name)).size, 5)
assert(report.summary.maxEdgeErrorDb < -120 && report.summary.mix.maxSlope < 6)
for (const e of report.seams) assert(e.end - e.start >= 2)
for (let i = 0; i <= duration * 10; i++) {
  const t = i / 10
  const p = rideAt(t),
    a = controls(t)
  if (p.s >= startCave && p.s <= endCave) assert.equal(a.valley_birds + a.river_jungle, 0)
  if (p.daylight === 1) assert.equal(a.cave_interior + a.drips + a.passage + a.gallery, 0)
  assert(Math.abs(Math.hypot(a.passage, a.gallery) - (1 - p.daylight)) < 1e-6)
}
for (const m of report.motor) {
  assert(Math.abs(m.speed - rideAt(m.t).speed) < 0.001)
  assert(Math.abs(m.rate - controls(m.t).pitch) < 0.001)
  assert(Math.abs(m.gain - controls(m.t).longtail_motor) < 0.001)
}
assert(report.motor[0].dominantHz > report.motor[2].dominantHz)
assert.deepEqual(
  report.riffles.map((r) => r.station),
  [...riffles],
)
for (const r of report.riffles) {
  assert(Math.abs(rideAt(r.t).s - r.station) < 0.1)
  assert(r.center > r.before && r.center > r.after)
}
for (const gallery of [true, false]) {
  const ir = impulse(gallery)
  assert.deepEqual(ir, impulse(gallery))
  assert(ir.findIndex((x) => x !== 0) > rate * 0.04)
  assert(ir.some((x, i) => i % 2 === 0 && ir[i + 1] !== x))
}
console.log('R5 offline audio checks passed')
