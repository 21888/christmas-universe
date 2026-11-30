import * as THREE from 'three'

const TAU = Math.PI * 2
const height = 6
const radiusAt = (y: number) => 2.15 * Math.max(0, 1-y/height)**.83
const V = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z)

function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525)+1013904223) >>> 0
    return seed/4294967296
  }
}

// The transparent frond print contains individually tapered needles along a
// woody rachis. Its raised midrib and curling outline are built in geometry.
function makeSprayMap() {
  const canvas = document.createElement('canvas')
  canvas.width = 512; canvas.height = 768
  const g = canvas.getContext('2d')!
  const rand = randomSource(74163)
  function stroke(x:number,y:number,u:number,v:number,w:number,color:string) {
    g.beginPath(); g.moveTo(x,y); g.lineTo(u,v); g.lineWidth=w; g.strokeStyle=color; g.stroke()
  }
  function shoot(x:number,y:number,u:number,v:number,count:number,width:number) {
    const dx=u-x, dy=v-y, distance=Math.hypot(dx,dy)
    const ax=dx/distance, ay=dy/distance
    stroke(x,y,u,v,width*.09,'#544c32')
    for (let n=0;n<count;n++) {
      const t=(n+rand())/count
      const cx=x+t*dx, cy=y+t*dy
      for (const sign of [-1,1]) {
        const length=width*(.30+.70*Math.sin(Math.PI*(t*.85+.06))**.72)*(.8+rand()*.44)
        const forward=.28+.64*t+.24*rand()
        const tx=cx+length*(ax*forward-sign*ay), ty=cy+length*(ay*forward+sign*ax)
        const w=2.12 + rand()*1.75
        const shine=.22+.75*rand()
        const light=(58+shine*56+t*16)*(.91+.14*sign)
        const color='rgb('+Math.round(light*.58)+','+Math.round(light)+','+Math.round(light*.77)+')'
        g.fillStyle=color; g.beginPath();g.moveTo(cx,cy)
        g.lineTo(cx+(tx-cx)*.38-ay*w,cy+(ty-cy)*.38+ax*w)
        g.quadraticCurveTo(tx+ax*2,ty+ay*2,tx,ty)
        g.lineTo(cx+(tx-cx)*.46+ay*w,cy+(ty-cy)*.46-ax*w)
        g.closePath();g.fill()
        if (rand()>.61) stroke(cx+(tx-cx)*.42,cy+(ty-cy)*.42,tx,ty,.9,'rgba(174,203,187,.74)')
      }
    }
  }
  stroke(251,757,258,36,6,'#675438')
  for (let j=0;j<11;j++) {
    const t=j/11
    for (const side of [-1,1]) {
      const x=254+Math.sin(t*7)*4, y=739-650*t+rand()*11
      const width=165*Math.sin(Math.PI*(.15+t*.82))**.67*(1-.24*t)
      shoot(x,y,x+side*width*(.82+rand()*.20),y-83-(1-t)*33-rand()*32,22,23+(1-t)*16)
    }
  }
  shoot(256,198,258,19,38,41)
  const texture=new THREE.CanvasTexture(canvas)
  texture.anisotropy=4
  return texture
}

class Surface {
  private positions:number[]=[]
  private colors:number[]=[]
  private uvs:number[]=[]
  private seeds:number[]=[]
  private indices:number[]=[]
  vertex(position:THREE.Vector3, color:THREE.Color, seed:number, u=0,v=0) {
    const id=this.seeds.length
    this.positions.push(position.x,position.y,position.z)
    this.colors.push(color.r,color.g,color.b)
    this.uvs.push(u,v)
    this.seeds.push(seed)
    return id
  }
  triangle(a:number,b:number,c:number) { this.indices.push(a,b,c) }
  quad(a:number,b:number,c:number,d:number) { this.indices.push(a,b,c,a,c,d) }
  geometry() {
    const geo=new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions,3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors,3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs,2))
    geo.setAttribute('seed', new THREE.Float32BufferAttribute(this.seeds,1))
    geo.setIndex(this.indices)
    geo.computeVertexNormals()
    return geo
  }
}

