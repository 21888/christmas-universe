import * as THREE from 'three'
import { createAlpineRange } from './alpineRange'
import { createWinterForest } from './winterForest'

function hash(x: number, z: number) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return n - Math.floor(n)
}

function terrainNoise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z)
  const u = THREE.MathUtils.smoothstep(x-i,0,1), v = THREE.MathUtils.smoothstep(z-j,0,1)
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(hash(i,j),hash(i+1,j),u),
    THREE.MathUtils.lerp(hash(i,j+1),hash(i+1,j+1),u),v)
}

function bankDistance(x: number, z: number) {
  const bend = .34 * Math.sin(z*.62) + .16 * Math.sin(z*1.13+1)
  return Math.hypot((x-bend)/3.5, (z-4.3)/9.1) + .06 * Math.sin(z*1.2+x*.55)
}

function groundHeight(x: number, z: number) {
  const d = bankDistance(x,z)
  const land = THREE.MathUtils.smoothstep(d,.91,1.18)
  const side = THREE.MathUtils.smoothstep(Math.abs(x),4,13)
  const drift = terrainNoise(x*.29+4.2,z*.19)
  const fine = terrainNoise(x*.74,z*.47)
  const hill = terrainNoise(x*.10+23.2,z*.082+13.9)
  return -.12 + land*(.045 + .59*drift + .16*fine + side*(1.53*hill+.19)) 
}

const noise = /* glsl */ `
  float hash(vec2 p) {
    vec3 p3 = fract(p.xyx * .1031);
    p3 += dot(p3,p3.yzx+33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float n2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
  }
`

const groundVertex = /* glsl */ `
  varying vec3 vWorld, vNormal;
  varying float vDepth;
  void main() {
    vec4 world = modelMatrix * vec4(position,1.);
    vWorld = world.xyz;
    vNormal = mat3(modelMatrix)*normal;
    vec4 mv = viewMatrix * world;
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`

