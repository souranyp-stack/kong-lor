import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { output } from './motion.ts'
import type { Quality } from './daylight.ts'

// Both decoded LODs have a single combined hull/engine primitive. Keep
// the original transom shoe and rails below the neck of the pivot.
// Only the loaded primitive's draw indices change, never the source file.
export function stripStockMotor(g: T.BufferGeometry) {
  const p = g.getAttribute('position')
  const keep: number[] = []
  for (let i = 0; i < (g.index?.count ?? p.count); i += 3) {
    const a = g.index?.getX(i) ?? i,
      b = g.index?.getX(i + 1) ?? i + 1,
      c = g.index?.getX(i + 2) ?? i + 2
    if (
      Math.min(p.getX(a), p.getX(b), p.getX(c)) < -3.4 &&
      Math.max(p.getY(a), p.getY(b), p.getY(c)) > 0.574
    )
      continue
    keep.push(a, b, c)
  }
  g.setIndex(keep)
}

// Object-space corrosion shared by the castings and long drive tube.
// Filter fine pitting as the camera pulls away.
const weather = `
  varying vec3 part;
  float hashMetal(vec3 p){
    p=fract(p*vec3(.1031,.11369,.13787));
    p+=dot(p,p.yzx+19.19);
    return fract((p.x+p.y)*p.z);
  }
  float mottled(vec3 p){
    vec3 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    vec3 o=vec3(0.,1.,0.);
    return mix(mix(mix(hashMetal(i),hashMetal(i+o.yxx),f.x),
                   mix(hashMetal(i+o.xyx),hashMetal(i+o.yyx),f.x),f.y),
               mix(mix(hashMetal(i+o.xxy),hashMetal(i+o.yxy),f.x),
                   mix(hashMetal(i+o.xyy),hashMetal(i+1.),f.x),f.y),f.z);
  }
`
export function agedMetal(shaft = false) {
  const m = new T.MeshStandardMaterial({
    vertexColors: !shaft,
    color: shaft ? 0x665747 : 0xffffff,
    metalness: 0.5,
    roughness: 0.5,
  })
  m.customProgramCacheKey = () => (shaft ? 'rustedTube' : 'oiledCastings')
  m.onBeforeCompile = (shader) => {
    const attr = shaft ? '' : 'attribute vec3 finish; varying vec3 alloy;'
    shader.vertexShader =
      attr +
      'varying vec3 part;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n part=position;' + (shaft ? '' : ' alloy=finish;'),
      )
    shader.fragmentShader =
      weather +
      (shaft ? '' : 'varying vec3 alloy;') +
      '\n' +
      shader.fragmentShader
        .replace(
          '#include <metalnessmap_fragment>',
          `
        #include <metalnessmap_fragment>
        vec3 spec=${shaft ? 'vec3(.47,.56,.94)' : 'alloy'};
        float footprint=length(fwidth(part));
        float fine=mix(mottled(part*385.),.5,smoothstep(.002,.011,footprint));
        float fleck=mottled(part*95.);
        float scale=mottled(part*vec3(22.,13.,19.));
        float pits=.39*scale+.34*fleck+.27*fine;
        float rust=spec.z*smoothstep(.49,.68,pits);
        float oil=smoothstep(.44,.82,mottled(part*vec3(28.,5.,21.))+.22*(.5-fleck));
        float chips=spec.z*(1.-smoothstep(.28,.38,pits));
        diffuseColor.rgb*=.56+.86*fleck+.29*(fine-.5);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.28,.246,.18),chips*.79);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.159,.056,.019)*(.31+fleck),rust);
        diffuseColor.rgb*=1.-.59*oil;
        roughnessFactor=clamp(spec.x+.3*rust-.24*oil+.23*(fine-.5),.17,.97);
        metalnessFactor=clamp(spec.y+.34*chips-.32*rust,0.,.9);
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        #include <normal_fragment_maps>
        vec2 pock=vec2(dFdx(pits),dFdy(pits));
        normal=normalize(normal+vec3(pock,0.)*(.4+rust)*spec.z);
      `,
        )
  }
  return m
}
type P = [number, number, number]
type Surface = [number, number, number, number]
const iron: Surface = [0x58534b, 0.52, 0.54, 0.75],
  black: Surface = [0x24211e, 0.54, 0.35, 0.46],
  steel: Surface = [0xabaaa1, 0.34, 0.66, 0.42],
  paint: Surface = [0x415e58, 0.44, 0.31, 0.79],
  hot: Surface = [0x724534, 0.67, 0.43, 1],
  hose: Surface = [0x24241f, 0.71, 0.02, 0],
  brass: Surface = [0xc39254, 0.39, 0.6, 0.32],
  red: Surface = [0x973622, 0.56, 0.19, 0.28]