const displacement = /* glsl */`
  attribute float seed;
  uniform float uTime, uFormation, uScatter;
  varying float vTravel;
  vec3 travel(vec3 p) {
    float f=1.-smoothstep(.13+seed*.24,.76+seed*.23,uFormation);
    vTravel=max(f,smoothstep(0.,1.,uScatter));
    float a=6.28318*fract(seed*73.43);
    vec3 dir=vec3(cos(a),fract(seed*39.63)*1.5-.45,sin(a));
    return p+dir*vTravel*(1.4+2.8*seed)+vec3(0.,vTravel*.34*sin(uTime+seed*77.),0.);
  }
`
const vertex = /* glsl */`
  ${displacement}
  varying vec3 vColor, vPosition, vNormal, vViewDir;
  varying vec2 vUv;
  void main() {
    vec3 p=travel(position);
    vPosition=position;
    vColor=color; vUv=uv;
    vNormal=mat3(modelMatrix)*normal;
    vViewDir=normalize(cameraPosition-(modelMatrix*vec4(p,1.)).xyz);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`
const fragment = /* glsl */`
  uniform sampler2D uMap;
  varying vec3 vColor, vPosition, vNormal, vViewDir;
  varying vec2 vUv;
  varying float vTravel;
  void main(){
    float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    if(vTravel*.98>noise*.90+.08) discard;
    vec3 N=normalize(vNormal);
    float extent=2.15*pow(max(.015,1.-vPosition.y/6.),.83);
    float depth=smoothstep(.17,1.,length(vPosition.xz)/extent);
    float moon=max(0.,dot(N,normalize(vec3(-.6,.8,.48))));
    float rim=max(0.,dot(N,normalize(vec3(.56,.54,-.66))));
    vec3 rgb=vColor;
    #ifdef FIR
      vec4 albedo=texture2D(uMap,vUv);
      if(albedo.a < .22) discard;
      vec3 reflected=pow(albedo.rgb,vec3(1.38));
      vec3 shell=normalize(vec3(vPosition.x,.10,vPosition.z));
      float sideLight=smoothstep(-.72,1.,dot(shell,normalize(vec3(-.73,.4,.32))));
      float lantern=0.;
      float a=atan(vPosition.z,vPosition.x);
      float f=fract((a-.48)/6.283185);
      for(int j=0;j<4;j++) {
        float t=(float(j)+f)/3.85;
        t-=.038*sin(t*6.283185)/3.85;
        float y=.27+5.43*t+(.11+.07*(1.-t))*sin(3.*a+.62)+.07*sin(a+.28);
        float rad=2.15*pow(max(.01,1.-y/6.),.83)*(1.025+.05*cos(3.*a+.6))+.025;
        float dist=length(vec2(length(vPosition.xz)-rad,vPosition.y-y));
        lantern+=exp(-7.2*dist)*(.55+.45*pow(.5+.5*cos(a*29.),3.));
      }
      rgb=reflected*vColor*(.14+1.18*depth*depth)*(.34+.69*moon+.28*rim)*(.47+1.04*sideLight);
      rgb*=vec3(.60,1.04,.81);
      rgb+=reflected*vec3(1.22,.38,.029)*lantern + vec3(.025,.068,.063)*rim*depth*sideLight;
      rgb+=vec3(.008,.022,.019)*pow(vUv.y,2.)*depth;
    #elif defined(SATIN)
      float sheen=pow(1.-abs(dot(normalize(vViewDir),N)),3.);
      float weave=.95+.05*cos(vUv.y*700.);
      rgb*=weave*(.43+moon*1.1+rim*.48);
      rgb+=vColor*sheen*1.2+vec3(.33,.085,.042)*pow(max(0.,dot(reflect(normalize(vec3(.55,-.7,-.5)),N),normalize(vViewDir))),9.);
    #else
      rgb*=.38+moon*.91+rim*.62;
    #endif
    gl_FragColor=vec4(rgb,1.);
  }
`

