import * as THREE from 'three'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'

const positionStep = /* glsl */ `
  uniform float uDelta, uRows;
  void main() {
    vec2 uv = gl_FragCoord.xy/resolution.xy;
    vec4 p = texture2D(tPosition, uv);
    if (uv.y < uRows) {
      p.xyz += texture2D(tVelocity, uv).xyz * uDelta;
      p.y = max(.035, p.y);
    }
    gl_FragColor = p;
  }
`

const velocityStep = /* glsl */ `
  uniform sampler2D uRest;
  uniform float uDelta, uTime, uFormation, uScatter, uForce, uWave, uRows;
  uniform vec3 uField;
  uniform vec3 uTips[5], uTipVelocity[5];
  uniform float uStir;
  const float TAU = 6.2831853;

  // Curl of a vector potential made of traveling waves: div(curl(A)) is zero.
  vec3 curlField(vec3 p, float t) {
    vec3 k0 = vec3(1.2,.6,-.8), k1=vec3(-.7,1.25,.6), k2=vec3(.8,-.95,1.1);
    vec3 a = cross(k0,vec3(.7,-.4,.65))*cos(dot(k0,p)+t*.41);
    vec3 b = cross(k1,vec3(-.3,.9,.48))*cos(dot(k1,p)-t*.36+1.1);
    vec3 c = cross(k2,vec3(.4,.7,-.65))*cos(dot(k2,p)+t*.23+2.4);
    return (a+b+c)*.45;
  }

  void main(){
    vec2 uv = gl_FragCoord.xy/resolution.xy;
    if(uv.y >= uRows) { gl_FragColor=vec4(0.); return; }
    vec3 p = texture2D(tPosition,uv).xyz;
    vec3 velocity = texture2D(tVelocity,uv).xyz;
    vec4 rest = texture2D(uRest,uv);
    float seed = rest.w, band = floor(seed*5.), t = uTime;
    float h = clamp(rest.y / 6., 0., 1.);
    float fraction = fract(seed*79.435);
    float gather = smoothstep(.025 + .16*fraction, .83 + .15*fraction, uFormation);

    // Each filament has a helical inlet. A particle keeps its branch and phase
    // across a burst so reassembly follows recognizable paths through space.
    float phase = band*1.257 + h*7. + t*.51 + fraction*.22;
    float radius = 1.05 + 3.25*(1.-h) + .32*sin(phase*1.9);
    vec3 inlet=vec3(cos(phase)*radius,.1+h*(3.4+1.6*gather),sin(phase)*radius);
    vec3 home = mix(inlet, rest.xyz, gather);

    float swirl = band*1.257 + h*6.8 + fraction*.40 + t*(.28+.12*h);
    float plumeRadius = 2.15 + 2.65 * sin(h*2.42 + .34) + .45*sin(5.*swirl);
    vec3 plume = vec3(cos(swirl)*plumeRadius, .2 + h*6.4 + .5*sin(swirl), sin(swirl)*plumeRadius);
    float spread = smoothstep(0.,.96,uScatter);
    vec3 target = mix(home, plume, spread);
    vec3 turbulence = curlField(p*.64, t) + .34*curlField(p*1.38+3.7,t);
    float restless = max(1.-gather,spread);
    float spring = mix(19.,6.8,restless);
    vec3 acceleration = (target-p)*spring + turbulence*mix(.37,4.4,restless);

    // Softened forces stay bounded even when the fingertip is on a mote.
    vec3 offset = uField - p;
    float distance2 = dot(offset,offset);
    float reach = exp(-.29*distance2);
    acceleration += uForce*reach*(offset*inversesqrt(.16+distance2)*56.
                                + cross(vec3(0.,1.,0.),offset)*6.);
    // Moving fingertips drag the dust along and shed a vortex behind them.
    if (uStir > .01) for (int i=0; i<5; i++) {
      vec3 away = p-uTips[i];
      float near = exp(-2.6*dot(away,away))*uStir;
      acceleration += near*(uTipVelocity[i]*5.5 + cross(uTipVelocity[i],away)*9.);
    }
    vec3 fromWave = p - vec3(0.,2.8,0.);
    float radiusNow = length(fromWave);
    float front = radiusNow - uWave*5.4;
    float impulse = exp(-front*front*2.4) * step(0.,uWave) * (1.-smoothstep(.8,1.65,uWave));
    acceleration += fromWave/max(.18,radiusNow)*impulse*36.;
    velocity = (velocity + acceleration*uDelta)*exp(-mix(6.,3.35,restless)*uDelta);
    if(p.y<.06) velocity.y=max(.0,velocity.y);
    gl_FragColor = vec4(velocity,1.);
  }
`

