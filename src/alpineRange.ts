import * as THREE from 'three'

type Summit = readonly [x: number, z: number, height: number, width: number, depth: number, skew: number]

// The skyline follows two cirques. The lower saddle behind the tree lets the aurora show through.
const cirque: Summit[] = [
  [-77,-38,15.6,18,14,.28],[-61,-43,17.2,16,18,-.2],[-53,-40,11.9,12,13,.32],
  [-38,-39,9.8,16,16,-.34],[-29,-40,13.4,15,13,.26],[-19,-43,17.1,16,17,-.34],
  [-13.5,-43,14.2,12.6,15,.39],[-10.1,-44,15.8,15,13,-.15],[-3,-39,4.8,14,15,.28],
  [9.2,-45,13.5,15,15,-.38],[14.3,-42,15.8,14,16,.45],[23.4,-39,15.6,16.8,15,-.20],
  [29,-43,13.5,14,15,.25],[40,-42,9.8,18,15,-.17],[53,-38,15.6,16,15,.38],
  [65,-40,12.5,16,14,-.40],[76,-45,16,18,15,.38],
]
const divide: Summit[] = [
  [-82,-69,19.7,24,18,.24],[-57,-65,20,22,20,-.29],[-37,-62,15.2,16,19,.2],
  [-25,-68,19.5,22,20,.46],[-12,-64,12,16,17,-.26],[1,-72,13.6,22,21,.24],
  [12,-68,14.9,16,21,-.3],[27,-66,18.2,19,21,.34],[41,-73,19,22,18,.24],
  [56,-64,20.3,19,22,-.4],[80,-70,19.4,25,17,.13],
]

function hash(x: number, z: number) {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z)
  let a = x-i, b = z-j
  a = a*a*(3-2*a)
  b = b*b*(3-2*b)
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(i,j), hash(i+1,j), a),
    THREE.MathUtils.lerp(hash(i,j+1), hash(i+1,j+1), a), b)
}
function relief(x: number, z: number, peaks: Summit[]) {
  const wx = x + (noise(x*.26,z*.26)-.5)*1.6 + (noise(x*.65,z*.65)-.5)*.54
  const wz = z + (noise(x*.20+8,z*.20)-.5)*1.65
  let height = 0
  for (const [cx, cz, h, width, depth, skew] of peaks) {
    const dz = (wz-cz)/depth
    const dx = (wx-cx)/width + skew*dz
    if (Math.abs(dx)>1.24 || Math.abs(dz)>1.24) continue
    const angle = Math.atan2(dz,dx), s = cx*.64
    const ribs = 1 + .13*Math.sin(3*angle+s) + .11*Math.sin(6*angle-s)
      + .045*Math.sin(11*angle+s*.3)
    const distance = Math.sqrt(dx*dx+dz*dz) * ribs
    const face = Math.max(0,1-distance)
    height = Math.max(height, h*face)
  }
  const roughness = Math.min(1,height/4)
  const erosion = 2.1 * (noise(wx*.45,wz*.23)-.5)
    + .89 * (noise(wx*1.04,wz*.60)-.5) + .33*(noise(wx*2.6,wz*1.4)-.5)
  return height + erosion * roughness - .45
}

const vertex = /* glsl */ `
  varying vec3 p;
  varying vec3 n;
  varying float occlusion;
  attribute float sunlight;
  void main() {
    p = position;
    n = normal;
    occlusion = sunlight;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const fragment = /* glsl */ `
  varying vec3 p;
  varying vec3 n;
  varying float occlusion;
  uniform float distanceLayer;

  float hash(vec2 q) {
    vec3 h = fract(q.xyx * vec3(.1031,.1030,.0973));
    h += dot(h, h.yzx + 33.33);
    return fract((h.x+h.y)*h.z);
  }
  float noise(vec2 q) {
    vec2 i = floor(q), f = fract(q);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
  }
  void main() {
    vec3 normal = normalize(n);
    vec2 face = vec2(p.x*.70+p.z*.32,p.y*.67-p.z*.23);
    float warp = noise(face*.58) + .48*noise(face*1.47);
    float channel = noise(vec2(face.x*2.9+face.y*.68+1.7*warp,face.y*.58-warp*.22));
    float splinter = noise(face*4.3+vec2(warp,channel));
    // Snow clings in irregular lees and shallow gullies. Rock remains blue in skylight.
    float cover = smoothstep(.24,.84,normal.y+.40*(channel-.5)+.28*(warp-.69));
    float sun = dot(normal,normalize(vec3(-.84,.57,.12)));
    float light = smoothstep(-.20,.81,sun)*(.40+.60*occlusion);
    vec3 stone = mix(vec3(.020,.033,.052),vec3(.047,.071,.094),light);
    vec3 snowcap = mix(vec3(.036,.060,.094),vec3(.109,.145,.178),light);
    float flecks = .82+.22*channel+.15*splinter;
    float verticalFace = 1.-smoothstep(.48,.98,normal.y);
    float fissure = pow(max(0.,1.-abs(channel-.48)*4.8),3.);
    stone *= 1.-.30*fissure*verticalFace;
    cover = clamp(cover + .33*(splinter-.5) - .44*fissure*verticalFace,0.,1.);
    float windlip = smoothstep(.66,.88,channel)*smoothstep(.8,1.24,warp);
    snowcap += vec3(.026,.036,.046)*windlip;
    
    vec3 air = vec3(.025,.045,.068);
    float haze = .29 + .23*distanceLayer + .21*exp(-max(0.,p.y)*.23);
    vec3 col = mix(mix(stone,snowcap,cover)*flecks,air,haze);
    gl_FragColor = vec4(col,1.);
  }
`

function massif(peaks: Summit[], width: number, nearZ: number, farZ: number, nx: number, nz: number, layer: number) {
  const geometry = new THREE.PlaneGeometry(width, nearZ-farZ, nx, nz)
  geometry.rotateX(-Math.PI/2)
  geometry.translate(0,0,(nearZ+farZ)/2)
  const positions = geometry.attributes.position
  const sunlight = new Float32Array(positions.count)
  for (let i=0; i<positions.count; i++) {
    const x = positions.getX(i), z = positions.getZ(i)
    const y = relief(x,z,peaks)*.935
    positions.setY(i,y)
    let horizon = -1
    for (const d of [1.9,4.5,9.2]) {
      const h = relief(x-.977*d,z+.217*d,peaks)
      horizon = Math.max(horizon,(h-y)/d)
    }
    sunlight[i] = 1-.74*THREE.MathUtils.smoothstep(horizon,.44,.96)
  }
  geometry.setAttribute('sunlight',new THREE.BufferAttribute(sunlight,1))
  geometry.computeVertexNormals()
  return new THREE.Mesh(geometry,new THREE.ShaderMaterial({
    vertexShader:vertex, fragmentShader:fragment,
    uniforms:{ distanceLayer:{value:layer} },
  }))
}

export function createAlpineRange(mobile: boolean): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Glacial cirque'
  group.add(
    massif(divide,192,-50,-91,mobile ? 280 : 370,mobile ? 55 : 82,1),
    massif(cirque,172,-20,-60,mobile ? 340 : 480,mobile ? 72 : 112,0),
  )
  return group
}