export function createTree(mobile:boolean) {
  const rand=randomSource(0x45afbc)
  const range=(a:number,b:number)=>a+(b-a)*rand()
  const group=new THREE.Group()
  const sprays=new Surface(), needles=new Surface(), wood=new Surface(), ribbons=new Surface(), gold=new Surface()
  const lampPositions:number[]=[], lampSeeds:number[]=[], lampSizes:number[]=[]
  const uniforms={uTime:{value:0},uFormation:{value:1},uScatter:{value:0},uBeat:{value:0},uScale:{value:1300},uDpr:{value:1},uMap:{value:makeSprayMap()}}
  function tube(surface:Surface,a:THREE.Vector3,b:THREE.Vector3,r1:number,r2:number,tint:THREE.Color,seed:number,sides=5) {
    const axis=b.clone().sub(a).normalize()
    const ref=Math.abs(axis.y)>.94?V(0,0,1):V(0,1,0)
    const side=axis.clone().cross(ref).normalize(), up=axis.clone().cross(side).normalize()
    let base=0
    for(let i=0;i<=sides;i++) {
      const theta=i*TAU/sides, normal=side.clone().multiplyScalar(Math.cos(theta)).addScaledVector(up,Math.sin(theta))
      const j=surface.vertex(a.clone().addScaledVector(normal,r1),tint,seed)
      surface.vertex(b.clone().addScaledVector(normal,r2),tint,seed)
      if(!i) base=j
      else surface.quad(base+i*2-2,base+i*2,base+i*2+1,base+i*2-1)
    }
  }
  function spray(root:THREE.Vector3,angle:number,len:number,width:number,pitch:number,roll:number,seed:number,shade:number) {
    const forward=V(Math.cos(angle),0,Math.sin(angle)), side=V(-forward.z,0,forward.x)
    const tint=new THREE.Color().setRGB(shade*range(.73,.96),shade,shade*range(.84,1.12))
    for(let j=0;j<=4;j++) {
      const v=j/4
      const center=root.clone().addScaledVector(forward,len*v)
      center.y+=len*(pitch*v+.23*v*v-.085*Math.sin(Math.PI*v))
      for(let i=0;i<3;i++) {
        const u=i-1
        const p=center.clone().addScaledVector(side,u*width*Math.cos(roll))
        p.y+=width*(u*Math.sin(roll)-Math.abs(u)*.20)
        const idx=sprays.vertex(p,tint,seed,i/2,v)
        if(i&&j) sprays.quad(idx-4,idx-1,idx,idx-3)
      }
    }
    // Silhouette needles extend beyond each printed spray. Their narrow blades
    // catch the rim light even when the spray turns edge-on to the camera.
    const needleCount=mobile ? 5 : 10
    const dark=new THREE.Color(.016,.054,.028).multiplyScalar(shade)
    const tipColor=new THREE.Color(.052,.146,.087).multiplyScalar(shade)
    for(let k=0;k<needleCount;k++) {
      const v=.14+.84*k/needleCount
      const center=root.clone().addScaledVector(forward,len*v)
      center.y+=len*(pitch*v+.23*v*v-.085*Math.sin(Math.PI*v))
      for(const sign of [-1,1]) {
        const length=width*(.48+.58*Math.sin(Math.PI*v))*(.6+.4*Math.sin(seed*75+k*.85))
        const start=center.clone().addScaledVector(side,length*.24*sign)
        const tip=start.clone().addScaledVector(side,length*sign).addScaledVector(forward,length*.67)
        tip.y+=length*(.33+.35*Math.cos(k*5.39+seed*92)+sign*Math.sin(roll))
        const w=Math.min(.006,len*.013)
        const a=needles.vertex(start.clone().addScaledVector(forward,-w),dark,seed)
        const b=needles.vertex(start.clone().addScaledVector(forward,w),dark,seed)
        const c=needles.vertex(tip,tipColor,seed)
        needles.triangle(a,b,c)
      }
    }
  }
  const bark=new THREE.Color(.12,.063,.026)
  tube(wood,V(0,.02,0),V(0,5.94,0),.14,.012,bark,.501,10)
  const whorls=15
  for(let layer=0;layer<whorls;layer++) {
    const h=.40+5.42*(1-(1-layer/(whorls-1))**1.13)
    const radius=radiusAt(h), phase=rand()*TAU
    const count=Math.round(5+radius*3.2)
    for(let k=0;k<count;k++) {
      const angle=phase+(k+range(-.23,.23))*TAU/count
      const length=radius*range(.84,1.04)
      const seed=rand(), bend=range(-.21,.21), y=h+range(-.12,.13)*Math.min(1,radius)
      const spine=(t:number)=>{
        const a=angle+bend*t
        return V(length*t*Math.cos(a),y+length*(.16-.37*t+.13*t*t+.07*t**5),length*t*Math.sin(a))
      }
      let prev=spine(.035)
      const pairs=Math.round((mobile?4:5)+length*1.7)
      for(let k=0;k<pairs;k++) {
        const t=.07+.88*k/pairs
        const root=spine(t)
        tube(wood,prev,root,.012+.015*length*(1-t),.009+.014*length*(1-t),bark,seed)
        prev=root
        const spread=(.12+length*.32)*(1-.6*t)*range(.87,1.22)
        for(const sign of [-1,1]) {
          const dir=angle+bend*t+sign*range(.6,1.1)
          spray(root,dir,spread,spread*range(.32,.47),range(-.33,.16),range(-.86,.86),rand(),range(.72,1.25))
          if(k%2===0 || !mobile) {
            spray(root,dir+sign*range(.15,.41),spread*.76,spread*.23,range(.25,.86),range(-.75,.75),rand(),range(.76,1.36))
          }
        }
      }
      const tip=spine(.83)
      spray(tip,angle+bend,.17+length*.22,.055+length*.047,range(-.08,.45),range(-.67,.67),rand(),range(.9,1.3))
    }
  }
  // Young leader shoots fill the naturally asymmetric tip.
  for(let k=0;k<18;k++) {
    const h=5.62+.34*k/18
    spray(V(0,h,0),2.4*k,.12+.08*rand(),.055,range(.45,1.2),range(-.7,.7),rand(),1.1)
  }

  const polar=(r:number,a:number,y:number)=>V(r*Math.cos(a),y,r*Math.sin(a))
  const bronze=new THREE.Color(.42,.20,.049), champagne=new THREE.Color(.93,.57,.23)
  function garland(t:number, offset:number) {
    const a=.48+TAU*(3.85*t+.038*Math.sin(t*TAU))+offset
    const y=.27+5.43*t + (.11+.07*(1-t))*Math.sin(3*a+.62) + .07*Math.sin(a+.28)
    const rad=radiusAt(y)*(1.025+.05*Math.cos(3*a+.6))+.025
    return polar(rad,a,y)
  }
  for(let j=0;j<2;j++){
    let last=garland(0,.024*j)
    const steps=370
    for(let i=1;i<=steps;i++){
      const t=i/steps
      const point=garland(t,.024*j)
      point.y+=j*(.034+.022*Math.sin(t*TAU*16))
      tube(gold,last,point,j?.005:.009,j?.005:.009,j?champagne:bronze,Math.floor(i/8)/48,4)
      if(j===0 && i%3===0){
        lampPositions.push(point.x,point.y,point.z);lampSeeds.push(rand());lampSizes.push(range(.14,.21))
      }
      last=point
    }
  }
  // Wired velvet bows have pinched centres and two flexible, gold-edged tails.
  const velvet=new THREE.Color(.29,.005,.019)
  function ribbonStrip(path:(t:number)=>THREE.Vector3, width:(t:number)=>number, twist:(t:number)=>number, side:THREE.Vector3, seed:number,steps:number){
    let prevEdge:THREE.Vector3[]=[]
    for(let k=0;k<=steps;k++){
      const t=k/steps, center=path(t), w=width(t), a=twist(t)
      const span=side.clone().multiplyScalar(Math.cos(a)).addScaledVector(V(0,1,0),Math.sin(a)).normalize()
      const tangent=path(Math.min(1,t+.003)).sub(path(Math.max(0,t-.003))).normalize()
      span.addScaledVector(tangent,-span.dot(tangent)).normalize()
      const ridge=tangent.clone().cross(span).normalize()
      const edge:THREE.Vector3[]=[]
      for(let s=0;s<5;s++) {
        const u=s*.5-1
        const p=center.clone().addScaledVector(span,w*u).addScaledVector(ridge,w*(1-u*u)*.22)
        const idx=ribbons.vertex(p,velvet,seed,(u+1)*.5,t)
        if(k&&s) ribbons.quad(idx-6,idx-1,idx,idx-5)
        if(!s||s===4) edge.push(p)
      }
      if(k) for(let j=0;j<2;j++)tube(gold,prevEdge[j],edge[j],.003,.003,champagne,seed,3)
      prevEdge=edge
    }
  }
  for(let j=0;j<8;j++){
    const h=.78+j*.61, a=1.12+j*2.35
    const outward=V(Math.cos(a),0,Math.sin(a)), side=V(-outward.z,0,outward.x)
    const center=polar(radiusAt(h)*1.06,a,h), scale=.47+.37*(1-h/6), seed=rand()
    for(const sign of [-1,1]){
      ribbonStrip(t=>center.clone()
        .addScaledVector(side,sign*scale*(.38*Math.sin(Math.PI*t)+.028*t))
        .addScaledVector(outward,scale*(.23*Math.sin(t*TAU)+.06))
        .addScaledVector(V(0,1,0),scale*(.12*Math.sin(Math.PI*t)-.09*Math.sin(TAU*t))),
        t=>scale*(.036+.058*Math.sin(Math.PI*t)), t=>.78+2.6*t,side,seed,22)
      ribbonStrip(t=>center.clone()
        .addScaledVector(side,scale*sign*(.30*t+.05*Math.sin(t*TAU)))
        .addScaledVector(outward,scale*(.03+.11*t+.055*Math.sin(t*6)))
        .addScaledVector(V(0,1,0),-scale*(sign<0?.69:.48)*t),
        t=>scale*(.048+.035*t),t=>.42+.86*Math.sin(t*4+sign),side,seed,16)
    }
  }
  const surfaces:[Surface,Record<string,number>][]=[[wood,{}],[needles,{}],[sprays,{FIR:1}],[needles,{}],[ribbons,{SATIN:1}],[gold,{}]]
  for(const [surface,defines] of surfaces) {
    const geometry=surface.geometry()
    const material=new THREE.ShaderMaterial({uniforms,defines,vertexShader:vertex,fragmentShader:fragment,vertexColors:true,side:THREE.DoubleSide})
    const mesh=new THREE.Mesh(geometry,material)
    mesh.frustumCulled=false
    group.add(mesh)
  }
  const lampGeo=new THREE.BufferGeometry()
  lampGeo.setAttribute('position',new THREE.Float32BufferAttribute(lampPositions,3))
  lampGeo.setAttribute('seed',new THREE.Float32BufferAttribute(lampSeeds,1))
  lampGeo.setAttribute('size',new THREE.Float32BufferAttribute(lampSizes,1))
  const lamps=new THREE.Points(lampGeo,new THREE.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`${displacement}
      attribute float size; uniform float uScale,uDpr; varying float vSeed;
      void main(){vSeed=seed;vec4 mv=modelViewMatrix*vec4(travel(position),1.);gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp(size*uScale/max(1.,-mv.z),2.*uDpr,30.*uDpr);}`,
    fragmentShader:`uniform float uTime,uBeat;varying float vSeed,vTravel;
      void main(){vec2 p=(gl_PointCoord-.5)*2.;float r=length(p);if(r>1.) discard;
      float pulse=.88+.12*sin(vSeed*133.+uTime*.94)+.15*uBeat;
      vec3 c=vec3(1.,.44,.105)*exp(-r*5.)*.85+vec3(4.9,3.03,1.26)*exp(-r*r*38.);
      gl_FragColor=vec4(c*(1.-r)*pulse,1.-vTravel*.78);}`
  }))
  const pixels=new THREE.Vector2()
  lamps.onBeforeRender=(renderer,_scene,camera)=>{renderer.getDrawingBufferSize(pixels);uniforms.uScale.value=pixels.y*.5*camera.projectionMatrix.elements[5]}
  lamps.frustumCulled=false
  group.add(lamps)
  return {group,update(time:number,formation:number,scatter:number,pixelRatio:number,beat:number) {
    group.visible=formation>.025 && scatter<.992
    uniforms.uTime.value=time; uniforms.uFormation.value=formation; uniforms.uScatter.value=scatter
    uniforms.uDpr.value=pixelRatio; uniforms.uBeat.value=beat
  }}
}
