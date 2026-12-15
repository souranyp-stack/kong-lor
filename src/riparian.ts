import * as T from 'three'
import { seeded, shore, ground } from './valley.ts'
import { center } from './route.ts'
import type { foliage, Part } from './bankMaterials.ts'

const V = T.Vector3
const { sin, cos, PI, pow } = Math

// Local space +X points across the bank toward the river. Use attached,
// tapered branches, with a parallel-transport frame through each bend.
class Surface {
  p: number[] = []
  colors: number[] = []
  uvs: number[] = []
  indices: number[] = []
  add(v: T.Vector3, c: T.Color, u: number, t: number) {
    this.p.push(...v)
    this.colors.push(...c)
    this.uvs.push(u, t)
  }
  patch(rows: number, cols: number, sample: (v: number, u: number) => void) {
    const start = this.p.length / 3
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= cols; j++) {
        sample(i / rows, j / cols)
        const k = start + i * (cols + 1) + j
        if (i && j) this.indices.push(k - cols - 2, k - cols - 1, k, k, k - 1, k - cols - 2)
      }
  }
  shoot(
    curve: T.Curve<T.Vector3>,
    r: number,
    tip: number,
    rows: number,
    sides: number,
    color: number,
    bamboo = false,
  ) {
    if (r > 0.09) {
      rows *= 2
      sides *= 2
    }
    const frame = curve.computeFrenetFrames(rows, false)
    const span = curve.getLength(),
      tone = new T.Color(color)
    this.patch(rows, sides, (v, u) => {
      const a = u * 2 * PI,
        i = Math.round(v * rows)
      const rib = bamboo
        ? 1
        : 0.94 + 0.092 * sin(5 * a + v * 3) + 0.065 * sin(9 * a - v * 6) + 0.08 * sin(a * 2 + v * 14)
      const joint = bamboo && i % 4 === 0
      const radius =
        T.MathUtils.lerp(r, tip, v) *
        rib *
        (r > 0.09 ? 1 + 0.037 * sin(a * 8 + v * 19) * cos(v * 38 + 2 * a) : 1) *
        (joint ? 1.108 : 1)
      const pt = curve
        .getPointAt(v)
        .addScaledVector(frame.normals[i], cos(a) * radius)
        .addScaledVector(frame.binormals[i], sin(a) * radius)
      this.add(
        pt,
        tone.clone().multiplyScalar((0.78 + 0.22 * v) * (joint ? 1.5 : 1)),
        u * 6.28 * r,
        bamboo ? v * rows * 0.25 : v * span * 1.14,
      )
    })
  }
  // Fold each blade along a raised midrib. A width profile and progressive
  // twist produce different silhouettes even within a single whorl.
  blade(
    base: T.Vector3,
    a: number,
    l: number,
    w: number,
    lift: number,
    drop: number,
    color: T.Color,
    rows: number,
    slender = false,
  ) {
    const d = new V(cos(a), 0, sin(a)),
      across = new V(-d.z, 0, d.x)
    this.patch(rows, slender ? 1 : 4, (v, u) => {
      const side = u * 2 - 1
      const bend = sin(PI * v)
      const width =
        w *
        (1 + 0.082 * sin(a * 8 + v * 19 + side * 3)) *
        (0.004 + pow(bend, slender ? 0.88 : 0.69)) *
        (1.17 - 0.4 * v)
      const pt = base
        .clone()
        .addScaledVector(d, l * v)
        .addScaledVector(across, width * side + 0.072 * l * bend * sin(a * 7))
      pt.y +=
        l * (lift * v - drop * v * v) +
        width * (0.29 * Math.abs(side) + 0.63 * side * sin(a * 4 + v * 3) + 0.13 * side * sin(18 * v + a))
      this.add(pt, color.clone().multiplyScalar((0.55 + 0.56 * v) * (1 + 0.14 * side)), u, v)
    })
  }
  part(m: T.Material): Part {
    const g = new T.BufferGeometry()
    for (const [name, values, count] of [
      ['position', this.p, 3],
      ['color', this.colors, 3],
      ['uv', this.uvs, 2],
    ] as const)
      g.setAttribute(name, new T.Float32BufferAttribute(values, count))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return new T.Mesh(g, m)
  }
}

