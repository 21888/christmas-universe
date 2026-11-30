import * as THREE from 'three'
import {createSolitaire} from './crystal'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const TAU = Math.PI * 2
const smooth = THREE.MathUtils.smoothstep

// Offset facet rings produce triangular brilliant cuts around the pavilion.
function cutPendant() {
  const sides = 8
  const rings = [
    { y: -1.65, r: 0.025, offset: 0 },
    { y: -0.34, r: 0.83, offset: 0 },
    { y: 0.12, r: 0.98, offset: 0.5 },
    { y: 0.72, r: 0.63, offset: 0 },
    { y: 0.91, r: 0.34, offset: 0.5 },
    { y: 0.94, r: 0.001, offset: 0 },
  ]
  const vertices: number[] = []
  const colors: number[] = []
  function point(row: number, col: number) {
    const { y, r, offset } = rings[row]
    const a = (col + offset) * TAU / sides
    return [r * Math.cos(a), y, r * Math.sin(a)]
  }
  for (let row = 0; row < rings.length - 1; row++) {
    for (let col = 0; col < sides; col++) {
      const a = point(row, col)
      const b = point(row + 1, col)
      const c = point(row + 1, col + 1)
      const d = point(row, col + 1)
      vertices.push(...a, ...b, ...c, ...a, ...c, ...d)
      for (let face = 0; face < 2; face++) {
        const light = .30 + .70 * (.5 + .5 * Math.sin(col*21.3 + row*4.1 + face*9.3))
        for (let v = 0; v < 3; v++) colors.push(light*.93, light*.96, light)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

// Front and back pyramidal facets give the topper a raised central ridge.
function flutedStar() {
  const vertices: number[] = []
  const colors: number[] = []
  const edge = Array.from({ length: 10 }, (_, i) => {
    const angle = Math.PI / 2 + Math.PI * i / 5
    const radius = i % 2 === 0 ? 0.34 : 0.148
    return [Math.cos(angle) * radius, Math.sin(angle) * radius, 0]
  })
  const tint = new THREE.Color()
  function face(a: number[], b: number[], c: number[], strength: number) {
    vertices.push(...a, ...b, ...c)
    tint.setRGB(strength, strength * 0.91, strength * 0.73)
    for (let k = 0; k < 3; k++) colors.push(tint.r, tint.g, tint.b)
  }
  for (let i = 0; i < 10; i++) {
    const next = (i + 1) % 10
    const strength = i % 2 === 0 ? 1 : 0.7
    face([0, 0, 0.14], edge[i], edge[next], strength)
    face([0, 0, -0.12], edge[next], edge[i], strength)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function topperGlint() {
  const material = new THREE.ShaderMaterial({
    uniforms: { strength: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 center = modelViewMatrix * vec4(0., 0., 0., 1.);
        center.xy += position.xy;
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float strength;
      void main() {
        vec2 p = (vUv - .5) * 2.;
        float r = length(p);
        float haze = exp(-8.5 * r) * .4;
        float core = exp(-125. * r * r) * .35 + exp(-320. * r) * 5.;
        float xray = exp(-abs(p.y) * 320.) * exp(-abs(p.x) * 4.8);
        float yray = exp(-abs(p.x) * 350.) * exp(-abs(p.y) * 7.8);
        float glow = (core + haze + xray + yray) * (1. - smoothstep(.75, 1., r));
        gl_FragColor = vec4(vec3(2.8, 1.48, .45) * glow * strength, 1.);
      }
    `,
    blending: THREE.AdditiveBlending, transparent: true,
    depthTest: false, depthWrite: false,
  })
  const glint = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), material)
  glint.renderOrder = 4
  return glint
}

// The grain and narrow printed foil lines remain visible in the close camera.
function wrappingPaper(background: string, ink: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = background
  ctx.fillRect(0, 0, 128, 128)
  ctx.strokeStyle = ink
  ctx.lineWidth = 0.9
  for (let row = -1; row < 5; row++) {
    for (let col = -1; col < 5; col++) {
      const x = col * 40 + (row % 2) * 20
      const y = row * 32
      ctx.beginPath()
      ctx.moveTo(x, y - 16); ctx.lineTo(x + 20, y); ctx.lineTo(x, y + 16); ctx.lineTo(x - 20, y)
      ctx.closePath(); ctx.stroke()
      ctx.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, r = i % 2 ? 1 : 4
        const xx = x + Math.cos(a) * r, yy = y + Math.sin(a) * r
        if (i === 0) ctx.moveTo(xx, yy)
        else ctx.lineTo(xx, yy)
      }
      ctx.closePath(); ctx.fillStyle = ink; ctx.fill()
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshStandardMaterial({ map: tex, roughness: .42, metalness: .19 })
}

// Two broad silk strips fold back on themselves, with the outside edge curled.
function bowLoop(side: number) {
  const coords = [[0,0,0],[.11,.15,-.015],[.32,.19,-.045],[.38,.115,0],[.27,.04,.055],[.13,.02,.05],[0,.02,0]]
  const curve = new THREE.CatmullRomCurve3(coords.map(([x,y,z]) => new THREE.Vector3(x*side,y,z)))
  const vertices: number[] = []
  const indices: number[] = []
  for (let i=0; i<=24; i++) {
    const t = i/24, p = curve.getPoint(t)
    for (let j=0; j<=4; j++) {
      const across = j/4 - .5
      vertices.push(p.x + across*.055*side, p.y + Math.cos(across*Math.PI)*.028, p.z + across*(.11+Math.sin(t*Math.PI)*.06))
    }
    if (i>0) for(let j=0;j<4;j++) {
      const k=(i-1)*5+j
      indices.push(k,k+1,k+5,k+1,k+6,k+5)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function makeGift(index: number, mobile: boolean) {
  const palettes = [
    ['#8d2433', '#ca7861', 0xeab75d],
    ['#d3aa64', '#9e733e', 0x96273a],
    ['#193e31', '#667b4d', 0xe5ba70],
  ] as const
  const [paperColor, printColor, ribbonColor] = palettes[index]
  const wrapper = wrappingPaper(paperColor, printColor)
  const silk = new THREE.MeshPhysicalMaterial({
    color: ribbonColor, roughness: .30, metalness: .61, clearcoat: .24,
    sheen: .55, sheenColor: new THREE.Color(ribbonColor).lerp(new THREE.Color(0xffdfb7), .28),
    sheenRoughness: .52, side: THREE.DoubleSide,
  })
  const root = new THREE.Group()
  const lid = new THREE.Group()
  root.add(lid)
  const w = .9, h = .63, d = .72
  const bar = (x: number, y: number, z: number, px: number, py: number, pz: number) =>
    new THREE.BoxGeometry(x,y,z).translate(px,py,pz)
  function parts(host: THREE.Group, pieces: THREE.BufferGeometry[], mat: THREE.Material) {
    const geometry = mergeGeometries(pieces)
    const mesh = new THREE.Mesh(geometry, mat)
    pieces.forEach(g=>g.dispose())
    host.add(mesh)
    return mesh
  }
  parts(root, [
    bar(w,.04,d,0,-h/2,0), bar(w,h,.035,0,0,(d-.035)/2), bar(w,h,.035,0,0,-(d-.035)/2),
    bar(.035,h,d-.07,(w-.035)/2,0,0), bar(.035,h,d-.07,-(w-.035)/2,0,0),
  ], wrapper)
  parts(root, [
    bar(.13,h,.004,0,0,d/2+.001), bar(.13,h,.004,0,0,-d/2-.001),
    bar(.004,h,.13,w/2+.001,0,0), bar(.004,h,.13,-w/2-.001,0,0),
  ], silk)
  const lidMesh = new THREE.Mesh(new RoundedBoxGeometry(w+.035,.13,d+.035,2,.012), wrapper)
  lid.add(lidMesh)
  const lw = w+.039, ld=d+.039
  parts(lid, [
    bar(.135,.137,ld,0,.001,0), bar(lw,.14,.126,0,0,0),
    bar(lw,.012,ld,0,-.055,0),
  ],silk)
  const bow = new THREE.Group()
  bow.position.y = .073
  bow.rotation.y = .22
  lid.add(bow)
  for(const side of [-1,1]) bow.add(new THREE.Mesh(bowLoop(side),silk))
  const knot = new THREE.Mesh(new RoundedBoxGeometry(.14,.11,.14,2,.032),silk)
  knot.rotation.z=.18
  knot.position.y=.052
  bow.add(knot)

  const tex = new THREE.BufferGeometry()
  const count=mobile?90:210
  const seeds = new Float32Array(count*3)
  for(let i=0;i<count;i++) {
    seeds[i*3]=((i*.618033989)%1)
    seeds[i*3+1]=((i*.754877+ .013)%1)
    seeds[i*3+2]=((i*.443857+ .17)%1)
  }
  tex.setAttribute('position',new THREE.BufferAttribute(seeds,3))
  const sparks = new THREE.ShaderMaterial({
    uniforms:{age:{value:0}},
    vertexShader:`
      uniform float age;
      varying float life;
      varying float hue;
      void main(){
        float t=age-position.x*1.05;
        float a=position.y*6.2832;
        float radius=(.23+.96*position.z)*max(t,0.);
        life=step(0.,t)*(1.-smoothstep(.48,1.9,t));
        vec3 p=vec3(radius*cos(a),.32+t*(2.3+position.y*1.2)-1.55*t*t,radius*sin(a));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((13.+position.z*36.)/max(.1,-mv.z),1.,12.);
        hue=position.z;
      }`,
    fragmentShader:`
      varying float life;
      varying float hue;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        if(r>1. || life<.001) discard;
        gl_FragColor=vec4(mix(vec3(3.,.9,.15),vec3(4.,3.1,1.5),hue)*exp(-4.8*r*r)*life,1.);
      }`,
    blending:THREE.AdditiveBlending, transparent:true, depthWrite:false,
  })
  const fountain=new THREE.Points(tex,sparks)
  fountain.frustumCulled=false; fountain.visible=false
  // Sparks leave the box silhouette and must not intercept tree gestures.
  fountain.raycast = () => {}
  root.add(fountain)
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffda8d })
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(w-.075,d-.075),lightMat)
  inside.position.y=.01; inside.rotation.x=-Math.PI/2
  root.add(inside)
  const mount = [new THREE.Vector3(-1.83,.48,1.33),new THREE.Vector3(1.73,.53,1.6),new THREE.Vector3(-.61,.26,2.04)][index]
  const unit = [ .86,.72,.53 ][index]
  const baseYaw = [-.32,.37,-.19][index]
  let start = -Infinity
  function update(time: number, appear: number) {
    const age = time - start
    const opening = Number.isFinite(age) ? smooth(age,0,.54) * (1-smooth(age,2.55,3.3)) : 0
    root.position.copy(mount)
    root.position.y += .045*Math.sin(time*.87+index*2.1) - (1-appear)*.42
    root.rotation.set(.035*Math.cos(time*.78+index),baseYaw+.075*Math.sin(time*.57+index),.035*Math.sin(time*.7+index))
    root.scale.setScalar(unit*appear)
    root.visible=appear>.001
    lid.position.set(-opening*.13,h/2+.04+opening*.55,opening*-.24)
    lid.rotation.set(opening*-.49,opening*.12,opening*.27)
    inside.visible=opening>.001
    lightMat.color.setRGB(2.6,1.33,.34).multiplyScalar(1+opening*.7)
    fountain.visible=age>=0 && age<3.1
    if(fountain.visible) sparks.uniforms.age.value=age
  }
  return {root,update,open:(time:number)=>{start=time},reset:()=>{start=-Infinity}}
}

function bellShape() {
  const profile = [
    [.12,.97],[.30,.91],[.47,.76],[.54,.51],[.57,.15],[.62,-.11],[.75,-.37],
    [.96,-.52],[1,-.61],[.94,-.68],[.83,-.65],[.61,-.46],[.46,-.07],[.41,.48],[.27,.75],[.04,.85],
  ]
  return new THREE.LatheGeometry(profile.map(([x,y])=>new THREE.Vector2(x,y)),32)
}

export function createJewels(mobile: boolean) {
  const group = new THREE.Group()
  const focus = new THREE.Vector3(.85,3.1,1.2)
  const starMount = new THREE.Group()
  starMount.position.y=6.24
  group.add(starMount)
  const starGold = new THREE.MeshPhysicalMaterial({
    color: 0xffdc87, metalness:.84, roughness:.20, clearcoat:.5, emissive:0xf29d42,
    emissiveIntensity:.38, vertexColors:true, envMapIntensity:1.65,
  })
  starMount.add(new THREE.Mesh(flutedStar(),starGold))
  const glint = topperGlint()
  glint.position.copy(starMount.position)
  group.add(glint)

  const glass = new THREE.MeshPhysicalMaterial({
    color:0xf4fbff, metalness:0, roughness:.045,
    transmission:.98, thickness:.30, ior:1.54, dispersion:.22,
    clearcoat:.22, clearcoatRoughness:.045, envMapIntensity:1.1,
  })
  const metal = (color: number, roughness: number) =>
    new THREE.MeshStandardMaterial({color,metalness:.88,roughness,envMapIntensity:1.31})
  const gold = metal(0xe1ab55,.225)
  const brass = metal(0xbf8843,.28)
  const silver = metal(0xd5dfed,.175)
  const ruby = new THREE.MeshPhysicalMaterial({
    color:0x74091e,metalness:.50,roughness:.24,clearcoat:.70,clearcoatRoughness:.11,
    envMapIntensity:.89,
  })
  // Fine gilding on alternating lacquer baubles becomes legible during the fly-through.
  ruby.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 lacquerUV; varying float engraved;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nlacquerUV=uv; engraved=step(.5,mod(float(gl_InstanceID),2.));')
    shader.fragmentShader = 'varying vec2 lacquerUV; varying float engraved;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
        vec2 motif=vec2(fract(lacquerUV.x*14.)-.5,(lacquerUV.y-.5)*9.);
        float path=abs(abs(motif.x)*.66 + abs(motif.y)-.23);
        float border=abs(abs(motif.y)-.34);
        float d=min(path,border);
        float etching=(1.-smoothstep(.008,.018+fwidth(d),d))*engraved;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.49,.26,.065),etching*.84);
      `)
  }
  const count=mobile?45:77
  const sphere=new THREE.SphereGeometry(1,28,20)
  const batches: THREE.InstancedMesh[]=[]
  const instances=(geom:THREE.BufferGeometry,mat:THREE.Material)=>{
    const mesh=new THREE.InstancedMesh(geom,mat,count)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled=false
    group.add(mesh); batches.push(mesh)
    return mesh
  }
  const solitaire=createSolitaire()
  group.add(solitaire)
  const crystals=instances(cutPendant(),glass)
  const goldBalls=instances(sphere,gold)
  const redBalls=instances(sphere,ruby)
  const bellShells=instances(bellShape(),brass)
  const clappers=instances(sphere,gold)
  const capMesh=instances(new THREE.CylinderGeometry(.72,1,1,12),gold)
  const threads=instances(new THREE.CylinderGeometry(1,1,1,5),brass)
  const loops=instances(new THREE.TorusGeometry(1,.15,5,12),silver)
  const gifts = Array.from({length:3},(_,i)=>makeGift(i,mobile))
  gifts.forEach(g=>group.add(g.root))
  const ornaments=Array.from({length:count},(_,i)=>{
    const n=(i+.54)/count
    const y=.38+(1-Math.pow(1-n,.68))*5.37
    const az=i*2.39996+Math.sin(i*23.7)*.14+.29
    const r=(1-y/6)**.87 * 2.15*(1.055+Math.sin(i*6.97)*.04)
    const style = i%12
    const kind = style===0 || style===5 ? 'bell' : style===4 || style===7 || style===10 ? 'crystal' : style%3===0||style===1 ? 'red':'gold'
    return {
      x:Math.cos(az)*r, y, z:Math.sin(az)*r, az, kind,
      radius:(.073+.103*(1-n)+.035*Math.sin(i*2.7))*(kind==='crystal'?.79:1),
      thread:.11+.055*(1+Math.cos(i*1.2)), phase:(i*1.72)%TAU,
    }
  })
  Object.assign(ornaments[0],{x:focus.x,y:focus.y,z:focus.z,kind:'crystal',radius:.227,thread:.24,phase:.41,az:.38})
  const dummy=new THREE.Object3D()
  function place(batch:THREE.InstancedMesh,x:number,y:number,z:number,
    sx:number,sy:number,sz:number,yaw:number,lean=0) {
    dummy.position.set(x,y,z); dummy.rotation.set(0,yaw,lean); dummy.scale.set(sx,sy,sz)
    dummy.updateMatrix()
    batch.setMatrixAt(batch.count++,dummy.matrix)
  }
  let lastTime=0
  function update(time:number,formation:number,scatter:number,ignitionAge:number,beat:number,ornamentAssembly?:number) {
    lastTime=time
    const assembly=ornamentAssembly??smooth(formation,.38,.98)
    const gather=1-smooth(scatter,0,.92)
    solitaire.visible=false
    for(const b of batches) b.count=0
    if(assembly>.001 && gather>.001) for(let i=0;i<count;i++) {
      const {x,y,z,az,kind,radius,thread,phase}=ornaments[i]
      const order=((i*0.75487766+.05)%1)*.48
      const arrive=smooth(assembly,order,order+.52)
      if(arrive<=.001) continue
      const distance=1-arrive
      const a=az+distance*1.75
      const sway=Math.sin(time*(kind==='bell'?1.05:.61)+phase)*(kind==='bell'?.14:.043)
      const cx=x+distance*(4.6+Math.cos(phase))*Math.cos(a)+Math.sin(sway)*thread
      const cz=z+distance*(3.7+Math.sin(phase))*Math.sin(a)
      const cy=y+distance*(1.65+Math.sin(phase*2.1)*2)
      const scale=radius*gather*smooth(arrive,0,.28)
      const yaw=az+time*.15+distance*2.5
      const body=kind==='bell'?bellShells:kind==='crystal'?crystals:kind==='red'?redBalls:goldBalls
      if(i===0) {
        solitaire.visible=true
        solitaire.position.set(cx,cy,cz)
        solitaire.scale.setScalar(scale)
        solitaire.rotation.set(0,yaw,sway)
      } else place(body,cx,cy,cz,scale,scale,scale,yaw,sway)
      if(kind==='bell') {
        place(clappers,cx+Math.sin(sway*2.7)*scale*.4,cy-.72*scale,cz,.214*scale,.214*scale,.214*scale,yaw)
      }
      const top=cy+scale*(kind==='crystal'?.93:.98)
      place(capMesh,cx,top,cz,scale*.28,scale*.2,scale*.28,yaw)
      place(loops,cx,top+scale*.24,cz,scale*.16,scale*.20,scale*.16,az)
      const len=thread*gather*arrive
      place(threads,cx-sway*len/2,top+scale*.42+len/2,cz,scale*.017,len,scale*.017,0,sway)
    }
    for(const batch of batches) {
      batch.visible=batch.count>0
      batch.instanceMatrix.needsUpdate=true
    }
    const starScale=ignitionAge<0?0:smooth(ignitionAge,0,.35)*gather
    starMount.scale.setScalar(starScale)
    starMount.visible=starScale>.001
    starMount.rotation.y=.11*Math.sin(time*.33)
    const flash=Math.exp(-3.1*Math.max(0,ignitionAge))
    starGold.emissiveIntensity=.34+flash*1.8
    glint.visible=starMount.visible
    glint.material.uniforms.strength.value=starScale*(.73+.07*Math.sin(time*1.7)+beat*.15+flash*1.7)
    gifts.forEach((g,i)=>g.update(time,smooth(assembly,.18+i*.12,.77+i*.09)*gather))
  }
  return {
    group,update,focus,gifts:gifts.map(g=>g.root),
    openGift(index:number) { gifts[index]?.open(lastTime) },
    reset(){ gifts.forEach(g=>g.reset()) },
  }
}
