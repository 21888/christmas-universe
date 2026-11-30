import * as THREE from 'three'

const noise = /* glsl */`
  float hash(vec2 p) {
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float n2(vec2 p){
    vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
`
const skyVertex = /* glsl */`
varying vec3 vDirection;
void main() {
  vDirection=position;
  vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
  gl_Position=clip.xyww;
}`
const skyFragment = /* glsl */`
uniform float uTime,uTheme;
varying vec3 vDirection;
${noise}
void main(){
  vec3 d=normalize(vDirection);
  float elevation=max(0.,d.y);
  vec3 base=mix(vec3(.0026,.0056,.014),vec3(.009,.015,.031),exp(-elevation*3.5));
  base+=vec3(.010,.031,.040)*exp(-abs(d.y-.072)*9.);
  base=mix(base,base*vec3(1.44,.74,1.31),uTheme);
  // A faint, broken dust lane runs diagonally behind the northern lights.
  vec2 sky=d.xy/(1.+abs(d.z)) * 5.;
  float m=n2(sky*3.)*.55+n2(sky*9.)*.3+n2(sky*22.)*.15;
  float lane=exp(-abs(d.y-.31-d.x*.25)*9.);
  base+=vec3(.008,.010,.019)*pow(m,2.)*lane;
  vec3 moonDir=normalize(vec3(-.159,.291,-1.));
  vec3 tx=normalize(cross(moonDir,vec3(0,1,0))),ty=cross(tx,moonDir);
  vec2 p=vec2(dot(d,tx),dot(d,ty))/.012;
  float r=length(p), front=step(0.,dot(d,moonDir));
  float aa=clamp(fwidth(r),.02,.32);
  float disk=1.-smoothstep(1.-aa,1.+aa,r);
  float shade=length(p-vec2(.37,.20));
  float limb=smoothstep(.99-aa,.99+aa,shade);
  vec3 moon=vec3(1.52,1.82,2.05)*(limb+.034)*(.82+.18*n2(p*8.));
  base=mix(base,moon,disk*front);
  base+=front*vec3(.038,.070,.095)*exp(-r*.52);
  gl_FragColor=vec4(base,1.);
}`

// The light comes from folded curtains at different depths. Densely sampled
// longitudinal streaks stay rooted to the moving fabric instead of swimming across the screen.
const curtainVertex = /* glsl */`
uniform float uTime,uLayer;
varying vec2 vUv;
varying float vDepth;
void main(){
  vUv=uv;
  float x=(uv.x-.5)*195.;
  float layer=uLayer,t=uTime*.093;
  float fold=sin(x*.060+t*.25+layer*1.9)+.48*sin(x*.123-t*.55+layer)
             +.23*sin(x*.24+t*.8+layer*2.);
  float billow=sin(x*.080+fold*1.25+t*.4+layer);
  float y=16.5+layer*2.9 + fold*4.5 + billow*1.9;
  float z=-67.-layer*4.5+fold*4.4+2.9*sin(x*.14+t*.31);
  float h=12.5+4.0*sin(x*.057+layer+t*.2)+billow*2.2;
  float v=uv.y;
  vec3 p=vec3(x+v*(2.8+2.6*billow), y+v*h, z-v*2.5);
  vDepth=.74+.26*billow;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`
const curtainFragment = /* glsl */`
uniform float uTime,uLayer,uAurora,uTheme;
varying vec2 vUv;
varying float vDepth;
${noise}
void main(){
  float x=vUv.x, y=vUv.y,t=uTime*.052, l=uLayer;
  float s=x+.004*sin(x*49.+t+l)+.002*sin(x*97.+l+t);
  float grain=n2(vec2(s*860.-t*2.,y*.37+l*7.));
  float pleats=n2(vec2(s*183.+t*1.1,l+y*.43));
  float ribs=(.16+.74*pleats+.44*grain)*(.67+.33*n2(vec2(x*51.+l,t*.2)));
  float gap=n2(vec2(s*15.+t*.21,l+1.))*1.4;
  float wisps=n2(vec2(s*27.+t*.23,l+2.8));
  float lower=.058+.055*wisps+.029*pleats;
  float height=y-lower;
  float rise=smoothstep(-.085,.027,height);
  float fall=exp(-max(0.,height)*(5.8-pleats*2.7));
  float tip=1.-smoothstep(.46,1.,y+(1.-pleats)*.21);
  float rim=exp(-abs(height)*25.)*.20;
  float energy=rise*(fall+rim)*ribs*gap*vDepth*tip;
  energy+=.075*exp(-abs(height)*5.1)*wisps*gap*tip;
  vec3 green=mix(vec3(.027,.54,.25),vec3(.012,.235,.30),smoothstep(.04,.34,y));
  green=mix(green,vec3(.225,.048,.39),smoothstep(.19,.6,y)*.86);
  vec3 ruby=mix(vec3(.68,.065,.24),vec3(.17,.057,.41),smoothstep(.03,.48,y));
  vec3 col=mix(green,ruby,uTheme);
  float gain=(uLayer<.5 ? .98 : .48)*uAurora;
  gl_FragColor=vec4(col*energy*gain,1.);
}`