const groundFragment = /* glsl */ `
  uniform float uTime, uFormation, uScatter, uTheme;
  uniform sampler2D uSnowShadow, uRefMap;
  uniform mat4 uRefMatrix;
  uniform float uRefActive;
  varying vec3 vWorld, vNormal;
  varying float vDepth;
  ${noise}
  float shoreline(vec2 p) {
    float bend = .34*sin(p.y*.62) + .16*sin(p.y*1.13+1.);
    return length(vec2((p.x-bend)/3.5,(p.y-4.3)/9.1)) + .06*sin(p.y*1.2+p.x*.55);
  }
  vec3 lightColor(float theme) {
    vec3 gold = vec3(1.,.59,.22);
    return mix(mix(gold,vec3(1.,.40,.56),smoothstep(.0,.95,theme)),
               vec3(.47,.76,1.1),smoothstep(1.,1.96,theme));
  }
  // Map reflected view rays onto the laced silhouette above the far end of the ice.
  vec3 reflection(vec3 eye, vec2 p) {
    vec3 mirrorRay = reflect(-eye,vec3(0.,1.,0.));
    float planeT = -p.y/min(-.001,mirrorRay.z);
    vec2 tree = vWorld.xy + mirrorRay.xy*planeT;
    float ripple = n2(vec2(p.x*2.1,p.y*26.));
    float glint = n2(p*vec2(13.,42.));
    tree.x += (ripple-.5)*(.16 + .032 * abs(tree.y));
    float h = clamp(tree.y/6.2,0.,1.);
    float zone = smoothstep(-.25,.25,tree.y)*(1.-smoothstep(6.,6.5,tree.y))*step(.0,planeT);
    float r = 2.05*(1.-h)*(.91+.09*cos(tree.y*7.));
    float width = 1.-smoothstep(r*.45,r+.28,abs(tree.x));
    float band = sin(h*29. + .18*sin(uTime*.15)) * r;
    float spiral = exp(-abs(tree.x-band)*9.);
    float pin = pow(n2(tree * vec2(9.,20.) + ripple),5.);
    float stripe = .20 + .80*pow(glint,2.);
    vec3 tint = lightColor(uTheme);
    return tint * zone * (width*(.045 + pin*1.7) + spiral*.46) * stripe * uFormation*(1.-uScatter*.80);
  }
  void main() {
    vec2 p = vWorld.xz;
    float dist = shoreline(p);
    float grain = n2(p*26.);
    float silt = n2(p*2.6);
    float border = dist + (silt-.5)*.055 + (grain-.5)*.014;
    float ice = 1.-smoothstep(.91,1.012,border);
    float drift = n2(p*vec2(1.4,.48) + .95*silt);
    float stipple = n2(p*vec2(31.,18.));
    vec3 viewDir = normalize(cameraPosition-vWorld);
    vec3 normalDir = normalize(vNormal+vec3((drift-.52)*.21,0.,(silt-.5)*.15));
    vec3 moon = normalize(vec3(-.65,.48,-.51));
    float moonlit = max(.08,dot(normalDir,moon));
    vec3 shade = vec3(.009,.021,.044);
    vec3 crest = vec3(.118,.196,.288);
    vec3 snow = mix(shade,crest,clamp(moonlit*(.36+.68*drift)+.032,0.,1.));
    float comb = sin(p.x*11.+p.y*3.+3.3*silt+.9*drift);
    snow *= .80+.18*silt+.16*stipple+.065*comb;
    float dust = pow(stipple,22.)*smoothstep(.34,.8,grain);
    snow += vec3(.20,.30,.34)*dust;
    // Packed frost straddles the uneven lake edge; shore ridges catch grazing light.
    snow += vec3(.043,.075,.079)*exp(-abs(border-1.008)*30.)*(.5+.5*drift);
    float fresnel = pow(1.-max(.0,viewDir.y),3.);
    vec3 frozen = mix(vec3(.006,.019,.028),vec3(.039,.078,.112),fresnel)*(.72+.29*silt+.13*grain);
    vec2 strata = p*vec2(.79,1.24);
    float seam = abs(sin(strata.x + .64*strata.y + n2(strata*.83)*4.3));
    float fracture = (1.-smoothstep(.002,.018+fwidth(seam)*.6,seam)) * smoothstep(.35,.81,drift);
    float fleck = pow(grain,13.)*(.3+.7*silt);
    frozen += vec3(.055,.093,.104)*(fracture*.62+fleck);
    if (uRefActive > .5) {
      vec4 projected = uRefMatrix*vec4(vWorld,1.);
      vec2 uv = projected.xy / max(.0001,projected.w);
      vec2 wobble = vec2(n2(p*vec2(2.2,24.)),n2(p*vec2(1.7,31.)+17.))-.5;
      vec3 mirror = texture2D(uRefMap,clamp(uv+wobble*vec2(.006,.0032),.001,.999)).rgb;
      frozen += mirror*(.22+.19*fresnel)*(.72+.28*stipple);
    } else {
      frozen += reflection(viewDir,p);
    }
    float frost = clamp(1.32*smoothstep(.63,1.,border) * (.32+.70*silt) + .24*smoothstep(.7,.94,drift),0.,.9);
    // Low snow tongues run downwind with softer lee slopes and an icy edge.
    float tongue = .5+.5*sin(p.y*3.2+p.x*1.03+3.9*n2(p*.74)+5.*drift);
    snow *= .74+.36*smoothstep(.14,.84,tongue);
    float shadeMap = texture2D(uSnowShadow,p/80.+.5).r;
    float barkShadow = 1.-.44*exp(-dot((p-vec2(.27,.34))*vec2(.71,.81),(p-vec2(.27,.34))*vec2(.71,.81)));
    vec3 canopyShade = mix(vec3(.35,.48,.56),vec3(1.),shadeMap)*barkShadow;
    vec3 surface = mix(snow*canopyShade,mix(frozen,snow*canopyShade,frost),ice);
    vec3 tint = lightColor(uTheme);
    vec2 gift1=(p-vec2(-1.77,1.43))/vec2(.57,.45);
    vec2 gift2=(p-vec2(1.8,1.73))/vec2(.53,.42);
    vec2 gift3=(p-vec2(-.55,2.10))/vec2(.34,.31);
    float giftShade = max(exp(-dot(gift1,gift1)*1.13),max(exp(-dot(gift2,gift2)),exp(-dot(gift3,gift3))));
    surface *= 1.-.74*giftShade*uFormation*(1.-uScatter);
    surface += tint * exp(-length(p*vec2(1.,.84))*.72) * .14 * uFormation;
    float mist = 1.-exp(-.00053*vDepth*vDepth);
    gl_FragColor = vec4(mix(surface,vec3(.014,.033,.053),mist),1.);
  }
`

