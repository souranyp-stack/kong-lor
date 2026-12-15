import * as T from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { toSun } from './daylight.ts'

export type Part = T.Mesh<T.BufferGeometry, T.Material>
// Keep the source glTFs intact. Resolve their relative buffers and texture
// references through Vite so production can fingerprint each dependency.
const scans = import.meta.glob(
  [
    '../public/models/vegetation/{calathea_orbifolia_01,fern_02,pachira_aquatica_01,root_cluster_01,island_tree_01,island_tree_02}/**/*.{bin,gltf,jpg}',
    '../public/models/rocks/{rock_moss_set_01,rock_moss_set_02,rock_face_01}/**/*.{bin,gltf,jpg}',
  ],
  { eager: true, query: '?url', import: 'default' },
) as Record<string, string>
export async function scan(loader: GLTFLoader, name: string) {
  const dir = '../public/models/' + (name.startsWith('rock') ? 'rocks/' : 'vegetation/') + name + '/'
  const json = await (await fetch(scans[dir + name + '_2k.gltf'])).json()
  for (const file of [...json.buffers, ...json.images]) {
    const url = scans[dir + file.uri]
    if (!url) throw new Error('Missing scan dependency ' + file.uri)
    file.uri = new URL(url, document.baseURI).href
  }
  // Each root is a separate specimen laid out on a sample grid.
  const { scene } = await loader.parseAsync(JSON.stringify(json), '')
  const parts: Part[] = []
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    if (name.startsWith('island_tree_')) {
      const label = o.material.name
      o.material.name = label.endsWith('leaves') ? 'crown' : label.endsWith('branches') ? 'twigs' : 'bark'
      o.material.transparent = false
      o.material.depthWrite = true
    }
    parts.push(o as Part)
  })
  return parts
}

export function foliage(clock: { value: number }, day: { value: number }, msaa: boolean) {
  const depths = new Map<T.Material, T.MeshDepthMaterial>()
  return (mesh: Part, species = 'crown') => {
    // Angular frequency and flex by leaf habit. Branch tips move more
    // than the older growth. Shadow vertices follow the same wind.
    const [rate, flex] = (
      {
        banana: [0.87, 0.012],
        bamboo: [1.72, 0.0036],
        fig: [0.79, 0.003],
        pandanus: [1.48, 0.011],
        rice: [2.26, 0.042],
        tobacco: [1.31, 0.022],
        fern: [1.83, 0.031],
        broadleaf: [0.85, 0.023],
        liana: [1.62, 0.012],
        crown: [0.94, 0.019],
      } as Record<string, number[]>
    )[species]
    const modeled = ['bamboo', 'pandanus', 'rice', 'tobacco', 'fig', 'banana'].includes(species)
    const m = mesh.material as T.MeshStandardMaterial
    if (depths.has(m)) {
      mesh.customDepthMaterial = depths.get(m)
      return
    }
    m.side = T.DoubleSide
    m.alphaToCoverage = msaa && m.alphaTest > 0
    if (m.alphaTest) m.alphaTest = 0.41
    if (m.map) m.map.anisotropy = 4
    const depth = new T.MeshDepthMaterial({
      depthPacking: T.RGBADepthPacking,
      map: m.map,
      alphaTest: m.alphaTest,
      side: T.DoubleSide,
    })
    depths.set(m, depth)
    mesh.customDepthMaterial = depth
    for (const material of [m, depth]) {
      material.customProgramCacheKey = () => 'foliage-' + species
      material.onBeforeCompile = (shader) => {
        shader.uniforms.windTime = clock
        shader.vertexShader =
          'uniform float windTime;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `
      #include <begin_vertex>
      vec3 at=(instanceMatrix*vec4(position,1.)).xyz;
      float localTime=windTime*${rate.toFixed(3)};
      float gust=.62*sin(1.12*localTime+dot(at.xz,vec2(.55,.38)))+
                 .27*sin(2.21*localTime+at.z*.78+at.y*1.7)+.11*sin(4.1*localTime+at.x*4.);
      transformed.xz+=vec2(1.,.42)*gust*clamp(position.y,0.,${modeled ? '8.' : '1.7'})*${flex.toFixed(4)};`,
          )
        if (material === depth) return
        shader.uniforms.leafSun = { value: toSun }
        shader.uniforms.sunlight = day
        shader.fragmentShader =
          'uniform vec3 leafSun;uniform float sunlight;\n' +
          shader.fragmentShader
            .replace(
              '#include <map_fragment>',
              `
          #include <map_fragment>
          ${
            modeled
              ? `
          float rib=1.-smoothstep(.002,.026,abs(vUv.x-.5));
          float vein=.5+.5*sin(vUv.y*122.-abs(vUv.x-.5)*31.);
          float dust=fract(213.19*sin(dot(floor(vUv*vec2(54.,193.)),vec2(16.23,37.64))));
          float fleck=.5+.5*sin(vUv.x*61.+2.2*sin(vUv.y*11.+vUv.x*4.));
          float oldTip=smoothstep(.73,1.11,vUv.y+.12*fleck+.06*dust);
          diffuseColor.rgb*=.84+.19*dust+.13*fleck;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.124,.024),.58*oldTip);
          float fibre=sin(261.*vUv.x+vUv.y*5.+.95*vein);
          diffuseColor.rgb*=1.+.088*fibre*(1.-smoothstep(.002,.034,fwidth(vUv.x)));

          ${
            species === 'tobacco' || species === 'rice'
              ? `
          diffuseColor.rgb*=.67+.36*vUv.y;
          `
              : ''
          }
          diffuseColor.rgb*=.91+.086*vein+.32*rib;
          diffuseColor.rgb*=1.-.22*smoothstep(.42,.5,abs(vUv.x-.5));
          `
              : ''
          }
          `,
            )
            .replace(
              '#include <roughnessmap_fragment>',
              `
          #include <roughnessmap_fragment>
          roughnessFactor=mix(.32,.59,gl_FrontFacing?1.:0.);
          `,
            )
            .replace(
              '#include <opaque_fragment>',
              `
        vec3 wn=transformDirectionByInverseViewMatrix(normal,viewMatrix);
        float through=max(0.,-dot(wn,leafSun));
        float towards=pow(max(0.,dot(normalize(vViewPosition),-mat3(viewMatrix)*leafSun)),3.);
        outgoingLight*=mix(vec3(.39,.49,.32),vec3(1.),smoothstep(-.65,.32,wn.y));
        outgoingLight+=diffuseColor.rgb*vec3(1.,1.13,.50)*through*(.37+.82*towards)*sunlight;
        float wax=pow(max(0.,dot(wn,normalize(leafSun+transformDirectionByInverseViewMatrix(normalize(vViewPosition),viewMatrix)))),32.);
        outgoingLight+=vec3(.023,.03,.016)*wax*sunlight*(1.-smoothstep(-.2,.51,wn.y));
        #include <opaque_fragment>`,
            )
      }
    }
  }
}

