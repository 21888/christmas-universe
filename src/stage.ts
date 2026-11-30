import * as THREE from 'three'
import { gsap } from 'gsap'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { createBeacon } from './beacon'
import { createIceReflection } from './iceReflection'
import { createTree } from './tree'
import { createJewels } from './jewels'
import { createCosmos } from './cosmos'
import { createSky } from './sky'
import { createFlow } from './flow'
import { createSpirit, PALETTE } from './spirit'
import { createGreeting } from './greeting'
import { createDedication, PROLOGUE } from './dedication'
import type { HandEvent, HandFrame } from './handPose'

export type Phase = 'forest' | 'vortex' | 'adorn' | 'ignite' | 'free'
type Hooks = {
  chapter(phase: Phase): void
  state(kind: 'scatter' | 'travel' | 'theme', on: boolean): void
  sound(): void
  beat(): number
  gift(index: number): void
  restore(): void
  lost(): void
}
const HAND_WIND = [...PALETTE.open, ...PALETTE.pinch]
const clamp = THREE.MathUtils.clamp
const smooth = THREE.MathUtils.smoothstep
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

// Blue skylight, broken snowbanks and narrow warm sources in a linear HDR environment.
function winterEnvironment(renderer: THREE.WebGLRenderer) {
  const studio = new THREE.Scene()
  studio.background = new THREE.Color(0.075, 0.13, 0.2)
  const panel = new THREE.PlaneGeometry(1, 1)
  function card(x: number, y: number, z: number, w: number, h: number, color: THREE.Color) {
    const mesh = new THREE.Mesh(panel, new THREE.MeshBasicMaterial({ color }))
    mesh.position.set(x, y, z)
    mesh.lookAt(0, 0, 0)
    mesh.scale.set(w, h, 1)
    studio.add(mesh)
    return mesh.material
  }
  const cards = [
    card(-3, 4, 2, 2.3, 4, new THREE.Color(5.5, 6, 7)),
    card(4, 1, 2, 0.85, 4, new THREE.Color(6, 3.3, 1.1)),
    card(1, 5, -4, 4, 2, new THREE.Color(0.8, 3.2, 3.9)),
    card(0, -3, 1, 6, 4, new THREE.Color(0.45, 0.65, 0.82)),
    card(-2, 0.5, -4, 3, 5, new THREE.Color(0.008, 0.018, 0.021)),
  ]
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromScene(studio, 0.018)
  pmrem.dispose()
  panel.dispose()
  cards.forEach((m) => m.dispose())
  return env
}