const { PI, sin, cos } = Math
const V = T.Vector3

// A compact four-cylinder conversion. +X runs forward from the universal
// joint. All dimensions are in metres, relative to the existing drive output.
export function fitEngine(boat: T.Group, quality: Quality) {
  const rich = quality === 'hero' || quality === 'cinema'
  const parts: T.BufferGeometry[] = []
  function place(source: T.BufferGeometry, [x, y, z]: P, [color, r, m, age]: Surface) {
    const g = source.index ? source.toNonIndexed() : source
    g.translate(x, y, z)
    const count = g.getAttribute('position').count
    const c = new T.Color(color)
    const rgb = new Float32Array(count * 3),
      finish = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      c.toArray(rgb, i * 3)
      finish.set([r, m, age], i * 3)
    }
    g.setAttribute('color', new T.BufferAttribute(rgb, 3))
    g.setAttribute('finish', new T.BufferAttribute(finish, 3))
    parts.push(g)
  }
  function box(p: P, size: P, mat: Surface, r = 0) {
    place(r ? new RoundedBoxGeometry(...size, rich ? 2 : 1, r) : new T.BoxGeometry(...size), p, mat)
  }
  function drum(
    p: P,
    r: number,
    h: number,
    mat: Surface,
    axis: 'x' | 'y' | 'z' = 'x',
    sides = rich ? 24 : 12,
    end = r,
  ) {
    const g = new T.CylinderGeometry(end, r, h, sides)
    if (axis === 'x') g.rotateZ(-PI / 2)
    if (axis === 'z') g.rotateX(PI / 2)
    place(g, p, mat)
  }
  function line(points: P[], r: number, mat: Surface) {
    const path = new T.CatmullRomCurve3(points.map((p) => new V(...p)))
    place(new T.TubeGeometry(path, (rich ? 5 : 2) * points.length, r, rich ? 9 : 6), [0, 0, 0], mat)
  }
  // Transom bearing, swivelling saddle, isolators and transverse trunnion.
  box([0.18, -0.138, 0.089], [0.38, 0.032, 0.42], iron, 0.01)
  for (const [y, r, h] of [
    [-0.109, 0.092, 0.045],
    [-0.079, 0.058, 0.061],
    [-0.054, 0.089, 0.018],
  ])
    drum([0.18, y, 0.085], r, h, iron, 'y')
  drum([0.18, -0.033, 0.075], 0.035, 0.47, hot, 'z')
  for (const z of [-0.145, 0.295]) {
    box([0.205, -0.025, z], [0.36, 0.043, 0.039], iron, 0.008)
    drum([0.18, -0.033, z], 0.045, 0.025, steel, 'z', 6)
    for (const x of [0.06, 0.34]) drum([x, -0.113, z * 0.83], 0.013, 0.02, steel, 'y', 6)
  }
  // Bell housing steps into the gearbox at the real coupling.
  drum([0.056, 0, 0], 0.079, 0.142, iron, 'x', 28, 0.149)
  for (const x of [0.014, 0.081, 0.124]) drum([x, 0, 0], 0.07 + x * 0.73, 0.014, steel)
  for (let i = 0; i < 10; i++)
    drum([0.112, 0.136 * sin((i * PI) / 5), 0.136 * cos((i * PI) / 5)], 0.011, 0.019, black, 'x', 6)
  box([0.32, 0.082, 0.018], [0.404, 0.246, 0.281], paint, 0.032)
  box([0.32, 0.186, 0.018], [0.446, 0.082, 0.3], iron, 0.017)
  box([0.32, 0.23, 0.018], [0.452, 0.016, 0.295], black, 0.005)
  box([0.32, 0.268, 0.018], [0.438, 0.08, 0.258], paint, 0.027)
  box([0.32, 0.31, 0.018], [0.413, 0.018, 0.245], steel, 0.007)
  box([0.32, 0.343, 0.024], [0.392, 0.065, 0.172], paint, 0.029)
  for (const z of [-0.035, -0.015, 0.005, 0.025, 0.045, 0.065])
    box([0.32, 0.375, z], [0.305, 0.007, 0.006], steel)
  for (const x of [0.16, 0.252, 0.344, 0.436, 0.5]) {
    for (const z of [-0.091, 0.13]) drum([x, 0.324, z], 0.009, 0.017, steel, 'y', 6)
    box([x, 0.095, -0.118], [0.017, 0.168, 0.019], iron, 0.005)
  }
  drum([0.194, 0.384, 0.025], 0.038, 0.022, black, 'y', 12)
  drum([0.194, 0.396, 0.025], 0.025, 0.004, brass, 'y')
  // Four heat-stained runners feed a common exhaust and turned-down outlet.
  for (let i = 0; i < 4; i++) {
    const x = 0.162 + i * 0.101
    drum([x, 0.209, -0.142], 0.033, 0.028, hot, 'z')
    line(
      [
        [x, 0.207, -0.149],
        [x, 0.205, -0.197],
        [x - 0.042, 0.146, -0.211],
        [x - 0.096, 0.137, -0.211],
      ],
      0.021,
      hot,
    )
    drum([x, 0.315, 0.113], 0.012, 0.048, brass, 'y', 6)
    line(
      [
        [x, 0.335, 0.113],
        [x, 0.357, 0.131],
        [x, 0.338, 0.17],
        [0.312 + i * 0.024, 0.16, 0.188],
      ],
      0.005,
      steel,
    )
  }
  drum([0.161, 0.137, -0.211], 0.034, 0.36, hot)
  line(
    [
      [0.004, 0.137, -0.211],
      [-0.061, 0.153, -0.211],
      [-0.116, 0.209, -0.224],
      [-0.157, 0.221, -0.224],
    ],
    0.027,
    hot,
  )
  drum([-0.166, 0.221, -0.224], 0.048, 0.119, iron)
  for (const x of [-0.228, -0.104]) drum([x, 0.221, -0.224], 0.05, 0.008, steel)
  drum([-0.259, 0.221, -0.224], 0.027, 0.062, hot)
  drum([-0.291, 0.221, -0.224], 0.023, 0.004, hose)
  // Line clamps, injector rail and a pressed identification plate.
  for (const x of [0.168, 0.266, 0.366, 0.461]) {
    drum([x, 0.249, -0.135], 0.012, 0.026, steel, 'z', 6)
    line(
      [
        [x, 0.25, -0.13],
        [x, 0.287, -0.174],
        [x + 0.017, 0.32, -0.127],
        [x + 0.026, 0.334, -0.044],
      ],
      0.003,
      brass,
    )
  }
  drum([0.323, 0.27, -0.157], 0.008, 0.37, iron)
  box([0.302, 0.347, -0.064], [0.117, 0.032, 0.004], black)
  for (const x of [0.25, 0.354]) drum([x, 0.347, -0.068], 0.003, 0.006, steel, 'z')
  for (const y of [0.34, 0.347, 0.354]) box([0.303, y, -0.067], [0.076, 0.002, 0.002], brass)
  // Bolted bracket supporting the lower radiator tank.
  line(
    [
      [0.034, -0.022, 0.427],
      [-0.014, -0.045, 0.326],
      [0.015, -0.079, 0.14],
      [0.088, -0.085, 0.092],
    ],
    0.013,
    iron,
  )
  // Exposed accessory belt on the port face. Two straight tangents
  // meet the circular tracks without crossing through either wheel.
  const wheels = [
    [0.176, 0.033, 0.077],
    [0.384, 0.068, 0.05],
  ]
  for (const [x, y, r] of wheels) {
    drum([x, y, -0.182], r * 0.87, 0.117, iron, 'z')
    drum([x, y, -0.244], r, 0.023, hose, 'z')
    drum([x, y, -0.257], r * 0.91, 0.009, steel, 'z')
    drum([x, y, -0.263], r * 0.74, 0.006, black, 'z')
    drum([x, y, -0.274], 0.018, 0.021, steel, 'z', 6)
    for (let j = 0; j < 6; j++)
      drum(
        [x + 0.53 * r * sin((j * PI) / 3), y + 0.53 * r * cos((j * PI) / 3), -0.268],
        0.006,
        0.007,
        iron,
        'z',
        6,
      )
  }
  const angle = Math.atan2(0.035, 0.208),
    tilt = Math.acos(0.027 / Math.hypot(0.035, 0.208))
  for (const theta of [angle + tilt, angle - tilt]) {
    const [a, b] = wheels.map(([x, y, r]) => new V(x + r * cos(theta), y + r * sin(theta), -0.244))
    const mid = a.clone().lerp(b, 0.5)
    place(
      new T.BoxGeometry(a.distanceTo(b), 0.009, 0.021).rotateZ(Math.atan2(b.y - a.y, b.x - a.x)),
      mid.toArray(),
      hose,
    )
  }
  // Offset radiator with a soldered header, vertical tubes and folded fins.
  for (const z of [0.138, 0.443]) {
    box([0.068, 0.148, z], [0.077, 0.407, 0.024], iron, 0.005)
    line(
      [
        [0.079, -0.046, z],
        [0.115, -0.063, z],
        [0.22, -0.045, 0.248],
      ],
      0.013,
      iron,
    )
    for (const y of [-0.012, 0.31]) drum([0.024, y, z], 0.011, 0.015, steel, 'x', 6)
  }
  box([0.073, 0.148, 0.29], [0.045, 0.33, 0.289], black)
  for (let i = 0; i <= (rich ? 54 : 24); i++) {
    const y = -0.011 + (i * 0.316) / (rich ? 54 : 24)
    box([0.049, y, 0.29], [0.012, 0.0025, 0.283], iron)
  }
  for (let i = 0; i <= 10; i++) box([0.043, 0.145, 0.152 + i * 0.0275], [0.008, 0.326, 0.003], iron)
  for (const y of [-0.026, 0.332]) box([0.069, y, 0.29], [0.091, 0.049, 0.312], paint, 0.012)
  drum([0.065, 0.359, 0.34], 0.022, 0.015, brass, 'y')
  drum([0.065, 0.371, 0.34], 0.028, 0.011, steel, 'y', 8)
  line(
    [
      [0.082, 0.338, 0.202],
      [0.021, 0.33, 0.183],
      [0.012, 0.297, 0.093],
      [0.125, 0.267, 0.081],
    ],
    0.022,
    hose,
  )
  line(
    [
      [0.101, -0.019, 0.387],
      [0.167, 0.008, 0.341],
      [0.248, 0.046, 0.242],
      [0.268, 0.084, 0.143],
    ],
    0.018,
    hose,
  )
  drum([0.028, 0.33, 0.183], 0.029, 0.023, steel)
  drum([0.094, 0.268, 0.083], 0.026, 0.017, steel)
  // Intake canister and ribbed elbow, bypass hose, clamps and fuel filter.
  drum([0.407, 0.269, 0.231], 0.066, 0.24, black)
  for (const x of [0.291, 0.343, 0.45, 0.523]) drum([x, 0.269, 0.231], 0.069, 0.01, steel)
  line(
    [
      [0.31, 0.27, 0.231],
      [0.27, 0.302, 0.234],
      [0.26, 0.351, 0.21],
      [0.301, 0.349, 0.098],
    ],
    0.034,
    hose,
  )
  for (let i = 0; i < 8; i++) drum([0.26, 0.352, 0.135 + i * 0.009], 0.037, 0.004, black, 'z')
  drum([0.485, 0.199, -0.171], 0.037, 0.126, red, 'y')
  drum([0.485, 0.263, -0.171], 0.041, 0.023, steel, 'y')
  line(
    [
      [0.485, 0.27, -0.171],
      [0.463, 0.33, -0.163],
      [0.23, 0.329, -0.139],
      [0.165, 0.273, -0.11],
    ],
    0.007,
    hose,
  )
  line(
    [
      [0.384, 0.085, -0.21],
      [0.452, 0.111, -0.19],
      [0.46, 0.295, -0.135],
      [0.495, 0.335, -0.095],
      [0.508, 0.31, 0.072],
      [0.461, 0.18, 0.17],
    ],
    0.006,
    red,
  )
  line(
    [
      [0.119, 0.026, -0.123],
      [0.08, 0.162, -0.152],
      [0.092, 0.268, -0.157],
      [0.212, 0.276, -0.109],
    ],
    0.013,
    hose,
  )
  for (const x of [0.15, 0.418]) drum([x, 0.328, -0.14], 0.01, 0.01, steel)
  const engine = new T.Mesh(mergeGeometries(parts), agedMetal())
  engine.position.copy(output)
  engine.name = 'Pivot mounted river diesel'
  boat.add(engine)
}
