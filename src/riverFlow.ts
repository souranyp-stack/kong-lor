import { DataTexture, LinearFilter, Vector3 } from 'three'
import { center, riffleAt, smooth } from './route.ts'
import { shore } from './valley.ts'

// Encode XZ velocity in metres/s, obstacle turbulence and riffle energy.
// Rasterise each obstacle locally so cost doesn't scale as pixels × stones.
export function riverFlow(rocks: Vector3[]) {
  const w = 512,
    h = 2048,
    data = new Uint8Array(w * h * 4)
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  for (let j = 0; j < h; j++) {
    const s = (j + 0.5) / 4 - 32,
      c = center(s),
      dx = (center(s + 0.4) - center(s - 0.4)) / 0.8
    const left = shore(s, -1),
      right = shore(s, 1)
    const rapid = riffleAt(s)
    for (let i = 0; i < w; i++) {
      const x = ((i + 0.5) * 96) / w - 48 - c,
        k = (j * w + i) * 4
      const shelf = 1 - smooth((x < 0 ? left : right) - Math.abs(x), 0, 5.6)
      const speed =
        (0.33 + 0.28 * rapid + 0.09 * shelf + 0.04 * Math.cos(s * 0.63 + x)) / Math.hypot(dx, 1)
      data[k] = byte(128 + 127 * (dx * speed + 0.044 * Math.sin(s * 0.91 + x * 0.53)))
      data[k + 1] = byte(128 - speed * 127)
      data[k + 3] = byte(255 * (0.57 * rapid + 0.41 * shelf))
    }
  }
  for (const { x, y: z, z: r } of rocks) {
    const R = Math.max(0.18, Math.min(2.6, r))
    for (
      let j = Math.max(0, Math.floor((32 - z - R * 2) * 4));
      j < Math.min(h, (32 - z + R * 5) * 4);
      j++
    )
      for (
        let i = Math.max(0, Math.floor(((x + 48 - 2 * R) * w) / 96));
        i < Math.min(w, ((x + 48 + 2 * R) * w) / 96);
        i++
      ) {
        const k = (j * w + i) * 4,
          t = ((j + 0.5) / 4 - 32 + z) / R,
          b = (((i + 0.5) * 96) / w - 48 - x) / R
        const ring = Math.exp(-(((Math.hypot(t, b) - 1) * 3) ** 2))
        const wake = smooth(t, 0, 0.8) * (1 - smooth(t, 1, 5)) * Math.exp(-b * b * 1.6)
        data[k] = byte(data[k] + 32 * (b * ring + Math.sin(t * 3) * wake))
        data[k + 1] = byte(data[k + 1] + 63 * wake)
        data[k + 2] = Math.max(data[k + 2], byte((ring * 0.85 + wake * 0.71) * 255))
      }
  }
  const map = new DataTexture(data, w, h)
  map.magFilter = map.minFilter = LinearFilter
  map.needsUpdate = true
  return map
}
