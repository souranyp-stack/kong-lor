import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { center, smooth } from './route.ts'
import { seeded, shore, bedHeight } from './valley.ts'
import { surfaceY, type RidePose } from './motion.ts'
import type { Quality } from './daylight.ts'
import gravel from '../public/textures/ground/ganges_river_pebbles/ganges_river_pebbles_diff_4k.jpg?url'
import gravelN from '../public/textures/ground/ganges_river_pebbles/ganges_river_pebbles_nor_gl_4k.jpg?url'

const { sin, cos, abs } = Math
const V = T.Vector3
// A periodic photon density map. Refract a uniform grid of rays through
// the gradients of a short wave field, then splat onto the receiving plane.
function causticMap() {
  const size = 512,
    density = new Float32Array(size * size),
    rng = seeded(631)
  const waves = Array.from({ length: 14 }, () => {
    const x = Math.round(rng(-10, 10)),
      z = Math.round(rng(-10, 10))
    return { x, z, scale: 17 / Math.max(1, x * x + z * z), angle: rng(0, 6.28) }
  })
  for (let i = 0; i < size * 2; i++)
    for (let j = 0; j < size * 2; j++) {
      let u = i * 0.5,
        v = j * 0.5
      for (const w of waves) {
        const a = sin(((w.x * i + w.z * j) * Math.PI) / size + w.angle) * w.scale
        u += w.x * a
        v += w.z * a
      }
      const x = Math.floor(u),
        z = Math.floor(v)
      for (let a = 0; a < 2; a++)
        for (let b = 0; b < 2; b++)
          density[((z + b) & 511) * size + ((x + a) & 511)] +=
            (1 - abs(u - x - a)) * (1 - abs(v - z - b))
    }
  const t = new T.DataTexture(
    Uint8Array.from(density, (x) => Math.min(255, x * 11)),
    size,
    size,
    T.RedFormat,
  )
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = t.needsUpdate = true
  return t
}

