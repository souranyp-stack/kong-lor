import * as T from 'three'
import { center, smooth } from './route.ts'
import { deposits, sediment } from './deposits.ts'
import type { RidePose } from './motion.ts'
import type { Quality } from './daylight.ts'
import height4 from '../public/textures/limestone/marble_cliff_05/marble_cliff_05_disp_4k.png?url'
import height2 from '../public/textures/limestone/marble_cliff_05/marble_cliff_05_disp_2k.png?url'
import height1 from '../public/textures/limestone/marble_cliff_05/marble_cliff_05_disp_1k.png?url'

// The same limestone scan at different physical scales, projected in world
// metres. Sample displacement in object space only for the continuous shell.
// Scattered clasts already carry their relief in the prototype vertices.
type Gravel = { base: T.Texture; normal: T.Texture }
function mineral(
  source: T.MeshStandardMaterial,
  displacement: T.Texture,
  kind: 'wall' | 'clast' | 'calcite' | 'sand' | 'pool',
  day: { value: number },
  gravel?: Gravel,
  river?: T.ShaderMaterial,
) {
  const wall = kind === 'wall',
    calc = kind === 'calcite',
    sand = kind === 'sand',
    pool = kind === 'pool'
  const m = new T.MeshStandardMaterial({ side: T.DoubleSide, normalMap: source.normalMap })
  // Draw after the river mirror has been resolved. The pool surfaces
  // are invisible to its virtual camera, avoiding a feedback loop.
  if (pool) m.transparent = true
  m.customProgramCacheKey = () => 'mineral-' + kind
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      stoneImage: { value: source.map },
      armImage: { value: source.roughnessMap },
      heightImage: { value: displacement },
      day,
    })
    if (pool && river)
      Object.assign(shader.uniforms, {
        mirror: river.uniforms.tDiffuse,
        riverProjection: river.uniforms.textureMatrix,
        ripple: river.uniforms.fast,
        instant: river.uniforms.phase,
      })
    if (gravel)
      Object.assign(shader.uniforms, {
        pebbles: { value: gravel.base },
        pebbleNormal: { value: gravel.normal },
      })
    shader.vertexShader =
      (calc
        ? 'attribute float growth; varying float patina,rimstone;'
        : pool
          ? 'attribute float growth; varying float basin;'
          : '') +
      'varying vec3 caveP; uniform sampler2D heightImage;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
    #include <begin_vertex>
    ${
      wall
        ? `
    vec3 freq=position*vec3(.135,.212,.135);
    vec3 blend=pow(abs(normal),vec3(4.));blend/=max(.001,dot(blend,vec3(1.)));
    float disp=dot(blend,vec3(texture2D(heightImage,freq.zy).r,texture2D(heightImage,freq.xz).r,texture2D(heightImage,freq.xy).r));
    transformed+=normal*(disp-.5)*.38*smoothstep(0.,5.,min(-position.z-88.,311.+position.z));
    `
        : ''
    }
    ${
      calc
        ? `
    patina=abs(growth);rimstone=step(growth,-.001);
    // Nodular cave popcorn, fluted ribs and crust share one continuous
    // displacement field. Fade on the smallest straws and at sharp tips.
    vec3 freq=position*vec3(.49,.86,.49);
    vec3 blend=pow(abs(normal),vec3(4.));blend/=max(.001,dot(blend,vec3(1.)));
    float coat=dot(blend,vec3(texture2D(heightImage,freq.zy).r,texture2D(heightImage,freq.xz).r,texture2D(heightImage,freq.xy).r));
    float relief=.093*(coat-.5)+.013*sin(position.y*29.+position.x*6.+coat*4.);
    transformed+=normal*abs(growth)*relief*smoothstep(.1,.46,1.-abs(normal.y));
    `
        : ''
    }
    ${pool ? 'basin=growth;' : ''}
    vec4 rockP=vec4(transformed,1.);
    #ifdef USE_INSTANCING
      rockP=instanceMatrix*rockP;
    #endif
    caveP=(modelMatrix*rockP).xyz;
  `,
      )
    shader.fragmentShader =
      `
  ${pool ? 'varying float basin; uniform sampler2D mirror,ripple; uniform mat4 riverProjection; uniform float instant;' : calc ? 'varying float patina,rimstone;' : ''}
  varying vec3 caveP;
  uniform sampler2D stoneImage,armImage,pebbles,pebbleNormal;
  uniform float day;
  vec3 stoneSample(sampler2D t,vec3 p,vec3 w){
    return texture2D(t,p.zy).rgb*w.x+texture2D(t,p.xz).rgb*w.y+texture2D(t,p.xy).rgb*w.z;
  }
  ` +
      shader.fragmentShader
        .replace(
          '#include <fog_fragment>',
          T.ShaderChunk.fog_fragment.replace(
            'fogColor, fogFactor',
            'fogColor, fogFactor*(1.-.79*shelter)',
          ),
        )
        .replace(
          '#include <map_fragment>',
          `
    vec3 smoothN=transformDirectionByInverseViewMatrix(normalize(vNormal),viewMatrix);
    vec3 faceN=normalize(cross(dFdx(caveP),dFdy(caveP)));
    vec3 w=mix(abs(smoothN),abs(faceN),smoothstep(.14,.88,1.-abs(dot(smoothN,faceN))));
    w=w*w; w/=max(dot(w,vec3(1.)),.001);
    vec3 p=caveP*vec3(${pool ? '1.,1.,1.' : calc ? '.46,.59,.46' : sand ? '.39,.39,.39' : wall ? '.135,.212,.135' : '.29,.31,.29'});
    vec3 albedo=stoneSample(stoneImage,p,w);
    vec3 arm=stoneSample(armImage,p,w);
    vec3 fine=stoneSample(stoneImage,p*3.82+.23,w);
    float grain=dot(fine,vec3(.4,.45,.15));
    float luma=dot(albedo,vec3(.3,.58,.12));
    float y=caveP.y,s=-caveP.z;
    float damp=1.-smoothstep(.04,.94,y-.58*grain);
    vec2 track=vec2(caveP.x*.75+caveP.z*.66,y*.17);
    ${
      calc
        ? `
    float flowAxis=caveP.x*.64+caveP.z*.72+.27*sin(y*.57+s*.32)+.25*sin(y*1.31+caveP.x*.43);
    track=mix(vec2(flowAxis*.73,y*.27),vec2(s*.35+caveP.x*.29,y*.67+.25*flowAxis),smoothstep(.47,1.34,patina));
    `
        : ''
    }
    float streak=texture2D(stoneImage,track*.56).g+texture2D(stoneImage,track*1.94).r*.49;
    float glaze=smoothstep(.22,.46,streak+.24*grain);
    float highWater=3.35+.23*sin(s*.16)+.16*sin(caveP.x*.4)+.29*grain+.42*luma;
    float apron=smoothstep(85.,93.,s)*(1.-smoothstep(307.,314.,s));
    float mud=(1.-smoothstep(-.18,.13,y-highWater))*mix(.08,1.,apron);
    float strata=y+.067*caveP.x+.04*s+.38*sin(.16*s)+.44*luma+.22*grain;
    float cracks=1.-smoothstep(.003,.089,abs(sin(strata*3.12+.41*sin(strata*4.3))));
    float age=1.-smoothstep(.045,.24,streak+.16*luma);
    vec3 rock=mix(albedo,vec3(luma),.54)*vec3(.59,.56,.54);
    rock=mix(rock,vec3(.42,.236,.117)*(.52+1.9*luma+.84*grain),mud*${kind === 'clast' ? '.41' : '.76'});
    rock*=1.-.62*age-.13*glaze;
    rock*=1.-.31*cracks-.34*exp(-abs(highWater-y)*9.);
    rock*=.67+1.36*grain;
    ${
      calc
        ? `
      rock=mix(vec3(.41,.238,.108),vec3(.96,.87,.704),smoothstep(.064,.49,luma+.36*streak+.31*grain));
      float rind=texture2D(stoneImage,vec2(track.x*.14,y*.034)).r;
      float stain=smoothstep(.05,.46,rind+.34*streak);
      rock*=.32+.66*luma+.92*grain+.16*glaze;
      rock*=mix(vec3(.29,.205,.135),vec3(.87,.84,.78),stain);
      rock*=mix(.42,1.,smoothstep(.2,2.35,y+.43*grain));
      rock*=.55+.45*smoothstep(.01,.26,luma);
      float deposits=texture2D(stoneImage,vec2(track.x*.51,y*1.69)+.31*grain).g;
      rock*=.74+min(.62,deposits*1.47);
      float aged=smoothstep(.84,1.41,patina+.27*(grain-.13));
      rock=mix(rock,vec3(.56,.465,.325)*(.57+luma),.29*(1.-smoothstep(.21,.64,patina)));
      rock*=mix(vec3(1.),vec3(.62,.54,.44)*(.6+2.41*grain),aged);
      rock=mix(rock,rock*vec3(.48,.34,.22),smoothstep(.29,.43,streak)*.56);
    `
        : sand
          ? `
      rock=vec3(.61,.416,.237)*(.42+2.5*luma+1.49*grain);
      rock*=.93+.07*sin(y*22.+caveP.x*3.+s+grain*12.);
      vec2 sandUV=caveP.xz*.66;
      float bar=smoothstep(.26,.72,.28+.27*cos(s*.61+caveP.x*.8)+.85*grain+.61*luma+.22*damp);
      vec3 gravel=texture2D(pebbles,sandUV).rgb;
      rock=mix(rock,gravel*vec3(1.25,1.01,.86),bar*.86);
    `
          : pool
            ? `
      vec3 eyeRay=normalize(caveP-cameraPosition);
      vec2 flow=texture2D(ripple,caveP.xz*.51+vec2(.008,.004)*instant).rg-.5;
      flow+=.49*(texture2D(ripple,caveP.zx*1.93-.018*instant).gr-.5);
      vec3 surface=normalize(vec3(flow.x*.113,1.,flow.y*.113));
      vec3 down=refract(eyeRay,surface,1./1.333);
      float path=basin/max(.56,-down.y);
      vec2 bed=caveP.xz+down.xz*path;
      vec3 floorStone=texture2D(stoneImage,bed*.74).rgb;
      float sand=texture2D(stoneImage,bed*6.3).r;
      rock=vec3(.76,.712,.585)*(.16+1.45*floorStone.r+2.5*sand);
      rock*=exp(-vec3(2.1,1.65,1.52)*path);

    `
            : ''
    }
    diffuseColor.rgb=rock*mix(1.,.33,damp)*(.32+.68*arm.r);
    ${
      calc
        ? `float banding=texture2D(stoneImage,vec2(track.x*2.6,y*6.1+.36*grain)).g;
    vec3 travertine=vec3(.91,.815,.61)*(.34+.58*luma+1.18*grain+.84*banding);
    float toe=smoothstep(.006,.216,y+.084*(grain-.2));
    float tint=smoothstep(.025,.316,banding+grain*.46);
    travertine*=mix(vec3(.41,.255,.113),vec3(1.),tint*.59+.41*toe);
    diffuseColor.rgb=mix(diffuseColor.rgb,travertine,rimstone);`
        : pool
          ? 'diffuseColor.rgb=rock;'
          : ''
    }
  `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
    float roughnessFactor=${pool ? '.19' : calc ? 'clamp(.14+.24*arm.g-.12*glaze+.24*aged+.07*patina,.136,.68)' : sand ? '.86-.61*damp' : 'clamp(.33+.52*arm.g-.32*glaze-.4*damp,.105,.95)'};
  `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
    vec3 detail=vec3(0.);
    for(int i=0;i<${(source.map!.image as HTMLImageElement).width >= 4096 ? 2 : 1};i++){
     vec3 t=i==0?p:p*4.37+.13;
     vec3 mX=getTangentFrame(-vViewPosition,normal,t.zy)*vec3(texture2D(normalMap,t.zy).xy*2.-1.,0.);
     vec3 mY=getTangentFrame(-vViewPosition,normal,t.xz)*vec3(texture2D(normalMap,t.xz).xy*2.-1.,0.);
     vec3 mZ=getTangentFrame(-vViewPosition,normal,t.xy)*vec3(texture2D(normalMap,t.xy).xy*2.-1.,0.);
     detail+=(mX*w.x+mY*w.y+mZ*w.z)*(i==0?1.:.48);
    }
    ${sand ? 'detail+=bar*1.65*(getTangentFrame(-vViewPosition,normal,sandUV)*vec3(texture2D(pebbleNormal,sandUV).xy*2.-1.,0.));' : ''}
    ${calc ? 'detail*=1.-.42*rimstone;' : ''}
    normal=normalize(normal+detail*${pool ? '.08' : sand ? '.64' : calc ? '(.38+.59*patina)' : '1.34'});
  `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
    // Block irradiance from the exterior inside the passage. Local spots
    // take over during the adaptation transition.
    float shelter=smoothstep(83.,105.,s)*(1.-smoothstep(293.,315.,s));
    outgoingLight*=1.-.999*shelter*sqrt(day);
    float endGlow=smoothstep(289.,311.,s)*(1.-smoothstep(309.,317.,s))*(1.-day);
    vec3 mouthRay=normalize(vec3(-11.-caveP.x,4.-y,-328.-caveP.z));
    float rim=max(0.,dot(normal,mat3(viewMatrix)*mouthRay));
    outgoingLight+=endGlow*(.11+rim*rim*2.42)*diffuseColor.rgb;
    ${
      pool
        ? `
      // Reproject an elevated reflected ray into the existing HDR
      // river mirror, assuming a local return from the gallery wall.
      vec3 reflected=reflect(eyeRay,surface);
      vec3 hit=caveP+reflected*5.;
      vec4 projected=riverProjection*vec4(hit.x,-hit.z-190.,hit.y,1.);
      vec2 coord=projected.xy/max(.001,projected.w);
      float coverage=smoothstep(0.,.044,min(min(coord.x,coord.y),min(1.-coord.x,1.-coord.y)));
      vec3 reflection=textureLod(mirror,clamp(coord,.001,.999),2.65).rgb*coverage;
      float fresnel=.0204+.9796*pow(1.-clamp(-dot(eyeRay,surface),0.,1.),5.);
      // Shallow amber transmission. Gather only gallery fixtures at the
      // refracted bed, including diffuse return off the enclosing dams.
      vec3 bedView=(viewMatrix*vec4(bed.x,caveP.y-basin,bed.y,1.)).xyz;
      vec3 lighting=vec3(0.), specularLamp=vec3(0.);
      #if NUM_POINT_LIGHTS > 0
      for(int i=0;i<NUM_POINT_LIGHTS;i++){
        vec3 span=pointLights[i].position-bedView;
        float range=length(span);
        float attenuation=getDistanceAttenuation(range,pointLights[i].distance,pointLights[i].decay);
        vec3 towardsLamp=pointLights[i].position+vViewPosition;
        vec3 returnDir=mat3(viewMatrix)*reflect(eyeRay,surface);
        float alignment=max(0.,dot(normalize(towardsLamp),returnDir));
        specularLamp+=attenuation*pointLights[i].color*pow(alignment,96.);
        lighting+=pointLights[i].color*attenuation*(.22+.78*max(0.,dot(viewMatrix[1].xyz,span)/max(.01,range)));
      }
      #endif
      vec3 bedReturn=rock*(lighting/(1.+lighting*1.6))*.72;

      vec3 reflectedLamp=reflection*vec3(1.,.98,.93)+.052*specularLamp;
      outgoingLight=mix(bedReturn,reflectedLamp, fresnel);
    `
        : ''
    }
    // Retain texture in the close falloff of the gallery lights.
    float shoulder=smoothstep(187.,202.,s)*(1.-smoothstep(251.,270.,s));
    float bright=max(max(outgoingLight.r,outgoingLight.g),outgoingLight.b);
    outgoingLight/=1.+mix(.52*bright,1.19*bright,shoulder);

    ${
      calc
        ? `
      float rimTop=.5+.5*smoothN.y;
      vec3 bounce=diffuseColor.rgb*vec3(.184,.151,.112)*(.27+.73*rimTop)*(.67+1.02*grain);
      outgoingLight=mix(outgoingLight,(bounce+outgoingLight*.52)*(.22+.78*toe),rimstone);
    `
        : ''
    }
    #include <opaque_fragment>
  `,
        )
  }
  return m
}

