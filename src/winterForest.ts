import * as THREE from 'three'

function noiseSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 0x100000000
  }
}

const columns = 4
const rows = 2
const aspect = .61

// Paint the eight specimens with depth-sorted branches. Each branch grows
// lateral sprays whose snow burden bends the tips below their attachment.
function createSpruceAtlas(mobile: boolean) {
  const height = mobile ? 416 : 640
  const width = Math.round(height * aspect)
  const atlas = document.createElement('canvas')
  atlas.width = columns * width
  atlas.height = rows * height
  const ctx = atlas.getContext('2d')!

  for (let specimen = 0; specimen < columns * rows; specimen++) {
    const random = noiseSource(965 + specimen * 2343)
    const lean = (random() - .5) * .132
    const bottom = .045 + Math.pow(random(),2) * .22
    const breadth = .64 + random() * .43
    const load = .30 + random() * .66
    const count = 16 + Math.floor(random()*14)
    const trunkX = (y: number) => lean * y * y + .005 * Math.sin(7*y + specimen)
    ctx.save()
    // Low, snow-heavy boughs sometimes bend below the root. Preserve a transparent
    // gutter so their needles cannot contaminate a neighboring specimen's crown.
    ctx.beginPath()
    ctx.rect(width*(specimen%columns)+4,height*Math.floor(specimen/columns)+4,width-8,height-8)
    ctx.clip()
    ctx.translate(width * (specimen % columns + .5), height * (Math.floor(specimen/columns) + .982))
    ctx.scale(height*.963, -height*.963)
    ctx.fillStyle = '#2c3030'
    ctx.beginPath()
    ctx.moveTo(-.008, 0)
    ctx.lineTo(trunkX(.6)-.003, .6)
    ctx.lineTo(trunkX(1), 1)
    ctx.lineTo(trunkX(.6)+.003, .6)
    ctx.lineTo(.009, 0)
    ctx.fill()
    ctx.strokeStyle = '#525854'
    ctx.lineWidth = .0025
    ctx.beginPath()
    ctx.moveTo(.005, .001); ctx.quadraticCurveTo(-.001, .33, trunkX(.70)+.002,.70)
    ctx.stroke()

    const branches: {z:number; x:number; y:number; length:number; angle:number; slope:number; load:number}[] = []
    let rotation = random()*6.28
    for (let level=0; level<count; level++) {
      const t = level/(count-1)
      const h = THREE.MathUtils.lerp(bottom,.988,t)
      const radius = .278*breadth * Math.pow(1-t,.64+(specimen%3)*.18) * (1-.18*Math.exp(-t*13))
      const number = Math.ceil(7.4 - 3.8*t + random()*2)
      rotation += 2.39996 + .36*random()
      for (let k=0;k<number;k++) {
        const angle = rotation + (k+.34*(random()-.5))*6.28318/number
        const wind = .83 + .18*Math.sin(angle+specimen*1.7) + .07*Math.cos(level*1.9);
        const len = (.66 + .40*random()) * radius*wind + .005
        const elevation = h + (random()-.5)*.027*(1-t)
        branches.push({z:Math.sin(angle)*len*.64, x:trunkX(elevation), y:elevation,
          length:len, angle, slope:.10+random()*.24, load: load*(.65+.35*random())})
      }
    }

    const tint = (r:number,g:number,b:number) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`
    const paintSpray = (x:number, y:number, ex:number, ey:number, thick:number, light:number, snow:number) => {
      const veinX = ex-x
      const veinY = ey-y
      const dark = .75 + light*.32
      // Distinct pointed needles break the underside silhouette of each lateral spray.
      ctx.fillStyle = tint(17*dark, 35*dark, 38*dark)
      ctx.beginPath()
      ctx.moveTo(x,y)
      const teeth = Math.max(6,Math.ceil(Math.abs(veinX)*height*.92))
      for (let i=1;i<=teeth;i++) {
        const u = i/teeth
        const envelope = Math.sin(u*Math.PI)*thick
        const xx = x + veinX*u
        const yy = y + veinY*u
        ctx.lineTo(xx-veinX*(.014+random()*.025), yy-envelope*(.67+random()*1.0))
        ctx.lineTo(xx, yy-envelope*(.29+random()*.26))
      }
      ctx.lineTo(ex,ey)
      ctx.bezierCurveTo(x+veinX*.74,y+veinY*.74+thick*.64,x+veinX*.31,y+veinY*.31+thick*.70,x,y)
      ctx.fill()
      if (snow < .12) return
      // A broken cap of accumulated snow follows the actual spray; its underside
      // reflects dark needles and its upper ridge catches cold moonlight.
      const thickness = thick * (.43+snow*.76)
      const shade = .56 + light*.44
      ctx.fillStyle = tint(76*shade,103*shade,113*shade)
      ctx.beginPath()
      ctx.moveTo(x + veinX*.04,y + veinY*.04)
      const bumps = 7
      const crest: [number,number][] = []
      for (let i=1;i<bumps;i++) {
        const u = i/bumps
        const e = Math.sin(Math.PI*u)
        crest.push([x+veinX*u, y+veinY*u + thickness*e*(.65+random()*.65)])
      }
      for (let i=0;i<crest.length-1;i++) {
        const a=crest[i], b=crest[i+1]
        ctx.quadraticCurveTo(a[0],a[1],(a[0]+b[0])*.5,(a[1]+b[1])*.5)
      }
      ctx.lineTo(ex,ey)
      for (let i=bumps-1;i>0;i--) {
        const u = i/bumps
        ctx.lineTo(x+veinX*u, y+veinY*u-thickness*Math.sin(Math.PI*u)*(.15+random()*.34))
      }
      ctx.closePath()
      ctx.fill()
      const frost = .53+.47*light
      ctx.fillStyle = tint((99+snow*39)*frost,(134+snow*31)*frost,(145+snow*31)*frost)
      ctx.beginPath()
      ctx.moveTo(x+veinX*.12,y+veinY*.12)
      for (let i=0;i<crest.length-1;i++) {
        const a=crest[i], b=crest[i+1]
        ctx.quadraticCurveTo(a[0],a[1],(a[0]+b[0])*.5,(a[1]+b[1])*.5)
      }
      ctx.lineTo(x+veinX*.91,y+veinY*.91)
      for (let i=crest.length-1;i>=0;i--) {
        const u=(i+1)/bumps
        ctx.lineTo(crest[i][0],crest[i][1] - thickness*Math.sin(Math.PI*u)*(.19+random()*.32))
      }
      ctx.closePath(); ctx.fill()
      // Short broken flecks along the upper crust avoid a polished continuous ribbon.
      const specks = Math.ceil(Math.abs(veinX)*height*.34)
      ctx.fillStyle=tint((124+snow*20)*frost,(158+snow*24)*frost,(170+snow*23)*frost)
      for (let i=0;i<specks;i++) {
        const u=.09+.80*random()
        const crust=thickness*Math.sin(Math.PI*u)*(.40+.42*random())
        ctx.fillRect(x+veinX*u,y+veinY*u+crust,.0013,.00085)
      }
    }

    branches.sort((a,b) => a.z-b.z)
    for (const b of branches) {
      const cx=Math.cos(b.angle), cz=Math.sin(b.angle)
      const endY = (u:number) => b.y - b.length*(b.slope*u+.18*Math.sin(Math.PI*u)) - .027*b.length*cz*u
      const light = THREE.MathUtils.clamp(.37 + .25*cx - .19*cz + b.y*.21 + .17*random(),0,1)
      const pairs = Math.ceil(5 + 8*b.length/.28)
      ctx.strokeStyle = '#293e3e'
      ctx.lineWidth = .0018 + .008*b.length
      ctx.beginPath()
      ctx.moveTo(b.x,b.y)
      ctx.quadraticCurveTo(b.x+cx*b.length*.48,endY(.55)-.026*b.length,b.x+cx*b.length,endY(1))
      ctx.stroke()
      for (let step=1;step<=pairs;step++) {
        const u=step/(pairs+1)
        const x=b.x+b.length*cx*u, y=endY(u)
        const spacing=b.length/pairs
        const twigSpan=b.length*(.045+.32*Math.pow(Math.sin(Math.PI*u),.59))*(.84+.24*random())
        for (const side of [-1,1]) {
          const tipX=x+twigSpan*(cx*.57 - cz*side*.73)
          const tipY=y+twigSpan*(-.16-.33*random() -.08*(cz*.57+cx*side*.73))
          paintSpray(x,y,tipX,tipY,spacing*(.47+.38*random()),light*(.8+.2*random()),b.load*random()*1.5)
        }
      }
      paintSpray(b.x+cx*b.length*.62,endY(.62),b.x+cx*b.length,endY(1),
        .002+b.length*.038,light,b.load)
    }
    ctx.restore()
  }
  const texture = new THREE.CanvasTexture(atlas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

// Bake the same branch silhouettes onto the snow in moon-space. A separate
// broad contact lobe stops trunks from hovering when the moon is nearly edge-on.
function shadowCanvas(size: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  return canvas
}

function snowShadows(
  atlas: HTMLCanvasElement,
  grove: {x:number;z:number;height:number}[],
  tiles: Float32Array,
  matrices: THREE.InstancedMesh,
  mobile: boolean,
) {
  const size = mobile ? 512 : 1024
  const cast = shadowCanvas(size)
  const ctx = cast.getContext('2d')!
  const pixels = size / 80
  const matrix = new THREE.Matrix4()
  const w = atlas.width/columns, h=atlas.height/rows

  // Copy only opacity so that bright snow-covered branches cast shadows too.
  const silhouette = document.createElement('canvas')
  silhouette.width = atlas.width
  silhouette.height = atlas.height
  const ink=silhouette.getContext('2d')!
  ink.drawImage(atlas,0,0)
  ink.globalCompositeOperation='source-in'
  ink.fillStyle='#000'
  ink.fillRect(0,0,atlas.width,atlas.height)

  grove.forEach((tree,i) => {
    if (Math.abs(tree.x)>48) return
    matrices.getMatrixAt(i,matrix)
    const width=Math.hypot(matrix.elements[0],matrix.elements[2])*Math.sign(matrix.elements[0])
    // Map the original crown's vertical direction onto the direction of light travel.
    ctx.setTransform(.61*width*pixels, -.79*width*pixels, -.65*tree.height*pixels, -.5*tree.height*pixels,
      (tree.x+40)*pixels,(tree.z+40)*pixels)
    ctx.globalAlpha=.59
    const sx=tiles[i*2]*w
    const sy=(rows-1-tiles[i*2+1])*h
    ctx.drawImage(silhouette,sx,sy,w,h,-.5,-1,1,1)
  })

  const result=shadowCanvas(size)
  const ground=result.getContext('2d')!
  ground.fillStyle='white'
  ground.fillRect(0,0,size,size)
  ground.filter=`blur(${mobile ? .8 : 1.3}px)`
  ground.globalAlpha=.78
  ground.drawImage(cast,0,0)
  ground.filter='none'
  ground.globalAlpha=1
  // Use one feathered contact texture for all trees.
  const contact=shadowCanvas(64)
  const brush=contact.getContext('2d')!
  const g=brush.createRadialGradient(32,32,1,32,32,32)
  g.addColorStop(0,'rgba(0,0,0,.58)')
  g.addColorStop(.30,'rgba(0,0,0,.35)')
  g.addColorStop(1,'rgba(0,0,0,0)')
  brush.fillStyle=g
  brush.fillRect(0,0,64,64)
  for(const tree of grove) {
    const rx=tree.height*.29*pixels, rz=rx*.84
    ground.drawImage(contact,(tree.x+40)*pixels-rx,(tree.z+40)*pixels-rz,rx*2,rz*2)
  }
  const texture=new THREE.CanvasTexture(result)
  texture.flipY=false
  texture.colorSpace=THREE.NoColorSpace
  return texture
}

export function createWinterForest(mobile: boolean, groundHeight: (x:number,z:number)=>number) {
  const random = noiseSource(1245)
  const grove: {x:number;z:number;height:number;intensity:number}[] = []
  function add(x:number,z:number,height:number,intensity:number) {
    grove.push({x,z,height,intensity})
  }

  // A sinuous clearing with irregular clumps rather than evenly spaced rows.
  for (const side of [-1,1]) {
    for (let i=0;i<(mobile ? 28:43);i++) {
      const z=-9+29*random()
      const verge=4.25+.65*Math.cos(z*.38+side)
      const x=side*(verge + .75 + Math.pow(random(),.86)*17)
      const height=2.9+7.7*Math.pow(random(),.63)
      add(x,z,height*(z > 7 ? .92 : .80),.68+.34*random())
    }
  }
  for (let i=0;i<(mobile?185:270);i++) {
    const patch = Math.floor(i / 7)
    const originX = 48*Math.sin(patch*18.39+.43)
    const originZ = -20.5-9*Math.sin(patch*3.05+.9)
    const z=originZ+(random()-.5)*9.1
    const x=originX+(random()-.5)*11.
    const central=Math.exp(-x*x/64)
    const height=(2.4+7.9*Math.pow(random(),.75))*(1-.38*central)
    add(x,z,height*.78,.61+.34*random())
  }
  // The flanking spruces are visible on the approach, then slide out of frame.
  add(-4.9,10.9,8.8,.82)
  add(5.5,13.2,10.7,.81)
  add(-6.2,5.3,7.05,.92)
  add(7.25,4.3,6.03,.81)
  add(-5.85,-1.7,5.17,1)
  add(5.15,-2.4,4.83,.78)
  add(-4.65,-5.6,2.39,.93)
  add(-5.1,-.1,1.38,.77)
  add(4.42,-3.2,1.02,.71)
  add(5.60,-1.25,1.81,.79)
  add(4.12,-7.6,2.79,.82)

  const count=grove.length
  const geometry=new THREE.PlaneGeometry(1,1)
  geometry.translate(0,.5,0)
  const offsets=new Float32Array(count*2)
  const texture = createSpruceAtlas(mobile)
  const material = new THREE.MeshBasicMaterial({
    map:texture, alphaTest:.20, side:THREE.DoubleSide, fog:true,
  })
  material.onBeforeCompile = shader => {
    shader.vertexShader='attribute vec2 atlasTile;\n'+shader.vertexShader
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vMapUv = (mix(vec2(.006), vec2(.994), vMapUv) + atlasTile) / vec2(4., 2.);
    `)
  }
  const mesh = new THREE.InstancedMesh(geometry,material,count)
  const transform = new THREE.Object3D()
  const color = new THREE.Color()
  grove.forEach((tree,index) => {
    const tile=Math.floor(random()*8)
    offsets.set([tile%columns,Math.floor(tile/columns)],index*2)
    transform.position.set(tree.x,groundHeight(tree.x,tree.z)-.025,tree.z)
    transform.rotation.set(0,(random()-.5)*.42,(random()-.5)*.087)
    const width = aspect*tree.height*(.65+random()*.51)
    transform.scale.set((random()<.5 ? -1 : 1)*width,tree.height,1)
    transform.updateMatrix()
    mesh.setMatrixAt(index,transform.matrix)
    const depth = THREE.MathUtils.clamp((-tree.z-8)/35,0,1)
    // The snow in the foreground is in shadow; open sky gives the far wood a cooler cast.
    color.setRGB((.54+depth*.07)*tree.intensity,(.62+depth*.09)*tree.intensity,(.69+depth*.10)*tree.intensity)
    mesh.setColorAt(index,color)
  })
  geometry.setAttribute('atlasTile',new THREE.InstancedBufferAttribute(offsets,2))
  mesh.name='Moonlit spruce grove'
  const group = new THREE.Group()
  group.add(mesh)
  group.userData.snowShadow=snowShadows(texture.image,grove,offsets,mesh,mobile)
  return group
}