const lensShader = {
  uniforms: {
    tDiffuse: { value: null },
    depthMap: { value: null },
    texel: { value: new THREE.Vector2() },
    focus: { value: 4 },
    macro: { value: 0 },
    shock: { value: new THREE.Vector3(0.5, 0.5, -1) },
    pull: { value: new THREE.Vector3(0.5, 0.5, 0) },
    aspect: { value: 1 },
  },
  vertexShader:
    'varying vec2 uv0; void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `
    uniform sampler2D tDiffuse,depthMap;
    uniform vec2 texel;
    uniform float focus,macro,aspect;
    uniform vec3 shock,pull;
    varying vec2 uv0;
    void main() {
      vec2 uv=uv0;
      vec2 split=vec2(0.);
      if(shock.z>=0.){
        vec2 q=(uv-shock.xy)*vec2(aspect,1.);
        float r=length(q),front=r-shock.z*1.05;
        float ring=exp(-front*front*170.)*exp(-shock.z*2.6);
        vec2 dir=q/max(r,.001)/vec2(aspect,1.);
        uv-=dir*ring*front*.75;
        split=dir*ring*.006;
      }
      if(pull.z>.002){
        vec2 q=(uv-pull.xy)*vec2(aspect,1.);
        float g=exp(-dot(q,q)*34./min(1.,aspect*aspect))*pull.z;
        float c=cos(g*.55),s=sin(g*.55);
        uv=pull.xy+(mat2(c,-s,s,c)*q*(1.+g*.45))/vec2(aspect,1.);
      }
      vec3 col=texture2D(tDiffuse,uv).rgb;
      if(dot(split,split)>0.){
        col.r=texture2D(tDiffuse,uv+split).r;
        col.b=texture2D(tDiffuse,uv-split).b;
      }
      {
        float d=texture2D(depthMap,uv).r;
        float z=.06*180./(180.-d*(180.-.06));
        float coc=clamp(abs(z-focus)/max(.12,z),0.,1.)*mix(1.5,5.2,macro);
        if(coc>.45){
        for(int i=0;i<8;i++){
          float a=float(i)*2.399963;
          col+=texture2D(tDiffuse,uv+vec2(cos(a),sin(a))*sqrt((float(i)+1.)/8.)*coc*texel).rgb;
        }
        col/=9.;
        }
      }
      vec2 p=uv*2.-1.;
      col*=1.-.16*pow(min(1.,dot(p,p)*.58),1.4);
      gl_FragColor=vec4(col,1.);
    }`,
}

export function createStage(host: HTMLElement, hooks: Hooks) {
  const mobile = matchMedia('(pointer:coarse)').matches || innerWidth < 720
  const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.03
  renderer.transmissionResolutionScale = mobile ? 0.4 : 0.7
  host.replaceChildren(renderer.domElement)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x132b41)
  scene.fog = new THREE.FogExp2(0x243e53, 0.02)
  const camera = new THREE.PerspectiveCamera(42, 1, 0.06, 180)
  const environment = winterEnvironment(renderer)
  scene.environment = environment.texture
  const moon = new THREE.DirectionalLight(0xaad9ff, 2.05)
  moon.position.set(-5, 9, -2)
  const amber = new THREE.DirectionalLight(0xffce95, 1.65)
  amber.position.set(-4, 6, 6)
  const hemi = new THREE.HemisphereLight(0xa3d9ef, 0x466778, 1.05)
  const lantern = new THREE.PointLight(0xffb556, 19, 14, 2)
  lantern.position.set(0.2, 2.3, 2.8)
  const bounce = new THREE.PointLight(0x44eac8, 16, 12, 2)
  bounce.position.set(3.3, 3, -1)
  scene.add(moon, amber, hemi, lantern, bounce)
  const tree = createTree(mobile),
    jewels = createJewels(mobile),
    cosmos = createCosmos(mobile),
    sky = createSky(mobile)
  const giftRoots: THREE.Object3D[] = jewels.gifts
  const flow = createFlow(renderer, mobile)
  if (reduced) flow.reset(true)
  const beacon = createBeacon()
  const spirit = createSpirit(mobile)
  const greeting = createGreeting(mobile)
  const dedication = createDedication(mobile)
  let greetingLow = false,
    guest = '',
    prologue = false
  camera.layers.enable(1)
  scene.add(beacon.mesh, sky.group, cosmos.group, tree.group, jewels.group, flow.group, spirit.group, greeting.group, dedication.group)

  const mirror = createIceReflection(renderer, scene, cosmos.group, mobile)
  cosmos.setReflection(mirror.texture, mirror.matrix)

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true })
  target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)
  const composer = new EffectComposer(renderer, target)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.42, 1.14)
  composer.addPass(bloom)
  const lens = new ShaderPass(lensShader)
  composer.addPass(lens)
  composer.addPass(new OutputPass())

  let width = 1,
    height = 1,
    portrait = false,
    dpr = 1,
    q = mobile ? 0.83 : 1,
    maxDpr = 1
  function applyQuality() {
    dpr = Math.max(0.55, maxDpr * Math.sqrt(q))
    renderer.setPixelRatio(dpr)
    renderer.setSize(width, height, false)
    composer.setPixelRatio(dpr)
    composer.setSize(width, height)
    bloom.setSize(
      Math.round(width * dpr * (mobile ? 0.45 : 0.75)),
      Math.round(height * dpr * (mobile ? 0.45 : 0.75)),
    )
    flow.setQuality(q)
    mirror.resize(width, height)
    lens.uniforms.aspect.value = width / height
    lens.uniforms.texel.value.set(1 / (width * dpr), 1 / (height * dpr))
  }
  function resize() {
    // A pane that is still collapsed has no aspect ratio; keep the last good one.
    if (!host.clientWidth || !host.clientHeight) return
    width = host.clientWidth
    height = host.clientHeight
    portrait = width / height < 0.91
    maxDpr = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.8, 2200 / Math.max(width, height))
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    applyQuality()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()

  const shot = { ride: 0, canopy: 0, adorn: 0, aurora: 0.13, settle: 0 }
  const timeline = gsap
    .timeline({ paused: true })
    .to(shot, { ride: 1, duration: 5.7, ease: 'sine.inOut' }, 0)
    .to(shot, { canopy: 1, duration: 3.7, ease: 'sine.inOut' }, 2.8)
    .to(shot, { adorn: 1, duration: 2.8, ease: 'power2.inOut' }, 5.55)
    .to(shot, { aurora: 1, duration: 2.7, ease: 'sine.out' }, 8.6)
    .to(shot, { settle: 1, duration: 3.2, ease: 'sine.inOut' }, 8.8)
  let elapsed = 0,
    intro = reduced ? 12 : 0,
    last = 0,
    chapter: Phase | undefined
  let disperse = false,
    scatter = 0,
    travel = false,
    macro = 0,
    otherSky = false,
    theme = 0
  let starAt = -100,
    waveAt = -100,
    fireAt = -100,
    clean = false,
    lastTap = -100,
    shockAt = -100
  let dwell = 0,
    dwellOn = -1,
    dwellDone = false,
    probeAt = 0
  let ptr: number | undefined,
    pressedAt = 0,
    moved = false,
    downX = 0,
    downY = 0,
    recoilAt = -100
  const ndc = new THREE.Vector2(),
    gaze = new THREE.Vector2()
  const field = v(0, 3, 1.45),
    ray = new THREE.Raycaster()
  const interactionPlane = new THREE.Plane(v(0, 0, 1), -1.7)
  const cameraBase = v(),
    aim = v(),
    closePos = v(),
    focusPos = v(),
    physicalCursor = v()
  const probe = new THREE.Vector2()
  let filteredForce = 0
  // A lens of small orbiting grains makes the sign and location of a force legible.
  const fieldGeo = new THREE.BufferGeometry()
  const seeds = Float32Array.from(
    { length: 108 * 3 },
    (_, i) => (((Math.sin(i * 73.673 + 4) * 43212.19) % 1) + 1) % 1,
  )
  fieldGeo.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
  const fieldMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 }, f: { value: 0 }, scale: { value: 1 } },
    vertexShader: `uniform float t,f,scale; varying float a;void main(){
      float age=fract(position.x+t*.85),phase=position.z*6.283+(f>0.?age:-age)*3.;
      float r=(f>0.?1.-age:age)*(.35+position.y*.8);
      vec3 p=vec3(cos(phase)*r,sin(phase)*r,r*.5*sin(phase*1.5));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      gl_PointSize=(1.1+position.z*2.)*scale;
      a=sin(age*3.14159)*abs(f);
    }`,
    fragmentShader: `uniform float f;varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(f>0.?vec3(.36,1.6,1.18):vec3(1.9,.63,.16),a*(1.-smoothstep(.1,1.,r)));}`,
  })
  const fieldHalo = new THREE.Points(fieldGeo, fieldMat)
  fieldHalo.frustumCulled = false
  scene.add(fieldHalo)

  function skip() {
    intro = 12
    timeline.time(12)
    flow.reset(true)
    starAt = elapsed - 4
    if (chapter !== 'free') {
      chapter = 'free'
      hooks.chapter('free')
    }
  }
  function setScatter(on: boolean) {
    if (intro < 12) skip()
    disperse = on
    hooks.state('scatter', on)
    if (on && travel) setTravel(false)
  }
  function setTravel(on: boolean) {
    if (intro < 12) skip()
    if (on && disperse) setScatter(false)
    travel = on
    hooks.state('travel', on)
  }
  function setTheme() {
    if (intro < 12) skip()
    otherSky = !otherSky
    hooks.state('theme', otherSky)
    fireAt = elapsed
  }
  function wave() {
    if (intro < 12) skip()
    waveAt = elapsed
    hooks.sound()
  }
  // Which gift, if any, lies under a point of the picture.
  function giftAt(at: THREE.Vector2) {
    ray.setFromCamera(at, camera)
    let node: THREE.Object3D | null = ray.intersectObjects(jewels.gifts, true)[0]?.object ?? null
    while (node && !giftRoots.includes(node)) node = node.parent
    return node ? giftRoots.indexOf(node) : -1
  }
  function openGift(i: number) {
    jewels.openGift(i)
    hooks.gift(i)
    hooks.sound()
    fireAt = elapsed
  }
  function shock(at: THREE.Vector3) {
    if (reduced) return
    physicalCursor.copy(at).project(camera)
    lens.uniforms.shock.value.set(physicalCursor.x * 0.5 + 0.5, physicalCursor.y * 0.5 + 0.5, 0)
    shockAt = elapsed
  }
  function gesture(event: HandEvent) {
    if (event.type === 'pinch') {
      // A released star only makes sense once the tree has its crown.
      if (chapter === 'free' || !event.on) spirit.pinch(event.on, elapsed)
      return
    }
    if (chapter !== 'free') return
    if (event.type === 'swipe') {
      setTheme()
      shock(spirit.center)
      spirit.burst(spirit.center, 200, 4.4, [...HAND_WIND], elapsed)
      hooks.sound()
      return
    }
    spirit.pulse(event.pose, elapsed)
    shock(spirit.center)
    hooks.sound()
    if (event.pose === 'victory') setTravel(!travel)
    else setScatter(event.pose === 'open')
  }
  function replay() {
    prologue = guest !== ''
    intro = prologue ? -PROLOGUE : 0
    timeline.time(0)
    chapter = 'forest'
    hooks.chapter(chapter)
    disperse = travel = false
    scatter = macro = 0
    starAt = waveAt = fireAt = recoilAt = -100
    hooks.state('scatter', false)
    hooks.state('travel', false)
    lastTap = -100
    hooks.state('theme', otherSky)
    greeting.restart()
    flow.reset()
    jewels.reset()
  }
  function pointerNdc(e: PointerEvent) {
    const rect = host.getBoundingClientRect()
    ndc.set(((e.clientX - rect.left) / width) * 2 - 1, 1 - ((e.clientY - rect.top) / height) * 2)
  }
  host.onpointerdown = (e) => {
    if (ptr !== undefined || e.button !== 0) return
    ptr = e.pointerId
    pointerNdc(e)
    downX = e.clientX
    downY = e.clientY
    pressedAt = elapsed
    moved = false
    host.setPointerCapture(ptr)
  }
  host.onpointermove = (e) => {
    if (ptr !== undefined && ptr !== e.pointerId) return
    pointerNdc(e)
    if (ptr === e.pointerId && Math.hypot(e.clientX - downX, e.clientY - downY) > 8) moved = true
  }
  host.onpointerup = (e) => {
    if (ptr !== e.pointerId) return
    ptr = undefined
    pointerNdc(e)
    const tap = elapsed - pressedAt < 0.45 && !moved
    if (clean && tap && elapsed - lastTap < 0.4) {
      hooks.restore()
      lastTap = -100
      return
    }
    if (tap) lastTap = elapsed
    if (intro < 12) return
    const gift = tap ? giftAt(ndc) : -1
    if (gift >= 0) {
      openGift(gift)
      return
    }
    recoilAt = elapsed
  }
  host.onpointercancel = host.onlostpointercapture = () => {
    ptr = undefined
  }
  document.addEventListener('visibilitychange', () => {
    last = 0
    ptr = undefined
  })
  renderer.domElement.addEventListener('webglcontextlost', () => {
    renderer.setAnimationLoop(null)
    observer.disconnect()
    timeline.kill()
    hooks.lost()
  })

  let frameSum = 0,
    samples = 0
  renderer.setAnimationLoop((stamp) => {
    if (document.hidden) return
    const dt = last ? Math.min((stamp - last) / 1000, 0.5) : 0
    last = stamp
    elapsed += dt
    // Warm-up hitches must not swallow the distant part of the approach.
    intro = Math.min(12, intro + (prologue && intro < 0 ? Math.min(dt, 0.034) : dt))
    // For a named guest the opening takes longer; the curve meets real time at 2.8 s without a jolt.
    const lead = (intro + PROLOGUE) / (2.8 + PROLOGUE)
    timeline.time(prologue && intro < 2.8 ? 2.8 * Math.pow(lead, (2.8 + PROLOGUE) / 2.8) : intro)
    const phase: Phase =
      intro < 2.8
        ? 'forest'
        : intro < 5.55
          ? 'vortex'
          : intro < 8.6
            ? 'adorn'
            : intro < 12
              ? 'ignite'
              : 'free'
    if (phase !== chapter) {
      chapter = phase
      hooks.chapter(phase)
      if (phase === 'ignite') {
        starAt = waveAt = fireAt = elapsed
        hooks.sound()
      }
    }
    scatter = THREE.MathUtils.damp(scatter, Number(disperse), disperse ? 2.1 : 1.75, dt)
    macro = THREE.MathUtils.damp(macro, Number(travel), 1.65, dt)
    theme = THREE.MathUtils.damp(theme, Number(otherSky), 1.5, dt)
    const fly = smooth(macro, 0, 1),
      ride = shot.ride
    const walk = reduced ? 0 : (1 - ride) * Math.sin(ride * 3.6)
    const distance = portrait ? Math.max(11.8, 5.85 / (camera.aspect * 0.76)) : 10.9
    gaze.lerp(spirit.active ? spirit.palm : ndc, 1 - Math.exp(-dt * 2.5))
    cameraBase.set(
      walk * 2.7 + (reduced ? 0 : Math.sin(elapsed * 0.13) * 0.19 + gaze.x * 0.2) * ride,
      1.5 + ride * 1.12 + shot.settle * 0.13,
      distance + 15.4 * (1 - ride) + 0.8 * (1 - shot.settle),
    )
    aim.set(0.1 * walk, 1.8 + 1.13 * ride, 0)
    focusPos.copy(jewels.focus)
    closePos.copy(focusPos).add(physicalCursor.set(0.28, 0.09, portrait ? 1.42 : 1.06))
    camera.position.copy(cameraBase).lerp(closePos, fly)
    camera.position.x += 0.94 * Math.sin(Math.PI * fly)
    camera.position.y += 0.3 * Math.sin(Math.PI * fly)
    aim.lerp(focusPos, fly)
    camera.lookAt(aim)
    camera.updateMatrixWorld()
    lens.uniforms.focus.value = camera.position.distanceTo(aim)
    lens.uniforms.macro.value = fly
    const arrival = dedication.update(dt, elapsed, intro, camera, height * dpr)
    flow.dim(1 - 0.94 * arrival.veil)
    // Focus racks from the forest to the name as it comes near.
    lens.uniforms.focus.value = THREE.MathUtils.lerp(
      lens.uniforms.focus.value,
      Math.max(1.2, arrival.distance),
      arrival.weight,
    )
    lens.uniforms.macro.value = Math.max(fly, 0.18 * arrival.weight)
    const handActive = spirit.active && ptr === undefined
    ray.setFromCamera(handActive ? spirit.palm : ndc, camera)
    ray.ray.intersectPlane(interactionPlane, field)
    const force =
      phase !== 'free'
        ? 0
        : handActive
          ? spirit.pose === 'open'
            ? -0.85
            : spirit.pose === 'fist'
              ? 1
              : 0
          : ptr !== undefined
            ? 1
            : -Math.exp(-Math.max(0, elapsed - recoilAt) * 3.4)
    filteredForce = THREE.MathUtils.damp(filteredForce, force, 12, dt)
    fieldHalo.position.copy(field)
    fieldHalo.visible = Math.abs(filteredForce) > 0.008 && !handActive
    fieldMat.uniforms.t.value = elapsed
    fieldMat.uniforms.f.value = filteredForce
    fieldMat.uniforms.scale.value = dpr
    camera.getWorldDirection(physicalCursor)
    const handDepth = field.clone().sub(camera.position).dot(physicalCursor)
    if (spirit.update(dt, elapsed, camera, handDepth, height * dpr)) {
      shock(physicalCursor.set(0, 6.24, 0))
      wave()
    }
    const pointing = phase === 'free' && spirit.active && spirit.pose === 'point'
    if (pointing && elapsed - probeAt > 0.09) {
      probeAt = elapsed
      physicalCursor.copy(spirit.tips[1]).project(camera)
      const seen = giftAt(probe.set(physicalCursor.x, physicalCursor.y))
      if (seen !== dwellOn) {
        dwellOn = seen
        dwell = 0
        dwellDone = false
      }
    } else if (!pointing) {
      dwellOn = -1
      dwell = 0
      dwellDone = false
    }
    if (dwellOn >= 0 && !dwellDone) {
      dwell = Math.min(1, dwell + dt / 0.8)
      if (dwell >= 1) {
        dwellDone = true
        openGift(dwellOn)
        shock(spirit.tips[1])
        spirit.burst(spirit.tips[1], 220, 3.2, [...HAND_WIND], elapsed)
      }
    }
    spirit.setDwell(dwell)
    flow.stir(spirit.tips, spirit.tipVelocity, spirit.active && !reduced ? spirit.presence : 0)
    greeting.update(
      dt,
      elapsed,
      camera,
      handDepth,
      phase === 'free' && !travel && fly < 0.25 ? 1 : 0,
      greetingLow,
      height,
      height * dpr,
      spirit.tips,
      spirit.active && !reduced ? spirit.presence : 0,
    )
    const shockAge = elapsed - shockAt
    lens.uniforms.shock.value.z = shockAge < 1.6 ? shockAge : -1
    const pull = lens.uniforms.pull.value
    pull.x = spirit.palm.x * 0.5 + 0.5
    pull.y = spirit.palm.y * 0.5 + 0.5
    pull.z = reduced ? 0 : THREE.MathUtils.damp(pull.z, handActive && spirit.pose === 'fist' ? 1 : 0, 5, dt)
    const waveAge = elapsed - waveAt < 3.4 ? elapsed - waveAt : -1
    const fireAge = elapsed - fireAt < 5.5 ? elapsed - fireAt : -1
    const beat = hooks.beat(),
      t = elapsed * (reduced ? 0.28 : 1)
    beacon.update(t, (0.8 + 0.1 * Math.sin(t)) * (1 - smooth(intro, 2.9, 6.3)) * (1 - 0.82 * arrival.weight))
    tree.update(t, shot.canopy, scatter, dpr, beat)
    jewels.update(
      t,
      shot.canopy,
      scatter,
      intro < 8.6 ? -1 : Math.max(0.001, elapsed - starAt),
      beat,
      shot.adorn,
    )
    cosmos.update(t, shot.canopy, scatter, dpr, theme)
    sky.update(t, shot.aurora, theme, waveAge, fireAge)
    flow.update(dt, t, shot.canopy, scatter, field, filteredForce, waveAge, dpr)
    bounce.color.setRGB(0.08 + theme * 0.86, 0.83 - theme * 0.63, 0.62 + theme * 0.2)
    lantern.intensity = 5 + shot.canopy * 13 + beat * 2 + (waveAge >= 0 ? 12 * Math.exp(-waveAge * 2) : 0)
    if (fly < 0.7) mirror.update(elapsed, camera)
    lens.uniforms.depthMap.value = composer.readBuffer.depthTexture
    composer.render()
    if (dt > 0 && elapsed > 1) {
      frameSum += dt
      samples++
      if (frameSum >= 2.4 && samples >= 8) {
        const average = frameSum / samples,
          budget = mobile ? 0.033 : 0.021
        const next =
          average > budget * 1.3
            ? Math.max(0.35, q - 0.15)
            : average < budget * 0.78
              ? Math.min(1, q + 0.07)
              : q
        if (next !== q) {
          q = next
          applyQuality()
        }
        samples = frameSum = 0
      }
    }
  })
  return {
    skip,
    replay,
    wave,
    setScatter,
    setTravel,
    setTheme,
    setClean(on: boolean) {
      clean = on
    },
    hand(frame?: HandFrame) {
      spirit.track(frame)
    },
    gesture,
    setName(name: string) {
      greeting.setName(name)
      dedication.setName(name)
      guest = name
      // The link's own name is known before the first frame.
      if (elapsed === 0 && name && !reduced) {
        prologue = true
        intro = -PROLOGUE
      }
    },
    /** Portrait only: make room at the top of the picture for a panel. */
    setGreetingLow(on: boolean) {
      greetingLow = on
    },
  }
}