const drawVertex = /* glsl */ `
  uniform sampler2D uPosition, uVelocity;
  uniform float uTime,uFormation,uScatter,uWave,uForce,uPixelRatio,uDim;
  uniform vec3 uField;
  uniform vec3 uTips[5];
  uniform float uStir;
  attribute vec2 lookup;
  attribute vec3 mote;
  varying vec3 vColor;
  varying float vAlpha,vFlare,vStretch;
  varying vec2 vAxis;
  void main(){
    vec3 p=texture2D(uPosition,lookup).xyz;
    vec3 v=texture2D(uVelocity,lookup).xyz;
    vec4 mv=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*mv;
    float speed=length(v);
    vec3 eyeVelocity=mat3(modelViewMatrix)*v;
    vAxis=normalize(eyeVelocity.xy+vec2(.0001,.0003));
    vAxis.y=-vAxis.y;
    float depth=max(1.,-mv.z);
    float dynamicState=max(1.-smoothstep(.52,.97,uFormation),uScatter);
    float response=abs(uForce)*exp(-.45*dot(p-uField,p-uField));
    if(uStir>.01) for(int i=0;i<5;i++){
      vec3 away=p-uTips[i];
      response=max(response,uStir*.85*exp(-3.2*dot(away,away)));
    }
    float front=(length(p-vec3(0.,2.8,0.))-uWave*5.4)*1.9;
    float wave=exp(-front*front)
             *step(0.,uWave)*(1.-smoothstep(.8,1.7,uWave));
    float energy=max(dynamicState,max(wave,response));
    float spark=pow(mote.y,10.);
    float scintillation=.6+.4*sin(mote.z*168.+uTime*(.8+1.9*mote.x));
    vec3 amber=vec3(1.32,.52,.125);
    vec3 ice=vec3(.38,.94,1.35);
    vec3 emerald=vec3(.085,.79,.49);
    vColor=mote.x<.51 ? amber : (mote.x<.79 ? ice : emerald);
    vColor=mix(vColor,vec3(1.32,.91,.57),spark*.6);
    vColor*=.7+1.25*spark+wave*1.65+energy*.57;
    vAlpha=(.038+.15*spark+energy*(.30+spark*.37))*(.58+.42*scintillation)*uDim;
    vFlare=step(.994,mote.y);
    vStretch=min(3.0,speed*.22)*energy;
    float diameter=clamp(10./depth,.46,2.2)*(.9+energy*.5+spark*2.2+vFlare*3.4+vStretch);
    gl_PointSize=max(1.,diameter*uPixelRatio);
  }
`
const drawFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha,vFlare,vStretch;
  varying vec2 vAxis;
  void main(){
    vec2 q=(gl_PointCoord-.5)*2.;
    float across=dot(q,vec2(-vAxis.y,vAxis.x))*(1.+vStretch);
    float along=dot(q,vAxis);
    float d=across*across+along*along;
    float glow=exp(-d*3.)*(1.-smoothstep(.62,1.,d));
    if(vFlare>.5){
      vec2 s=abs(q);
      glow+=.52*exp(-min(s.x,s.y)*23.-max(s.x,s.y)*2.8);
    }
    gl_FragColor=vec4(vColor,glow*vAlpha);
  }