export function limestone(parts: Part[], grain: T.Texture, relief: T.Texture) {
  const materials = new Set(parts.map((p) => p.material as T.MeshStandardMaterial))
  for (const m of materials) {
    if (m.map) m.map.anisotropy = 4
    m.customProgramCacheKey = () => 'riverstone'
    m.onBeforeCompile = (shader) => {
      shader.uniforms.grain = { value: grain }
      shader.uniforms.relief = { value: relief }
      shader.vertexShader =
        'varying vec3 rock,rockPoint;uniform sampler2D relief;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
      #include <begin_vertex>
      vec2 geology=position.xy+position.z*vec2(.42,.72);
      float h=texture2D(relief,geology*.65).r;
      float fracture=texture2D(relief,geology*2.87+.37).r;
      transformed+=normal*((h-.5)*.052-.021*smoothstep(.64,.94,fracture));
      rockPoint=(instanceMatrix*vec4(transformed,1.)).xyz; rock=vec3(geology,rockPoint.y);`,
        )
      shader.fragmentShader =
        'varying vec3 rock,rockPoint; uniform sampler2D grain,relief;\n' +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `
       #include <map_fragment>
       // World-space mineral inclusions retain their size on long slabs.
       vec3 face=normalize(cross(dFdx(rockPoint),dFdy(rockPoint)));
       vec3 w=pow(abs(face),vec3(3.));w/=max(.001,dot(w,vec3(1.)));
       vec3 rp=rockPoint*.46;
       vec3 grains=texture2D(grain,rp.xy).rgb*w.z+texture2D(grain,rp.zy).rgb*w.x+texture2D(grain,rp.xz).rgb*w.y;
       vec2 stoneUV=rp.xy+rp.z*vec2(.628,.846);
       float wet=1.-smoothstep(.018,.43,rock.z-grains.g*.54);
       float mineral=texture2D(relief,stoneUV*9.34).r;
       vec3 crust=texture2D(grain,stoneUV*2.17+grains.rg*.14).rgb;
       float colony=texture2D(relief,stoneUV*.41+.33*grains.rg).r;
       float shrub=smoothstep(.715,1.05,.87*colony+.13*face.y+.51*grains.g+crust.g);
       float fleck=smoothstep(.72,.942,mineral);
       float value=dot(diffuseColor.rgb,vec3(.25,.61,.14));
       vec3 base=mix(diffuseColor.rgb,vec3(value)*vec3(.97,.91,.86),.57);
       base*=.48+1.56*grains.r+1.19*crust.r;
       diffuseColor.rgb=mix(base,crust*vec3(.42,.72,.22),shrub*.86);
       diffuseColor.rgb+=vec3(.19,.17,.151)*fleck*(1.-shrub*.79);
       diffuseColor.rgb*=mix(vec3(.66+.53*mineral),vec3(.19,.26,.23)+grains*.48,wet);
      `,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `
       #include <roughnessmap_fragment>
       roughnessFactor=mix(roughnessFactor,.29+grains.g*.41,wet);
      `,
          )
          .replace(
            '#include <normal_fragment_maps>',
            `
       #include <normal_fragment_maps>
       vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
       vec3 u=cross(dy,normal),v=cross(normal,dx);
       float det=dot(dx,u);
       float h=.008*texture2D(relief,stoneUV*1.7).r+.0016*mineral;
       normal=normalize(normal+sign(det)*(u*dFdx(h)+v*dFdy(h))/max(1.e-10,abs(det)));
      `,
          )
    }
  }
}

// Complementary coverage masks soften LOD transitions without transparent
// sorting. The mirror and depth passes always use the complete proxy.
export function transition(m: T.Material, detail: boolean, range: number, station: { value: number }) {
  const previous = m.onBeforeCompile,
    key = m.customProgramCacheKey()
  m.customProgramCacheKey = () => key + '|bank' + detail
  m.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer)
    shader.uniforms.station = station
    shader.vertexShader =
      'uniform float station; varying float fadeOut;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      fadeOut=smoothstep(${range - 10}.,${range}.,-instanceMatrix[3].z-station);
      #include <project_vertex>`,
      )
    shader.fragmentShader =
      'varying float fadeOut;\n' +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `
      #include <clipping_planes_fragment>
      if(cameraPosition.y>0.){
        float sampleLod=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(sampleLod ${detail ? '<' : '>='} fadeOut)discard;
      }`,
      )
  }
}
