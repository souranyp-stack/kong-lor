import { agedMetal } from './engine.ts'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bladeRadius, hub, output, type RidePose } from './motion.ts'

// Slim steel prop tube with a dark universal coupling, clamps and a bronze hub.
export function fitDrive(boat: T.Group, scene: T.Scene, debug: boolean) {
  const direction = hub.clone().sub(output)
  const span = direction.length()
  const axis = direction.normalize()
  const mount = new T.Group()
  mount.position.copy(output)
  mount.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis)
  boat.add(mount)
  const steel = agedMetal(true)
  const dark = new T.MeshStandardMaterial({ color: 0x403c32, roughness: 0.56, metalness: 0.29 })
  const bronze = new T.MeshStandardMaterial({ color: 0x997242, roughness: 0.42, metalness: 0.42 })
  const fittings = new Map<T.Material, T.BufferGeometry[]>()
  function tube(start: number, end: number, r: number, mat: T.Material, rTop = r) {
    const part = new T.CylinderGeometry(rTop, r, end - start, 20).translate(0, (end + start) / 2, 0)
    if (!fittings.has(mat)) fittings.set(mat, [])
    fittings.get(mat)!.push(part)
  }
  tube(0, 0.16, 0.078, steel, 0.061)
  tube(0.012, 0.03, 0.093, steel)
  tube(0.038, 0.053, 0.085, dark)
  tube(0.068, 0.086, 0.078, steel)
  tube(0.101, 0.117, 0.069, dark)
  tube(0.133, 0.147, 0.071, steel)
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    fittings
      .get(steel)!
      .push(
        new T.CylinderGeometry(0.008, 0.008, 0.018, 6).translate(
          0.081 * Math.sin(a),
          0.034,
          0.081 * Math.cos(a),
        ),
      )
  }
  tube(0.1, 0.32, 0.047, steel, 0.033)
  tube(0.31, span - 0.13, 0.029, steel, 0.022)
  tube(0.155, 0.21, 0.055, steel)
  for (const y of [0.32, 0.82, 2.06, span - 0.31]) tube(y, y + 0.045, 0.035, dark)
  tube(span - 0.23, span - 0.036, 0.041, dark, 0.027)
  tube(span - 0.07, span + 0.074, 0.032, bronze, 0.021)
  for (const y of [0.155, 0.32, 0.82, 2.06]) {
    tube(y - 0.009, y, 0.036, bronze)
    tube(y + 0.046, y + 0.053, 0.033, steel)
  }
  for (const [material, parts] of fittings) mount.add(new T.Mesh(mergeGeometries(parts), material))
  const rotor = new T.Group()
  rotor.position.y = span
  mount.add(rotor)
  const blade = new T.Shape()
  blade.moveTo(0.012, -0.013)
  blade.bezierCurveTo(0.05, -0.028, 0.115, -0.023, bladeRadius, 0.02)
  blade.bezierCurveTo(0.125, 0.077, 0.069, 0.059, 0.012, 0.013)
  blade.closePath()
  const profile = new T.ExtrudeGeometry(blade, { depth: 0.004, bevelEnabled: false, curveSegments: 8 })
  for (let i = 0; i < 3; i++) {
    const m = new T.Mesh(profile, bronze)
    m.rotation.set(Math.PI / 2 - 0.43, (i * 2 * Math.PI) / 3, 0, 'YXZ')
    rotor.add(m)
  }
  mount.traverse((o) => {
    o.castShadow = true
    o.receiveShadow = true
  })
  if (debug) return () => {}
  // Ballistic droplets use absolute phase, with no particle state to rewind.
  const count = 26300,
    positions = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const sizes = new T.BufferAttribute(new Float32Array(count), 1)
  const geometry = new T.BufferGeometry()
  const velocity = new T.BufferAttribute(new Float32Array(count * 3), 3)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('velocity', velocity)
  geometry.setAttribute('radius', sizes)
  const spray = new T.Points(
    geometry,
    new T.ShaderMaterial({
      uniforms: { resolution: { value: 1 }, light: { value: 1 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
   attribute float radius; attribute vec3 velocity;
   uniform float resolution;
   varying float opacity; varying vec2 tangent; varying float stretch;
   void main(){
    vec4 v=modelViewMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*v;
    vec3 speed=mat3(modelViewMatrix)*velocity;
    vec2 projected=speed.xy-v.xy*(speed.z/v.z);
    tangent=normalize(vec2(projected.x,-projected.y)+.0001);
    float scale=.5*resolution*projectionMatrix[1][1]/max(.01,-v.z);
    float diameter=max(1.3,scale*radius);
    float streak=min(3.9*diameter,length(projected)*scale*.0037);
    gl_PointSize=min(21.,diameter+streak);
    stretch=gl_PointSize/diameter;
    opacity=min(.76,radius*scale*.52)*mix(1.,.062,smoothstep(.008,.017,radius))/sqrt(stretch);
   }`,
      fragmentShader: `
   varying float opacity; varying vec2 tangent; varying float stretch;
   uniform float light;
   void main(){
     vec2 q=gl_PointCoord-.5;
     float r=length(vec2(dot(tangent,q),stretch*dot(vec2(tangent.y,-tangent.x),q)));
     gl_FragColor=vec4(vec3(.78,.94,.94)*light,opacity*(1.-smoothstep(.03,.46,r))*.81);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`,
    }),
  )
  spray.renderOrder = 4
  spray.frustumCulled = false
  scene.add(spray)
  const hash = (i: number) => {
    const f = Math.sin(17.1 * i + 1.87) * 9175.49
    return f - Math.floor(f)
  }
  return (pose: RidePose, height: number, coverage: number) => {
    const { entry, power, time, yaw, daylight, progress } = pose
    rotor.rotation.y = progress * 2 * Math.PI * 764
    spray.visible = power > 0.025
    spray.material.uniforms.resolution.value = height
    spray.material.uniforms.light.value = 0.001 + 1.69 * daylight
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    if (power < 0.03 || daylight === 0 || coverage === 0) {
      spray.visible = false
      return
    }
    for (let i = 0; i < count; i++) {
      // Cohorts of droplets share a launch pulse but separate in flight.
      // Measure speed relative to the translating shaft, with g in m/s².
      const u = hash(i + 12),
        mist = i % 4 === 0
      const period = (0.26 + 0.73 * u ** 1.37) * Math.sqrt(power)
      const t = (hash(i) + time / period) % 1
      const pulse =
        0.94 + 0.074 * Math.sin((time - t * period) * 27) + 0.046 * Math.sin((time - t * period) * 41)
      const flight = period * pulse,
        age = t * flight
      const speed = 1.7 + power * (2.37 + hash(i + 4) * 1.44)
      const x = -0.03 - hash(i + 7) * 0.41 - age * speed
      const z = (hash(i + 1) + hash(i + 3) - 1) * (0.16 + age * (1.58 - 0.64 * u)) + 0.115 * age
      positions.setXYZ(
        i,
        entry.x + c * x + s * z,
        entry.y + 4.905 * age * (flight - age) + 0.014,
        entry.z - s * x + c * z,
      )
      velocity.setXYZ(i, -c * speed + s * z, 4.905 * (flight - 2 * age), s * speed + c * z)
      sizes.setX(
        i,
        power * (mist ? 0.018 + 0.014 * hash(i + 6) : 0.0017 + hash(i + 5) ** 2 * 0.0053) * (1 - t ** 8),
      )
    }
    velocity.needsUpdate = sizes.needsUpdate = positions.needsUpdate = true
  }
}
