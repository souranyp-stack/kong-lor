import * as T from 'three'
import { CSM } from 'three/addons/csm/CSM.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import fullSky from '../public/hdri/kloofendal_misty_morning_puresky_4k.hdr?url'
import morning from '../public/hdri/kloofendal_misty_morning_puresky_1k.hdr?url'
import { seeded } from './valley.ts'

export type Quality = 'cinema' | 'hero' | 'balanced' | 'performance' | 'mobile'
export const toSun = new T.Vector3(0.38, 0.95, 0.28).normalize()

// The photograph supplies the irradiance and sky radiance. Layer billows
// above its mist, in world space, so the mirrored camera sees the same sky.
export async function skyDome(scene: T.Scene, renderer: T.WebGLRenderer, hero: boolean, cinema = false) {
  const loader = new HDRLoader()
  const light = loader.loadAsync(cinema ? fullSky : morning)
  const [ibl, sky] = await Promise.all([light, hero && !cinema ? loader.loadAsync(fullSky) : light])
  sky.mapping = T.EquirectangularReflectionMapping
  const pmrem = new T.PMREMGenerator(renderer)
  scene.environment = pmrem.fromEquirectangular(ibl).texture
  pmrem.dispose()
  if (ibl !== sky) ibl.dispose()
  const random = seeded(714)
  const noise = new T.DataTexture(
    Uint8Array.from({ length: 256 * 256 }, () => random(0, 256)),
    256,
    256,
    T.RedFormat,
  )
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.magFilter = T.LinearFilter
  noise.minFilter = T.LinearMipmapLinearFilter
  noise.generateMipmaps = noise.needsUpdate = true
  const level = { value: 1 }
  const dome = new T.Mesh(
    new T.SphereGeometry(1, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { sky: { value: sky }, noiseField: { value: noise }, level, sun: { value: toSun } },
      vertexShader: `varying vec3 ray;
 void main(){
  ray=position;
  vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
  gl_Position=clip.xyww;
 }`,
      fragmentShader: `
 varying vec3 ray;
 uniform sampler2D sky,noiseField;
 uniform vec3 sun;
 uniform float level;
 float cloud(vec2 p){
   float a=.52,s=0.;
   for(int i=0;i<7;i++){
     s+=a*texture2D(noiseField,p/256.).r;
     p=mat2(1.71,1.17,-1.17,1.71)*p+17.5;
     a*=.51;
   }
   return s;
 }
 void main(){
   vec3 d=normalize(ray);
   vec2 uv=vec2(atan(d.z,d.x)*.159155+.5,asin(d.y)*.31831+.5);
   vec3 mist=texture2D(sky,uv).rgb;
   vec2 p=d.xz*2.35/(max(d.y,0.)+.105)+vec2(15.,11.);
   float h=cloud(p);
   float shade=smoothstep(.39,.72,cloud(p+.23*sun.xz));
   float billow=smoothstep(.39,.668,h+.069*(cloud(p*3.48)-.48));
   vec3 clear=mix(vec3(.39,.68,1.06),vec3(.107,.294,.615),smoothstep(.04,.58,d.y));
   vec3 cloudLight=mix(vec3(3.72,3.33,2.79),vec3(.45,.564,.72),shade);
   vec3 air=mix(mist*1.39,mix(clear,cloudLight,billow)*pow(mist,vec3(1.24)),smoothstep(-.02,.23,d.y));
   air+=vec3(2.3,1.8,1.16)*pow(max(0.,dot(d,sun)),18.);
   gl_FragColor=vec4(mix(vec3(.003),air,level),1.);
 }`,
    }),
  )
  dome.frustumCulled = false
  dome.renderOrder = 2 // draw after opaque geometry for early depth rejection
  scene.add(dome)
  return level
}

