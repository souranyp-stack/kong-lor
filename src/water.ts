import {
  PlaneGeometry,
  Matrix4,
  ShaderMaterial,
  Vector3,
  DataTexture,
  RGBAFormat,
  FloatType,
  TextureLoader,
  RepeatWrapping,
  UniformsLib,
  LinearMipmapLinearFilter,
} from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import current from '../public/textures/water/river_current_nor_gl_1k.png?url'
import ripple from '../public/textures/water/river_ripples_nor_gl_1k.png?url'
import { swell, type RidePose } from './motion.ts'
import { riverFlow } from './riverFlow.ts'
import { shore } from './valley.ts'
import { waterY, center } from './route.ts'

import { splits, toSun, type Quality } from './daylight.ts'

// Continuous river. A lookup along the route follows both shallow shelves.
export async function makeWater(quality: Quality) {
  const loader = new TextureLoader()
  const [long, short] = await Promise.all([current, ripple].map((url) => loader.loadAsync(url)))
  for (const t of [long, short]) {
    t.wrapS = t.wrapT = RepeatWrapping
    t.anisotropy = quality === 'cinema' ? 8 : 2
  }
  const table = new Float32Array(640 * 4)
  for (let i = 0; i < 640; i++) {
    const s = i - 80
    table.set([center(s), shore(s, -1), shore(s, 1), 0], 4 * i)
  }
  const banks = new DataTexture(table, 640, 1, RGBAFormat, FloatType)
  banks.needsUpdate = true
  const cinema = quality === 'cinema'
  const obstacles: Vector3[] = []
  const plane = new Reflector(new PlaneGeometry(140, 560, cinema ? 420 : 180, cinema ? 1500 : 500), {
    textureWidth: 768,
    textureHeight: 432,
    multisample: 0,
    clipBias: 0,
    shader: {
      name: 'Hin Boun river',
      uniforms: {
        ...UniformsLib.lights,
        ...UniformsLib.fog,
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        hull: { value: new Vector3() },
        lightLevel: { value: 1 },
        scan: { value: 0 },
        sunDir: { value: toSun },
        limits: { value: new Vector3().fromArray([...splits[quality], 0, 0]) },
        slow: { value: long },
        fast: { value: short },
        bank: { value: banks },
        phase: { value: 0 },
        waves: { value: swell },
        power: { value: 0 },
        entry: { value: 0 },
        flow: { value: null },
        fishImage: { value: null },
        hasFish: { value: false },
        below: { value: null },
        belowZ: { value: null },
        vp: { value: new Matrix4() },
        invVp: { value: new Matrix4() },
      },
      vertexShader: `
        #include <common>
        #include <shadowmap_pars_vertex>
        uniform mat4 textureMatrix;
        uniform vec3 hull;
        uniform float power;
        uniform float phase;
        uniform vec4 waves[3];
        varying vec4 reflection;
        varying vec2 world; varying float surfaceY;
        void main() {

          world=(modelMatrix*vec4(position,1.)).xz;
          // Concentrate the continuous mesh at the waterline without
          // attaching a separate wake sheet or leaving a seam at its edge.
          vec2 delta=world-hull.xy;
          vec2 focus=delta*vec2(.11,.075);
          vec2 squeeze=.79*delta*exp(-focus*focus);
          world-=squeeze;
          reflection=textureMatrix*vec4(position.xy+vec2(-squeeze.x,squeeze.y),position.z,1.);
          float height=0.; vec2 offset=vec2(0.);
          for(int i=0;i<3;i++){
            vec4 wave=waves[i];
            float angle=dot(wave.yz,world)+wave.w*phase;
            height+=wave.x*sin(angle);
            offset+=.72*wave.x*normalize(wave.yz)*cos(angle);
          }
          world+=offset;
          vec2 dir=vec2(cos(hull.z),-sin(hull.z));
          vec2 rel=world-hull.xy;
          float aft=2.55-dot(rel,dir);
          float edge=abs(dot(rel,vec2(-dir.y,dir.x)))-.22-.352*max(0.,aft);
          height+=.041*power*smoothstep(0.,.9,aft)*(1.-smoothstep(2.,14.,aft))
                 *exp(-abs(edge)*2.6)*cos(edge*8.);
          float shoulder=abs(dot(rel,vec2(-dir.y,dir.x)));
          float peel=shoulder-(.13+.33*(1.-exp(-max(0.,aft)*1.7))+.075*aft);
          float bowRun=smoothstep(-.28,.28,aft)*(1.-smoothstep(.51,3.64,aft));
          height+=power*bowRun*.094*exp(-peel*peel*24.)*smoothstep(.1,.33,shoulder);
          surfaceY=height;
          vec4 worldPosition=vec4(world.x,height,world.y,1.);
          vec3 transformedNormal=normalMatrix*normal;
          #include <shadowmap_vertex>
          gl_Position=projectionMatrix*viewMatrix*worldPosition;
        }`,
      fragmentShader: `
        #include <common>
        #include <packing>
        #include <shadowmap_pars_fragment>
        #include <fog_pars_fragment>
        uniform sampler2D tDiffuse,fishImage;
        uniform bool hasFish;
        uniform vec3 hull,limits,sunDir;
        uniform float scan, lightLevel, phase, power, entry;
        uniform vec4 waves[3];
        uniform sampler2D slow,fast,bank,flow;
        #ifdef CINEMA
          uniform sampler2D below,belowZ;
          uniform mat4 vp,invVp;

          vec3 unprojectBed(vec2 screen){
            vec4 p=invVp*vec4(screen*2.-1.,texture2D(belowZ,screen).r*2.-1.,1.);
            return p.xyz/p.w;
          }
        #endif
        // Blend staggered advections before the local flow stretches the detail.
        vec2 transport(sampler2D tex,vec2 p,vec2 velocity,float clock){
          float u=fract(clock),v=fract(clock+.5);
          return mix(texture2D(tex,p-u*velocity).rg,texture2D(tex,p-v*velocity).rg,abs(2.*u-1.))-.5;
        }
        vec2 drip(vec2 p,float t){
          vec2 cell=floor(p);
          vec3 seed=fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973));
          seed+=dot(seed,seed.yzx+33.33);
          seed=fract((seed.xxy+seed.yzz)*seed.zyx);
          vec2 r=fract(p)-(.33+.34*seed.xy);
          float age=fract(t*.39+seed.z),rad=length(r);
          float crest=rad-age*.38;
          return r/max(.0001,rad)*sin(crest*165.)*exp(-abs(crest)*38.)
                *(1.-smoothstep(.23,.31,rad))*smoothstep(0.,.09,age)*(1.-age);
        }
        // Sub-centimetre bubbles in hull foam. The seed fixes the centre
        // and radius within each cell, while the current warps the lattice.
        float beads(vec2 p){
          vec2 id=floor(p);
          vec3 seed=fract(id.xyx*vec3(.1031,.1030,.0973));
          seed+=dot(seed,seed.yzx+33.33);
          seed=fract((seed.xxy+seed.yzz)*seed.zyx);
          vec2 q=fract(p)-.5+.53*(seed.xy-.5);
          float r=length(q)-(.046+.189*seed.z);
          return (.46+.54*seed.z)*(1.-smoothstep(.0,.083,abs(r))+.28*(1.-smoothstep(-.01,.04,r)));
        }
        float hashBubble(vec2 cell){
          vec3 q=fract(cell.xyx*vec3(.1031,.1030,.0973));
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        float foamNoise(vec2 uv){
          vec2 p=floor(uv),f=fract(uv);
          f=f*f*(3.-2.*f);
          return mix(mix(hashBubble(p),hashBubble(p+vec2(1,0)),f.x),
                     mix(hashBubble(p+vec2(0,1)),hashBubble(p+1.),f.x),f.y);
        }
        float dielectric(float c){
          float ct=sqrt(1.-(1.-c*c)/(1.33*1.33));
          vec2 a=vec2(c,1.33*c),b=vec2(1.33*ct,ct);
          vec2 r=(a-b)/(a+b);
          return .5*dot(r,r);
        }
        varying vec4 reflection;
        varying vec2 world; varying float surfaceY;
        void main() {
          vec2 relative=world-hull.xy;
          vec2 axis=vec2(cos(hull.z),-sin(hull.z));
          vec2 local=vec2(dot(relative,axis),dot(relative,vec2(-axis.y,axis.x)));
          // Keep the plane out of the open hull, inside its immersed footprint.
          if(length((local+vec2(.12,0.))/vec2(2.52,.32))<1.) discard;
          vec2 uv=reflection.xy/reflection.w;
          float d=length(cameraPosition.xz-world);
          float station=clamp(80.-world.y,0.,638.);
          vec3 shore=mix(texelFetch(bank,ivec2(int(station),0),0).rgb,
            texelFetch(bank,ivec2(int(station)+1,0),0).rgb,fract(station));
          float dx=world.x-shore.x;
          float shallow=1.-smoothstep(0.,4.2,(dx<0.?shore.y:shore.z)-abs(dx));
          vec4 field=texture2D(flow,vec2((world.x+48.)/96.,(32.-world.y)/512.));
          vec2 current=(field.rg*255.-128.)/127.;
          vec2 a=transport(slow,world*.091+vec2(.006,.013)*phase,current*.39,phase*.229);
          vec2 b=transport(fast,world*.41+vec2(-.037,.015)*phase,current*1.17,phase*.351);
          vec2 capillary=texture2D(fast,mat2(.74,1.21,-1.21,.74)*world+vec2(.09,-.037)*phase).rg-.5;
          float breeze=.5+.25*sin(.94*world.x+world.y*.84+.75*phase+3.*a.x)
                               +.25*cos(world.x*.51-.68*world.y+.46*phase);
          float rough=.83+.19*lightLevel+.86*field.a+1.59*field.b+.56*breeze;
          vec2 slope=(a+.83*b+.36*capillary)*rough;
          // Short transverse wave trains and stationary crests over obstructions.
          vec2 along=normalize(current+vec2(0.,-.015));
          float wind=dot(world,vec2(.9,7.4))+.82*phase+5.*a.x;
          slope+=along*(.023*sin(wind+2.*sin(.52*world.x+.31*world.y))+.018*sin(wind*1.67+7.*b.y-phase*2.6))*(.54+breeze);
          slope+=vec2(capillary.y,capillary.x)*(.49+.68*breeze);
          // Break up long bands with shorter, oblique capillary trains.
          vec2 fine=texture2D(fast,mat2(1.82,-1.51,1.51,1.82)*world+vec2(-.12,.17)*phase+a*.24).rg-.5;
          slope+=fine*(.25+.58*breeze)*rough;
          slope+=along*field.b*.144*cos(16.*field.b+2.*a.y);
          if(lightLevel<1. && d<28.){
            slope+=(1.-lightLevel)*(.22*drip(world*.67,phase)+.18*drip(world*.38+13.1,phase+.82));
          }
          for(int i=0;i<3;i++){
            vec4 wave=waves[i];
            slope-=wave.yz*wave.x*cos(dot(wave.yz,world)+wave.w*phase)*2.6;
          }
          // Bow pressure spreads into two diverging arms. Distort both their
          // crest and reflected image with the short natural river ripples.
          float aft=2.48-local.x;
          float lateral=abs(local.y);
          float run=max(aft,0.);
          // Let low-frequency turbulence bend the arms. Fine-scale flecks
          // break up the foam independently of the pressure waves.
          vec2 eddy=texture2D(slow,local*vec2(.18,.31)+vec2(.39*phase,0.)).rg-.5;
          float edge=.20+run*.35355+.125*(1.-exp(-run));
          float drift=dot(eddy,vec2(.86,.65))*(.6+.33*run)+.035*sin(3.*aft+phase*4.);
          float chord=lateral-edge+drift+.42*slope.x+.17*slope.y;
          float strength=power*smoothstep(-.15,.48,aft)*(1.-smoothstep(3.,15.,aft));
          float width=.104+.023*run;
          float crest=exp(-pow(abs(chord)/width,2.))*strength;
          float ripples=(sin(13.*chord+.7*sin(phase*3.6-aft))+.49*sin(7.*aft+chord*17.-phase*2.1))
              *exp(-abs(chord)*1.96)*strength;
          float bow=length(vec2((local.x-1.92)*.7,local.y));
          float arc=bow-.45+.025*sin(phase*4.-bow*3.);
          float bowWave=power*exp(-abs(arc)*3.4)*smoothstep(1.25,2.35,local.x);
          float ring=sin(arc*26.-phase*4.6)*bowWave;
          // A low pressure ridge clings to the chine before peeling away.
          float chine=lateral-(.4-.014*local.x*local.x)+.35*b.g;
          float transom=max(-local.x-2.85,0.);
          float sternEdge=lateral-.31-.13*transom+.9*eddy.r+.38*slope.y;
          float stern=power*smoothstep(1.15,3.,-local.x)*(1.-smoothstep(.12,2.96,transom))
            *exp(-abs(sternEdge)/(.12+.09*transom));
          float curl=power*smoothstep(-2.9,.9,local.x)*(1.-smoothstep(2.1,2.52,local.x))
            *exp(-abs(chine-.05)*9.);
          // Turbulence is emitted at the current shaft / surface crossing.
          float trail=entry-local.x;
          float washWidth=.235+.137*max(0.,trail);
          float churn=exp(-pow(abs(local.y+.11+.42*a.x+drift*.32)/washWidth,2.))
            *smoothstep(-.22,.12,trail)*(1.-smoothstep(.92,15.8,trail))*power;
          float grain=texture2D(fast,local*vec2(.81,1.72)+vec2(phase*1.82,0.)).r;
          float flecks=smoothstep(.47,.62,grain+.94*b.g+.46*a.r+eddy.x);
          vec2 across=vec2(-axis.y,axis.x);
          slope+=across*sign(local.y)*(.42*ripples+.15*crest+.18*curl);
          float peel=lateral-(.13+.33*(1.-exp(-run*1.7))+.075*aft)+.17*b.x;
          float pressure=power*smoothstep(-.28,.28,aft)*(1.-smoothstep(.51,3.64,aft))*exp(-peel*peel*24.);
          slope+=(across*sign(local.y)+axis*.41)*pressure*clamp(6.4*peel,-.64,.64);
          slope+=axis*(.34*ring+.22*ripples);
          slope+=stern*(eddy*1.9+vec2(.04,.045)*sin(sternEdge*35.-phase*3.));
          slope+=churn*(vec2(grain,b.x+.5)-.5)*1.45;
          // Use the smallest cascade covering this part of the river.
          float sunlit=1.;
          #if NUM_DIR_LIGHT_SHADOWS > 0
            DirectionalLightShadow sun;float previous=0.;float fade=1.; float edgeFar;
            #pragma unroll_loop_start
            for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
              sun=directionalLightShadows[ i ];
              edgeFar=limits[ UNROLLED_LOOP_INDEX ];
              fade=smoothstep(previous*.96,previous*1.04+.0001,reflection.w)*(1.-smoothstep(edgeFar*.96,edgeFar*1.04,reflection.w));
              if(fade>0.)sunlit-=fade*(1.-getShadow(directionalShadowMap[ i ],sun.shadowMapSize,
                sun.shadowIntensity,sun.shadowBias,sun.shadowRadius,vDirectionalShadowCoord[ i ]));
              previous=limits[ UNROLLED_LOOP_INDEX ];
            }
            #pragma unroll_loop_end
          #endif
          sunlit=mix(1.,sunlit,lightLevel);
          vec3 surface=vec3(world.x,surfaceY,world.y);
          vec3 viewDir=normalize(cameraPosition-surface);
          vec3 n=normalize(vec3(slope.x*.62,1.,slope.y*.62));
          float nv=max(.001,dot(n,viewDir));
          float fresnel=dielectric(nv);
          // Capillary normals bias the far field towards face-on rays.
          // Restore the grazing response of the unresolved wave footprint.
          float horizonWeight=1.-smoothstep(.038,.34,viewDir.y);
          fresnel=mix(fresnel,max(fresnel,dielectric(max(.01,viewDir.y))),.59*horizonWeight*lightLevel);
          // Perturb the projected ray more along the vertical axis at grazing incidence.
          // Grazing distortion must not sample beyond the reflected
          // horizon (the unoccluded sky on the back of the clip plane).
          vec2 bend=slope*vec2(.081,.245)*(.61+.54*fresnel);
          float horizon=max(.0001,.59*cameraPosition.y/max(.1,reflection.w));
          bend.y/=sqrt(1.+pow(max(0.,bend.y)/horizon,2.));
          uv+=bend;
          float lod=log2(max(1.,float(textureSize(tDiffuse,0).x)/1500.))
                  +.25+.45*rough+.76*smoothstep(9.,65.,d)+min(length(slope)*3.,1.);
          vec3 reflected=textureLod(tDiffuse,clamp(uv,.001,.999),lod).rgb;
          float lum=dot(reflected,vec3(.2126,.7152,.0722));
          // Shelter belongs to the point on the river. A distant patch
          // under the roof stays dark while the passenger is still in sun.
          float roof=smoothstep(79.,99.,-world.y)*(1.-smoothstep(299.,316.,-world.y));
          float day=lightLevel*(1.-roof);
          float ingress=smoothstep(78.,86.,-world.y)*(1.-smoothstep(106.,118.,-world.y));
          reflected/=1.+max(0.,lum-.38)*.78+ingress*lightLevel*max(0.,lum-.038)*20.;
          reflected*=1.-.15*roof*lightLevel;
          // The reflected view also catches the bright air outside the
          // exit. Limit the veil to rays that clear the aperture.
          float emergence=smoothstep(273.,303.,-cameraPosition.z)*(1.-smoothstep(306.,322.,-cameraPosition.z));
          vec3 rayOut=reflect(-viewDir,n);
          vec3 gate=surface+rayOut*max(0.,(324.+surface.z)/max(.01,-rayOut.z));
          float through=1.-smoothstep(.53,1.08,length((gate.xy-vec2(-11.,2.))/vec2(11.,8.)));
          reflected=mix(reflected,vec3(lum),.85*emergence);
          reflected+=vec3(.68,.71,.69)*emergence*through*smoothstep(0.,.1,rayOut.y)*smoothstep(.02,.34,-rayOut.z);
          vec3 down=refract(-viewDir,n,1./1.33);
          float depth=mix(3.,.13,shallow);
          vec3 bottom=vec3(0.);
          float valid=0.;
          #ifdef CINEMA
            // March toward the refracted intersection and reproject to convergence.
            // Reject silhouettes (gunwale / bank) that hide the submerged texel.
            if(day>0. && d<60.){
              float guess=.12;
              for(int i=0;i<5;i++){
                vec4 test=vp*vec4(surface+down*guess/(-down.y),1.);
                vec2 q=.5+.5*test.xy/max(.001,test.w);
                if(test.w<.001 || any(greaterThan(abs(q-.5),vec2(.5))))break;
                vec3 hit=unprojectBed(q);
                float h=surface.y-hit.y;
                if(h<-.035||h>6.)break;
                valid=(1.-smoothstep(.08,.78,abs(h-guess)))*smoothstep(.0,.05,.5-max(abs(q.x-.5),abs(q.y-.5)));
                bottom=texture2D(below,q).rgb;
                guess=mix(guess,max(.001,h),.82);
              }
              valid*=1.-smoothstep(35.,60.,d);
              depth=mix(depth,guess,valid);
            }
          #endif
          vec3 transmit=exp(-vec3(1.72,.93,1.08)*depth/(-down.y));
          vec3 deep=mix(vec3(.00016,.00036,.00039),mix(vec3(.016,.052,.035),vec3(.033,.108,.092),.5+.25*cos(world.y*.094)+.25*sin(.41*world.x+.1*world.y)),day);
          // Tree-filtered reach on either side of the clearer limestone pools.
          float grove=1.-smoothstep(10.,55.,-world.y)+smoothstep(315.,365.,-world.y);
          deep=mix(deep,vec3(.047,.088,.039),grove*day*.64);
          float channel=smoothstep(.5,2.78,depth);
          deep*=mix(1.,.66+.21*horizonWeight,day*channel);
          deep=mix(deep,vec3(dot(deep,vec3(.21,.72,.07))),.095*day);
          vec3 body=deep*(.58+.42*sunlit)*(1.+.92*a.y+.39*b.x+.013*sin(wind+.87*sin(phase+world.x*2.8)));
          float alpha=1.;
          #ifdef CINEMA
            body=mix(body,bottom,transmit*valid*day*(1.-.83*churn));
            fresnel*=mix(1.,smoothstep(.0,.045,depth),valid);
          #else
            alpha=1.-transmit.g*(1.-fresnel)*day*.76;
          #endif
          if(hasFish && day>.01 && d<23.){
            vec2 size=vec2(textureSize(fishImage,0));
            vec2 st=gl_FragCoord.xy/size;
            vec2 lateral=normalize(vec2(viewMatrix[0].x,viewMatrix[2].x));
            vec2 shift=vec2(dot(n.xz,lateral),dot(n.xz,vec2(-lateral.y,lateral.x)));
            // The ripple bends the silhouette before the reflected canopy
            // and surface glints are layered over it.
            vec2 offset=shift*vec2(.029,.035)/max(1.,d);
            vec2 tap=(.68+min(.74,length(shift)*9.))/size;
            vec4 fish=texture2D(fishImage,st+offset)*.56;
            fish+=.22*(texture2D(fishImage,st+offset+tap)+texture2D(fishImage,st+offset-tap));
            float visible=fish.a*day*(1.-smoothstep(12.,23.,d))*(1.-.8*churn);
            vec3 pigment=fish.rgb/max(.001,fish.a)*(.54+.46*sunlit);
            body=mix(body,pigment+.13*deep,visible);
            alpha=mix(alpha,1.,visible);
          }
          vec3 river=mix(body,reflected,fresnel);
          // Trowbridge-Reitz distribution and Smith masking for the solar disk.
          vec3 halfRay=normalize(viewDir+sunDir);
          float nh=max(0.,dot(n,halfRay)),nl=max(.001,dot(n,sunDir));
          float gloss=.0026+.004*rough+.012*churn;
          float denom=nh*nh*(gloss-1.)+1.;
          float D=gloss/(PI*denom*denom);
          float vis=.5/(nl*sqrt(nv*nv*(1.-gloss)+gloss)+nv*sqrt(nl*nl*(1.-gloss)+gloss));
          river+=sunlit*day*vec3(4.,3.55,2.93)*nl*D*vis*dielectric(dot(halfRay,viewDir));
          // The headlamp travels with the boat. Its broken grazing reflection
          // is much narrower than the pool of scattered light beneath it.
          float beam=max(.1,local.x-2.84);
          float spread=(local.y+.34-scan*beam)/beam;
          float pool=smoothstep(4.,7.,local.x)*(1.-smoothstep(10.,36.,local.x));
          float streak=exp(-pow(abs(spread+dot(slope,across)*1.94)*12.,2.))
                     *pow(clamp(.61+dot(slope,axis)*5.6,0.,1.6),5.);
          streak*=.26+.97*smoothstep(-.04,.08,capillary.x+.76*b.x+1.4*a.y);
          float sprayHaze=.00031*(1.-exp(-.081*d))*(.81+a.y);
          river+=(1.-lightLevel)*vec3(.83,.98,1.)*(sprayHaze+
             pool*(.012*exp(-spread*spread*9.)+(1.42+.39*field.a)*streak));
          float contact=length((local+vec2(.12,0.))/vec2(3.75,.57));
          river*=.48+.52*smoothstep(.69,1.52,contact);
          river*=1.-.55*exp(-abs(local.x+3.65)*1.2-lateral*2.6);

          // Stretch aerated foam along streamlines. Microbubbles refract a
          // bright rim, with a darker centre in the older propeller wash.
          vec2 fuv=local*vec2(.59,1.38)+vec2(phase*1.92,0.)+eddy*.48;
          vec2 froth=texture2D(fast,fuv).rg-.5;
          float cellular=texture2D(fast,fuv*3.78+froth*.31).r;
          float bubbles=smoothstep(.53,.64,cellular+.69*froth.x);
          float tuft=smoothstep(.48,.625,.57+froth.x+.82*eddy.y+.49*b.x);
          float aerated=(.17+.83*tuft)*(.17+.83*bubbles);
          float frothy=.76*pressure+churn+.59*stern+.45*curl+.52*crest+.26*bowWave;
          river*=1.+(.17+.94*froth.x+.57*froth.y)*frothy;
          river+=day*vec3(.31,.43,.38)*frothy*aerated;
          #ifdef CINEMA
          if(frothy>.002 && d<22.){
            vec2 spin=local*vec2(.91,1.)+vec2(phase*3.3,0.)+.019*froth+.067*eddy;
            float lace=beads(spin*48.)+.61*beads(mat2(55.,67.,-67.,55.)*spin);
            river+=vec3(.62,.81,.79)*day*(.47+.53*sunlit)*frothy*lace*(.064+.26*tuft+.58*bubbles*bubbles);
          }
          #endif
          float foam=churn*(.13+.36*flecks)*bubbles+field.b*.11*flecks+crest*(.041+.29*flecks)+churn*(.083+.37*flecks)
                    +bowWave*(.023+.24*flecks)+curl*(.029+.28*flecks)+stern*(.038+.23*flecks);
          // Advected islands of bubbles left behind after the ballistic spray lands.
          if(frothy>.001){
            // Large foam rafts split into eddies with ragged edges, then
            // break into individual whitecaps and disappearing pin bubbles.
            vec2 wash=vec2(local.x+phase*4.03,local.y+.11);
            wash.y+=.083*sin(wash.x*5.1)+.079*sin(wash.x*3.1+phase);
            vec2 spin=vec2(foamNoise(wash*2.83+phase*.63),foamNoise(wash*3.43-phase*.47))-.5;
            wash+=spin*.32+eddy*.37+.19*froth;
            float patches=foamNoise(wash*vec2(2.9,2.48));
            float island=.43*patches+.29*foamNoise(wash*9.7)+.17*foamNoise(wash*28.)+.11*foamNoise(wash*89.);
            float fizz=foamNoise(wash*123.)-.5;
            float decay=smoothstep(.35,10.,trail);
            float laceWash=smoothstep(.34,.67,island+.17*churn-.24*decay+.18*fizz);
            foam=foam*(1.-.74*churn)+churn*(.17+.98*laceWash)+pressure*(.32+.47*tuft+.36*island);
            foam*=.9+.45*fizz+.32*(island-.5);
            river+=vec3(.41,.52,.49)*day*churn*(.3+fizz)*smoothstep(.13,.57,laceWash);
          }
          river=mix(river,vec3(.74,.89,.85)*(.014+.70*day)*(.55+.45*sunlit),clamp(foam,0.,.94));
          #ifdef FOG_EXP2
            // The planar image already includes air to the reflected object.
            // Add only the missing foreground veil where dark water absorbs it.
            float veil=1.-exp(-fogDensity*fogDensity*d*d);
            river=mix(river,fogColor,veil*(1.-.72*fresnel*(1.-roof)));
          #endif
          gl_FragColor=vec4(river,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  })
  const waterMaterial = plane.material as ShaderMaterial
  const mirror = plane.getRenderTarget().texture
  mirror.generateMipmaps = true
  mirror.minFilter = LinearMipmapLinearFilter
  waterMaterial.lights = plane.receiveShadow = true
  if (cinema) waterMaterial.defines = { CINEMA: 1 }
  waterMaterial.fog = true
  waterMaterial.transparent = true
  waterMaterial.depthWrite = true
  plane.rotation.x = -Math.PI / 2
  plane.position.set(0, waterY, -190)
  const uniforms = (plane.material as ShaderMaterial).uniforms
  return {
    plane,
    obstacles,
    bakeFlow() {
      uniforms.flow.value = riverFlow(obstacles)
    },
    update(pose: RidePose) {
      uniforms.hull.value.set(pose.p.x, pose.p.z, pose.yaw)
      uniforms.lightLevel.value = pose.daylight
      uniforms.phase.value = pose.time
      uniforms.scan.value = pose.scan
      uniforms.power.value = pose.power
      uniforms.entry.value = pose.thrustX
    },
  }
}