const starsVertex = /* glsl */`
attribute vec2 star;
uniform float uTime,uDensity;
varying float vLight;
varying vec3 vColor;
void main(){
  vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
  gl_Position=clip.xyww;
  float prominence=pow(star.x,5.);
  gl_PointSize=(.8+3.9*prominence)*uDensity;
  vLight=(.17+prominence*1.6)*(.80+.20*sin(uTime*(.53+.9*star.y)+star.y*438.));
  vColor=mix(vec3(.47,.71,1.),vec3(1.,.84,.64),star.y);
}`
const starsFragment=/* glsl */`
varying float vLight; varying vec3 vColor;
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  float d=dot(p,p);
  float a=(exp(-d*5.)+.19*exp(-d*2.))*(1.-smoothstep(.54,1.,d));
  gl_FragColor=vec4(vColor*vLight*a,1.);
}`
const fireVertex=/* glsl */`
attribute vec3 direction; attribute vec3 spark;
uniform float uAge,uDensity;
varying vec3 vColor;
void main(){
  float family=spark.x;
  float offset=family==0. ? 0. : family==1. ? .64 : family==2. ? 1.31 : 2.12;
  vec3 center=family==0. ? vec3(-5.4,7.6,-8.3) : family==1. ? vec3(6.1,9.25,-11.6) :
              family==2. ? vec3(3.35,8.05,-8.5) : vec3(-9.1,8.65,-13.0);
  float age=uAge-offset;
  float trail=spark.y;
  float pop=.83;
  vec3 launch=center-vec3(.52,6.9,.25);
  vec3 p;
  float light=0.;
  float seed=spark.z;
  vec3 hue=family==0. ? vec3(1.,.58,.19) : family==1. ? vec3(.26,.79,1.) :
           family==2. ? vec3(1.,.21,.27) : vec3(.51,1.,.59);
  if(age<pop){
    float tt=clamp((age-trail*.14)/pop,0.,1.);
    p=mix(launch,center,vec3(tt,1.-pow(1.-tt,1.3),tt));
    p+=direction*.035;
    light=step(0.,age-trail*.14)*(1.-trail)*.042;
    hue=vec3(1.,.72,.34);
  }else {
    float tt=max(0.,age-pop-trail*.22);
    float speed=3.0+1.65*seed;
    p=center+direction*speed*(1.-exp(-tt*1.5))/1.5;
    p.y-=.61*tt*tt;
    p.x+=sin(tt*2.5+seed*40.)*tt*.045;
    light=(1.-smoothstep(.65+seed*.37,1.8+seed*.38,tt))*(1.-.85*trail);
    light*=.62+.38*cos(seed*126.+tt*(10.+seed*13.));
    light+=exp(-tt*23.)*.75;
    hue=mix(hue,vec3(1.,.91,.70),.62*exp(-tt*7.)+.26*seed);
  }
  vec4 mv=viewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=uDensity*(1.5+2.7*light)*(1.-.48*trail);
  vColor=hue*light*2.1;
}`
const fireFragment=/* glsl */`
varying vec3 vColor;
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  float d=dot(p,p); if(d>1.)discard;
  gl_FragColor=vec4(vColor*exp(-d*4.)*(1.-d),1.);
}`
const pulseVert=/* glsl */`
varying vec2 p;
void main(){p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`
const pulseFrag=/* glsl */`
uniform float age,theme;
varying vec2 p;
void main(){
  float d=length(p),r=.22+age*5.9;
  float a=atan(p.y,p.x);
  float field=d-r-.072*sin(a*12.+age*4.)-.050*sin(a*19.-age*9.);
  float rim=exp(-abs(field)*12.);
  float wakes=exp(-abs(field+.45)*5.)*.28+exp(-abs(field+1.)*4.)*.12;
  float mist=exp(-abs(field+.5)*2.1)*(.13+.09*sin(a*25.+age*5.));
  float life=smoothstep(0.,.095,age)*(1.-smoothstep(.7,2.55,age));
  vec3 col=mix(vec3(.29,.92,1.25),vec3(1.25,.30,.43),theme);
  gl_FragColor=vec4(col*(rim+wakes+mist)*life,1.);
}`

