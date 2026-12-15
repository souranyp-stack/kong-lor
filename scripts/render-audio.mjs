// Offline only. No browser, sound device, or playback API.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'
import { curve, rate, frames, impulse, droplets, rng, normalize, overlap, rms } from './soundtrack.mjs'
import { analyze, edgeStats } from './sound-report.mjs'
const dir = 'docs/refine/audio'
const scratch = mkdtempSync(join(tmpdir(), 'kong-lor-'))
const raw = ['-f', 'f32le', '-ar', String(rate), '-ac', '2']
const ff = (args) => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args], { maxBuffer: 100e6 })
function floats(buf) {
  return new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4)
}
function filter(data, fx) {
  const path = join(scratch, 'source.f32')
  writeFileSync(path, data)
  return floats(ff([...raw, '-i', path, '-af', fx, ...raw, 'pipe:1']))
}
function convolve(input, ir) {
  const path = join(scratch, 'send.f32'),
    irPath = join(scratch, 'ir.f32')
  writeFileSync(path, input)
  writeFileSync(irPath, ir)
  const wet = floats(
    ff([
      ...raw,
      '-i',
      path,
      ...raw,
      '-i',
      irPath,
      '-filter_complex',
      '[0:a][1:a]afir=irnorm=-1:precision=float,highpass=f=82,lowpass=f=4600',
      ...raw,
      'pipe:1',
    ]),
  )
  assert.equal(wet.length, input.length)
  return wet
}
// Centred, stereo-linked level control to catch unusually close splashes
// without clamping the leading edges or moving the stereo image.
function tame(a, threshold) {
  const radius = Math.round(rate * 0.102) * 2
  let energy = 0
  const gains = new Float32Array(a.length / 2)
  for (let i = -radius; i < a.length; i += 2) {
    for (let j = i; j < i + 2; j++) {
      if (j + radius < a.length) energy += a[j + radius] ** 2
      if (j >= radius) energy -= a[j - radius] ** 2
    }
    if (i >= 0) gains[i / 2] = (1 + (Math.max(0, energy) / (2 * radius * threshold ** 2)) ** 2) ** -0.18
  }
  let g = gains[0]
  for (let i = 0; i < gains.length; i++) {
    g += (gains[i] - g) * 0.00094
    a[i * 2] *= g
    a[i * 2 + 1] *= g
  }
}
// Catch isolated sharp splashes on the individual recording. A smooth
// symmetric gain ramp avoids clipping or ducking the other layers.
function soften(a, ceiling) {
  const size = Math.round(0.054 * rate),
    levels = new Float32Array(Math.ceil(a.length / 2 / size))
  for (let i = 0; i < a.length; i++) {
    const b = Math.floor(i / (2 * size))
    levels[b] = Math.max(levels[b], Math.abs(a[i]))
  }
  const gain = new Float32Array(levels.length + 1).fill(1)
  for (let b = 0; b < levels.length; b++) {
    const g = Math.min(1, ceiling / levels[b])
    gain[b] = Math.min(gain[b], g)
    gain[b + 1] = Math.min(gain[b + 1], g)
  }
  for (let i = 0; i < a.length / 2; i++) {
    const b = Math.floor(i / size),
      u = (i % size) / size
    const g = gain[b] + (gain[b + 1] - gain[b]) * u * u * (3 - 2 * u)
    a[2 * i] *= g
    a[2 * i + 1] *= g
  }
}
const dry = new Float32Array(2 * frames),
  send = new Float32Array(2 * frames)
const joins = [],
  stems = {}
