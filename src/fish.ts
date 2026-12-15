import fishFull from '../public/models/fish/river_barb.glb?url'
import fishSmall from '../public/models/fish/river_barb_mobile.glb?url'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { makeSchools, sampleFish, orientFish } from './school.ts'
import { swell, type RidePose } from './motion.ts'
import { toSun, type Quality } from './daylight.ts'

export async function fish(quality: Quality, world: T.Scene) {
  const cinema = quality === 'cinema',
    rich = cinema || quality === 'hero'
  const base = import.meta.env.BASE_URL
  const decoder = new DRACOLoader().setDecoderPath(base + 'draco/')
  const data = await new GLTFLoader()
    .setDRACOLoader(decoder)
    .loadAsync(rich ? fishFull : fishSmall)
    .finally(() => decoder.dispose())
  const original = data.scene.children[0] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  const schools = makeSchools()
  const scene = new T.Scene()
  const max = schools.reduce((n, s) => n + s.members.length, 0)
  const pulse = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4)
  original.geometry.setAttribute('pulse', pulse)
  // Render only into an isolated refraction buffer. A thin moving body
  // between depth-march samples would otherwise disappear or break apart.
  const deformation = `
      float u=clamp((position.x+.16)/.32,0.,1.);
      float phase=pulse.x-u*5.86;
      float force=.017+.012*pulse.y;
      float tail=force*u*u*sin(phase);
      float slope=force*(2.*u*sin(phase)-5.86*u*u*cos(phase))/.32;
      vec3 pos=position+vec3(-u*u*u*force*.19,0.,tail);
`
  const caustics = { value: null as T.Texture | null }
  const turn = new T.InstancedBufferAttribute(new Float32Array(max), 1)
  original.geometry.setAttribute('turn', turn)
  const material = new T.ShaderMaterial({
    uniforms: {
      caustics,
      albedo: { value: original.material.map },
      scales: { value: original.material.normalMap },
      waves: { value: swell },
      sun: { value: toSun },
      clock: { value: 0 },
    },
    vertexShader: `
    attribute float turn;
    attribute vec4 pulse;
    uniform float clock;
    uniform vec4 waves[3];
    varying vec2 tex;
    varying vec3 local, norm, point, eye;
    varying float large, pathLength, variation, bank;
    void main(){
      tex=uv; bank=turn; local=position; large=pulse.z; variation=pulse.w;
      ${deformation}
      norm=normalize(mat3(instanceMatrix)*vec3(normal.x-normal.z*slope,normal.y,normal.z));
      point=(instanceMatrix*vec4(pos,1.)).xyz;
      // Invert Snell at a horizontal interface for each vertex. Use the
      // short-wave normal of the actual river later, in the water pass.
      vec2 toward=cameraPosition.xz-point.xz;
      float range=length(toward);
      vec2 crossing=point.xz;
      float level=0.;
      for(int j=0;j<4;j++){
        level=0.;
        for(int i=0;i<3;i++)level+=waves[i].x*sin(dot(waves[i].yz,crossing)+waves[i].w*clock);
        float air=length(crossing-cameraPosition.xz);
        float sn=air/(1.333*length(vec2(air,cameraPosition.y-level)));
        pathLength=max(.001,level-point.y)/sqrt(1.-sn*sn);
        crossing=point.xz+toward*(pathLength*sn/max(.001,range));
      }
      vec3 hit=vec3(crossing.x,level,crossing.y);
      eye=normalize(hit-point);
      // Preserve the nearest skin when two refracted silhouettes overlap.
      gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+(hit-cameraPosition)*(1.+pathLength/length(hit-cameraPosition)),1.);
    }`,
    fragmentShader: `
    uniform sampler2D albedo,scales,caustics;
    uniform vec3 sun;
    uniform float clock;
    varying vec2 tex;
    varying vec3 local, norm, point, eye;
    varying float large, pathLength, variation, bank;
    void main(){
      vec3 al=texture2D(albedo,tex).rgb;
      vec3 micro=texture2D(scales,tex).rgb*2.-1.;
      vec3 n=normalize(norm);
      vec3 dx=dFdx(point),dy=dFdy(point);
      vec2 a=dFdx(tex),b=dFdy(tex);
      vec3 t=cross(dy,n)*a.x+cross(n,dx)*b.x;
      vec3 s=cross(dy,n)*a.y+cross(n,dx)*b.y;
      n=normalize(n+.64*(t*micro.x+s*micro.y)*inversesqrt(max(1.e-14,max(dot(t,t),dot(s,s)))));
      // Dark chromatophores cover the whole dorsal ridge, including
      // the narrow caudal peduncle. Silver scales sit low on the sides.
      vec3 v=normalize(eye);
      float grey=dot(al,vec3(.27,.61,.12));
      float flank=(1.-smoothstep(-.012,.036,local.y))*(1.-smoothstep(.31,.9,n.y));
      float fin=max(smoothstep(.094,.129,local.x),smoothstep(.029,.05,-local.y)*smoothstep(-.096,-.046,local.x));
      vec3 olive=vec3(.064,.077,.056)*(.53+min(1.54,grey*3.08));
      vec3 skin=mix(olive,grey*vec3(.43,.47,.45),flank);
      vec3 bronze=mix(al*vec3(.92,.87,.61),al*vec3(.54,.62,.34),1.-flank);
      bronze=mix(bronze,grey*vec3(1.35,.208,.063),fin*.87);
      vec3 base=mix(skin,bronze,large)*variation;
      // Project the same moving caustic field as the riverbed. Defocus
      // with depth. Restrict the scale flash to a banking broadside.
      vec2 q=(point.xz-point.y*vec2(.28,.19))*.33;
      float blur=1.25+pathLength*1.65;
      float c1=textureLod(caustics,q+clock*vec2(.019,-.061),blur).r;
      float c2=textureLod(caustics,mat2(.64,.73,-.73,.64)*q+clock*vec2(.054,.021),blur).r;
      float flux=max(0.,min(c1,c2)*1.4+.68*max(c1,c2)-.34);
      float tilt=clamp(dot(n,v),0.,1.);
      vec3 iridescence=.5+.5*cos(vec3(.3,2.,4.5)+tilt*6.+local.x*24.);
      float sheen=pow(max(0.,dot(n,normalize(v+sun))),36.);
      float flash=smoothstep(.22,.83,abs(bank))*smoothstep(.08,.68,tilt)*flank;
      vec3 lit=base*(.45+max(0.,dot(n,sun))*(.68+1.75*flux)+.14*tilt);
      lit+=grey*(.52+.33*iridescence)*flash*(1.-.54*large)+sheen*(.019+.24*flash);
      // Premultiply contrast so both the outline and the pigment
      // disappear into the local water column as the fish dives.
      float contrast=exp(-1.07*pathLength)*mix(.98,.72,fin);
      vec3 transmitted=lit*exp(-vec3(2.12,.86,1.31)*pathLength);
      gl_FragColor=vec4(transmitted*contrast,contrast);
    }`,
  })
  const shoal = new T.InstancedMesh(original.geometry, material, max)
  shoal.frustumCulled = false
  scene.add(shoal)
  // The camera can only see the refracted fish. The Cinema sun can
  // also see the deformed school at its true depth, above the gravel.
  const caster = cinema ? new T.InstancedMesh(original.geometry, new T.MeshBasicMaterial(), max) : null
  if (caster) {
    caster.layers.set(6)
    caster.castShadow = true
    caster.frustumCulled = false
    caster.instanceMatrix = shoal.instanceMatrix
    const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
    depth.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'attribute vec4 pulse;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', deformation + 'vec3 transformed=pos;')
    }
    caster.customDepthMaterial = depth
    world.add(caster)
  }
  const obj = new T.Object3D(),
    v = new T.Vector3()
  const prev = new T.Vector3(),
    next = new T.Vector3(),
    scratch = new T.Vector3()
  function update(pose: RidePose) {
    let index = 0
    material.uniforms.clock.value = pose.time
    for (const school of schools) {
      if (pose.time < school.start || pose.time > school.end || Math.abs(-school.anchor.z - pose.s) > 34)
        continue
      for (const m of school.members) {
        const phase = sampleFish(school, pose.time, m, obj.position, v)
        const power = Math.min(1, v.length())
        sampleFish(school, pose.time - 0.085, m, scratch, prev)
        sampleFish(school, pose.time + 0.085, m, scratch, next)
        const bank = T.MathUtils.clamp(prev.normalize().cross(next.normalize()).y * 2.4, -1, 1)
        turn.setX(index, bank)
        orientFish(obj, v, phase)
        obj.rotateX(-bank * 0.39)
        const scale = m.length / 0.32
        obj.scale.set(scale, scale * (m.big ? 0.93 : 0.81), scale * 0.98)
        obj.updateMatrix()
        shoal.setMatrixAt(index, obj.matrix)
        pulse.setXYZW(index, phase, power, m.big ? 1 : 0, 0.79 + 0.24 * Math.cos(m.phase))
        index++
      }
    }
    if (caster) caster.count = index
    shoal.count = index
    shoal.instanceMatrix.needsUpdate = pulse.needsUpdate = turn.needsUpdate = true
  }
  return { scene, update, caustics, active: () => shoal.count > 0 }
}
export type Fish = Awaited<ReturnType<typeof fish>>