`

// A sparse set of moving grains leaves a tapered stroke in the velocity
// direction. The trajectory comes from the simulation, including local forces.
const trailVertex = /* glsl */ `
  uniform sampler2D uPosition, uVelocity;
  uniform float uFormation,uScatter,uForce,uDim;
  uniform vec3 uField;
  attribute vec2 lookup;
  attribute vec3 mote;
  attribute float tail;
  varying vec4 vTrail;
  void main(){
    vec3 p=texture2D(uPosition,lookup).xyz;
    vec3 v=texture2D(uVelocity,lookup).xyz;
    float speed=length(v);
    float moving=smoothstep(.5,3.6,speed);
    float response=abs(uForce)*exp(-.4*dot(p-uField,p-uField));
    float energy=max(max(1.-uFormation,uScatter),response);
    p-=tail*v*(.045+.062*mote.y);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    vec3 tint=mote.x<.51 ? vec3(1.45,.56,.13) : mix(vec3(.11,.84,.61),vec3(.56,1.04,1.45),mote.y);
    vTrail=vec4(tint,(1.-tail)*moving*energy*(.07+.16*mote.y)*uDim);
  }
`
const trailFragment = /* glsl */ `
  varying vec4 vTrail;
  void main(){gl_FragColor=vTrail;}
