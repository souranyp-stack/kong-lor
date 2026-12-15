import type { Fish } from './fish.ts'
import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { toSun, type Quality } from './daylight.ts'

// One opaque depth resolve. No normal prepass over the forest. HDR up to
// the final grade, where the display transform and sRGB transfer happen once.
export function film(
  renderer: T.WebGLRenderer,
  camera: T.PerspectiveCamera,
  quality: Quality,
  river: T.ShaderMaterial,
  lamps: T.SpotLight[],
  fixtures: T.PointLight[],
  shoals: Fish,
) {
  const cinema = quality === 'cinema',
    hero = quality === 'hero',
    effects = cinema || hero || quality === 'balanced'
  const hdr = renderer.extensions.has('EXT_color_buffer_float')
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType
  const target = new T.WebGLRenderTarget(1, 1, {
    type,
    depthTexture: new T.DepthTexture(1, 1),
    samples: hero ? Math.min(renderer.capabilities.maxSamples, 4) : 0,
  })
  const fishTarget = new T.WebGLRenderTarget(1, 1, { type })
  const oldColor = new T.Color()
  function submerged() {
    river.uniforms.hasFish.value = shoals.active()
    if (!shoals.active()) return
    renderer.getClearColor(oldColor)
    const alpha = renderer.getClearAlpha()
    renderer.setClearColor(0, 0)
    renderer.setRenderTarget(fishTarget)
    renderer.render(shoals.scene, camera)
    renderer.setClearColor(oldColor, alpha)
    river.uniforms.fishImage.value = fishTarget.texture
  }
  const ao = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, type })
  const bright = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, type })
  const flare = bright.clone()
  const uniforms = {
    source: { value: target.texture },
    depthImage: { value: target.depthTexture },
    shade: { value: ao.texture },
    highlights: { value: bright.texture },
    glow: { value: flare.texture },
    pixel: { value: new T.Vector2() },
    lens: { value: new T.Vector2() },
    planes: { value: new T.Vector2(camera.near, camera.far) },
    worldY: { value: new T.Vector4() },
    sunRay: { value: new T.Vector3() },
    day: { value: 1 },
    mistClock: { value: 0 },
    coneOrigin: { value: lamps.map(() => new T.Vector4()) },
    coneAxis: { value: lamps.map(() => new T.Vector4()) },
    lantern: { value: fixtures.map(() => new T.Vector4()) },
    opening: { value: 0 },
  }
  const quad = new FullScreenQuad()
  function pass(fragment: string, output = false) {
    return new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      depthTest: false,
      toneMapped: output,
      vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:
        `
   varying vec2 st;
   uniform sampler2D source,depthImage,shade,highlights,glow;
   uniform vec2 pixel,planes,lens;
   uniform float day,opening,mistClock;
   uniform vec4 coneOrigin[2],coneAxis[2],lantern[${fixtures.length}];
   uniform vec3 sunRay;uniform vec4 worldY;
   vec3 pointAt(vec2 uv){
     ivec2 coord=clamp(ivec2(floor(uv/pixel)),ivec2(0),textureSize(depthImage,0)-1);
     float z=texelFetch(depthImage,coord,0).r;
     float distanceZ=planes.x/(1.-z+z*planes.x/planes.y);
     vec2 ndc=(vec2(coord)+.5)*pixel*2.-1.;
     return vec3(ndc*lens,-1.)*distanceZ;
   }
   ` + fragment,
    })
  }
  const taps = cinema ? 32 : hero ? 16 : 6
  // Spiral SSAO with shorter one-sided depth derivatives at silhouettes.
  const occlusion = pass(`
 void main(){
   // A half-size fragment straddles four depth samples. Anchor every
   // derivative at one full-size texel centre, including at odd resolutions.
   vec2 origin=(floor(st/pixel+.125)+.5)*pixel;
   vec3 p=pointAt(origin);
   float depth=-p.z;
   if(depth>80.){gl_FragColor=vec4(1.);return;}
   if(abs(dot(worldY,vec4(p,1.)))<.046){gl_FragColor=vec4(1.,depth/100.,0.,1.);return;}
   vec2 u=vec2(pixel.x,0.)*2.,v=vec2(0.,pixel.y)*2.;
   vec3 l=p-pointAt(origin-u),r=pointAt(origin+u)-p;
   vec3 b=p-pointAt(origin-v),t=pointAt(origin+v)-p;
   vec3 n=normalize(cross(l.x==0.?r:r.x==0.||abs(l.z)<abs(r.z)?l:r,
                         b.y==0.?t:t.y==0.||abs(b.z)<abs(t.z)?b:t));
   float radius=clamp(.09+depth*.059,.14,1.48);
   float angle=6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
   vec2 dir=vec2(cos(angle),sin(angle));
   float occ=0.;
   for(int i=0;i<${taps};i++){
     float f=(float(i)+.75)/float(${taps});
     vec2 delta=dir*(radius*.5*f*f/depth/lens+pixel*1.55);
     vec3 s=pointAt(origin+delta)-p;
     float d2=dot(s,s);
     occ+=max(0.,(dot(n,s)-radius*.008)*inversesqrt(.000001+d2)-.065)
       *max(0.,1.-d2/(radius*radius));
     dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
   }
   float a=1.-clamp(occ*3.65/float(${taps}),0.,.67)*(1.-smoothstep(52.,80.,depth));
   gl_FragColor=vec4(a,depth/100.,0.,1.);
 }`)
  const isolate = pass(`
 void main(){
   vec3 light=vec3(0.);
   for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
     vec3 c=texture2D(source,st+vec2(float(i),float(j))*pixel*1.45).rgb;
     float y=dot(c,vec3(.2126,.7152,.0722));
     light+=c*smoothstep(1.28,2.68,y)*min(1.,5./max(y,.001));
   }
   gl_FragColor=vec4(light/9.,1.);
 }`)
  const soften = pass(`
 void main(){
   vec2 d=pixel*5.5;
   vec3 c=vec3(0.);
   for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
    vec2 v=vec2(float(i),float(j));
    c+=texture2D(highlights,st+v*d).rgb*exp(-dot(v,v)*.24);
   }
   gl_FragColor=vec4(c*.089,1.);
 }`)
  const output = pass(
    `
 void main(){
   vec3 c=texture2D(source,st).rgb;
   vec3 p=pointAt(st);
   float depth=-p.z;
   ${
     !effects
       ? ''
       : `
   float sum=0.,weight=.001;
   if(depth<80.){
     for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
       vec2 q=vec2(float(i),float(j));
       vec2 tap=texture2D(shade,st+q*pixel*2.).rg;
       float w=1./(1.+abs(tap.g*100.-depth)*25./(.25+depth*.25)+dot(q,q)*.46);
       sum+=w*(1.-tap.r);
       weight+=w;
     }
     c*=1.-sum/weight;
   }
   c+=texture2D(glow,st).rgb*.049;
   `
   }
   vec3 ray=normalize(p);
   // Integrate the two cones only as far as the first visible surface.
   // Fixed interleaved sample offsets make random-access capture repeatable.
   if(day<1.){
     float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
     const int N=${cinema ? 96 : hero ? 32 : 16};
     float stepLength=min(42.,length(p))/float(N);
     vec2 fog=vec2(0.);
     for(int i=0;i<N;i++){
       float t=(float(i)+jitter)/float(N);
       vec3 q=ray*(t*t*float(N))*stepLength;
       for(int k=0;k<2;k++){
         vec3 a=q-coneOrigin[k].xyz;
         float r2=dot(a,a);
         float z=dot(a,coneAxis[k].xyz);
         if(z<=.025) continue;
         // Integrate the cross section perpendicular to the optical axis.
         // A forward beam narrows to the emitter. A camera-facing halo
         // near the lens would appear as a detached round patch.
         float radial=max(0.,r2-z*z);
         float slope2=radial/(z*z+.00013);
         float width=k==0?1.:1.48;
         float core=exp2(-370.*slope2/width);
         float spill=exp2(-69.*slope2/width);
         float mist=.9+.16*sin(dot(q,vec3(1.43,.64,.48))+mistClock*.24)
                     +.09*cos(dot(q,vec3(3.2,-2.8,1.41))-mistClock*.41);
         float distanceWeight=smoothstep(.03,.57,z)/(2.94+.26*r2);
         float oblique=smoothstep(.003,.125,1.-dot(ray,coneAxis[k].xyz));
         fog[k]+=2.*t*(core+.165*spill)*distanceWeight*mist*(.13+.87*oblique);
       }
     }
     c+=(vec3(1.,.89,.72)*fog.x*.385+vec3(.69,.83,1.)*fog.y*.082)*stepLength*(1.-day);
     for(int i=0;i<${fixtures.length};i++){
       vec3 q=lantern[i].xyz;
       float along=clamp(dot(ray,q),0.,length(p));
       vec3 delta=q-along*ray;
       c+=vec3(1.,.54,.22)*lantern[i].w/(.64+dot(delta,delta))*smoothstep(0.,3.,along)*exp(-.056*along);
     }
   }
   c+=opening*vec3(1.12,1.16,1.07)*smoothstep(14.,49.,depth)*(.056+.65*smoothstep(42.,86.,depth)+2.14*smoothstep(.015,.39,c.g));
   float air=(1.-exp(-depth*.0012))*day*(1.-smoothstep(310.,560.,depth));
   float sun=pow(max(0.,dot(ray,sunRay)),5.);
   c=mix(c,vec3(.34,.46,.50)+sun*vec3(1.08,.76,.39),air);
   c*=mix(vec3(.96,1.,1.047),vec3(1.045,1.012,.967),smoothstep(.04,.67,dot(c,vec3(.27,.62,.11))));
   c*=1.-.11*smoothstep(.14,.52,dot(st-.5,st-.5));
   gl_FragColor=vec4(max(c,vec3(0.)),1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`,
    true,
  )
  function draw(material: T.ShaderMaterial, dest: T.WebGLRenderTarget | null) {
    renderer.setRenderTarget(dest)
    quad.material = material
    quad.render(renderer)
  }
  // Four rotated-grid samples at the same physical instant. Accumulate
  // unclamped radiance before bloom, ACES and sRGB, never across seek calls.
  const offsets = [
    [0.125, 0.375],
    [-0.375, 0.125],
    [-0.125, -0.375],
    [0.375, -0.125],
  ]
  const opaque = cinema
    ? new T.WebGLRenderTarget(1, 1, { type, depthTexture: new T.DepthTexture(1, 1) })
    : null
  const riverbed = cinema
    ? new T.WebGLRenderTarget(1, 1, { type, depthTexture: new T.DepthTexture(1, 1) })
    : null
  const diver = new T.PerspectiveCamera()
  const forward = new T.Vector3()
  const sum = cinema ? new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false }) : null
  const copy = pass(`void main(){
    gl_FragColor=texture2D(source,st);
    gl_FragDepth=texture2D(depthImage,st).r;
  }`)
  copy.depthTest = copy.depthWrite = true
  copy.depthFunc = T.AlwaysDepth
  const add = pass('void main(){gl_FragColor=vec4(texture2D(source,st).rgb*.25,1.);}')
  add.blending = T.AdditiveBlending
  add.transparent = true
  function expose(scene: T.Scene, base: T.WebGLRenderTarget, accumulation: T.WebGLRenderTarget) {
    const mask = camera.layers.mask,
      background = scene.background
    const proj = camera.projectionMatrix,
      ox = proj.elements[8],
      oy = proj.elements[9]
    const clear = renderer.autoClear,
      shadows = renderer.shadowMap.autoUpdate

    renderer.setRenderTarget(accumulation)
    renderer.setClearColor(0x000000, 0)
    renderer.clear()
    for (const [index, [x, y]] of offsets.entries()) {
      proj.elements[8] = ox + (2 * x) / target.width
      proj.elements[9] = oy + (2 * y) / target.height
      camera.projectionMatrixInverse.copy(proj).invert()
      renderer.autoClear = true
      submerged()
      renderer.shadowMap.autoUpdate = shadows && index === 0
      renderer.setRenderTarget(base)
      renderer.render(scene, camera)
      uniforms.source.value = base.texture
      uniforms.depthImage.value = base.depthTexture
      draw(copy, target)
      renderer.autoClear = false
      renderer.shadowMap.autoUpdate = false
      scene.background = null
      // A separate wider, downward-looking frustum includes the bed below
      // the bottom edge of the passenger view. Keep sky and trees out.
      if (riverbed && uniforms.day.value > 0) {
        diver.copy(camera)
        diver.layers.set(4)
        camera.getWorldDirection(forward)
        diver.position.y += 1.7
        forward.y = Math.min(-0.54, forward.y - 0.44)
        diver.lookAt(forward.add(diver.position))
        diver.fov = Math.min(125, camera.fov + 23)
        diver.updateProjectionMatrix()
        diver.projectionMatrix.elements[8] += (2 * x) / target.width
        diver.projectionMatrix.elements[9] += (2 * y) / target.height
        diver.projectionMatrixInverse.copy(diver.projectionMatrix).invert()
        renderer.setRenderTarget(riverbed)
        renderer.clear()
        renderer.render(scene, diver)
        river.uniforms.below.value = riverbed.texture
        river.uniforms.belowZ.value = riverbed.depthTexture
        river.uniforms.vp.value.multiplyMatrices(diver.projectionMatrix, diver.matrixWorldInverse)
        river.uniforms.invVp.value.copy(river.uniforms.vp.value).invert()
        renderer.setRenderTarget(target)
      }
      camera.layers.set(3)
      renderer.render(scene, camera)
      scene.background = background
      camera.layers.mask = mask
      uniforms.source.value = target.texture
      uniforms.depthImage.value = target.depthTexture
      draw(add, accumulation)
    }
    renderer.autoClear = clear
    renderer.shadowMap.autoUpdate = shadows
    proj.elements[8] = ox
    proj.elements[9] = oy
    camera.projectionMatrixInverse.copy(proj).invert()
    uniforms.source.value = accumulation.texture
  }
  return {
    resize(w: number, h: number) {
      target.setSize(w, h)
      fishTarget.setSize(w, h)
      opaque?.setSize(w, h)
      riverbed?.setSize(w, h)
      sum?.setSize(w, h)
      uniforms.pixel.value.set(1 / w, 1 / h)
      if (effects) {
        const shrink = cinema || hero ? 2 : 3
        ao.setSize(Math.ceil(w / shrink), Math.ceil(h / shrink))
        for (const rt of [bright, flare]) rt.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
      }
    },
    render(scene: T.Scene, day: number, seconds: number) {
      uniforms.mistClock.value = seconds
      uniforms.day.value = day
      const station = -camera.position.z
      uniforms.opening.value =
        T.MathUtils.smoothstep(station, 272, 300) * (1 - T.MathUtils.smoothstep(station, 302, 324))
      const v = new T.Vector3()
      lamps.forEach((lamp, i) => {
        v.copy(lamp.position).applyMatrix4(camera.matrixWorldInverse)
        uniforms.coneOrigin.value[i].set(v.x, v.y, v.z, Math.cos(lamp.angle * (1 - lamp.penumbra)))
        v.subVectors(lamp.target.position, lamp.position).transformDirection(camera.matrixWorldInverse)
        uniforms.coneAxis.value[i].set(v.x, v.y, v.z, Math.cos(lamp.angle))
      })
      fixtures.forEach((lamp, i) => {
        v.copy(lamp.position).applyMatrix4(camera.matrixWorldInverse)
        uniforms.lantern.value[i].set(v.x, v.y, v.z, lamp.intensity * 0.00017)
      })
      const e = camera.matrixWorld.elements
      uniforms.worldY.value.set(e[1], e[5], e[9], e[13])
      uniforms.lens.value.set(
        1 / camera.projectionMatrix.elements[0],
        1 / camera.projectionMatrix.elements[5],
      )
      uniforms.sunRay.value.copy(toSun).transformDirection(camera.matrixWorldInverse)
      if (opaque && sum) expose(scene, opaque, sum)
      else {
        submerged()
        renderer.setRenderTarget(target)
        renderer.render(scene, camera)
      }
      if (effects) {
        draw(occlusion, ao)
        draw(isolate, bright)
        draw(soften, flare)
      }
      renderer.toneMappingExposure = 0.91 + 0.18 * (1 - day)
      draw(output, null)
    },
  }
}
