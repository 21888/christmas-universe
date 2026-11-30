import * as THREE from 'three'
import { WISH } from './greetingName'

const FACE = "'Songti SC', 'STSong', 'Noto Serif SC', 'Source Han Serif SC', 'SimSun', serif"
const FRAME_H = 560 // canvas pixels; the block is scaled to the space the scene leaves free

const material = {
  transparent: true,
  depthWrite: false,
  depthTest: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  toneMapped: false,
} as const

type Row = { text: string; size: number; gap: number; y: number; weight?: number }
/** Red holds the sharp lettering, green the light it sheds, blue a tight blur to shape bevels. */
export function letter(rows: Row[], ornament?: number, hairline = 2.5) {
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  const measure = (row: Row) => {
    // Letters of cursive scripts must stay joined; only CJK is tracked out.
    const han = /^[\p{Script=Han}·]+$/u.test(row.text)
    const latin = /^[\p{Script=Latin}\p{N}\p{P} ]+$/u.test(row.text)
    g.font = latin ? `italic ${row.size}px Georgia, 'Times New Roman', ${FACE}` : `${row.weight ?? 600} ${row.size}px ${FACE}`
    const parts = han ? Array.from(row.text) : [row.text]
    const widths = parts.map((part) => g.measureText(part).width)
    const gap = row.size * row.gap
    return { parts, widths, gap, total: widths.reduce((a, b) => a + b, 0) + gap * (parts.length - 1) }
  }
  const width = Math.min(2600, Math.max(760, ...rows.map((row) => measure(row).total + 220)))
  canvas.width = Math.ceil(width)
  canvas.height = FRAME_H
  g.fillStyle = '#000'
  g.fillRect(0, 0, canvas.width, FRAME_H)
  g.textBaseline = 'middle'
  g.lineCap = 'round'
  for (const [blur, shade, ink] of [
    [64, '#0f0', '#f00'],
    [22, '#0f0', '#f00'],
    [9, '#00f', '#f00'],
  ] as const) {
    // Channels are added, so each pass leaves the others intact.
    g.globalCompositeOperation = 'lighter'
    g.shadowColor = shade
    g.shadowBlur = blur
    g.fillStyle = g.strokeStyle = ink
    for (const row of rows) {
      const { parts, widths, gap, total } = measure(row)
      g.save()
      const fit = Math.min(1, (canvas.width - 180) / total)
      g.translate(canvas.width / 2, row.y)
      g.scale(fit, fit)
      let x = -total / 2
      parts.forEach((part, i) => {
        g.fillText(part, x, 0)
        x += widths[i] + gap
      })
      g.restore()
    }
    if (ornament) {
      const c = canvas.width / 2,
        y = ornament
      g.lineWidth = hairline
      for (const side of [-1, 1]) {
        g.beginPath()
        g.moveTo(c + side * 34, y)
        g.lineTo(c + side * 210, y)
        g.stroke()
      }
      g.beginPath()
      for (let i = 0; i < 8; i++) {
        const r = (i % 2 ? 4 : 19) * Math.min(1, hairline / 2)
        g.lineTo(c + Math.sin((i * Math.PI) / 4) * r, y - Math.cos((i * Math.PI) / 4) * r)
      }
      g.fill()
    }
  }
  return { canvas, pixels: g.getImageData(0, 0, canvas.width, FRAME_H).data }
}

/** Pixel coordinates (x, y, x, y, …) that lie on the lettering. */
export function inkOf({ canvas, pixels }: ReturnType<typeof letter>) {
  const ink: number[] = []
  for (let y = 0; y < canvas.height; y += 3)
    for (let x = 0; x < canvas.width; x += 3) if (pixels[(y * canvas.width + x) * 4] > 130) ink.push(x, y)
  return ink
}

