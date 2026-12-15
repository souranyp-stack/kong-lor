import { writeFileSync } from 'node:fs'
import { duration } from '../src/route.ts'
import { rate, rms } from './soundtrack.mjs'

// Each column is a full second of stereo samples. A shared vertical scale
// makes the handover between the outdoor and cave beds visible at a glance.
export function chart(dir, master, stems) {
  const lanes = [
    ['Master', master, '#e7debd'],
    ['Motor', stems.longtail_motor, '#e6a25d'],
    ['Hull lap', stems.hull_lap, '#baced4'],
    ['River', stems.river_jungle, '#7ec9b7'],
    ['Water wash', stems.wash, '#7ec9b7'],
    ['Valley birds', stems.valley_birds, '#bbce82'],
    ['Cave bed', stems.cave_interior, '#baa4db'],
    ['Drips', stems.drips, '#baa4db'],
    ['Passage echo', stems.passage, '#8eb1df'],
    ['Gallery echo', stems.gallery, '#8eb1df'],
  ]
  let svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1160" height="666" viewBox="0 0 1160 666" font-family="system-ui,sans-serif" font-size="14" fill="#e8eae6"><rect width="100%" height="100%" fill="#10201f"/>'
  const text = (x, y, label, extra = '') => {
    svg += '<text x="' + x + '" y="' + y + '" ' + extra + '>' + label + '</text>'
  }
  text(32, 42, 'KONG LOR   /   Sound along the river', 'font-size="23" font-weight="600"')
  text(
    32,
    69,
    'One second per bar. Each row spans −65 to −15 dBFS RMS. The individual layers precede the master gain.',
    'fill="#a8bdb7"',
  )
  for (let t = 0; t <= duration; t += 15) {
    const x = 180 + 5 * t
    text(x, 103, t + ' s', 'text-anchor="middle" fill="#a8bdb7"')
    svg += '<path d="M' + x + ' 116v510" stroke="#33433e"/>'
  }
  lanes.forEach(([name, a, color], i) => {
    const y = 158 + 52 * i
    text(32, y - 10, name)
    svg += '<path d="M180 ' + y + 'h900" stroke="#33433e"/>'
    let d = ''
    for (let t = 0; t < duration; t++) {
      const level = 20 * Math.log10(rms(a, t * rate * 2, (t + 1) * rate * 2))
      const h = Math.min(42, Math.max(0, (level + 65) * 0.84))
      if (h > 0) d += 'M' + (182.5 + t * 5) + ' ' + y + 'v-' + h.toFixed(1)
    }
    svg += '<path d="' + d + '" stroke="' + color + '" stroke-width="4.3"/>'
  })
  writeFileSync(dir + '/levels.svg', svg + '</svg>\n')
}