type Place = (
  parts: Part[],
  p: T.Vector3,
  sx: number,
  sy: number,
  sz: number,
  c: T.Color,
  angle: number,
  tilt: number,
  roll: number,
) => void
export function riverPlants(
  put: Place,
  wind: ReturnType<typeof foliage>,
  grain: T.Texture,
  bark: T.Texture,
  hero: boolean,
  light: boolean,
) {
  const rng = seeded(1943)
  function specimen(kind: string, builder: (stalk: Surface, leaf: Surface) => void) {
    const stem = new Surface(),
      leaf = new Surface()
    builder(stem, leaf)
    const result: Part[] = []
    if (stem.p.length) {
      const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: T.DoubleSide })
      const fig = kind === 'fig'
      m.name = 'woody'
      m.onBeforeCompile = (shader) => {
        shader.uniforms.fibre = { value: fig ? bark : grain }
        shader.uniforms.crust = { value: grain }
        shader.fragmentShader =
          'uniform sampler2D fibre,crust;\n' +
          shader.fragmentShader.replace(
            '#include <map_fragment>',
            `
          vec3 fibreColor=texture2D(fibre,vUv).rgb;
          vec3 stain=texture2D(crust,vUv*vec2(3.8,.62)).rgb;
          ${
            fig
              ? `
          float value=dot(fibreColor,vec3(.27,.59,.14));
          diffuseColor.rgb*=vec3(.98,.93,.88)*(.53+1.76*value+stain.g*2.17);
          diffuseColor.rgb=mix(diffuseColor.rgb,stain*vec3(.48,.61,.33),smoothstep(.11,.28,stain.g));
          diffuseColor.rgb*=.46+2.94*texture2D(crust,vUv*vec2(15.,3.6)).r;
          diffuseColor.rgb*=.74+1.66*texture2D(crust,vUv*vec2(22.,14.1)).r;
          diffuseColor.rgb*=1.-.43*smoothstep(.69,.97,sin(vUv.x*72.+1.43*sin(vUv.y*4.3)+stain.g*3.));
          `
              : kind === 'bamboo'
                ? `
          float node=abs(fract(vUv.y+.5)-.5);
          diffuseColor.rgb*=.61+min(.48,stain.g*1.71);
          diffuseColor.rgb*=.75+.42*smoothstep(.0,.044,node);
          diffuseColor.rgb+=vec3(.128,.11,.038)*(1.-smoothstep(.006,.034,abs(node-.034)));
          `
                : 'diffuseColor.rgb*=.52+min(vec3(.6),fibreColor*2.);'
          }

          diffuseColor.rgb*=.94+.067*sin(vUv.x*297.+1.8*sin(vUv.y*1.03));
        `,
          )
      }
      m.defines = { USE_UV: '' }
      m.customProgramCacheKey = () => kind + 'stem'
      result.push(stem.part(m))
    }
    if (leaf.p.length) {
      const mat = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.51 })
      mat.name = kind
      mat.defines = { USE_UV: '' }
      const part = leaf.part(mat)
      wind(part, kind)
      result.push(part)
    }
    return result
  }
  const at = (s: number, d: number, u: number) =>
    new V(center(s) + d * (shore(s, d) + u), ground(s, u) - 0.08, -s)
  const place = (parts: Part[], s: number, d: number, u: number, size: number, angle = 0) =>
    put(
      parts,
      at(s, d, u),
      size * rng(0.88, 1.16),
      size,
      size * rng(0.81, 1.15),
      new T.Color(rng(0.76, 1.28), rng(0.83, 1.17), rng(0.74, 1.13)),
      (d > 0 ? PI : 0) + angle,
      0,
      0,
    )
  const green = () => new T.Color().setRGB(rng(0.058, 0.191), rng(0.159, 0.338), rng(0.016, 0.058))
  const bamboos = Array.from({ length: 3 }, () =>
    specimen('bamboo', (stem, leaf) => {
      for (let i = 0; i < (hero ? 15 : 9); i++) {
        const base = new V(rng(-0.67, 0.67), -0.39, rng(-1, 1)),
          h = rng(5.1, 11.5)
        const lean = rng(-2, 6.9),
          splay = rng(-4, 4)
        const curve = new T.QuadraticBezierCurve3(
          base,
          base.clone().add(new V(0.18 * lean, h * 0.84, 0.19 * splay)),
          base.clone().add(new V(lean, h - 0.072 * lean * lean, splay)),
        )
        stem.shoot(
          curve,
          rng(0.033, 0.066),
          0.009,
          hero ? 72 : 28,
          hero ? 9 : 5,
          i % 4 === 0 ? 0x9d8d51 : 0x617139,
          true,
        )
        for (let j = 0; j < (hero ? 17 : 10); j++) {
          const v = rng(0.26, 1),
            start = curve.getPoint(v),
            a = rng(-PI, PI),
            l = rng(0.41, 1.62)
          const tip = start.clone().add(new V(l * cos(a), rng(0.1, 1.19), l * sin(a)))
          const branch = new T.QuadraticBezierCurve3(
            start,
            start
              .clone()
              .lerp(tip, 0.5)
              .add(new V(0, 0.42, 0)),
            tip,
          )
          stem.shoot(branch, 0.013, 0.002, 4, 3, 0x737136)
          for (let k = 0; k < (hero ? 18 : 10); k++) {
            const t = rng(0.15, 1)
            leaf.blade(
              branch.getPoint(t),
              a + (k % 2 ? 1 : -1) * rng(0.16, 1.36),
              rng(0.22, 0.56),
              rng(0.021, 0.044),
              rng(0.02, 0.85),
              rng(0.55, 1.53),
              green(),
              hero ? 4 : 2,
              true,
            )
          }
        }
      }
    }),
  )
  for (const [s, d] of [
    [11, 1],
    [19, -1],
    [35, 1],
    [51, -1],
    [69, 1],
    [331, 1],
    [345, -1],
    [362, 1],
    [381, -1],
    [432, 1],
  ]) {
    for (let i = 0; i < (light ? 1 : 3); i++)
      place(bamboos[i], s + i * 1.94, d, 0.71 + i * 0.36, rng(0.76, 1.22), rng(-0.69, 0.69))
  }

  // Buttress roots diverge from the parent fig. Adventitious roots descend
  // from overhanging limbs in bundles, some reaching the damp gravel.
  const figs = Array.from({ length: 3 }, () =>
    specimen('fig', (stem, leaf) => {
      const trunk = new V(0, -0.58, 0),
        shoulder = new V(0.63, 4.46, 0.09)
      stem.shoot(
        new T.CatmullRomCurve3([trunk, new V(0.1, 1.9, 0.31), shoulder, new V(0.06, 7.4, -0.7)]),
        0.73,
        0.17,
        21,
        15,
        0x786b54,
      )
      for (let j = 0; j < 24; j++) {
        const a = rng(-3, 3),
          len = rng(1, 4.19)
        const point = new V(cos(a) * len, -0.85, sin(a) * len)
        const root = new T.CatmullRomCurve3([
          new V(0.39, rng(1.92, 4.71), 0.17),
          new V(0.13 + 0.55 * cos(a), 1.61, 0.24 + 0.53 * sin(a)),
          point.clone().multiplyScalar(0.53).setY(rng(0.21, 1.26)),
          point.clone().multiplyScalar(0.84).setY(rng(-0.16, 0.31)),
          point,
        ])
        stem.shoot(root, rng(0.081, 0.34), 0.032, hero ? 28 : 9, hero ? 13 : 5, 0x827255)
        if (hero)
          for (let b = 0; b < 3; b++) {
            const from = root.getPoint(0.26 + b * 0.116),
              to = root.getPoint(0.81 + b * 0.08)
            const around = from
              .clone()
              .lerp(to, 0.56)
              .add(new V(0.24 * cos(j + b), 0.3, 0.56 * sin(b + j * 3)))
            stem.shoot(new T.QuadraticBezierCurve3(from, around, to), 0.067, 0.019, 10, 6, 0x8d805d)
          }
      }
      for (let j = 0; j < 6; j++) {
        const a = j * 2.39,
          tip = new V(0.61 + cos(a) * 4.12, 5 + rng(-1, 2), sin(a) * 3.84)
        const arm = new T.CatmullRomCurve3([
          shoulder,
          new V(0.6 + cos(a) * 1.32, 5.2, sin(a)),
          tip
            .clone()
            .lerp(shoulder, 0.23)
            .setY(tip.y - 0.3),
          tip,
        ])
        stem.shoot(arm, 0.34, 0.058, 14, 9, 0x827058)
        for (let k = 0; k < (hero ? 14 : 6); k++) {
          const top = arm.getPoint(rng(0.14, 0.96)),
            tail = top.clone()
          const long = k % 7 === 0 && j % 2 === 0
          tail.x += rng(-0.28, 0.26) - (long ? rng(0.4, 1.64) : 0)
          tail.z += rng(-0.26, 0.34)
          const curl = rng(-0.28, 0.4)
          tail.y = long ? -0.82 : rng(0.21, top.y - 0.64)
          const strand = new T.CatmullRomCurve3([
            top,
            top
              .clone()
              .lerp(tail, 0.23)
              .add(new V(curl * 0.36, 0.08, -0.16)),
            top
              .clone()
              .lerp(tail, 0.62)
              .add(new V(-0.71 * curl, 0, 0.13)),
            tail,
          ])
          stem.shoot(strand, long ? 0.081 : 0.018, long ? 0.052 : 0.002, 18, hero ? 9 : 5, 0x655c48)
          if (long)
            for (let m = 0; m < 5; m++) {
              const points = Array.from({ length: 14 }, (_, index) => {
                const t = index / 13,
                  a = t * 7 + m * 2.39,
                  r = 0.052 + 0.149 * sin(t * PI) + 0.12 * t
                return strand.getPoint(t).add(new V(sin(a) * r, 0, cos(a) * r))
              })
              stem.shoot(new T.CatmullRomCurve3(points), rng(0.012, 0.05), 0.012, 21, 6, 0x746454)
            }
        }
        for (let t = 0; t < 16; t++) {
          const pos = arm.getPoint(rng(0.52, 1)),
            dir = rng(-3, 3)
          const end = pos.clone().add(new V(cos(dir) * 1.22, rng(0.27, 1.7), sin(dir) * 1.22))
          stem.shoot(new T.LineCurve3(pos, end), 0.032, 0.006, 2, 4, 0x514326)
          for (let i = 0; i < 16; i++)
            leaf.blade(
              pos.clone().lerp(end, rng(0.36, 1)),
              rng(-3, 3),
              rng(0.19, 0.43),
              0.097,
              0.41,
              rng(0.18, 0.95),
              green(),
              3,
              !hero,
            )
        }
      }
    }),
  )
  for (const [i, [s, d]] of [
    [7, -1],
    [25, -1],
    [42, 1],
    [56, -1],
    [332, -1],
    [339, 1],
    [353, -1],
    [367, 1],
  ].entries())
    place(figs[i % 3], s, d, 1.41, rng(0.82, 1.13), rng(-1.14, 1.14))

  const pandanus = specimen('pandanus', (stem, leaf) => {
    for (let j = 0; j < 3; j++) {
      const top = new V(rng(-0.54, 0.54), rng(0.75, 1.82), rng(-0.44, 0.44))
      for (let a = 0; a < 6; a++)
        stem.shoot(
          new T.LineCurve3(top, new V(0.6 * cos(a), -0.4, 0.6 * sin(a))),
          0.057,
          0.027,
          4,
          5,
          0x764f2a,
        )
      for (let k = 0; k < (light ? 22 : 47); k++) {
        const t = k / 47
        leaf.blade(
          top,
          k * 2.4,
          rng(0.67, 1.65),
          rng(0.048, 0.083),
          0.31 + t * 1.76 + 0.21 * sin(k * 7.58 + j),
          1.39 - t * 0.78 + 0.17 * cos(k * 5.69 + j),
          k < 5 ? new T.Color(0x8d7539) : green(),
          hero ? 18 : 5,
        )
      }
    }
  })
  for (const [a, b] of [
    [-3, 78],
    [321, 385],
  ])
    for (const side of [-1, 1])
      for (let s = a; s < b; s += rng(light ? 6 : 2.7, 9.1))
        place(pandanus, s, side, rng(0.16, 1.34), rng(0.37, 0.96), rng(0, 6))

  const rice = specimen('rice', (_, leaf) => {
    for (let i = 0; i < (hero ? 37 : 13); i++)
      leaf.blade(
        new V(rng(-0.25, 0.25), -0.19, rng(-0.25, 0.25)),
        i * 2.4,
        rng(0.21, 0.39),
        0.012,
        rng(3.1, 4.04),
        1.12,
        new T.Color(i % 4 === 0 ? 0xaaa544 : 0x7b981d),
        hero ? 3 : 2,
        true,
      )
  })
  const tobacco = specimen('tobacco', (stem, leaf) => {
    stem.shoot(new T.LineCurve3(new V(0, -0.29, 0), new V(0, 1.06, 0)), 0.021, 0.01, 3, 5, 0x90a037)
    for (let i = 0; i < 14; i++)
      leaf.blade(
        new V(0, i * 0.081, 0),
        2.39 * i,
        0.58 - i * 0.015 + 0.061 * sin(7 * i),
        0.129 + 0.026 * cos(8 * i),
        0.6 + i * 0.068 + rng(-0.32, 0.32),
        rng(0.77, 1.48),
        new T.Color(i < 3 ? 0x86743a : 0x517325),
        hero ? 8 : 3,
        !hero,
      )
  })
  // Broad banana crowns at the far field boundary.
  const bananas = Array.from({ length: 3 }, (_, variant) =>
    specimen('banana', (stem, leaf) => {
      const top = new V(0.23, 2.34, -0.26)
      const age = seeded(455 + variant * 823)
      const dry = variant === 0 ? 2 : variant === 1 ? 0 : 1
      stem.shoot(new T.LineCurve3(new V(0, -0.45, 0), top), 0.146, 0.087, 11, 11, 0x7d6935)
      // The lamina splits from the outside to the midrib along secondary
      // veins. Independent strips droop and twist at the torn ends.
      for (let i = 0; i < 13; i++) {
        const a = 2.4 * i + age(-0.44, 0.44),
          d = new V(cos(a), 0, sin(a)),
          across = new V(-sin(a), 0, cos(a))
        const base = top.clone().add(new V(cos(a) * 0.43, i * 0.066, sin(a) * 0.43))
        stem.shoot(new T.LineCurve3(top, base), 0.037, 0.019, 3, 6, 0x739133)
        const span = rng(1.28, 2.29),
          w = rng(0.26, 0.397),
          c = green()
        const rise = i * 0.152 + 0.1,
          curl = age(0.74, 1.52) + (i < dry ? 0.57 : 0)
        const spine = (v: number) =>
          base
            .clone()
            .addScaledVector(d, span * v)
            .addScaledVector(across, 0.13 * sin(v * PI + a))
            .setY(base.y + span * (rise * v - curl * v * v))
        stem.shoot(
          new T.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map(spine)),
          0.018,
          0.003,
          13,
          4,
          0x799439,
        )
        const tint = i < dry ? new T.Color(0x583724) : c.multiplyScalar(age(0.41, 0.79))
        const division = hero ? 19 : 10
        for (const side of [-1, 1]) {
          const cuts = Array.from(
            { length: division + 1 },
            (_, k) => (k + (k === 0 || k === division ? 0 : age(-0.38, 0.38))) / division,
          )
          for (let k = 0; k < division; k++) {
            const fray = age() < (i < dry ? 0.69 : 0.49 - 0.022 * i) ? age(0.08, 0.55) : 0.003
            const sag = age(-0.36, 0.19)
            leaf.patch(3, 4, (t, u) => {
              const f = side < 0 ? 1 - u : u
              const v = T.MathUtils.lerp(cuts[k], cuts[k + 1], t * (1 - fray * f * f))
              const width = w * pow(sin(PI * v), 0.37)
              const pt = spine(v)
                .addScaledVector(across, f * width * side)
                .addScaledVector(d, f * 0.126)
              pt.y += width * f * (0.32 + 0.29 * sin(6 * v + a) * side + f * (sag - 0.65))
              leaf.add(
                pt,
                tint.clone().multiplyScalar((0.72 + 0.24 * v + 0.046 * sin(k * 7.9)) * (1.06 - 0.26 * f)),
                0.5 + 0.5 * f * side,
                v,
              )
            })
          }
        }
      }
    }),
  )
  for (const d of [-1, 1])
    for (const s of [391, 415, 428]) {
      for (let k = 0; k < 4; k++)
        place(bananas[k % 3], s + rng(-1.8, 1.8), d, rng(6.95, 8.14), rng(0.71, 1.17), rng(-3, 3))
      for (let u = 0; u < 2; u++) place(pandanus, s + 1.34 * u, d, 0.61, rng(0.28, 0.62))
    }
  for (const d of [-1, 1])
    for (let row = 0; row < 4; row++) {
      const paddy = d < 0 === row < 2,
        gap = paddy ? 0.52 : 0.98
      for (let u = 2.28 + 6 * row; u < 6.89 + 6 * row; u += gap)
        for (let s = 389; s < 432; s += gap)
          if ((s + 0.18 * u) % 14 > 1.06)
            place(
              paddy ? rice : tobacco,
              s + rng(-0.12, 0.12),
              d,
              u + rng(-0.13, 0.13),
              rng(0.81, 1.27) * (paddy ? 1 : 0.91 + 0.19 * sin(2.12 * s + 0.86 * u)),
              rng(-3, 3),
            )
    }
}