function mix(name, a, amount, events = []) {
  if (events.length) soften(a, name === 'longtail_motor' ? 0.31 : 0.235)
  const gain = curve(name)
  for (const event of events) {
    const active = gain.subarray(event.start, event.end).some((x) => x > 0)
    const edges = [event.start, event.end].filter((i) => i != null)
    joins.push({
      name,
      edgeErrorDb: 20 * Math.log10(Math.max(1e-10, event.residual)),
      start: event.start / rate,
      end: event.end ? event.end / rate : null,
      active,
      edges,
      source: edges.map((i) => edgeStats(a, i)),
    })
  }
  for (let i = 0; i < a.length; i++) {
    a[i] *= gain[i >> 1]
    send[i] += amount * a[i]
    dry[i] += a[i]
  }
  stems[name] = a
}
function bake() {
  const loops = [
    // name, EQ, level trim threshold, active RMS dBFS, echo send, start offset
    ['river_jungle', 'highpass=f=74,highshelf=f=5400:g=-4,lowpass=f=10800', 0.024, -31, 0.0, 4.2],
    ['valley_birds', 'highpass=f=300,highpass=f=140,lowpass=f=11200', 0.009, -36, 0, 8.1],
    ['hull_lap', 'highpass=f=55,lowpass=f=9800', 0.011, -32, 0.53, 6.1],
    ['cave_interior', 'highpass=f=49,highpass=f=37,lowpass=f=10200', 0.005, -35, 0.22, 3.7],
    ['longtail_motor', 'highpass=f=53,equalizer=f=84:t=q:w=1.3:g=-2.8,lowpass=f=8900', 0.078, -25, 0.82, 1.1],
  ]
  for (const [index, [name, eq, threshold, level, amount, offset]] of loops.entries()) {
    const decoded = floats(ff(['-i', 'public/audio/' + name + '_loop.mp3', '-af', eq, ...raw, 'pipe:1']))
    assert.equal(decoded.length, 60 * rate)
    tame(decoded, threshold)
    const speed = name === 'longtail_motor' ? curve('pitch') : null
    const { out, joins: events } = overlap(
      name,
      normalize(decoded, level),
      offset,
      18246 + index * 971,
      speed,
    )
    mix(name, out, amount, events)
  }
  // A constant soft turbulent layer bridges the bird-bearing river and
  // underground sound. Slow eddies and the four physical riffles lift it.
  const noise = new Float32Array(2 * frames),
    random = rng(564)
  for (let i = 0; i < noise.length; i += 2) {
    const t = i / (2 * rate)
    const tide = 1 + 0.093 * Math.sin(2.37 * t) + 0.061 * Math.sin(3.71 * t + 0.5) + 0.03 * Math.cos(6.42 * t)
    const common = (random() - 0.5) * 0.79
    noise[i] = (common + random() - 0.5) * tide
    noise[i + 1] = (common + random() - 0.5) * tide
  }
  mix('wash', normalize(filter(noise, 'highpass=f=125,lowpass=f=1580,lowpass=f=6400'), -32), 0.34)
  const { out, count } = droplets()
  mix('drips', filter(out, 'highpass=f=290,lowpass=f=7400'), 1.37)

  const returns = {}
  for (const room of ['passage', 'gallery']) {
    const ir = impulse(room === 'gallery')
    const wet = convolve(send, ir)
    const gain = curve(room)
    // Calibrate early and diffuse energy against the common send. Crossfade
    // the returns, keeping the spatial tail continuous through changes of room.
    const scale = ((room === 'gallery' ? 0.72 : 0.54) * rms(send)) / rms(wet)

    for (let i = 0; i < wet.length; i++) {
      const j = i >> 1
      wet[i] *= scale * gain[j]

      dry[i] += wet[i]
    }
    returns[room] = wet
  }
  const fade = curve('fade'),
    filtered = filter(dry, 'highpass=f=30')
  for (let i = 0; i < dry.length; i++) dry[i] = filtered[i] * fade[i >> 1]
  dry.fill(0, -2) // end exactly at zero before 24-bit quantization
  const mixPath = join(scratch, 'pre.f32')
  writeFileSync(mixPath, dry)
  const master = dir + '/Kong-Lor-R5.wav'
  const delivery = 'public/audio/ride-r5.mp3'
  ff([...raw, '-i', mixPath, '-af', 'volume=3dB', '-c:a', 'pcm_s24le', master])
  ff(['-i', master, '-c:a', 'libmp3lame', '-b:a', '256k', delivery])
  analyze({ dir, master, delivery, stems, returns, joins, count })
}
mkdirSync(dir, { recursive: true })
try {
  bake()
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