export const splits = {
  cinema: [15, 46, 128],
  hero: [13, 39, 102],
  mobile: [31],
  performance: [40],
  balanced: [17, 56],
}
export function sunlight(scene: T.Scene, camera: T.PerspectiveCamera, quality: Quality) {
  const hero = quality === 'hero' || quality === 'cinema',
    mobile = quality === 'mobile'
  const ends = splits[quality]
  const far = ends[ends.length - 1]
  const csm = new CSM({
    parent: scene,
    camera,
    cascades: ends.length,
    maxFar: far,
    mode: 'custom',
    customSplitsCallback: (_, __, ___, splits) => splits.push(...ends.map((d) => d / far)),
    lightNear: 0.2,
    lightFar: 260,
    lightMargin: 112,
    lightDirection: toSun.clone().negate(),
    shadowMapSize: quality === 'cinema' ? 4096 : hero ? 2048 : mobile ? 768 : 1024,
    shadowBias: -0.000046,
  })
  csm.fade = true
  for (const [i, light] of csm.lights.entries()) {
    light.shadow.camera.layers.enable(quality === 'cinema' ? 1 : 2)
    if (quality === 'cinema') light.shadow.camera.layers.enable(6)
    light.color.set(0xffe3b9)
    light.shadow.normalBias = (mobile ? 0.045 : 0.009) * 2.55 ** i
    light.shadow.radius = hero ? 2.55 : 1.6
  }
  // CSM installs its own compile hook. Chain earlier material patches and
  // preserve their cache identities so wood, leaf and rock shaders stay distinct.
  // Keep a single shader variant across both thresholds. Dynamic
  // branches skip the chamber lights outside their finite influence,
  // avoiding material recompilation when a light enters the view.
  const localLights = T.ShaderChunk.lights_fragment_begin.replace(
    /#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_(POINT|SPOT)_LIGHTS;[\s\S]*?#pragma unroll_loop_end/g,
    (loop, kind) => {
      const [lo, hi] = kind === 'POINT' ? [91, 284] : [73, 322]
      return `if(cameraPosition.z < -${lo}. && cameraPosition.z > -${hi}.){\n${loop}\n}`
    },
  )
  // A narrow LED hotspot inside a broad spill. Fade the spill to zero
  // before the shadow frustum ends, even when it hits a wall head-on.
  const falloff = T.ShaderChunk.lights_pars_begin.replace(
    'return smoothstep( coneCosine, penumbraCosine, angleCosine );',
    `float r2=max(0.,(1.-angleCosine)/(1.-coneCosine));
    return ( .79*exp(-8.3*r2)+.21*exp(-3.64*r2) )*(1.-smoothstep(.53,1.,r2));`,
  )
  const seen = new Set<T.Material>()
  scene.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    for (const m of [obj.material].flat() as T.Material[]) {
      if (seen.has(m) || m instanceof T.ShaderMaterial || m instanceof T.MeshBasicMaterial) continue
      seen.add(m)
      const previous = m.onBeforeCompile,
        key = m.customProgramCacheKey()
      csm.setupMaterial(m)
      const shadows = m.onBeforeCompile
      m.customProgramCacheKey = () => key + '|csm' + ends.length
      m.onBeforeCompile = function (shader, renderer) {
        previous.call(this, shader, renderer)
        shadows.call(this, shader, renderer)
        shader.fragmentShader = shader.fragmentShader.replace('#include <lights_pars_begin>', falloff)
        if (!hero)
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <lights_fragment_begin>',
            localLights,
          )
      }
    }
  })
  let fov = 0,
    aspect = 0
  return (day: number) => {
    camera.updateMatrixWorld()
    if (camera.fov !== fov || camera.aspect !== aspect) {
      fov = camera.fov
      aspect = camera.aspect
      csm.updateFrustums()
    }
    csm.update()
    for (const light of csm.lights) {
      light.intensity = day * 4.65
      light.shadow.autoUpdate = day > 0
    }
    scene.environmentIntensity = 0.446 * day
  }
}
