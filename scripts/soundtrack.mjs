// Fixed route. Bake the automation once so frame captures and the live ride
// share a sample timeline, including the reverb history after a late opt-in.
import { rideAt } from '../src/motion.ts'
import { duration, endCave, riffleAt, smooth, startCave } from '../src/route.ts'

export const rate = 48000
export const frames = duration * rate
export const step = rate / 50
export function controls(t) {
  const { s, daylight, power, reveal, heave } = rideAt(t)
  const dark = 1 - daylight
  // Close both recordings that contain birds before crossing the drip line.
  const outside = 1 - smooth(s, startCave - 20, startCave) + smooth(s, endCave, endCave + 16)
  const surge = riffleAt(s)
  const idle = 0.67 + power * 0.48
  return {
    pitch: idle * (1 + 0.003 * Math.sin(3.7 * t) + 0.002 * Math.sin(1.74 * t + 0.8)),
    longtail_motor: (0.22 + 0.78 * power ** 1.38) * (1 - 0.16 * dark),
    hull_lap: (0.51 + 0.49 * power + 0.14 * surge) * (1 + 3.6 * heave),
    river_jungle: outside * (0.88 + 0.12 * power),
    valley_birds: outside * (s < startCave ? 0.79 : 1),
    cave_interior: dark * (0.86 + 0.14 * reveal),
    wash: (0.53 + 0.36 * power + 0.55 * surge) * (1 - 0.22 * dark),
    drips: dark * (0.73 + 0.27 * reveal),
    passage: Math.cos((reveal * Math.PI) / 2) * dark,
    gallery: Math.sin((reveal * Math.PI) / 2) * dark,
    fade: smooth(t, 0, 1.25) * (1 - smooth(t, duration - 2.25, duration)),
  }
}
const keys = Array.from({ length: frames / step + 1 }, (_, i) => controls((i * step) / rate))
export function curve(name) {
  const out = new Float32Array(frames)
  for (let j = 0; j < keys.length - 1; j++) {
    const start = keys[j][name],
      delta = keys[j + 1][name] - start
    for (let k = 0; k < step; k++) out[j * step + k] = start + (delta * k) / step
  }
  return out
}
export function rng(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
export function rms(a, lo = 0, hi = a.length) {
  let e = 0
  for (let i = lo; i < hi; i++) e += a[i] * a[i]
  return Math.sqrt(e / (hi - lo))
}
export function normalize(a, targetDb) {
  const mul = 10 ** (targetDb / 20) / rms(a)
  for (let i = 0; i < a.length; i++) a[i] *= mul
  return a
}
// Trim encoder edges. Read the outgoing tail and incoming head concurrently.
// Vary overlap length and start phase to avoid coincident repeats across beds.
export function overlap(name, a, offset, seed, speed) {
  const random = rng(seed)
  const out = new Float32Array(frames * 2)
  const joins = []
  let pos = offset * rate,
    head,
    width,
    end,
    join
  function prepare() {
    // Choose stable stretches rather than cutting on a splash or bird call.
    // Compare 100 ms on each side, and the two beds at the midpoint.
    const span = rate * 0.1
    function level(position) {
      const center = 2 * Math.round(position)
      return rms(a, center - span, center + span)
    }
    function mismatch(x, y) {
      return Math.abs(Math.log((x + 1e-7) / (y + 1e-7)))
    }
    function edge(x) {
      const i = Math.round(x) * 2
      const delta = (w) => mismatch(rms(a, i - w, i), rms(a, i, i + w))
      return delta(rate * 0.08) + 0.37 * delta(rate * 0.2)
    }
    let best = Infinity
    for (let trial = 0; trial < 56; trial++) {
      const first = rate * (0.32 + random() * 1.65)
      const last = a.length / 2 - rate * (0.32 + random() * 1.2)
      const length = rate * (2.4 + random() * 1.65)
      const cost =
        edge(last - length) +
        edge(first + length) +
        0.42 * mismatch(level(last - length / 2), level(first + length / 2))
      if (cost < best) {
        best = cost
        head = first
        end = last
        width = length
      }
    }
  }
  prepare()
  function sample(x, ch) {
    const j = 2 * Math.floor(x) + ch
    const f = x - Math.floor(x)
    const b = a[j],
      c = a[j + 2],
      d = a[j + 4],
      p = a[j - 2]
    return b + 0.5 * f * (c - p + f * (2 * p - 5 * b + 4 * c - d + f * (3 * (b - c) + d - p)))
  }
  for (let i = 0; i < frames; i++) {
    const u = Math.max(0, (pos - end + width) / width)
    if (u > 0 && !join) {
      join = { name, start: i, residual: 0 }
      joins.push(join)
    }
    const theta = (u * u * (3 - 2 * u) * Math.PI) / 2
    const x = Math.cos(theta),
      y = Math.sin(theta)
    for (let c = 0; c < 2; c++) {
      const outgoing = sample(pos, c),
        incoming = u > 0 ? sample(head + u * width, c) : 0
      out[2 * i + c] = x * outgoing + y * incoming
      // Isolate the splice from any simultaneous natural transient. Compare
      // the first and last overlap samples with the uninterrupted waveform.
      if (join && (i === join.start || pos + (speed ? speed[i] : 1) >= end)) {
        const ref = i === join.start ? outgoing : incoming
        join.residual = Math.max(join.residual, Math.abs(Math.fround(ref) - out[2 * i + c]))
      }
    }
    pos += speed ? speed[i] : 1
    if (pos >= end) {
      pos = head + width + (pos - end)
      join.end = i + 1
      join = undefined
      prepare()
    }
  }
  return { out, joins }
}

// Damped bubble modes with a brief rising pitch, a softer impact and
// occasional following drop from the same side of the river.
export function droplets() {
  const random = rng(4973),
    out = new Float32Array(frames * 2)
  let count = 0
  function drop(t, pan, amp) {
    const f = 630 + random() ** 1.4 * 2120,
      tau = 0.012 + random() * 0.023
    const phase = random() * 2 * Math.PI,
      drift = 0.025 + 0.12 * random()
    const start = Math.floor(t * rate)
    for (let i = 0; i < 0.36 * rate; i++) {
      const x = i / rate
      const phi = 2 * Math.PI * f * (x + drift * (x - 0.014 * (1 - Math.exp(-x / 0.014))))
      const bubble = Math.sin(phi) + 0.17 * Math.sin(2.31 * phi + phase)
      const splash = (random() - 0.5) * 0.63 * Math.exp(-x / 0.005)
      const v = amp * (1 - Math.exp(-x / 0.0014)) * (bubble * Math.exp(-x / tau) + splash)
      out[2 * (start + i)] += Math.sqrt(1 - pan) * v
      out[2 * (start + i) + 1] += Math.sqrt(1 + pan) * v
    }
    count++
  }
  for (let t = 31.7; t < 153; t += 1.8 + random() * 5.7) {
    const pan = (random() - 0.5) * 1.63,
      amp = 0.029 + random() * 0.068
    drop(t, pan, amp)
    if (random() < 0.31) drop(t + 0.13 + random() * 0.41, pan, amp * 0.56)
  }
  return { out, count }
}

// Independent left/right diffuse fields. Early wall paths precede the
// dense tail. High frequencies decay faster than the low-mid field.
export function impulse(gallery) {
  const random = rng(gallery ? 72 : 83)
  const rt = gallery ? 4.6 : 2.25,
    out = new Float32Array(Math.ceil(rt * 1.12 * rate) * 2)
  const taps = gallery ? [0.064, 0.11, 0.167, 0.218, 0.298, 0.352] : [0.024, 0.043, 0.071, 0.103, 0.147, 0.18]
  for (let c = 0; c < 2; c++) {
    const onset = taps[1]
    let tail = 0
    for (let i = Math.ceil(onset * rate); i < out.length / 2; i++) {
      const t = i / rate - onset
      const decay = Math.exp((-6.908 * t) / rt)
      // Gradually roll the diffuse field down from 7 kHz to 1.1 kHz.
      const cutoff = 1100 + 5900 * Math.exp((-5 * t) / rt)
      tail += (random() - 0.5 - tail) * (1 - Math.exp((-2 * Math.PI * cutoff) / rate))
      out[2 * i + c] = tail * smooth(t, 0, 0.035) * decay
    }
    let norm = 0
    for (let j = c; j < out.length; j += 2) norm += out[j] ** 2
    for (let j = c; j < out.length; j += 2) out[j] *= 0.68 / Math.sqrt(norm)
    taps.forEach((sec, j) => {
      const n = Math.round(rate * (sec + random() * 0.005))
      out[2 * n + c] = (j % 3 === 2 ? -1 : 1) * 0.36 * 0.84 ** j
    })
  }
  return out
}