export async function shallows(
  scene: T.Scene,
  quality: Quality,
  soil: T.MeshStandardMaterial,
  obstacles: T.Vector3[],
) {
  const rich = quality === 'cinema' || quality === 'hero'
  const rng = seeded(410)
  const loader = new T.TextureLoader()
  const [base, normal] = rich
    ? await Promise.all([gravel, gravelN].map((path) => loader.loadAsync(path)))
    : [soil.map!, soil.normalMap!]
  base.colorSpace = T.SRGBColorSpace
  for (const t of [base, normal]) {
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = 4
  }
  const material = new T.MeshStandardMaterial({
    map: base,
    normalMap: normal,
    roughness: 0.83,
    vertexColors: true,
    side: T.DoubleSide,
  })
  const wetBark = new T.MeshStandardMaterial({ color: 0x634529, roughness: 0.56 })
  const sticks: T.BufferGeometry[] = []
  const pebbleMaterial = new T.MeshStandardMaterial({
    roughness: 0.74,
    normalMap: normal,
    normalScale: new T.Vector2(0.33, 0.33),
  })
  const samples: T.Matrix4[] = [],
    colors: T.Color[] = []
  const dummy = new T.Object3D()
  for (const [lo, hi] of [
    [-18, 88],
    [310, 445],
  ]) {
    const pos: number[] = [],
      uv: number[] = [],
      tint: number[] = [],
      index: number[] = []
    const cols = rich ? 180 : 72,
      rows = (hi - lo) * (rich ? 3 : 1)
    for (let i = 0; i <= rows; i++) {
      const s = lo + ((hi - lo) * i) / rows,
        c = center(s)
      for (let j = 0; j <= cols; j++) {
        const l = (j / cols - 0.5) * 46,
          y = bedHeight(s, l)
        pos.push(c + l, y, -s)
        uv.push(
          (c + l + 0.18 * sin(s * 1.2 + l * 0.4)) / 3.6,
          (s + 0.24 * cos(l * 0.87 + s * 0.56)) / 3.6,
        )
        const a =
          (rich ? 0.61 : 1.45) *
          (0.84 + 0.19 * sin(s + l * 1.6) + 0.16 * cos(s * 1.44 - l * 0.73)) *
          rng(0.81, 1.13)
        tint.push(a, a * 0.91, a * 0.68)
        const k = i * (cols + 1) + j
        if (i && j) index.push(k - cols - 2, k - cols - 1, k, k - cols - 2, k, k - 1)
      }
    }
    const geo = new T.BufferGeometry()
    for (const [key, values, size] of [
      ['position', pos, 3],
      ['uv', uv, 2],
      ['color', tint, 3],
    ] as const)
      geo.setAttribute(key, new T.Float32BufferAttribute(values, size))
    geo.setIndex(index)
    geo.computeVertexNormals()
    const shelf = new T.Mesh(geo, material)
    shelf.receiveShadow = true
    shelf.layers.set(1)
    shelf.layers.enable(4)
    scene.add(shelf)
    for (const side of [-1, 1])
      for (let s = lo; s < hi; s += rng(0.35, 1.44)) {
        const d = rng(0.8, 6.9)
        for (let j = 0; j < (rich ? 30 : 8); j++) {
          const z = s + rng(-0.81, 0.81),
            l = side * (shore(z, side) - d + rng(-0.76, 0.76))
          const h = bedHeight(z, l)
          if (h < -1.3 || h > -0.045) continue
          const r = 0.018 + 0.113 * rng() ** 3
          dummy.position.set(center(z) + l, h + 0.004, -z)
          dummy.scale.set(r, r * rng(0.3, 0.8), r * rng(0.48, 1.35))
          dummy.rotation.set(rng(-0.4, 0.4), rng(0, 6.28), rng(-0.42, 0.42))
          dummy.updateMatrix()
          samples.push(dummy.matrix.clone())
          colors.push(new T.Color(rng() < 0.17 ? 0x615846 : 0xa99679).multiplyScalar(rng(0.4, 1.38)))
          if (h + r * 0.7 > -0.045) obstacles.push(new V(dummy.position.x, -z, r))
        }
      }
  }
  for (const [s, side] of [
    [6, 1],
    [18, -1],
    [27, -1],
    [39, 1],
    [62, -1],
    [331, -1],
    [345, 1],
    [370, -1],
  ]) {
    const nodes = Array.from({ length: 8 }, (_, i) => {
      const z = s + i * 0.33 + 0.18 * sin(i * 1.94 + s),
        l = side * (shore(s, side) - 1.1 - i * 0.47 + 0.18 * sin(0.74 * i + s))
      return new V(center(z) + l, Math.min(-0.065, bedHeight(z, l) + 0.054), -z)
    })
    sticks.push(new T.TubeGeometry(new T.CatmullRomCurve3(nodes), 26, 0.036, 9))
    for (let i = 1; i <= 6; i += 2) {
      const a = nodes[i]
      sticks.push(
        new T.TubeGeometry(
          new T.CatmullRomCurve3([
            a,
            a.clone().add(new V(0.11, -0.008, -0.34)),
            a.clone().add(new V(side * 0.63, 0.119, -0.75)),
          ]),
          10,
          0.016,
          6,
        ),
      )
    }
  }
  const stones = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, rich ? 2 : 1),
    pebbleMaterial,
    samples.length,
  )
  samples.forEach((m, i) => {
    stones.setMatrixAt(i, m)
    stones.setColorAt(i, colors[i])
  })
  const branches = new T.Mesh(mergeGeometries(sticks), wetBark)
  for (const o of [stones, branches]) {
    o.layers.set(1)
    o.layers.enable(4)
    o.receiveShadow = true
    scene.add(o)
  }
  for (const g of sticks) g.dispose()
  const rays = { value: causticMap() },
    clock = { value: 0 },
    strength = { value: 1 }
  // Apply projected light to the solid surfaces, including the bottom of
  // the moving hull. World coordinates keep the pattern continuous.
  const seen = new Set<T.Material>()
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const m = o.material as T.MeshStandardMaterial
    if (!m.isMeshStandardMaterial || seen.has(m) || m.alphaTest > 0) return
    if (
      o instanceof T.InstancedMesh &&
      !m.name.includes('rock') &&
      !m.name.startsWith('tripo') &&
      o !== stones
    )
      return
    seen.add(m)
    const prior = m.onBeforeCompile,
      key = m.customProgramCacheKey(),
      sand = m === soil
    m.customProgramCacheKey = () => key + '|lightPool' + sand
    m.onBeforeCompile = function (shader, renderer) {
      prior.call(this, shader, renderer)
      Object.assign(shader.uniforms, { rays, clock, strength })
      shader.vertexShader =
        'varying vec3 receiver;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
        vec4 solid=vec4(transformed,1.);
        #ifdef USE_INSTANCING
         solid=instanceMatrix*solid;
        #endif
        receiver=(modelMatrix*solid).xyz;
        #include <project_vertex>`,
        )
      shader.fragmentShader =
        'varying vec3 receiver;uniform sampler2D rays;uniform float clock,strength;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        if(strength>0. && receiver.y<.91 && receiver.y> -2.4){
          vec2 q=(receiver.xz-receiver.y*vec2(.28,.19))*.33;
          float r1=texture2D(rays,q+clock*vec2(.019,-.061)).r;
          float r2=texture2D(rays,mat2(.64,.73,-.73,.64)*q+clock*vec2(.054,.021)).r;
          float flux=max(0.,min(r1,r2)*1.4+.68*max(r1,r2)-.34);
          float above=smoothstep(-.08,.09,receiver.y);
          float under=1.-smoothstep(-.8,.24,transformDirectionByInverseViewMatrix(normal,viewMatrix).y);
          float band=mix(exp(min(0.,receiver.y)*1.42),under*(1.-smoothstep(0.,.91,receiver.y))*.68,above);
          outgoingLight+=(.056+outgoingLight)*vec3(.63,1.,.85)*flux*band*strength*2.45;
        }
        #include <opaque_fragment>`,
        )
      if (sand)
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        float tidal=1.-smoothstep(.014,.32,receiver.y-.17*diffuseColor.g);
        diffuseColor.rgb*=1.-.52*tidal;
        roughnessFactor=mix(roughnessFactor,.26,tidal);`,
        )
    }
  })
  // Curved, tapered drift leaves. A flat diamond flashed like a hard
  // rectangular tile beside the opening school at grazing incidence.
  const blade = new T.PlaneGeometry(2, 2, 14, 4)
  const vertices = blade.getAttribute('position')
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i),
      z = vertices.getY(i)
    const w = Math.pow(Math.max(0, 1 - x * x), 0.84) * (1 - 0.27 * x)
    vertices.setXYZ(i, x, 0.77 * x * x + w * Math.abs(z) * 0.54, w * z + 0.19 * x * x)
  }
  blade.computeVertexNormals()
  const leaves = new T.InstancedMesh(
    blade,
    new T.MeshStandardMaterial({ roughness: 0.63, side: T.DoubleSide }),
    144,
  )
  leaves.frustumCulled = false
  const drift = Array.from({ length: leaves.count }, (_, i) => {
    leaves.setColorAt(i, new T.Color([0x89732c, 0x5b5b18, 0x944515, 0x5e7229][i % 4]))
    return {
      origin: rng(0, 137),
      side: rng() < 0.5 ? -1 : 1,
      d: rng(2.8, 7.2),
      size: rng(0.026, 0.083),
      spin: rng(0, 6.28),
    }
  })
  scene.add(leaves)
  const update = (pose: RidePose) => {
    strength.value = pose.daylight
    clock.value = pose.time
    leaves.visible = pose.daylight > 0.02
    if (!leaves.visible) return
    drift.forEach(({ origin, side, d, size, spin }, i) => {
      const t = pose.time
      const s = ((origin + t * 0.36) % 137) + (i < 72 ? -29 : 308)
      const x = center(s) + side * Math.max(2.7, shore(s, side) - d + 0.29 * sin(t * 0.28 + spin))
      dummy.position.set(x, surfaceY(x, -s, t) + 0.005, -s)
      const visibility = 1 - smooth(s, 72, 80) + smooth(s, 315, 326)
      dummy.scale.set(size, 0.004, size * (0.21 + 0.22 * sin(spin) ** 2)).multiplyScalar(visibility)
      dummy.rotation.set(
        0.08 * sin(t + spin),
        spin + 0.31 * sin(t * 0.55 + spin),
        0.07 * sin(0.86 * t + spin),
      )
      dummy.updateMatrix()
      leaves.setMatrixAt(i, dummy.matrix)
    })
    leaves.instanceMatrix.needsUpdate = true
  }
  return { update, base, normal, caustics: rays.value }
}