export function createSky(mobile: boolean) {
  const group = new THREE.Group()
  group.name = 'Boreal atmosphere'
  let seed=0xd09a2
  const random = () => {seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296}
  const uTime={value:0}, uTheme={value:0}, uAurora={value:1}, uDensity={value:1}, uAge={value:-1}
  const background = new THREE.Mesh(new THREE.SphereGeometry(1,48,24),
    new THREE.ShaderMaterial({vertexShader:skyVertex,fragmentShader:skyFragment,uniforms:{uTime,uTheme},
      side:THREE.BackSide,depthWrite:false}))
  background.renderOrder=-100
  background.frustumCulled=false
  group.add(background)
  const skyPoints = new THREE.BufferGeometry()
  const nStars = mobile ? 3900 : 7600
  const stars = new Float32Array(nStars * 3), props = new Float32Array(nStars * 2)
  for (let i=0;i<nStars;i++) {
    const a=random()*Math.PI*2, h=random()*.97+.025
    const radius=Math.sqrt(1-h*h)
    stars.set([Math.cos(a)*radius,h,Math.sin(a)*radius],i*3)
    props.set([random(),random()], i*2)
  }
  skyPoints.setAttribute('position',new THREE.BufferAttribute(stars,3))
  skyPoints.setAttribute('star',new THREE.BufferAttribute(props,2))
  const starlight = new THREE.Points(skyPoints,new THREE.ShaderMaterial({
    uniforms:{uTime,uDensity},vertexShader:starsVertex,fragmentShader:starsFragment,
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
  }))
  starlight.onBeforeRender = renderer => {uDensity.value=renderer.getPixelRatio()}
  starlight.renderOrder=-98
  starlight.frustumCulled=false
  group.add(starlight)
  const curtainGeometry=new THREE.PlaneGeometry(1,1,mobile ? 208 : 360,8)
  for(let layer=0;layer<2;layer++){
    const curtain=new THREE.Mesh(curtainGeometry,new THREE.ShaderMaterial({
      uniforms:{uTime,uTheme,uAurora,uLayer:{value:layer}},
      vertexShader:curtainVertex,fragmentShader:curtainFragment,side:THREE.DoubleSide,forceSinglePass:true,
      transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
    }))
    curtain.frustumCulled=false; curtain.renderOrder=-90+layer
    group.add(curtain)
  }
  const trails=mobile ? 6 : 10, spokes=mobile ? 125 : 220
  const count=4*spokes*trails
  const directions=new Float32Array(count*3), params=new Float32Array(count*3)
  let index=0
  for(let flower=0;flower<4;flower++){
    for(let n=0;n<spokes;n++){
      const angle=random()*Math.PI*2,h=random()*2-1, r=Math.sqrt(1-h*h)
      const scale=.72+.45*random(), fleck=random()
      const velocity=[Math.cos(angle)*r*scale,h*scale,Math.sin(angle)*r*scale]
      for(let trail=0;trail<trails;trail++){
        directions.set(velocity,index*3);params.set([flower,trail/(trails-1),fleck], index*3);index++
      }
    }
  }
  const burstGeometry=new THREE.BufferGeometry()
  burstGeometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(count*3),3))
  burstGeometry.setAttribute('direction',new THREE.BufferAttribute(directions,3))
  burstGeometry.setAttribute('spark',new THREE.BufferAttribute(params,3))
  const fireworks=new THREE.Points(burstGeometry,new THREE.ShaderMaterial({
    uniforms:{uAge,uDensity},vertexShader:fireVertex,fragmentShader:fireFragment,
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
  }))
  fireworks.frustumCulled=false
  fireworks.renderOrder=1
  group.add(fireworks)
  const age={value:-1}
  const iceWave=new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.ShaderMaterial({
    vertexShader:pulseVert,fragmentShader:pulseFrag,uniforms:{age,theme:uTheme},
    blending:THREE.AdditiveBlending,transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
  }))
  iceWave.rotation.x=-Math.PI/2;iceWave.position.y=.075
  group.add(iceWave)
  const airPulse=new THREE.Mesh(new THREE.SphereGeometry(1,60,28),new THREE.ShaderMaterial({
    uniforms:{age,theme:uTheme},
    vertexShader:`varying vec3 n,v; void main(){n=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);v=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform float age,theme;varying vec3 n,v;
    void main(){
      float edge=1.-abs(dot(normalize(n),normalize(v)));
      vec3 col=mix(vec3(.25,.86,1.04),vec3(1.1,.33,.48),theme);
      float energy=exp(-age*2.75)*(1.-smoothstep(.9,1.7,age))*smoothstep(.0,.06,age);
      gl_FragColor=vec4(col*(pow(edge,13.)+.06*pow(edge,2.))*energy,1.);
    }`,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
  }))
  airPulse.position.y=2.75;group.add(airPulse)
  const flash=new THREE.PointLight(0x9befff,0,19,1.7)
  flash.position.set(0,2.4,1.2);group.add(flash)
  return {group,update(time:number,aurora:number,theme:number,waveAge:number,fireworkAge:number){
    uTime.value=time;uTheme.value=theme;uAurora.value=aurora;uAge.value=fireworkAge
    age.value=waveAge
    fireworks.visible=fireworkAge>=0 && fireworkAge<5.6
    iceWave.visible=waveAge>=0 && waveAge<2.56
    airPulse.visible=waveAge>=0 && waveAge<1.71
    if(airPulse.visible)airPulse.scale.setScalar(.12+waveAge*5.2)
    flash.color.setRGB(.53+theme*.47,.90-theme*.53,1-theme*.58)
    flash.intensity=waveAge>=0 ? 24*Math.exp(-waveAge*3.7) : 0
  }}
}
