// Run from the project directory after restoring the source HDRIs.
// Average the radiance, never the encoded RGBE bytes.
import fs from 'node:fs'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { FloatType } from 'three'
const path = 'public/hdri/kloofendal_misty_morning_puresky_'
const loader = new HDRLoader().setDataType(FloatType)
const { data, width, height } = loader.parse(fs.readFileSync(path + '4k.hdr').buffer)
const w = width / 4,
  h = height / 4,
  buf = Buffer.alloc(w * h * 4)
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++) {
    let c = [0, 0, 0],
      i = (y * w + x) * 4
    for (let v = 0; v < 4; v++)
      for (let u = 0; u < 4; u++)
        for (let j = 0; j < 3; j++) c[j] += data[((y * 4 + v) * width + x * 4 + u) * 4 + j] / 16
    const e = Math.ceil(Math.log2(Math.max(...c)))
    for (let j = 0; j < 3; j++) buf[i + j] = Math.round((c[j] * 255) / 2 ** e)
    buf[i + 3] = 128 + e
  }
const hdr = Buffer.concat([
  Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ' + h + ' +X ' + w + '\n'),
  buf,
])
const result = loader.parse(hdr.buffer.slice(hdr.byteOffset, hdr.byteOffset + hdr.byteLength))
if (result.width !== w || result.height !== h) throw new Error('HDR round-trip failed')
if (fs.existsSync(path + '1k.hdr')) {
  if (!hdr.equals(fs.readFileSync(path + '1k.hdr')))
    throw new Error('Refusing to overwrite a different HDRI')
} else fs.writeFileSync(path + '1k.hdr', hdr, { flag: 'wx' })