const snowVertex = /* glsl */ `
  uniform float uTime, uPixelRatio;
  attribute vec4 seed;
  varying float vIntensity, vDefocus, vTwinkle;
  void main() {
    vec3 p = position;
    float t = uTime*(.13+.28*seed.x);
    p.y = mod(position.y - t,16.)-.13;
    p.x += .87*sin(.31*t+6.28*seed.w);
    p.x += .34*sin(.65*uTime + 6.28*seed.y + p.y*.22);
    p.z += .16*cos(p.y+uTime*.43+9.*seed.z);
    vec4 mv = modelViewMatrix * vec4(p,1.);
    float depth = -mv.z;
    float nearBlur = 1.-smoothstep(.45,3.6,depth);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uPixelRatio * clamp((.8+4.4*pow(seed.y,3.)) * 7.5/max(1.2,depth), .86, 17.);
    vIntensity = (.14+.62*seed.w) * smoothstep(.02,1.,p.y) * (1.-smoothstep(19.,42.,depth));
    vIntensity *= mix(1.,.18,nearBlur);
    vDefocus = nearBlur;
    vTwinkle = .86+.14*sin(uTime*.77+5.*seed.z);
  }
`
const snowFragment = /* glsl */ `
  varying float vIntensity, vDefocus,vTwinkle;
  void main() {
    vec2 p = gl_PointCoord * 2.-1.;
    float r = dot(p,p);
    if(r>1.) discard;
    float core = mix(exp(-r*3.5),.28+.72*exp(-3.*abs(r-.29)),vDefocus);
    vec3 snow = vec3(.67,.83,.88)*vIntensity*core*(1.-smoothstep(.55,1.,r))*vTwinkle;
    gl_FragColor = vec4(snow,1.);
  }
`

const mistVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`
const mistFragment = /* glsl */ `
  uniform float uTime, uLayer;
  varying vec2 vUv;
  ${noise}
  void main(){
    vec2 p = vUv*2.-1.;
    float veil = 1.-smoothstep(.2,1.,dot(p,p));
    float cloud = n2(vUv*vec2(3.,2.7)+vec2(uTime*.012,uLayer*4.7));
    cloud = cloud*.68 + .32*n2(vUv*vec2(11.,5.) + cloud*1.8 + uLayer);
    gl_FragColor = vec4(vec3(.20,.34,.39),veil * smoothstep(.32,.76,cloud) * .155);
  }
`

const shaftFragment = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  ${noise}
  void main() {
    float source = vUv.y;
    float spread = mix(.64,.18,source);
    float x = (vUv.x-.5) / spread;
    float ray = exp(-4.*x*x);
    float streak = n2(vec2(x*7. + .17*source,21.7));
    float dust = n2(vec2(x*2.9 - .85*source,source*3.2+uTime*.012));
    float alpha = ray * (.38+.62*streak)*(.30+.70*dust) * sin(3.14159*source);
    gl_FragColor = vec4(vec3(.19,.29,.44),alpha*.12);
  }
`

// Boulders collect snow on the exposed shoulders, then disappear into the drift.
function createShorelineStones(mobile: boolean) {
  const vertices: number[] = [], colors: number[] = []
  const rock = new THREE.IcosahedronGeometry(1,2)
  const pts = rock.attributes.position
  const v = new THREE.Vector3()
  const upper = new THREE.Color(.058,.091,.14), shade = new THREE.Color(.022,.041,.063)
  const shale = new THREE.Color(.022,.034,.037), color = new THREE.Color()
  const total = mobile ? 37 : 59
  for (let i=0; i<total; i++) {
    const r = (s:number) => hash(i+23,s)
    const cluster = Math.floor(i / 6)
    const z = -8 + hash(cluster+9,30)*23 + (r(11)-.5)*1.5
    const x = (cluster%2 ? -1:1)*(3.75+hash(cluster,24)*4.6+(r(14)-.5)*1.9)
    const y = groundHeight(x,z)-.066
    const size = .12 + .37*Math.pow(r(17),2)
    const width = size*(.69+.79*r(2)), depth = size*(.63+.64*r(4))
    const height = size*(.38+.38*r(6))
    for(let j=0;j<pts.count;j++){
      v.fromBufferAttribute(pts,j)
      const surface =  .77 + .36*terrainNoise(v.x*4+i*1.7,v.z*4+v.y)
      const n = v.y + .26*v.x
      vertices.push(x+v.x*surface*width,y+v.y*height*surface,z+v.z*depth*surface)
      const mantle = THREE.MathUtils.smoothstep(n+.22*terrainNoise(i+v.z*4,v.x*4),.18,.65)
      color.copy(shade).lerp(upper,.25+.70*Math.max(0,v.y*.65-v.x*.51-v.z*.24))
      color.lerp(shale,1-mantle).multiplyScalar(.65+.26*surface)
      colors.push(color.r,color.g,color.b)
    }
  }
  rock.dispose()
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  shape.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  return new THREE.Mesh(shape,new THREE.MeshBasicMaterial({vertexColors:true}))
}