export function createGreeting(mobile: boolean) {
  const group = new THREE.Group()
  group.visible = false
  const count = mobile ? 1300 : 3000
  const uniforms = {
    uMap: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uReveal: { value: 0 },
    uFade: { value: 0 },
    uScale: { value: 1 },
    uStir: { value: 0 },
    uTips: { value: Array.from({ length: 5 }, () => new THREE.Vector3()) },
  }
  const noise = /* glsl */ `
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}`
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      ...material,
      // Lettering records its own depth, or the lens would blur it with the far forest.
      depthTest: true,
      depthFunc: THREE.AlwaysDepth,
      depthWrite: true,
      uniforms,
      vertexShader:
        'varying vec2 vUv;varying vec2 vP;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vP=(modelMatrix*vec4(position,0.)).xy;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `
        uniform sampler2D uMap;uniform float uTime,uReveal,uFade;varying vec2 vUv;varying vec2 vP;${noise}
        void main(){
          vec2 m=texture2D(uMap,vUv).rg;
          float front=uReveal*1.75-.35-vUv.x*.85-noise(vP*9.)*.22;
          float shown=smoothstep(0.,.16,front);
          if(shown*max(m.r,m.g)<.04)discard;
          float hot=shown*(1.-smoothstep(.05,.40,front));
          vec3 gold=mix(vec3(.93,.50,.16),vec3(1.02,.82,.50),smoothstep(.15,.85,vUv.y+.10*sin(vUv.x*5.+uTime*.3)));
          float sweep=fract(uTime*.11)*2.4-.7;
          float gleam=exp(-pow((vUv.x+vUv.y*.28-sweep)*7.,2.));
          vec3 col=gold*m.r*(.92+.9*gleam+1.5*hot);
          float tw=step(.93,hash(floor(vP*62.)))*pow(.5+.5*sin(uTime*3.+hash(floor(vP*62.))*700.),4.);
          col+=vec3(1.2,1.05,.8)*tw*m.r;
          col+=mix(vec3(1.,.50,.16),vec3(.35,.85,.8),vUv.x*.4)*m.g*(.20+.05*sin(uTime*1.3)+.5*hot);
          gl_FragColor=vec4(col,clamp(m.g*.34+m.r*.5,0.,.75))*shown*uFade;
        }`,
    }),
  )
  const geometry = new THREE.BufferGeometry()
  const home = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  const seed = new THREE.BufferAttribute(
    Float32Array.from({ length: count * 3 }, () => Math.random()),
    3,
  )
  geometry.setAttribute('position', home)
  geometry.setAttribute('seed', seed)
  const motes = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      ...material,
      uniforms,
      vertexShader: `
        uniform float uTime,uReveal,uFade,uScale,uStir;uniform vec3 uTips[5];attribute vec3 seed;varying vec4 vC;
        void main(){
          // position.xy is world-sized around the block; position.z keeps 0–1 reading order.
          float u=smoothstep(0.,1.,clamp((uReveal*1.9-position.z*.75-seed.x*.25)/.75,0.,1.));
          float a=seed.y*6.283+(1.-u)*5.;
          vec3 far=vec3(cos(a),sin(a)*.7,sin(a*1.7)*.5)*(1.1+seed.z*2.6);
          vec3 p=vec3(position.xy,0.)+far*(1.-u)*(1.-u);
          float life=fract(seed.z*7.+uTime*(.05+.07*seed.x)),loose=step(.72,seed.y);
          p+=loose*u*vec3(sin(life*7.+seed.x*30.)*.10,life*.42,.05*sin(life*9.));
          vec4 w=modelMatrix*vec4(p,1.);
          for(int i=0;i<5;i++){
            vec3 d=w.xyz-uTips[i];
            w.xyz+=normalize(d+.001)*exp(-dot(d,d)*7.)*.36*uStir;
          }
          vec4 mv=viewMatrix*w;
          gl_Position=projectionMatrix*mv;
          float tw=.45+.55*sin(uTime*(2.+seed.x*5.)+seed.y*80.);
          float fade=mix(1.,sin(life*3.14159),loose*u);
          float flying=smoothstep(0.,.12,u)*(1.-u);
          vC=vec4(mix(vec3(1.35,.78,.30),vec3(.75,1.05,1.2),step(.82,seed.x)),uFade*fade*max(flying*1.2,u*tw*.55));
          float big=pow(fract(seed.z*19.3),7.);
          gl_PointSize=clamp((.014+.055*big)*uScale/max(.3,-mv.z),1.,26.);
        }`,
      fragmentShader:
        'varying vec4 vC;void main(){vec2 q=abs(gl_PointCoord-.5)*2.;float r=length(q);float g=exp(-r*r*6.)+.6*exp(-min(q.x,q.y)*18.-max(q.x,q.y)*3.);gl_FragColor=vec4(vC.rgb*g*vC.a*(1.-smoothstep(.75,1.,r)),0.);}',
    }),
  )
  face.renderOrder = 10
  motes.renderOrder = 11
  face.frustumCulled = motes.frustumCulled = false
  // The camera-facing lettering belongs to the viewer, not to the lake's reflection.
  face.layers.set(1)
  motes.layers.set(1)
  group.add(face, motes)

  let aspect = 2,
    current: string | undefined,
    reveal = 0,
    fade = 0,
    lift = 0
  const forward = new THREE.Vector3(),
    crown = new THREE.Vector3()

  function build(name: string) {
    current = name
    const art = letter(
      name
        ? [
            { text: name, size: 214, gap: 0.14, y: 190 },
            { text: WISH, size: 92, gap: 0.42, y: 440 },
          ]
        : [{ text: WISH, size: 170, gap: 0.24, y: FRAME_H / 2 }],
      name ? 338 : undefined,
    )
    const { canvas } = art
    uniforms.uMap.value?.dispose()
    const texture = new THREE.CanvasTexture(canvas)
    texture.anisotropy = 4
    uniforms.uMap.value = texture
    aspect = canvas.width / canvas.height
    face.scale.set(aspect, 1, 1)
    const ink = inkOf(art)
    for (let i = 0; i < count; i++) {
      const k = ink.length ? Math.floor(Math.random() * (ink.length / 2)) * 2 : 0
      const x = ink[k] / canvas.width,
        y = ink[k + 1] / canvas.height
      home.setXYZ(i, (x - 0.5) * aspect, 0.5 - y, x)
    }
    home.needsUpdate = true
    reveal = 0
  }
  return {
    group,
    setName(name: string) {
      if (current !== name) build(name)
    },
    restart() {
      reveal = fade = 0
    },
    update(
      dt: number,
      time: number,
      camera: THREE.PerspectiveCamera,
      distance: number,
      show: number,
      low: boolean,
      height: number,
      pixels: number,
      tips: THREE.Vector3[],
      stir: number,
    ) {
      if (current === undefined) return
      fade = THREE.MathUtils.damp(fade, show, show ? 3 : 4, dt)
      if (show > 0.5) reveal = Math.min(1, reveal + dt / 3.2)
      group.visible = fade > 0.01
      if (!group.visible) return
      const d = Math.max(0.8, distance)
      const viewH = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)),
        viewW = viewH * camera.aspect
      let x = 0,
        y = 0,
        boxW: number,
        boxH: number
      if (camera.aspect < 0.91) {
        // Portrait: the sky between the title and the crown, or the ice when that is taken.
        crown.set(0, 6.24, 0).project(camera)
        const top = 1 - 132 / height
        const bottom = Math.min(top - 0.16, crown.y + 60 / height)
        lift = THREE.MathUtils.damp(lift, low ? 1 : 0, 4, dt)
        y = (THREE.MathUtils.lerp((top + bottom) / 2, -0.58, lift) * viewH) / 2
        boxW = viewW * 0.86
        boxH = (THREE.MathUtils.lerp(Math.max(0.2, top - bottom), 0.2, lift) * viewH) / 2
      } else {
        const edge = viewW * 0.03
        boxW = Math.max(viewW * 0.2, viewW / 2 - viewH * 0.17 - edge)
        boxW = Math.min(boxW, viewH * 0.62)
        boxH = viewH * 0.36
        x = -(viewH * 0.17 + (viewW / 2 - viewH * 0.17) / 2) + edge * 0.2
        y = viewH * 0.1
      }
      group.scale.setScalar(Math.min(boxW / aspect, boxH))
      camera.getWorldDirection(forward)
      group.quaternion.copy(camera.quaternion)
      group.position
        .set(x, y + Math.sin(time * 0.6) * 0.012 * viewH * 0.3, 0)
        .applyQuaternion(camera.quaternion)
        .addScaledVector(forward, d)
        .add(camera.position)
      uniforms.uTime.value = time
      uniforms.uReveal.value = reveal
      uniforms.uFade.value = fade
      uniforms.uScale.value = pixels * 0.5 * camera.projectionMatrix.elements[5]
      uniforms.uStir.value = stir
      tips.forEach((tip, i) => uniforms.uTips.value[i].copy(tip))
    },
  }
}