export async function cavern(
  scene: T.Scene,
  terrain: { walls: T.BufferGeometry; roof: T.BufferGeometry },
  kit: { lip: T.MeshStandardMaterial; soil: T.MeshStandardMaterial },
  quality: Quality,
  day: { value: number },
  gravel: Gravel,
  blocks: T.BufferGeometry[],
  river: T.ShaderMaterial,
) {
  const cinema = quality === 'cinema',
    hero = cinema || quality === 'hero'
  const relief = await new T.TextureLoader().loadAsync(
    hero ? height4 : quality === 'mobile' ? height1 : height2,
  )
  relief.wrapS = relief.wrapT = T.RepeatWrapping
  const shapes = deposits(cinema ? 3 : hero ? 2 : 1, blocks)
  const wall = mineral(kit.lip, relief, 'wall', day),
    stone = mineral(kit.lip, relief, 'clast', day)
  const group = new T.Group()
  scene.add(group)
  const pieces: { mesh: T.Mesh; lo: number; hi: number }[] = []
  // Share attributes between longitudinal sections, culling whole groups
  // beyond the headlight range instead of redrawing the entire underworld.
  function section(g: T.BufferGeometry, m: T.Material, wet = false) {
    const batches = new Map<number, number[]>()
    const p = g.getAttribute('position'),
      index = g.index!
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i),
        id = Math.floor(-p.getZ(a) / 24)
      let batch = batches.get(id)
      if (!batch) batches.set(id, (batch = []))
      batch.push(a, index.getX(i + 1), index.getX(i + 2))
    }
    for (const [id, batch] of batches) {
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', p)
      if (g.hasAttribute('growth')) geo.setAttribute('growth', g.getAttribute('growth'))
      geo.setAttribute('normal', g.getAttribute('normal'))
      geo.setIndex(batch)
      const bounds = new T.Box3(),
        v = new T.Vector3()
      for (const k of batch) bounds.expandByPoint(v.fromBufferAttribute(p, k))
      geo.boundingSphere = bounds.getBoundingSphere(new T.Sphere())
      const mesh = new T.Mesh(geo, m)
      mesh.castShadow = mesh.receiveShadow = true
      if (wet) mesh.layers.enable(4)
      if (g === shapes.pools) {
        mesh.layers.set(cinema ? 3 : 5)
        mesh.castShadow = false
        mesh.renderOrder = 1
      }
      group.add(mesh)
      pieces.push({ mesh, lo: id * 24, hi: (id + 1) * 24 })
    }
  }
  section(terrain.walls, wall)
  section(terrain.roof, wall)
  section(shapes.bed, mineral(kit.soil, relief, 'sand', day, gravel), true)
  section(shapes.calcite, mineral(kit.lip, relief, 'calcite', day))
  section(shapes.pools, mineral(kit.lip, relief, 'pool', day, undefined, river))
  for (const { g, matrices, big } of shapes.rubble) {
    for (let lo = 72; lo < 318; lo += 48) {
      const tile = matrices.filter(
        (m, i) =>
          -m.elements[14] >= lo &&
          -m.elements[14] < lo + 48 &&
          (hero || i % 2 === 0 || m.getMaxScaleOnAxis() > 0.8),
      )
      if (!tile.length) continue
      const obj = new T.InstancedMesh(g, stone, tile.length)
      tile.forEach((matrix, i) => obj.setMatrixAt(i, matrix))
      obj.castShadow = big && hero
      obj.receiveShadow = true
      obj.layers.enable(4)
      group.add(obj)
      pieces.push({ mesh: obj, lo, hi: lo + 48 })
    }
  }
  // Two finite spots, with distinct colour temperatures and overlapping falloff.
  const bow = new T.SpotLight(0xfff1d8, 0, 48, 0.55, 0.97, 2)
  const aft = new T.SpotLight(0xd6e7ff, 0, 57, 0.634, 0.97, 2)
  const lamps = [bow, aft]
  for (const lamp of lamps) {
    lamp.castShadow = hero || lamp === bow
    lamp.shadow.mapSize.setScalar(cinema ? 2048 : hero ? 1024 : 512)
    lamp.shadow.camera.near = 0.22
    lamp.shadow.normalBias = 0.026
    lamp.shadow.bias = -0.00018
    lamp.shadow.radius = 2
    scene.add(lamp, lamp.target)
  }
  const fixtures: T.PointLight[] = []
  for (const [s, d, y, power, tint] of [
    [201, -6, 1.7, 104, 0xffc894],
    [210, 6.1, 1.06, 81, 0xffdb9b],
    [215.25, -8.5, 1.08, 103, 0xffb579],
    [226, -8.2, 1.31, 146, 0xffe4ba],
    [230.8, 7.6, 1.36, 123, 0xffc994],
    [243, -7.1, 1.64, 161, 0xffcf99],
    [249, 4.8, 1.14, 91, 0xffe0b0],
    [225, 15, 16, 346, 0xffc794],
  ]) {
    const light = new T.PointLight(tint, power * 0.42, 32, 2)
    light.position.set(center(s) + d, y, -s)
    fixtures.push(light)
    scene.add(light)
    if (y > 5) continue
    // Recessed warm well lights. A dark hood shields the lens at boat level.
    const metal = new T.MeshStandardMaterial({ color: 0x2c2821, metalness: 0.64, roughness: 0.46 })
    const lamp = new T.Mesh(new T.CylinderGeometry(0.089, 0.068, 0.134, 28, 1, true), metal)
    lamp.position.copy(light.position)
    lamp.rotation.z = -Math.sign(d) * 0.7
    const lens = new T.Mesh(
      new T.CircleGeometry(0.071, 28),
      new T.MeshBasicMaterial({ color: new T.Color(2.1, 1.04, 0.42) }),
    )
    lens.rotation.x = -Math.PI / 2
    lens.position.y = 0.042
    lamp.add(lens)
    const collar = new T.Mesh(new T.TorusGeometry(0.083, 0.009, 8, 32), metal)
    collar.rotation.x = Math.PI / 2
    collar.position.y = 0.067
    lamp.add(collar)
    // Anchor the physical fitting to the local bed. The point represents
    // its diffuse bounce on the adjacent formation, above the lens.
    // Follow the receding shelf past the high-water edge. Embed the shoe
    // in the gravel, including where the bounce light sits over the river.
    let bank = d
    while (Math.abs(bank) < 13 && sediment(s, bank) < 0.11) bank += Math.sign(d) * 0.12
    lamp.position.set(center(s) + bank, sediment(s, bank) + 0.055, -s)
    const shoe = new T.Mesh(new T.CylinderGeometry(0.086, 0.115, 0.085, 20), metal)
    shoe.position.copy(lamp.position).y -= 0.081
    group.add(lamp, shoe)
  }
  function update(pose: RidePose) {
    const { s, time, heading, seat, daylight } = pose
    group.visible = s < 334
    for (const { mesh, lo, hi } of pieces)
      mesh.visible = (lo < 168 || s > lo - (hero ? 113 : 68)) && s < hi + (hero ? 26 : 10)
    const across = new T.Vector3(-heading.z, 0, heading.x)
    const swing = pose.scan
    bow.position
      .copy(seat)
      .addScaledVector(heading, 3.56)
      .addScaledVector(across, -0.34 + 0.034 * Math.cos(time * 1.56))
      .setY(seat.y + 0.37 + 0.024 * Math.sin(time * 1.82) + pose.pitch * 3.56)
    aft.position
      .copy(seat)
      .addScaledVector(heading, -2.12)
      .setY(seat.y + 0.53)
    bow.target.position
      .copy(bow.position)
      .addScaledVector(heading, 13)
      .addScaledVector(across, 13 * swing)
    bow.target.position.y =
      1.65 +
      2.97 * Math.sin(0.52 * time + 1.1) +
      0.79 * Math.cos(time * 0.83) +
      0.33 * Math.sin(1.89 * time) +
      0.095 * Math.sin(3.15 * time) +
      pose.pitch * 11
    aft.target.position.set(center(s + 19), 4.9 + 3.64 * Math.sin(time * 0.34), -s - 19)
    aft.target.position.addScaledVector(
      across,
      4.3 * Math.sin(0.256 * time) + 0.53 * Math.cos(time * 1.4),
    )
    bow.intensity = (1 - daylight) * 760
    aft.intensity = (1 - daylight) * 648
    for (const lamp of lamps) lamp.shadow.autoUpdate = daylight < 1
  }
  return { update, lamps, fixtures }
}