export function createCosmos(mobile: boolean) {
  const group = new THREE.Group()
  group.name = 'Alpine glade'
  const forest = createWinterForest(mobile,groundHeight)
  const uniforms = {
    uSnowShadow:{value:forest.userData.snowShadow},
    uRefMap:{value:null as THREE.Texture|null},uRefMatrix:{value:new THREE.Matrix4()},uRefActive:{value:0},
    uTime: {value:0}, uFormation:{value:0}, uScatter:{value:0}, uPixelRatio:{value:1}, uTheme:{value:0},
  }
  const terrain = new THREE.PlaneGeometry(100,88,mobile ? 152 : 228,mobile ? 150 : 218)
  terrain.rotateX(-Math.PI / 2)
  terrain.translate(0,0,-13)
  const vertices = terrain.attributes.position
  for(let i=0; i<vertices.count; i++) {
    vertices.setY(i,groundHeight(vertices.getX(i),vertices.getZ(i)))
  }
  terrain.computeVertexNormals()
  const earth = new THREE.Mesh(terrain, new THREE.ShaderMaterial({
    uniforms, vertexShader:groundVertex, fragmentShader:groundFragment,
  }))
  group.add(earth,createAlpineRange(mobile),forest,createShorelineStones(mobile))
  const banks = [
    [-8,1.1,-10,19,2.6], [8,1.3,-16,23,3.1],[-3,.93,-5,12,1.47],
    [6,1.1,2,11,1.3], [-6,.78,5,9,1.15],
  ]
  banks.forEach(([x,y,z,w,h],i) => {
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.ShaderMaterial({
      uniforms:{uTime:uniforms.uTime,uLayer:{value:i+1}},vertexShader:mistVertex,fragmentShader:mistFragment,
      transparent:true,depthWrite:false,
    }))
    veil.position.set(x,y,z)
    veil.renderOrder = -2
    group.add(veil)
  })
  const shaftMaterial = new THREE.ShaderMaterial({
    uniforms:{uTime:uniforms.uTime}, vertexShader:mistVertex,fragmentShader:shaftFragment,
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
  })
  for(const [x,y,z,w,h,angle] of [[-4.9,4.1,-8.1,4.3,10,.41],[6.7,3.6,-14,3.6,9,.34]]) {
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(w,h),shaftMaterial)
    shaft.position.set(x,y,z)
    shaft.rotation.z=angle
    shaft.renderOrder=-2
    group.add(shaft)
  }
  const count = mobile ? 1500 : 4700
  const coords = new Float32Array(count*3), seeds = new Float32Array(count*4)
  for(let i=0; i<count; i++){
    const s = (n:number) => hash(i+1,n)
    coords.set([(s(11)-.5)*44, s(12)*16, -24+s(13)*52],i*3)
    seeds.set([s(14),s(15),s(16),s(17)],i*4)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.BufferAttribute(coords,3))
  geometry.setAttribute('seed',new THREE.BufferAttribute(seeds,4))
  const snow = new THREE.Points(geometry,new THREE.ShaderMaterial({
    uniforms,vertexShader:snowVertex,fragmentShader:snowFragment,
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
  }))
  snow.frustumCulled = false
  snow.renderOrder = 4
  group.add(snow)
  return {
    group,
    setReflection(texture:THREE.Texture, matrix:THREE.Matrix4) {
      uniforms.uRefMap.value=texture
      uniforms.uRefMatrix.value=matrix
      uniforms.uRefActive.value=1
    },
    update(time:number, formation:number, scatter:number, pixelRatio:number, theme=0) {
      uniforms.uTime.value=time
      uniforms.uFormation.value=formation
      uniforms.uScatter.value=scatter
      uniforms.uPixelRatio.value=pixelRatio
      uniforms.uTheme.value=theme
    },
  }
}