`

export function createFlow(renderer: THREE.WebGLRenderer, mobile: boolean) {
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) {
    throw new Error('星尘模拟需要可渲染的半精度浮点纹理。')
  }

  const side = mobile ? 88 : 176
  const count = side*side
  const gpu = new GPUComputationRenderer(side, side, renderer)
  gpu.setDataType(THREE.HalfFloatType)
  const birth = gpu.createTexture()
  const rest = gpu.createTexture()
  const still = gpu.createTexture()
  const birthData = birth.image.data as Float32Array
  const restData = rest.image.data as Float32Array
  const refs = new Float32Array(count*2)
  const motes = new Float32Array(count*3)
  let state = 0xf95fa1
  function random() {
    state = (Math.imul(1664525,state)+1013904223)>>>0
    return state/4294967296
  }
  for (let i=0;i<count;i++) {
    const seed = random()
    const h = Math.pow(random(),1.35)
    const helix = random()
    const theta = helix<.66 ? 2*Math.PI*(3.2*h + Math.floor(random()*2)*.5) + (random()-.5)*.25 : random()*2*Math.PI
    const radius = 2.15 * Math.pow(1-h,.83) * (.82+.31*random()) + .035
    restData.set([radius*Math.cos(theta), .12+h*5.9, radius*Math.sin(theta), seed],i*4)
    const phase = Math.floor(seed*5)*1.257+h*7+(seed*79.435%1)*.22
    const reach = 1.05+3.25*(1-h)+.32*Math.sin(phase*1.9)
    birthData.set([Math.cos(phase)*reach,.1+h*3.4,Math.sin(phase)*reach,seed],i*4)
    refs.set([(i%side+.5)/side,(Math.floor(i/side)+.5)/side],i*2)
    motes.set([random(),random(),seed],i*3)
  }
  const sim = {
    uDelta: {value:0}, uTime:{value:0}, uFormation:{value:0}, uScatter:{value:0},
    uField:{value:new THREE.Vector3()}, uForce:{value:0}, uWave:{value:-1},
    uRest:{value:rest}, uRows:{value:1}, uStir:{value:0},
    uTips:{value:Array.from({length:5},()=>new THREE.Vector3())},
    uTipVelocity:{value:Array.from({length:5},()=>new THREE.Vector3())},
  }
  const positions = gpu.addVariable('tPosition',positionStep,birth)
  const velocities = gpu.addVariable('tVelocity',velocityStep,still)
  for (const variable of [positions,velocities]) {
    Object.assign(variable.material.uniforms,sim)
    gpu.setVariableDependencies(variable,[positions,velocities])
  }
  const error = gpu.init()
  if(error) throw new Error('星尘模拟初始化失败：'+error)
  const draw = {
    ...sim, uPosition:{value:gpu.getCurrentRenderTarget(positions).texture},
    uVelocity:{value:gpu.getCurrentRenderTarget(velocities).texture}, uPixelRatio:{value:1}, uDim:{value:1},
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(count*3),3))
  geometry.setAttribute('lookup',new THREE.BufferAttribute(refs,2))
  geometry.setAttribute('mote',new THREE.BufferAttribute(motes,3))
  const material = new THREE.ShaderMaterial({
    uniforms:draw, vertexShader:drawVertex, fragmentShader:drawFragment, transparent:true,
    depthWrite:false, depthTest:true, blending:THREE.AdditiveBlending,
  })
  const points = new THREE.Points(geometry,material)
  points.frustumCulled = false
  points.renderOrder = 4
  const group = new THREE.Group()
  group.add(points)
  const trails = Math.floor(count/6)
  const path = new THREE.BufferGeometry()
  const trailRefs = new Float32Array(trails*4)
  const trailMotes = new Float32Array(trails*6)
  const end = new Float32Array(trails*2)
  for(let i=0;i<trails;i++) {
    for(let vertex=0;vertex<2;vertex++) {
      const slot=2*i+vertex, particle=6*i
      trailRefs.set(refs.subarray(2*particle,2*particle+2),slot*2)
      trailMotes.set(motes.subarray(3*particle,3*particle+3),slot*3)
      end[slot]=vertex
    }
  }
  path.setAttribute('position',new THREE.BufferAttribute(new Float32Array(trails*6),3))
  path.setAttribute('lookup',new THREE.BufferAttribute(trailRefs,2))
  path.setAttribute('mote',new THREE.BufferAttribute(trailMotes,3))
  path.setAttribute('tail',new THREE.BufferAttribute(end,1))
  const stroke = new THREE.LineSegments(path,new THREE.ShaderMaterial({
    uniforms:draw, vertexShader:trailVertex, fragmentShader:trailFragment,
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
  }))
  stroke.frustumCulled=false
  stroke.renderOrder=3
  group.add(stroke)
  let accumulated = 0
  let stepInterval = mobile ? 1/42 : 1/60
  return {
    group,
    update(dt:number,time:number,formation:number,scatter:number,field:THREE.Vector3,
      force:number,waveAge:number,dpr:number) {
      sim.uTime.value=time
      sim.uFormation.value=formation
      sim.uScatter.value=scatter
      sim.uField.value.copy(field)
      sim.uForce.value=force
      sim.uWave.value=waveAge
      draw.uPixelRatio.value=dpr
      accumulated+=Math.max(0,dt)
      if(accumulated<stepInterval-.001) return
      // Limit step length, including the first frame after a suspended tab.
      sim.uDelta.value=Math.min(accumulated,.05)
      accumulated=0
      gpu.compute()
      draw.uPosition.value=gpu.getCurrentRenderTarget(positions).texture
      draw.uVelocity.value=gpu.getCurrentRenderTarget(velocities).texture
    },
    stir(tips:THREE.Vector3[],velocity:THREE.Vector3[],amount:number) {
      sim.uStir.value=amount
      tips.forEach((tip,i)=>sim.uTips.value[i].copy(tip))
      velocity.forEach((v,i)=>sim.uTipVelocity.value[i].copy(v))
    },
    dim(value:number) { draw.uDim.value=value },
    setQuality(q:number) {
      const fraction=THREE.MathUtils.clamp(q,.35,1)
      const rows=Math.ceil(side*fraction)
      sim.uRows.value=rows/side
      geometry.setDrawRange(0,rows*side)
      path.setDrawRange(0,Math.floor(rows*side/6)*2)
      stepInterval=1/((mobile ? 24 : 30) + (mobile ? 18 : 30)*fraction)
    },
    reset(formed=false) {
      for(const target of positions.renderTargets) gpu.renderTexture(formed ? rest : birth,target)
      for(const target of velocities.renderTargets) gpu.renderTexture(still,target)
      accumulated=0
    },
  }
}
