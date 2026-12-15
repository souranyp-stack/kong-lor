import * as T from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { smooth } from './route.ts'

// Vite resolves just these tiers into the build, leaving the source kit intact.
const maps = import.meta.glob(
  [
    '../public/textures/limestone/marble_cliff_05/*_{diff,nor_gl,arm}_{1k,2k,4k}.jpg',
    '../public/textures/wet-rock/mossy_rock/*_{diff,nor_gl,arm}_{1k,2k,4k}.jpg',
    '../public/textures/wet-rock/mossy_rock/*_disp_{1k,2k,4k}.png',
    '../public/textures/ground/brown_mud_rocks_01/*_{diff,nor_gl,arm}_{1k,2k,4k}.jpg',
  ],
  { eager: true, query: '?url', import: 'default' },
) as Record<string, string>
const assets = Object.fromEntries(Object.entries(maps).map(([p, v]) => [p.split('/').pop()!, v]))
const textures = new T.TextureLoader()
async function pbr(source: string, res: number) {
  const [map, normalMap, arm] = await Promise.all(
    ['diff', 'nor_gl', 'arm'].map(async (k) => {
      const t = await textures.loadAsync(assets[source + '_' + k + '_' + res + 'k.jpg'])
      if (k === 'diff') t.colorSpace = T.SRGBColorSpace
      t.wrapS = t.wrapT = T.RepeatWrapping
      t.anisotropy = 4
      return t
    }),
  )
  return new T.MeshStandardMaterial({
    map,
    normalMap,
    aoMap: arm,
    roughnessMap: arm,
    aoMapIntensity: 0.68,
    vertexColors: true,
    side: T.DoubleSide,
  })
}
export async function surfaces(mobile: boolean, hero: boolean, cinema: boolean) {
  const res = hero ? 4 : mobile ? 1 : 2
  const [lip, distant, soil, moss, relief] = await Promise.all([
    pbr('marble_cliff_05', mobile ? 2 : 4),
    cinema ? null : pbr('marble_cliff_05', mobile ? 1 : 2),
    pbr('brown_mud_rocks_01', cinema ? 4 : mobile ? 1 : 2),
    pbr('mossy_rock', res),
    textures.loadAsync(assets['mossy_rock_disp_' + res + 'k.png']),
  ])
  const cliff = distant ?? lip.clone()
  // The lichen map follows the host face. A broken height band near the water
  // darkens both cuts and lowers roughness where the river wets the stone.
  for (const m of [lip, cliff]) {
    const project = hero
    m.customProgramCacheKey = () => (m === lip ? 'lip/' : '') + (project ? 'triplanar' : 'cliff')
    m.normalScale.setScalar(project ? 1.18 : 1.55)
    m.onBeforeCompile = (shader) => {
      shader.uniforms.lichen = { value: moss.map }
      shader.vertexShader =
        'varying vec3 crag;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncrag=position;')
      shader.fragmentShader =
        'varying vec3 crag; uniform sampler2D lichen;\n' +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `
      #include <map_fragment>
      vec3 growth=texture2D(lichen,vMapUv*2.3).rgb;
      float wet=1.-smoothstep(.05,1.65,crag.y-growth.g*1.85);
      float n=sin(crag.x*.8+crag.z*.45+sin(crag.y*.7))*.14+sin(crag.y*.5+crag.x*.21)*.13;
      float veins=sin(crag.x*2.3+crag.z*.73+.2*sin(crag.y*.7))*.06;
      float mask=smoothstep(.22,.51,growth.g*1.7+n+.14*wet+veins);
      diffuseColor.rgb*=.91+veins*1.55+.11*sin(crag.x*5.+crag.z*.91+.21*crag.y);
      diffuseColor.rgb=mix(diffuseColor.rgb,growth*vec3(.47,.74,.28),.84*mask);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.29,.33,.28),wet);
    `,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            '#include <roughnessmap_fragment>\nroughnessFactor*=1.-.55*wet;',
          )
      if (m === cliff) {
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <roughnessmap_fragment>',
            `
          // Axial runoff cuts through inclined bedding. Thin iron seams
          // sit beside broader, almost black, wet limestone streaks.
          float lateral=crag.x*.73+crag.z*.68;
          float seamY=crag.y+.11*crag.x-.15*crag.z;
          vec2 paths=vec2(.126*lateral+.022*sin(seamY*.48),crag.y*.0128);
          float wide=texture2D(map,paths*.29).r;
          float pencil=texture2D(map,paths*2.16+.42).g;
          float ink=texture2D(lichen,paths*vec2(1.82,.43)).g;
          float iron=smoothstep(.416,.686,wide+.52*pencil+.26*ink+.08*sin(.38*lateral+.025*seamY));
          float dark=(1.-smoothstep(.125,.32,pencil+.66*ink))*(.47+.53*smoothstep(.04,.23,wide));
          float bench=1.-smoothstep(.0,.083,abs(sin(.76*seamY+.54*sin(.21*lateral)+.84*growth.g)));
          float canopy=smoothstep(-.027,.026,vColor.g-vColor.r+.17*(growth.g-.12)+.09*(pencil-.19));
          float farWall=smoothstep(434.,463.,-crag.z);
          canopy=mix(canopy, smoothstep(.011,.044,vColor.g-vColor.r+.076*(growth.g-.15)),farWall);
          float grey=dot(diffuseColor.rgb,vec3(.29,.58,.13));
          vec3 stone=mix(vec3(grey)*vec3(.96,1.,1.03),vec3(.49,.23,.092)*(.11+2.51*grey),iron*.79);
          stone*=1.-.74*dark-.16*bench;
          stone*=1.+farWall*(.102+.28*smoothstep(.12,.49,pencil));
          stone*=1.-.29*farWall*smoothstep(.17,.44,ink+.27*wide);
          vec3 ledgeGreen=(.3+1.76*grey)*vec3(.063,.112,.031)*(.18+growth.g*4.3+ink);
          diffuseColor.rgb=mix(stone,ledgeGreen,canopy);
          diffuseColor.rgb*=.77+min(.66,texture2D(map,paths*vec2(7.5,2.92)).r);

          #include <roughnessmap_fragment>
        `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
          float band=exp(-abs(crag.y-14.-4.*sin(crag.x*.063+crag.z*.017))*.079);
          outgoingLight=mix(outgoingLight,vec3(.42,.51,.53),band*.19*smoothstep(48.,182.,length(vViewPosition)));
          #include <opaque_fragment>
        `,
          )
      }
      if (m === lip)
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        vec3 toward=normalize(vec3(-11.-crag.x,4.-crag.y,-332.-crag.z));
        float bounce=max(.0,dot(normal,mat3(viewMatrix)*toward));
        float back=smoothstep(284.,307.,-cameraPosition.z)*(1.-smoothstep(311.,327.,-cameraPosition.z));
        outgoingLight+=back*diffuseColor.rgb*(.39+4.1*bounce*bounce);
        #include <opaque_fragment>
      `,
        )
      // Project the return of the arch from three axes. Use a separate
      // tangent frame for each plane to avoid stretching at the undercut.
      if (project)
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `
        vec3 w=abs(transformDirectionByInverseViewMatrix(normalize(vNormal),viewMatrix));
        w=w*w;w/=max(dot(w,vec3(1.)),.0001);
        vec2 px=crag.zy*.1,py=crag.xz*.1,pz=crag.xy*.1;
        diffuseColor*=texture2D(map,px)*w.x+texture2D(map,py)*w.y+texture2D(map,pz)*w.z;
      `,
          )
          .replace(
            'texture2D(lichen,vMapUv*2.3).rgb',
            '(texture2D(lichen,px*2.3)*w.x+texture2D(lichen,py*2.3)*w.y+texture2D(lichen,pz*2.3)*w.z).rgb',
          )
          .replace(
            '#include <normal_fragment_maps>',
            `
        vec3 tangentDetail=getTangentFrame(-vViewPosition,normal,px)*vec3(texture2D(normalMap,px).xy*2.-1.,0.)*w.x
        +getTangentFrame(-vViewPosition,normal,py)*vec3(texture2D(normalMap,py).xy*2.-1.,0.)*w.y
        +getTangentFrame(-vViewPosition,normal,pz)*vec3(texture2D(normalMap,pz).xy*2.-1.,0.)*w.z;
        normal=normalize(normal+tangentDetail*normalScale.x);
      `,
          )
    }
  }
  soil.color.setRGB(2.81, 3.72, 1.91)
  soil.normalScale.setScalar(0.65)
  soil.onBeforeCompile = (shader) => {
    shader.uniforms.lichen = { value: moss.map }
    shader.fragmentShader =
      'uniform sampler2D lichen;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
     #include <map_fragment>
     vec3 litter=texture2D(lichen,vMapUv*1.5).rgb;
     diffuseColor.rgb=mix(diffuseColor.rgb,litter*vec3(.36,.54,.12),smoothstep(.035,.20,litter.g)*.68);
    `,
      )
  }
  cliff.color.setScalar(1.6)
  lip.color.setScalar(2.05)
  moss.vertexColors = false
  relief.wrapS = relief.wrapT = T.RepeatWrapping
  return { lip, cliff, soil, moss, relief }
}

// Planar projections per face keep the texture scale in metres around the bend.
export function dressPortal(geo: T.BufferGeometry, hero: boolean) {
  if (hero) {
    // Split every edge equally so both adjoining strips have exactly
    // the same vertices. Erode in world space to keep the joins closed.
    for (const name of ['position', 'color']) {
      const src = geo.getAttribute(name)
      const data = new Float32Array(src.count * 12)
      let off = 0
      for (let j = 0; j < src.count; j += 3) {
        const a = new T.Vector3().fromBufferAttribute(src, j),
          b = new T.Vector3().fromBufferAttribute(src, j + 1),
          c = new T.Vector3().fromBufferAttribute(src, j + 2)
        const ab = a.clone().lerp(b, 0.5),
          ac = a.clone().lerp(c, 0.5),
          bc = b.clone().lerp(c, 0.5)
        for (const v of [a, ab, ac, ab, b, bc, ac, bc, c, ab, bc, ac]) {
          v.toArray(data, off)
          off += 3
        }
      }
      geo.setAttribute(name, new T.BufferAttribute(data, 3))
    }
    const positions = geo.getAttribute('position')
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i),
        y = positions.getY(i),
        z = positions.getZ(i)
      const wear =
        (1 - smooth(-z, 76, 81) + smooth(-z, 318, 323)) *
        0.102 *
        smooth(y, -0.3, 2.6) *
        (1 - smooth(-z, 92, 96) + smooth(-z, 304, 308))
      const r =
        wear * (Math.sin(x * 3.7 + y * 1.6) * Math.cos(z * 3.1) + 0.53 * Math.cos(z * 6.3 + y * 5.7))
      positions.setXYZ(i, x + 0.8 * r, y + r * Math.sin(x * 3.4 - z), z - r)
    }
    geo.computeVertexNormals()
    toCreasedNormals(geo, 1.32)
  }
  const p = geo.getAttribute('position'),
    n = geo.getAttribute('normal'),
    col = geo.getAttribute('color')
  const uv = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const nx = Math.abs(n.getX(i)),
      ny = Math.abs(n.getY(i)),
      nz = Math.abs(n.getZ(i))
    uv.push((nx > nz ? z : x) / 10, (ny > Math.max(nx, nz) ? (nx > nz ? x : z) : y) / 10)
    const shade =
      col.getX(i) * (0.74 + 0.22 * Math.sin(x * 0.44 + y * 0.31 + z * 0.25) + 0.18 * smooth(y, 2, 7))
    const moss = smooth(y, 12, 29) * (0.54 + 0.39 * Math.sin(x * 0.7 + z * 0.15))
    col.setXYZ(i, shade * (1 - moss * 0.92), shade * (1 - moss * 0.66), shade * 0.94 * (1 - moss * 0.97))
  }
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
}
