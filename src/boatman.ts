import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { type RidePose } from './motion.ts'

type P = [number, number, number]
const { sin, cos, PI } = Math,
  V = T.Vector3
// Hull coordinates. The aft thwart is 45 cm above the keel, the tiller
// swings down the port side. Keep hands on the grip and forward knee.
export function boatman(boat: T.Group) {
  const driver = new T.Group(),
    head = new T.Group()
  boat.add(driver)
  driver.position.set(-3.123, 0.45, 0.013)
  driver.add(head)
  head.position.set(0.176, 0.739, -0.032)
  const batches = new Map<T.Group, Map<T.Material, T.BufferGeometry[]>>()
  function fabric(color: number, roughness = 0.83, check = false) {
    const m = new T.MeshStandardMaterial({ color, roughness, side: T.DoubleSide })
    m.customProgramCacheKey = () => (check ? 'scarf' : 'twill')
    m.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 weave;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nweave=position;',
        )
      shader.fragmentShader =
        'varying vec3 weave;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec2 warp=vec2(weave.z+.64*weave.x,weave.y+.18*weave.x);
      float dust=sin(dot(weave,vec3(98.,117.,103.)))*sin(dot(weave,vec3(-185.,17.,77.)));
      float slub=fract(sin(dot(floor(weave*524.),vec3(12.31,7.38,21.775)))*9234.);
      diffuseColor.rgb*=.91+.17*slub+.085*dust+.068*sin(198.*warp.x+116.*warp.y);
      ${
        check
          ? `
      vec2 thread=abs(fract(warp*29.)-.5);
      vec2 stripe=smoothstep(.24,.3,thread);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.214,.143),.46*(stripe.x+stripe.y));
      diffuseColor.rgb*=.64+.36*step(.042,min(thread.x,thread.y));
      `
          : ''
      }`,
        )
    }
    return m
  }
  const shirt = fabric(0x334859),
    pants = fabric(0x282826),
    seam = fabric(0x19212a),
    vest = fabric(0xb44b1e),
    trim = fabric(0x542712)
  const belt = fabric(0x212225),
    tape = fabric(0xada798),
    skin = fabric(0x975539, 0.64),
    hair = fabric(0x191515)
  const canvas = fabric(0x867755),
    edging = fabric(0x514834),
    scarf = fabric(0x303b4a, 0.83, true)
  const metal = fabric(0x555049, 0.4)
  function add(g: T.BufferGeometry, m: T.Material, group = driver) {
    if (!batches.has(group)) batches.set(group, new Map())
    const list = batches.get(group)!
    if (!list.has(m)) list.set(m, [])
    list.get(m)!.push(g.index ? g.toNonIndexed() : g)
  }
  function oval(center: P, scale: P, m: T.Material, group = driver, tilt = 0) {
    add(
      new T.SphereGeometry(1, 28, 18)
        .scale(...scale)
        .rotateZ(tilt)
        .translate(...center),
      m,
      group,
    )
  }
  function cord(path: P[], r: number, m: T.Material, group = driver) {
    const curve = new T.CatmullRomCurve3(path.map((p) => new V(...p)))
    add(new T.TubeGeometry(curve, Math.max(12, path.length * 2), r, 8), m, group)
  }
  // Tailored cross-sections. Each station is a centre and two radii.
  type Ring = [number, number, number, number, number]
  function loft(rows: Ring[], material: T.Material, fold = 0, group = driver, limb = false) {
    const path = new T.CatmullRomCurve3(rows.map(([x, y, z]) => new V(x, y, z)))
    const size = new T.CatmullRomCurve3(
      rows.map((r) => new V(r[3], r[4], 0)),
      false,
      'catmullrom',
    )
    const segments = rows.length * 6,
      g = new T.PlaneGeometry(1, 1, 48, segments)
    const p = g.attributes.position
    function surface(u: number, a: number, lift = 0) {
      const c = path.getPoint(u),
        w = size.getPoint(u)
      const across = limb ? new V(0, 0, 1).cross(path.getTangent(u)).normalize() : new V(1, 0, 0)
      const side = limb ? path.getTangent(u).cross(across).normalize() : new V(0, 0, 1)
      const wrinkle =
        sin(41 * u + 3 * cos(a * 2 + u * 3) + 1.8 * sin(a + u * 17)) +
        0.43 * sin(89 * u + 3 * sin(a * 3 + u * 7))
      const f = lift + fold * (wrinkle + 0.68 * sin(9 * a + 6 * u)) * sin(u * PI) ** 0.42
      return c.addScaledVector(across, (w.x + f) * cos(a)).addScaledVector(side, (w.y + f) * sin(a))
    }
    for (let k = 0; k <= segments; k++)
      for (let j = 0; j <= 48; j++) {
        p.setXYZ(k * 49 + j, ...surface(k / segments, (j * 2 * PI) / 48).toArray())
      }
    g.computeVertexNormals()
    add(g, material, group)
    // Cut trim on the same warped pattern as the cloth underneath.
    return function panel(
      u0: number,
      u1: number,
      a0: number,
      a1: number,
      lift: number,
      mat: T.Material,
    ) {
      const nx = Math.ceil((a1 - a0) * 9),
        ny = Math.ceil((u1 - u0) * segments * 1.5)
      const strip = new T.PlaneGeometry(1, 1, nx, ny)
      for (let y = 0; y <= ny; y++)
        for (let x = 0; x <= nx; x++) {
          const h = lift + 0.00072 * sin((PI * y) / ny)
          const pt = surface(u0 + ((u1 - u0) * y) / ny, a0 + ((a1 - a0) * x) / nx, h)
          strip.attributes.position.setXYZ(y * (nx + 1) + x, ...pt.toArray())
        }
      strip.computeVertexNormals()
      add(strip, mat, group)
    }
  }
  // Relaxed low squat, with feet planted in the well between benches.
  for (const d of [-1, 1]) {
    const z = d * 0.124
    loft(
      [
        [-0.116, 0.087, z * 0.58, 0.042, 0.041],
        [-0.038, 0.084, z * 0.7, 0.094, 0.092],
        [0.12, 0.113, z, 0.089, 0.083],
        [0.32, 0.174, z * 1.4, 0.066, 0.069],
        [0.395, 0.178, z * 1.43, 0.072, 0.064],
        [0.432, 0.091, z * 1.39, 0.065, 0.06],
        [0.459, -0.051, z * 1.32, 0.063, 0.055],
        [0.486, -0.199, z * 1.3, 0.045, 0.049],
        [0.493, -0.236, z * 1.3, 0.048, 0.05],
      ],
      pants,
      0.006,
      driver,
      true,
    )
    oval([0.508, -0.265, z * 1.3], [0.072, 0.071, 0.045], skin)
    oval([0.55, -0.296, z * 1.3], [0.132, 0.038, 0.054], belt)
    oval([0.548, -0.323, z * 1.3], [0.136, 0.016, 0.056], seam)
  }
  oval([0, 0.079, 0], [0.142, 0.094, 0.162], pants)
  const coat: Ring[] = [
    [0, 0.078, 0, 0.078, 0.123],
    [0.002, 0.113, 0, 0.137, 0.167],
    [0.021, 0.205, 0, 0.116, 0.151],
    [0.04, 0.32, 0, 0.123, 0.172],
    [0.057, 0.468, 0, 0.132, 0.197],
    [0.078, 0.557, 0, 0.117, 0.206],
    [0.101, 0.597, 0, 0.09, 0.158],
    [0.113, 0.616, 0, 0.06, 0.077],
  ]
  loft(coat, shirt, 0.0057)
  const jacket: Ring[] = [
    [0.015, 0.168, 0, 0.116, 0.14],
    [0.018, 0.181, 0, 0.151, 0.18],
    [0.022, 0.237, 0, 0.145, 0.181],
    [0.037, 0.294, 0, 0.144, 0.178],
    [0.04, 0.37, 0, 0.152, 0.181],
    [0.058, 0.487, 0, 0.159, 0.199],
    [0.076, 0.567, 0, 0.143, 0.185],
    [0.09, 0.593, 0, 0.119, 0.156],
    [0.113, 0.613, 0, 0.071, 0.079],
  ]
  const bind = loft(jacket, vest, 0.0028)
  for (const a of [PI - 0.48, PI + 0.48]) {
    bind(0.115, 0.842, a - 0.019, a + 0.019, 0.0036, trim)
    bind(0.648, 0.797, a - 0.16, a + 0.16, 0.005, tape)
    for (const v of [0.657, 0.782]) bind(v, v + 0.003, a - 0.148, a + 0.148, 0.0068, edging)
  }
  for (const [u, h] of [
    [0.159, 0.071],
    [0.409, 0.059],
    [0.571, 0.013],
  ]) {
    bind(u, u + h, 0, 2 * PI, 0.0064, belt)
    if (h > 0.02)
      for (const v of [u + 0.006, u + h - 0.009]) bind(v, v + 0.003, 0, 2 * PI, 0.0085, edging)
  }
  // The left elbow projects aft to operate a tiller extension.
  loft(
    [
      [0.075, 0.559, -0.137, 0.056, 0.06],
      [0.043, 0.529, -0.202, 0.086, 0.079],
      [-0.048, 0.401, -0.256, 0.073, 0.067],
      [-0.126, 0.289, -0.318, 0.056, 0.054],
      [-0.109, 0.242, -0.334, 0.061, 0.055],
      [0.018, 0.206, -0.352, 0.057, 0.05],
      [0.139, 0.213, -0.363, 0.041, 0.039],
      [0.171, 0.216, -0.363, 0.038, 0.04],
    ],
    shirt,
    0.004,
    driver,
    true,
  )
  loft(
    [
      [0.084, 0.562, 0.125, 0.052, 0.054],
      [0.082, 0.528, 0.198, 0.077, 0.079],
      [0.091, 0.354, 0.237, 0.062, 0.068],
      [0.118, 0.262, 0.243, 0.058, 0.059],
      [0.171, 0.212, 0.219, 0.055, 0.054],
      [0.307, 0.232, 0.174, 0.04, 0.045],
      [0.345, 0.234, 0.163, 0.037, 0.043],
    ],
    shirt,
    0.005,
    driver,
    true,
  )
  cord(
    [
      [-0.72, 0.253, -0.224],
      [-0.516, 0.236, -0.314],
      [-0.22, 0.221, -0.355],
      [0.084, 0.2, -0.361],
    ],
    0.014,
    metal,
  )
  cord(
    [
      [0.08, 0.2, -0.361],
      [0.18, 0.196, -0.361],
      [0.28, 0.192, -0.361],
    ],
    0.019,
    belt,
  )
  oval([0.211, 0.218, -0.361], [0.054, 0.028, 0.041], skin)
  oval([0.371, 0.232, 0.158], [0.062, 0.032, 0.046], skin)
  for (let i = 0; i < 4; i++) {
    const x = 0.201 + 0.016 * i
    cord(
      [
        [x, 0.229, -0.379],
        [x, 0.206, -0.387],
        [x, 0.18, -0.38],
        [x, 0.175, -0.367],
      ],
      0.009,
      skin,
    )
    cord(
      [
        [0.384, 0.239, 0.134 + i * 0.016],
        [0.432, 0.207, 0.138 + i * 0.016],
        [0.455, 0.164, 0.14 + i * 0.016],
      ],
      0.009,
      skin,
    )
  }
  oval([0.204, 0.205, -0.331], [0.029, 0.014, 0.012], skin)
  oval([0.388, 0.233, 0.112], [0.036, 0.016, 0.018], skin)
  // Neck gaiter, cropped hair, ears and a faded cotton field hat.
  oval([0.145, 0.645, -0.012], [0.067, 0.117, 0.066], skin)
  oval([0.012, 0.014, 0], [0.104, 0.128, 0.087], skin, head, -0.14)
  oval([-0.02, 0.046, 0], [0.097, 0.111, 0.091], hair, head)
  for (const d of [-1, 1]) {
    oval([-0.006, 0.005, d * 0.084], [0.018, 0.033, 0.011], skin, head)
    oval([-0.009, 0.004, d * 0.092], [0.009, 0.021, 0.003], trim, head)
  }
  loft(
    [
      [-0.06, -0.147, 0.019, 0.095, 0.087],
      [-0.058, -0.132, 0.013, 0.109, 0.101],
      [-0.044, -0.111, 0.012, 0.084, 0.081],
      [-0.032, -0.102, 0.012, 0.077, 0.075],
    ],
    scarf,
    0.0055,
    head,
  )
  const hat = loft(
    [
      [-0.01, 0.046, 0, 0.109, 0.099],
      [-0.016, 0.084, 0, 0.115, 0.102],
      [-0.016, 0.142, 0, 0.098, 0.091],
      [-0.014, 0.154, 0, 0.088, 0.081],
      [-0.013, 0.163, 0, 0.013, 0.009],
      [-0.013, 0.16, 0, 0, 0],
    ],
    canvas,
    0.0025,
    head,
  )
  hat(0.108, 0.247, 0, 2 * PI, 0.0037, edging)
  hat(0.574, 0.607, 0, 2 * PI, 0.003, edging)
  function brim(a: number, u: number): P {
    return [
      -0.011 + (0.11 + 0.116 * u) * cos(a),
      0.067 - 0.055 * u + 0.014 * u * sin(a * 3 + 0.5) + 0.013 * u * u * sin(2 * a + 1),
      (0.097 + 0.1 * u) * sin(a),
    ]
  }
  const g = new T.PlaneGeometry(1, 1, 88, 12)
  for (let i = 0; i < g.attributes.position.count; i++)
    g.attributes.position.setXYZ(i, ...brim(((i % 89) * PI) / 44, Math.floor(i / 89) / 12))
  g.computeVertexNormals()
  add(g, canvas, head)
  for (let i = 1; i <= 6; i++)
    cord(
      Array.from({ length: 57 }, (_, k) => brim((k * PI) / 28, i / 6)),
      i === 6 ? 0.003 : 0.00064,
      edging,
      head,
    )
  for (const [parent, group] of batches)
    for (const [mat, parts] of group) {
      const mesh = new T.Mesh(mergeGeometries(parts), mat)
      mesh.castShadow = mesh.receiveShadow = true
      parent.add(mesh)
    }
  return (pose: RidePose, coverage: boolean) => {
    driver.visible = coverage
    // Shift weight just above the bench while keeping the tiller grip planted.
    driver.rotation.x = 0.012 * sin(pose.time * 1.48) - 0.46 * pose.roll
    driver.rotation.z = -0.034 + 0.013 * cos(pose.time * 1.12) - 0.58 * pose.pitch
    head.rotation.set(
      0.038 * sin(pose.time * 1.8) - pose.roll,
      0.14 + 0.14 * sin(pose.time * 0.92),
      -0.084 + 0.021 * cos(pose.time * 2.13) - pose.pitch,
    )
  }
}
