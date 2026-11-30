import * as THREE from 'three'
import { inkOf, letter } from './greeting'

/** Seconds the opening waits for a named guest before the story starts. */
export const PROLOGUE = 2.4
const LENGTH = 5.3
const READ = 8 // distance at which the block is sized for reading

// Time, log distance, slope. Log space makes the approach feel steady: far, arriving, held, through the lens.
const PATH = [
  [0, Math.log(75), -0.75],
  [2.6, Math.log(9.2), -0.22],
  [4.0, Math.log(7), -0.24],
  [5.2, Math.log(0.12), -7],
]
function distanceAt(s: number) {
  let i = 0
  while (i < PATH.length - 2 && s > PATH[i + 1][0]) i++
  const [t0, a, m0] = PATH[i],
    [t1, b, m1] = PATH[i + 1]
  const h = t1 - t0,
    u = THREE.MathUtils.clamp((s - t0) / h, 0, 1),
    u2 = u * u,
    u3 = u2 * u
  return Math.exp((2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * b + (u3 - u2) * h * m1)
}
const base = {
  transparent: true,
  depthWrite: false,
  depthTest: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  toneMapped: false,
} as const
const NOISE = /* glsl */ `
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}`

export function createDedication(mobile: boolean) {
  const group = new THREE.Group()
  group.visible = false
  const uniforms = {
    uMap: { value: null as THREE.Texture | null },
    uTexel: { value: new THREE.Vector2() },
    uTime: { value: 0 },
    uGather: { value: 0 },
    uPart: { value: 0 },
    uGlow: { value: 0 },
    uScale: { value: 1 },
    uRush: { value: 0 },
    uYaw: { value: 0 },
    uBody: { value: 0 },
  }

  // Cast letters: a stack of slices gives real thickness, the first one is lit like gold leaf.
  const LAYERS = mobile ? 5 : 8
  const slab = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      ...base,
      depthTest: true,
      depthFunc: THREE.AlwaysDepth,
      depthWrite: true,
      uniforms,
      defines: { LAYERS },
      vertexShader: /* glsl */ `
        varying vec2 vUv;varying float vLayer;varying vec2 vP;
        void main(){
          vUv=uv;vLayer=float(gl_InstanceID)/float(LAYERS-1);
          vec4 p=instanceMatrix*vec4(position,1.);vP=p.xy;
          p.z-=(1.-vLayer)*.045;
          gl_Position=projectionMatrix*modelViewMatrix*p;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;uniform vec2 uTexel;uniform float uTime,uGather,uPart,uGlow,uYaw,uBody;
        varying vec2 vUv;varying float vLayer;varying vec2 vP;${NOISE}
        void main(){
          vec4 m=texture2D(uMap,vUv);
          float front=step(.999,vLayer);
          float n=noise(vP*9.)*.35+noise(vP*38.)*.4+noise(vP*120.)*.25;
          float shown=smoothstep(n*.5,n*.5+.5,uGather)*(1.-smoothstep(n*.05,n*.05+mix(.12,.42,front),uPart));
          float keep=shown*m.r;
          if(max(keep,front*m.g*shown)<.02)discard;
          vec3 col;float alpha=keep;
          if(front<.5){
            col=mix(vec3(.10,.035,.01),vec3(.40,.18,.05),vLayer*vLayer)*keep;
          }else{
            // The blurred channel is a height field: bevels catch a warm key and an icy rim.
            vec2 e=uTexel*3.;
            float hx=texture2D(uMap,vUv+vec2(e.x,0.)).b-texture2D(uMap,vUv-vec2(e.x,0.)).b;
            float hy=texture2D(uMap,vUv+vec2(0.,e.y)).b-texture2D(uMap,vUv-vec2(0.,e.y)).b;
            vec3 nrm=normalize(vec3(-hx*1.9,-hy*1.9,.8));
            float key=max(0.,dot(nrm,normalize(vec3(-.4+uYaw*1.5,.75,.55))));
            float rim=max(0.,dot(nrm,normalize(vec3(.75,-.45,.25))));
            float band=.5+.5*sin(vP.y*5.+vP.x*1.3+nrm.y*3.+uYaw*8.);
            vec3 gold=mix(vec3(.46,.21,.06),vec3(.92,.70,.37),key);
            gold=mix(gold,vec3(.98,.84,.60),band*band*.3);
            float sweep=(uGather*1.1+uTime*.22);
            float gleam=exp(-pow((vUv.x+vUv.y*.35-fract(sweep)*1.9+.3)*8.,2.));
            col=gold*(.45+.75*key)+vec3(.30,.62,.80)*pow(rim,3.)*.7+vec3(1.5,1.2,.75)*pow(key,24.)*.45+vec3(1.3,1.05,.65)*gleam*.42;
            float g=hash(floor(vP*90.));
            col+=vec3(1.2,1.,.7)*step(.975,g)*pow(.5+.5*sin(uTime*4.+g*900.),6.);
            col*=keep;
            float burn=(1.-uGather)+smoothstep(0.,.3,uPart);
            col+=vec3(1.5,.82,.32)*burn*m.r*.45;
            col+=vec3(1.,.46,.13)*m.g*(1.-m.r)*.09*shown;
            alpha=max(alpha,m.g*.5*shown);
          }
          gl_FragColor=vec4(col,alpha)*uGlow*uBody;
        }`,
    }),
    LAYERS,
  )
  slab.renderOrder = 13

  // The same letters as a cloud: it spirals in from the distance and streams past on the way out.
  const COUNT = mobile ? 2600 : 6500
  const cloudGeometry = new THREE.BufferGeometry()
  const home = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3)
  cloudGeometry.setAttribute('position', home)
  cloudGeometry.setAttribute(
    'seed',
    new THREE.BufferAttribute(
      Float32Array.from({ length: COUNT * 4 }, () => Math.random()),
      4,
    ),
  )
  const spark = /* glsl */ `
    varying vec4 vC;
    void main(){
      vec2 q=abs(gl_PointCoord-.5)*2.;float r=length(q);
      float g=exp(-r*r*6.)+.5*exp(-min(q.x,q.y)*17.-max(q.x,q.y)*3.);
      gl_FragColor=vec4(vC.rgb*g*vC.a*(1.-smoothstep(.75,1.,r)),0.);
    }`
  const cloud = new THREE.Points(
    cloudGeometry,
    new THREE.ShaderMaterial({
      ...base,
      uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime,uGather,uPart,uGlow,uScale;attribute vec4 seed;varying vec4 vC;
        void main(){
          float g=smoothstep(0.,1.,clamp(uGather*1.5-seed.x*.5,0.,1.)),k=1.-g;
          float a=seed.y*6.283+k*(4.+seed.z*3.)+uTime*.2*k;
          vec3 p=position;
          // Arrival: a wide spiral trailing behind the name.
          p+=k*k*vec3(cos(a)*(1.5+seed.z*3.4),sin(a)*(.8+seed.w*2.),-seed.x*9.);
          // Departure: grains fan away from the axis at their own pace, some ahead of the letters.
          float u=uPart*uPart;
          vec2 dir=normalize(position.xy+(seed.yz-.5)*1.4+.001);
          p.xy+=dir*u*(.5+2.6*seed.w)+vec2(sin(seed.x*40.+uTime*2.),cos(seed.y*40.+uTime*2.))*u*.3;
          p.z+=u*(seed.z-.35)*5.;
          vec4 mv=modelViewMatrix*vec4(p,1.);
          gl_Position=projectionMatrix*mv;
          float tw=.5+.5*sin(uTime*(3.+seed.x*6.)+seed.y*90.);
          float calm=mix(1.,.13+.3*tw*step(.8,seed.w),g*(1.-smoothstep(0.,.18,uPart)));
          float near=smoothstep(.25,1.3,-mv.z);
          vec3 tint=mix(vec3(1.4,.74,.25),vec3(.55,1.,1.25),step(.86,seed.z));
          vC=vec4(tint,uGlow*calm*near*(1.-smoothstep(.7,1.,uPart)));
          float big=pow(seed.w,9.);
          // Far away the whole name is a single star; its grains share one place and one light.
          gl_PointSize=clamp((.011+.05*big+.02*k)*uScale/max(.25,-mv.z),1.,34.);
        }`,
      fragmentShader: spark,
    }),
  )
  cloud.renderOrder = 14

  // Rings of frost-light hang along the axis; passing through them measures the distance travelled.
  const RINGS = 7,
    PER = mobile ? 110 : 220
  const ringGeometry = new THREE.BufferGeometry()
  const ringData = new Float32Array(RINGS * PER * 4)
  for (let r = 0; r < RINGS; r++)
    for (let i = 0; i < PER; i++) ringData.set([i / PER, r, Math.random(), Math.random()], (r * PER + i) * 4)
  ringGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RINGS * PER * 3), 3))
  ringGeometry.setAttribute('seed', new THREE.BufferAttribute(ringData, 4))
  const ringUniforms = { ...uniforms, uTravel: { value: 0 }, uAspect: { value: 1 } }
  const rings = new THREE.Points(
    ringGeometry,
    new THREE.ShaderMaterial({
      ...base,
      uniforms: ringUniforms,
      vertexShader: /* glsl */ `
        uniform float uTime,uGlow,uScale,uTravel,uAspect;attribute vec4 seed;varying vec4 vC;
        void main(){
          float r=seed.y,z=-mod(r*9.-uTravel,63.);
          float spin=(mod(r,2.)<.5?1.:-1.)*uTime*(.12+.03*r);
          float a=seed.x*6.2831853+spin;
          // Six soft petals, like the edge of a snow crystal.
          float petal=1.+.055*cos(a*6.-spin*6.)+.018*cos(a*18.-spin*18.);
          float rad=(3.5+.4*sin(r*2.1))*petal+(seed.z-.5)*.16*seed.w;
          vec3 p=vec3(cos(a)*rad*min(1.15,uAspect*1.15),sin(a)*rad*.82,z+(seed.w-.5)*.5);
          gl_Position=projectionMatrix*vec4(p,1.);
          float far=smoothstep(-62.,-16.,z),near=1.-smoothstep(-3.2,-.5,z);
          float tw=.55+.45*sin(uTime*(2.+seed.z*4.)+seed.w*90.);
          vec3 tint=mix(vec3(.35,.95,1.05),vec3(1.4,.80,.34),step(.5,fract(r*.5)));
          vC=vec4(tint,uGlow*far*near*tw*1.25);
          gl_PointSize=clamp((.03+.07*pow(seed.w,6.))*uScale/max(.3,-z),1.3,30.);
          if(z>-.3)gl_Position=vec4(2.,2.,2.,1.);
        }`,
      fragmentShader: spark,
    }),
  )
  rings.renderOrder = 12

  // Snow streaks, as long as the speed deserves.
  const STREAKS = mobile ? 90 : 220
  const streakGeometry = new THREE.BufferGeometry()
  const streakSeed = new Float32Array(STREAKS * 8),
    streakEnd = new Float32Array(STREAKS * 2)
  for (let i = 0; i < STREAKS; i++) {
    const s = [Math.random(), Math.random(), Math.random(), Math.random()]
    streakSeed.set([...s, ...s], i * 8)
    streakEnd[i * 2 + 1] = 1
  }
  streakGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAKS * 6), 3))
  streakGeometry.setAttribute('seed', new THREE.BufferAttribute(streakSeed, 4))
  streakGeometry.setAttribute('tail', new THREE.BufferAttribute(streakEnd, 1))
  const streaks = new THREE.LineSegments(
    streakGeometry,
    new THREE.ShaderMaterial({
      ...base,
      uniforms: ringUniforms,
      vertexShader: /* glsl */ `
        uniform float uGlow,uTravel,uRush;attribute vec4 seed;attribute float tail;varying vec4 vC;
        void main(){
          float z=-fract(seed.x-uTravel/34.)*34.;
          float a=seed.y*6.2831853,r=1.5+seed.z*6.5;
          vec3 p=vec3(cos(a)*r,sin(a)*r*.7,z-tail*(.05+uRush*.085*(.4+seed.w)));
          gl_Position=projectionMatrix*vec4(p,1.);
          float fade=smoothstep(-34.,-20.,z)*(1.-smoothstep(-3.,-.4,z));
          vC=vec4(mix(vec3(.5,.85,1.1),vec3(1.2,.75,.4),step(.7,seed.w)),uGlow*fade*(1.-tail)*clamp(uRush*.016,0.,.34));
        }`,
      fragmentShader: 'varying vec4 vC;void main(){gl_FragColor=vec4(vC.rgb*vC.a,0.);}',
    }),
  )
  streaks.renderOrder = 12
  for (const part of [slab, cloud, rings, streaks]) {
    part.frustumCulled = false
    part.layers.set(1)
    group.add(part)
  }

  let aspect = 2,
    current = '',
    previous = 75,
    travel = 0
  const forward = new THREE.Vector3(),
    matrix = new THREE.Matrix4(),
    turn = new THREE.Quaternion(),
    euler = new THREE.Euler()
  const smooth = THREE.MathUtils.smoothstep
  return {
    group,
    setName(name: string) {
      if (current === name) return
      current = name
      if (!name) return
      const art = letter(
        [
          { text: '致', size: 46, gap: 0, y: 84, weight: 400 },
          { text: name, size: 236, gap: 0.24, y: 282, weight: 400 },
        ],
        470,
        1.4,
      )
      const { canvas } = art
      uniforms.uMap.value?.dispose()
      const texture = new THREE.CanvasTexture(canvas)
      texture.anisotropy = 8
      uniforms.uMap.value = texture
      uniforms.uTexel.value.set(1 / canvas.width, 1 / canvas.height)
      aspect = canvas.width / canvas.height
      matrix.makeScale(aspect, 1, 1)
      for (let i = 0; i < LAYERS; i++) slab.setMatrixAt(i, matrix)
      slab.instanceMatrix.needsUpdate = true
      const ink = inkOf(art)
      for (let i = 0; i < COUNT; i++) {
        const k = Math.floor(Math.random() * (ink.length / 2)) * 2
        home.setXYZ(
          i,
          ((ink[k] ?? 0) / canvas.width - 0.5) * aspect,
          0.5 - (ink[k + 1] ?? 0) / canvas.height,
          -Math.random() * 0.045,
        )
      }
      home.needsUpdate = true
    },
    /** Returns the distance of the name while it commands the picture, else 0. */
    update(dt: number, time: number, intro: number, camera: THREE.PerspectiveCamera, pixels: number) {
      const s = intro + PROLOGUE
      group.visible = current !== '' && s >= 0 && s < LENGTH
      if (!group.visible) {
        previous = 75
        travel = 0
        return { distance: 0, weight: 0, veil: 0 }
      }
      const d = distanceAt(s)
      const speed = dt > 0 ? Math.max(0, (previous - d) / dt) : 0
      travel += dt * (7 + 13 * (1 - smooth(s, 0.6, 2.6))) + dt * 24 * smooth(s, 3.9, 4.9)
      previous = d
      const viewH = 2 * READ * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)),
        viewW = viewH * camera.aspect
      const size = Math.min((viewW * 0.8) / aspect, viewH * 0.6)
      group.scale.setScalar(size)
      camera.getWorldDirection(forward)
      // It turns to face the guest while arriving, so the cast thickness is seen.
      const yaw = -0.5 * (1 - smooth(s, 0.7, 3)) + 0.16 * smooth(s, 3, 4.6)
      euler.set(0.12 * (1 - smooth(s, 0.6, 2.8)), yaw, 0)
      group.quaternion.copy(camera.quaternion).multiply(turn.setFromEuler(euler))
      group.position.copy(camera.position).addScaledVector(forward, d)
      const drift = Math.sin(s * 1.1) * 0.05 * Math.min(1, d / 8)
      group.position.y += drift
      uniforms.uTime.value = time
      uniforms.uGather.value = smooth(s, 0.35, 2)
      uniforms.uPart.value = THREE.MathUtils.clamp((s - 3.95) / 1.05, 0, 1)
      uniforms.uGlow.value = smooth(s, 0, 0.7) * (1 - smooth(s, LENGTH - 0.35, LENGTH))
      uniforms.uScale.value = pixels * 0.5 * camera.projectionMatrix.elements[5]
      uniforms.uRush.value = THREE.MathUtils.damp(uniforms.uRush.value, Math.min(26, speed * 0.62 + 3 + 24 * smooth(s, 3.9, 4.7)), 6, dt)
      uniforms.uYaw.value = yaw
      // Only light passes the lens: the solid letters are gone before they can fill it.
      uniforms.uBody.value = smooth(d, 2.6, 5.4)
      ringUniforms.uTravel.value = travel
      ringUniforms.uAspect.value = camera.aspect
      return { distance: d, weight: smooth(s, 0.5, 1.9) * (1 - smooth(s, 4.1, 5)), veil: smooth(s, 0, 0.5) * (1 - smooth(s, 4.1, 5)) }
    },
  }
}
