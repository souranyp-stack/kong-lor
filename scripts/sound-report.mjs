import { chart } from './sound-chart.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import { writeFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { rate, frames, rms, controls } from './soundtrack.mjs'
import { rideAt } from '../src/motion.ts'
import { riffles, duration } from '../src/route.ts'
const db = (x) => 20 * Math.log10(Math.max(1e-10, x))
const round = (x) => Number(x.toFixed(3))
const timeRange = (a, t, u) => rms(a, Math.round(2 * t * rate), Math.round(2 * u * rate))
function decode(path) {
  const b = execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', path, '-f', 'f32le', 'pipe:1'], {
    maxBuffer: 100e6,
  })
  const a = new Float32Array(b.buffer, b.byteOffset, b.length / 4)
  assert.equal(a.length, 2 * frames)
  return a
}
function levels(path, a) {
  const meter = spawnSync(
    'ffmpeg',
    ['-nostdin', '-hide_banner', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
    { encoding: 'utf8', maxBuffer: 5e6 },
  )
  assert.equal(meter.status, 0)
  const summary = meter.stderr.split('Summary:').at(-1)
  const LUFS = Number(summary.match(/I:\s+([-.\d]+) LUFS/)[1])
  const LRA = Number(summary.match(/LRA:\s+([-.\d]+) LU/)[1])
  const truePeak = Number(summary.match(/Peak:\s+([-.\d]+) dBFS/)[1])
  let peak = 0,
    clipped = 0,
    sum = 0,
    L = 0,
    R = 0,
    cross = 0
  for (let i = 0; i < a.length; i += 2) {
    const l = a[i],
      r = a[i + 1]
    peak = Math.max(peak, Math.abs(l), Math.abs(r))
    clipped += Number(Math.abs(l) >= 1) + Number(Math.abs(r) >= 1)
    sum += l + r
    L += l * l
    R += r * r
    cross += l * r
  }
  assert(Number.isFinite(peak) && clipped === 0 && truePeak <= -1.5 && LUFS >= -24 && LUFS <= -18)
  return {
    sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
    LUFS,
    LRA,
    truePeak,
    peak: db(peak),
    clipped,
    rms: db(rms(a)),
    dc: db(Math.abs(sum / a.length)),
    correlation: cross / Math.sqrt(L * R),
  }
}
// At the exact join compare the first difference with adjacent slopes.
// The two 40 ms RMS windows also catch level jumps without a sample spike.
export function edgeStats(a, i) {
  const at = 2 * i,
    w = Math.round(0.04 * rate) * 2
  let ratio = 0
  for (let c = 0; c < 2; c++) {
    let sum = 0
    for (let j = at - w + c; j < at + w; j += 2) sum += (a[j] - a[j - 2]) ** 2
    ratio = Math.max(ratio, Math.abs(a[at + c] - a[at + c - 2]) / Math.max(1e-12, Math.sqrt(sum / w)))
  }
  return { slopeRatio: ratio, levelChange: Math.abs(db(rms(a, at - w, at)) - db(rms(a, at, at + w))) }
}
// Stereo Hann periodograms, 8192 samples, one observation per 250 ms.
const N = 8192
const hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N))
const bands = [0, 30, 80, 160, 400, 1000, 2500, 6000, 12000, 20000, 24000]
function spectrum(a, start, end) {
  const x = new Float64Array(N),
    y = new Float64Array(N),
    energy = new Float64Array(N / 2)
  let windows = 0
  for (let off = start * rate; off + N <= end * rate; off += rate / 4)
    for (let c = 0; c < 2; c++) {
      windows++
      for (let i = 0, j = 0; i < N; i++) {
        x[j] = hann[i] * a[(off + i) * 2 + c]
        y[j] = 0
        let bit = N >> 1
        while (j & bit) {
          j ^= bit
          bit >>= 1
        }
        j ^= bit
      }
      for (let size = 2; size <= N; size *= 2) {
        const h = size / 2
        for (let k = 0; k < h; k++) {
          const co = Math.cos((2 * Math.PI * k) / size),
            si = -Math.sin((2 * Math.PI * k) / size)
          for (let i = k; i < N; i += size) {
            const r = x[i + h] * co - y[i + h] * si,
              im = x[i + h] * si + y[i + h] * co
            x[i + h] = x[i] - r
            y[i + h] = y[i] - im
            x[i] += r
            y[i] += im
          }
        }
      }
      for (let i = 0; i < N / 2; i++) energy[i] += (i ? 2 : 1) * (x[i] ** 2 + y[i] ** 2)
    }
  let pk = 0
  const power = new Array(bands.length - 1).fill(0)
  for (let i = 0, b = 0; i < energy.length; i++) {
    if ((i * rate) / N >= bands[b + 1]) b++
    power[b] += energy[i] / (N * N * 0.375 * windows)
    if (energy[i] > energy[pk]) pk = i
  }
  const estimated = Math.sqrt(power.reduce((a, b) => a + b))
  assert(Math.abs(db(estimated) - db(timeRange(a, start, end))) < 1.2)
  return { dominantHz: (pk * rate) / N, bandRmsDb: power.map((x) => db(Math.sqrt(x))) }
}
export function analyze({ dir, master, delivery, stems, returns, joins, count }) {
  const wav = decode(master),
    encoded = decode(delivery)
  const result = {
    rate,
    frames,
    duration,
    channels: 2,
    drops: count,
    wav: levels(master, wav),
    encoded: levels(delivery, encoded),
  }
  console.log(result)
  assert(wav[0] === 0 && wav[1] === 0 && wav.at(-1) === 0 && wav.at(-2) === 0)
  const all = { ...stems, ...returns }
  chart(dir, wav, all)
  const stemRms = (start, end) =>
    Object.fromEntries(
      Object.entries(all).map(([key, a]) => {
        const v = timeRange(a, start, end)
        return [key, v === 0 ? null : db(v)]
      }),
    )
  result.bandsHz = bands
  result.sections = {}
  for (const [name, start, end] of [
    ['approach', 0, 24],
    ['threshold', 24, 34],
    ['passage', 34, 75],
    ['gallery', 75, 134],
    ['return', 134, 148],
    ['exit', 148, 160],
    ['valley', 160, 180],
  ]) {
    result.sections[name] = {
      start,
      end,
      rmsDb: db(timeRange(wav, start, end)),
      ...spectrum(wav, start, end),
      stemsDb: stemRms(start, end),
    }
  }
  for (const name of ['passage', 'gallery', 'return']) {
    const { stemsDb: s } = result.sections[name]
    assert(s.valley_birds === null && s.river_jungle === null)
  }
  for (const name of ['approach', 'valley']) {
    const { stemsDb: s } = result.sections[name]
    assert(s.passage === null && s.gallery === null && s.drips === null && s.cave_interior === null)
  }
  result.motor = [12, 45, 102, 165, 178].map((t) => ({
    t,
    speed: rideAt(t).speed,
    rate: controls(t).pitch,
    gain: controls(t).longtail_motor,
    ...spectrum(stems.longtail_motor, t - 1, t + 1),
  }))
  result.riffles = riffles.map((s) => {
    let t = 0
    while (rideAt(t).s < s) t += 0.02
    return {
      station: s,
      t,
      center: controls(t).wash,
      before: controls(t - 3).wash,
      after: controls(t + 3).wash,
    }
  })
  result.seams = joins.map(({ edges, ...join }) => ({
    ...join,
    mix: edges.map((i) => edgeStats(wav, i)),
    encoded: edges.map((i) => edgeStats(encoded, i)),
  }))
  result.summary = {
    maxEdgeErrorDb: Math.max(...joins.map((e) => e.edgeErrorDb)),
    count: joins.length,
    active: joins.filter((x) => x.active).length,
  }
  assert(result.summary.maxEdgeErrorDb < -120)
  for (const key of ['source', 'mix', 'encoded']) {
    const checks = result.seams.flatMap((j) => j[key])
    const maxSlope = Math.max(...checks.map((x) => x.slopeRatio))
    const maxChange = Math.max(...checks.map((x) => x.levelChange))
    result.summary[key] = { edges: checks.length, maxSlope, maxChange }
    assert(maxSlope < 6)
  }
  const json = (o) => JSON.stringify(o, (_, v) => (typeof v === 'number' ? round(v) : v), 2)
  console.log(json(result.summary))
  writeFileSync(dir + '/analysis.json', json(result) + '\n')
}
