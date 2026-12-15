import * as T from 'three'
import type { Quality } from './daylight.ts'
import { fitEngine, stripStockMotor } from './engine.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Preserve the original Tripo atlas. Add metre-scale grain only to timber,
// turning the grain across each thwart and keeping it off the stern motor.
const detail = import.meta.glob(
  '../public/textures/wood/weathered_brown_planks/*_{diff,nor_gl}_{1k,2k,4k}.jpg',
  { eager: true, query: '?url', import: 'default' },
) as Record<string, string>

export async function dressBoat(boat: T.Group, quality: Quality, daylight: { value: number }) {
  const mobile = quality === 'mobile'
  const loader = new T.TextureLoader()
  const [wood, relief] = await Promise.all(
    ['diff', 'nor_gl'].map(async (kind) => {
      const path = Object.keys(detail).find((k) =>
        k.endsWith(
          '_' +
            kind +
            (mobile ? '_1k.jpg' : quality === 'hero' || quality === 'cinema' ? '_4k.jpg' : '_2k.jpg'),
        ),
      )!
      const tex = await loader.loadAsync(detail[path])
      tex.wrapS = tex.wrapT = T.RepeatWrapping
      tex.anisotropy = mobile ? 4 : 8
      return tex
    }),
  )
  wood.colorSpace = T.SRGBColorSpace
  boat.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    stripStockMotor(obj.geometry)
    const mat = obj.material as T.MeshStandardMaterial
    for (const t of [mat.map, mat.normalMap, mat.roughnessMap]) if (t) t.anisotropy = mobile ? 4 : 8
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { wood: { value: wood }, relief: { value: relief }, daylight })
      shader.vertexShader =
        'varying vec3 plank;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nplank=position;',
        )
      shader.fragmentShader =
        `
    uniform sampler2D wood, relief;
    uniform float daylight;
    varying vec3 plank;
   ` +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `
    #include <map_fragment>
    float y=plank.y;
    float z=abs(plank.z);
    float timber=1.-(1.-smoothstep(-3.42,-3.04,plank.x))*smoothstep(.45,.55,y);
    float across=min(abs(plank.x-1.086),min(abs(plank.x+.65),abs(plank.x+2.12)));
    bool bench=across<.17 && y>.29 && y<.39 && z<.407;
    float crossGrain=plank.x<0.?plank.x+(plank.x< -1.5 ? 2.12 : .65):plank.x-1.086;
    vec2 grainUV=bench ? vec2(plank.z*.64+.45,crossGrain*.29+.044)
                       : vec2(plank.x*.58,plank.z*.46+smoothstep(.24,.40,z)*sign(plank.z)*max(0.,y-.19)*.49+.46);
    if(plank.x>2.70 && plank.x<2.80 && y<.47 && z<.29) grainUV=vec2(y,plank.z)*.49;
    vec3 fiber=texture2D(wood,grainUV).rgb;
    float patches=texture2D(wood,plank.xz*vec2(.42,.88)+y*.33).g;
    float wet=clamp(1.-smoothstep(.09,.255,y+.42*(patches-.075))
                  +.81*smoothstep(.086,.163,patches)+.19,0.,1.)*timber;
    float joint=1.-smoothstep(.0,.046,abs(across-.15));
    float shade=1.-.32*joint*(1.-smoothstep(.12,.28,y));
    shade*=1.-.38*(1.-smoothstep(.15,.38,y))*smoothstep(.12,.35,z);
    vec3 patina=clamp(fiber/vec3(.123,.078,.045),.18,2.05);
    diffuseColor.rgb*=mix(vec3(1.),mix(vec3(1.),patina,.56)*shade*vec3(.87,.79,.76),timber);
    diffuseColor.rgb*=1.-.55*wet;
   `,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `
    #include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor,.20+.16*patina.g,wet);
   `,
          )
          .replace(
            '#include <normal_fragment_maps>',
            `
    #include <normal_fragment_maps>
    vec2 grit=texture2D(relief,grainUV).rg*2.-1.;
    mat3 grainFrame=getTangentFrame(-vViewPosition,normal,grainUV);
    normal=normalize(normal+grainFrame*vec3(grit*timber*(.59-.35*wet),0.));
   `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
    // Broad reflected sky slivers on damp upward-facing cuts.
    vec3 ray=transformDirectionByInverseViewMatrix(reflect(-normalize(vViewPosition),normal),viewMatrix);
    float film=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
    outgoingLight+=daylight*vec3(.53,.67,.71)*wet*wet*(.045+.54*film)*smoothstep(.06,.58,ray.y);
    #include <opaque_fragment>
   `,
          )
    }
  })
  fittings(boat)
  fitEngine(boat, quality)
}

// Deck heights are measured on the decoded mesh. Set the heads just into
// the wood, with a single draw for all peened fasteners and the bow eye.
function fittings(boat: T.Group) {
  const iron: T.BufferGeometry[] = []
  function pin(x: number, y: number, z: number, r = 0.012) {
    iron.push(new T.SphereGeometry(r, 12, 6).scale(1, 0.48, 1).translate(x, y, z))
  }
  for (const side of [-1, 1]) {
    for (const x of [1.003, 1.178]) pin(x, 0.338, side * 0.341)
    for (const x of [2.84, 3.32, 3.69])
      pin(x, 0.49 + (x - 2.9) * 0.054, side * (0.205 - (x - 2.84) * 0.118), 0.009)
  }
  iron.push(new T.TorusGeometry(0.042, 0.009, 10, 28).rotateY(Math.PI / 2).translate(3.72, 0.573, 0))
  iron.push(new T.CylinderGeometry(0.026, 0.03, 0.035, 12).translate(3.72, 0.537, 0))
  boat.add(
    new T.Mesh(
      mergeGeometries(iron),
      new T.MeshStandardMaterial({ color: 0x594533, metalness: 0.54, roughness: 0.57 }),
    ),
  )
  // A loose hand-laid painter passes through the eye and rests on the foredeck.
  const points = [
    new T.Vector3(3.83, 0.553, 0.033),
    new T.Vector3(3.72, 0.562, 0.008),
    new T.Vector3(3.56, 0.54, -0.019),
  ]
  for (let i = 0; i <= 88; i++) {
    const a = (i * Math.PI) / 16,
      r = 0.148 - i * 0.00062
    const x = 3.28 + r * Math.cos(a),
      z = 0.017 + (r - 0.028) * Math.sin(a)
    points.push(new T.Vector3(x, 0.499 + (x - 2.9) * 0.054 + 0.0015 * Math.sin(a * 3), z))
  }
  const line = new T.TubeGeometry(new T.CatmullRomCurve3(points), 360, 0.009, 10, false)
  const colors = []
  const uv = line.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) {
    const twist = uv.getX(i) * 248 + uv.getY(i) * 3
    const fiber = 0.65 + 0.26 * Math.sin(twist * Math.PI * 2) + 0.08 * Math.sin(twist * Math.PI * 4)
    colors.push(fiber, fiber * 0.94, fiber * 0.85)
  }
  line.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  boat.add(
    new T.Mesh(
      line,
      new T.MeshStandardMaterial({ color: 0xbba278, vertexColors: true, roughness: 0.95 }),
    ),
  )
}
