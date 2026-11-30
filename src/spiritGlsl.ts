export const quadVertex = /* glsl */ `
  uniform float uExtent;
  varying vec2 vP;
  void main(){
    vP=position.xy*uExtent;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,0.,1.);
  }
`
// The hand is 20 tapered capsules resolved analytically per pixel: a height field
// with real normals, so it can be lit like a thin vessel of polar ice.
export const handFragment = /* glsl */ `
  uniform vec3 uJ[21];
  uniform float uFinger[5];
  uniform vec3 uTint,uTint2;
  uniform vec2 uStar,uReticle;
  uniform float uFadeEdge,uTime,uPresence,uStarOn,uReticleOn,uDwell,uEnergy;
  varying vec2 vP;
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  float flare(vec2 q,float size){
    vec2 s=abs(q)/size;
    return .16*exp(-dot(s,s)*2.2)+exp(-dot(s,s)*18.)+.55*exp(-min(s.x,s.y)*26.-max(s.x,s.y)*2.4);
  }
  void main(){
    float sd=1e3,wsum=0.,band=0.;
    vec3 nsum=vec3(0.);
    float thin=0.;
    for(int f=0;f<5;f++){
      for(int j=0;j<4;j++){
        int b=f*4+j+1;
        vec3 A=j==0?uJ[0]:uJ[b-1],B=uJ[b];
        float fat=f==0?1.08:(f==4?.86:1.);
        float ra=(j==0?(f==0?.22:.27):.158-.017*float(j-1))*fat, rb=(j==0?.162:.143-.018*float(j-1))*fat;
        vec2 pa=vP-A.xy,ba=B.xy-A.xy;
        float h=clamp(dot(pa,ba)/(dot(ba,ba)+1e-4),0.,1.);
        vec2 q=pa-ba*h;
        float r=mix(ra,rb,h),len=length(q),d=len-r;
        float k=.07,m=clamp(.5+.5*(sd-d)/k,0.,1.);
        sd=mix(sd,d,m)-k*m*(1.-m);
        if(d<0.){
          float up=sqrt(r*r-len*len);
          float w=exp(15.*(mix(A.z,B.z,h)+up));
          nsum+=vec3(q,up)/r*w;
          float s=(float(j)+h)-uTime*1.35+float(f)*.23;
          float pulse=pow(.5+.5*cos(6.2831853*s*.5),14.);
          band+=w*pulse*exp(-len*len/(r*r*.10));
          thin+=w*exp(-len*len/(r*r*.012));
          wsum+=w;
        }
      }
    }
    vec3 col=vec3(0.);float body=0.;
    float edge=noise(vP*3.2+uTime*.2)*.8+noise(vP*9.)*.25;
    float shown=smoothstep(0.,.22,uPresence*1.3-edge);
    float inside=smoothstep(.012,-.012,sd);
    if(wsum>0.){
      vec3 n=normalize(nsum/wsum);
      float fres=pow(clamp(1.-n.z,0.,1.),1.7);
      float irid=.5+.5*sin(n.x*2.6+n.y*3.4+uTime*.7+vP.y*1.2);
      vec3 ice=mix(uTint,uTint2,irid);
      float key=pow(max(0.,dot(n,normalize(vec3(-.45,.72,.53)))),26.);
      float veil=noise(vP*2.3+vec2(uTime*.18,-uTime*.28))*noise(vP*5.1-uTime*.2);
      col=ice*fres*1.15+vec3(.8,.92,1.)*pow(fres,3.)*.35;
      col+=vec3(1.,.97,.9)*key*.9;
      col+=ice*veil*.62+uTint2*.10*smoothstep(-1.,1.2,vP.y);
      col+=mix(ice,vec3(1.),.45)*band/wsum*(.75+uEnergy*.8);
      col+=ice*thin/wsum*.10;
      vec2 cell=floor(vP*24.),g=fract(vP*24.)-.5;
      float rnd=hash(cell);
      vec2 o=(vec2(hash(cell+3.7),hash(cell+9.1))-.5)*.6;
      float tw=step(.80,rnd)*pow(.5+.5*sin(uTime*(1.5+rnd*4.)+rnd*60.),3.);
      col+=vec3(1.,.96,.88)*tw*exp(-dot(g-o,g-o)*70.)*1.5;
      body=inside*(.30+.22*fres);
      col*=inside;
    }
    vec3 rimTint=mix(uTint,uTint2,.5+.5*sin(vP.x*1.7-vP.y*1.3+uTime));
    col+=rimTint*exp(-abs(sd)*85.)*.46;
    float out1=max(sd,0.);
    float wisps=.6+.4*sin(out1*30.-uTime*3.2+noise(vP*2.2)*5.);
    col+=rimTint*exp(-out1*6.4)*.16*wisps*smoothstep(-.02,.03,sd);
    for(int f=0;f<5;f++) col+=mix(rimTint,vec3(1.,.95,.86),.6)*flare(vP-uJ[f*4+4].xy,.24)*(.5+.15*sin(uTime*3.+float(f)*1.7))*uFinger[f];
    col*=shown;body*=shown;
    if(uStarOn>.01){
      vec2 q=vP-uStar;float a=uTime*.5;q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;
      float p=1.+.12*sin(uTime*9.);
      col+=uStarOn*(vec3(2.4,1.65,.8)*flare(q,.62*p)+vec3(1.3,.6,.28)*flare(mat2(.707,-.707,.707,.707)*q,.40*p));
    }
    if(uReticleOn>.01){
      vec2 q=vP-uReticle;float r=length(q),ang=atan(q.x,q.y);
      float ring=exp(-abs(r-.30)*75.);
      float arc=step(fract(ang/6.2831853+1.),uDwell);
      float tick=exp(-abs(r-.42)*55.)*step(.92,cos(ang*4.+uTime*2.));
      col+=uReticleOn*(ring*mix(vec3(.16,.3,.4),vec3(1.8,1.3,.7),arc)+tick*vec3(.5,.9,1.1));
    }
    float fade=1.-smoothstep(uFadeEdge*.82,uFadeEdge,length(vP));
    gl_FragColor=vec4(col*fade,body*fade);
  }
`
export const sigilFragment = /* glsl */ `
  uniform float uTime,uOpen,uFist,uVictory,uHold,uFlash;
  uniform vec3 uTint,uTint2;
  varying vec2 vP;
  float seg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.));}
  mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
  float line(float d,float w){return exp(-d*w)+.16*exp(-d*w*.16);}
  void main(){
    float r=length(vP),ang=atan(vP.y,vP.x);
    vec3 col=vec3(0.);
    if(uOpen>.01){
      // Frost rosette: it grows branch by branch while the palm is held open.
      vec2 p=rot(uTime*.16)*vP;
      float a=atan(p.y,p.x),sector=1.0471976;
      a=abs(mod(a+sector*.5,sector)-sector*.5);
      vec2 q=r*vec2(cos(a),sin(a));
      float grow=mix(.55,1.,uHold)*uOpen,tip=1.72*grow;
      float d=seg(q,vec2(.42,0.),vec2(tip,0.));
      for(int i=0;i<4;i++){
        float s=.62+.28*float(i);
        float l=(.40-.065*float(i))*smoothstep(s,s+.2,tip);
        d=min(d,seg(q,vec2(s,0.),vec2(s,0.)+l*vec2(.5,.866)));
      }
      vec3 frost=mix(uTint,uTint2,smoothstep(.3,1.8,r));
      col+=frost*line(d,85.)*.55*uOpen;
      float petal=exp(-abs(r-(1.18+.10*cos(a*6.)))*60.);
      col+=frost*petal*.25*uOpen;
      float travel=fract(r*.5-uTime*.35);
      col+=frost*exp(-travel*9.)*exp(-r*.95)*.18*uOpen;
    }
    if(uFist>.01){
      // Accretion: log-spiral dust lanes falling into a hot core.
      float lr=log(r+.02);
      float arms=pow(.5+.5*sin(ang*2.-lr*5.2-uTime*5.),3.)+.6*pow(.5+.5*sin(ang*5.-lr*9.-uTime*8.),6.);
      float disk=arms*exp(-pow((r-.62)*1.35,2.))*(.35+.65*uHold);
      col+=mix(vec3(1.7,.62,.16),vec3(1.1,.18,.22),smoothstep(.4,1.7,r))*disk*.5*uFist;
      col+=vec3(2.1,1.15,.42)*exp(-r*r*(6.-1.8*uHold))*(.10+.26*uHold)*uFist;
      col+=vec3(1.5,.8,.3)*exp(-abs(r-mix(1.75,.72,uHold))*34.)*.4*uFist;
    }
    if(uVictory>.01){
      for(int i=0;i<3;i++){
        vec2 p=rot(uTime*(.35+.12*float(i))+float(i)*1.0472)*vP;
        float e=abs(length(p*vec2(1.,2.5))-1.5)/1.7;
        float bead=exp(-length(p-vec2(1.5*cos(uTime*2.2+float(i)*2.),.6*sin(uTime*2.2+float(i)*2.)))*11.);
        col+=mix(uTint,uTint2,float(i)*.5)*(line(e,58.)*.42+bead*1.5)*uVictory;
      }
    }
    float need=max(uOpen,max(uFist,uVictory));
    float turn=fract(.25-ang/6.2831853+1.);
    float rail=exp(-abs(r-2.02)*90.);
    float lit=step(turn,uHold);
    float ticks=exp(-abs(r-2.13)*42.)*step(.985,cos(ang*60.));
    col+=need*(rail*mix(uTint*.14,mix(uTint,vec3(1.),.35)*1.25,lit)+ticks*uTint*(.18+.5*lit));
    vec2 head=2.02*vec2(sin(uHold*6.2831853),cos(uHold*6.2831853));
    col+=need*step(.01,uHold)*step(uHold,.995)*vec3(1.6,1.4,1.1)*exp(-length(vP-head)*17.);
    col+=uFlash*uTint*(exp(-r*2.2)*.55+.7*exp(-abs(r-(1.-uFlash)*3.)*8.));
    gl_FragColor=vec4(col*(1.-smoothstep(2.3,2.9,r)),0.);
  }
`
export const ribbonVertex = /* glsl */ `
  attribute vec2 strip;
  varying vec2 vS;
  void main(){vS=strip;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`
export const ribbonFragment = /* glsl */ `
  uniform vec3 uTint,uTint2;
  uniform float uTime,uGain;
  varying vec2 vS;
  void main(){
    float age=vS.x,side=vS.y;
    // Fine strands braid around the bright spine, like drawn glass.
    float drift=.30*sin(age*21.-uTime*1.7)+.12*sin(age*47.+uTime*2.3);
    float core=exp(-pow(side-drift*.35,2.)*90.),halo=exp(-side*side*5.5);
    float a1=side-drift-.22*sin(age*33.+uTime),a2=side+drift-.22*sin(age*27.-uTime*1.3),a3=side-.55*sin(age*15.+uTime*.8);
    float silk=exp(-a1*a1*130.)+exp(-a2*a2*130.)+.7*exp(-a3*a3*80.);
    vec3 tint=mix(uTint,uTint2,smoothstep(0.,.85,age));
    vec3 col=mix(tint,vec3(1.3,1.2,1.05),core*.55)*core*.85+tint*(halo*.13+silk*.5)+tint.zxy*.12*exp(-a3*a3*9.)*halo;
    float spark=step(.986,fract(sin(dot(floor(vec2(age*150.,side*5.)),vec2(12.99,78.23)))*43758.5))*pow(.5+.5*sin(uTime*7.+age*260.),2.);
    col+=vec3(1.5,1.25,.9)*spark*halo;
    gl_FragColor=vec4(col*pow(max(0.,1.-age),1.4)*(1.-side*side)*uGain,0.);
  }
`
export const dustVertex = /* glsl */ `
  attribute vec4 origin;   // xyz, birth
  attribute vec4 impulse;  // xyz, life
  attribute vec4 tint;     // rgb, seed
  uniform float uTime,uScale;
  varying vec4 vTint;
  varying float vKind,vSpin;
  void main(){
    float age=uTime-origin.w,u=age/max(.001,impulse.w),seed=tint.w;
    vec3 p=origin.xyz+impulse.xyz*(1.-exp(-2.1*age))/2.1;
    float w=smoothstep(.1,.9,u);
    p+=w*vec3(sin(age*1.9+seed*41.)*.16,-.20*age*age*.35+sin(age*1.3+seed*17.)*.05,cos(age*1.5+seed*29.)*.12);
    vec4 mv=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*mv;
    float alive=step(0.,age)*step(u,1.);
    float fade=alive*smoothstep(0.,.06,u)*pow(max(0.,1.-u),1.25);
    float twinkle=.55+.45*sin(uTime*(5.+seed*9.)+seed*90.);
    vTint=vec4(tint.rgb,fade*twinkle);
    vKind=fract(seed*7.31);
    vSpin=seed*6.28+age*(seed-.5)*3.;
    float size=(.018+.06*pow(fract(seed*13.7),4.))*(vKind>.82?2.6:1.);
    gl_PointSize=alive*clamp(size*uScale/max(.3,-mv.z),1.,46.);
    if(alive<.5) gl_Position=vec4(2.,2.,2.,1.);
  }
`
export const dustFragment = /* glsl */ `
  varying vec4 vTint;
  varying float vKind,vSpin;
  void main(){
    vec2 q=(gl_PointCoord-.5)*2.;
    float c=cos(vSpin),s=sin(vSpin);q=mat2(c,-s,s,c)*q;
    float r=length(q),g;
    if(vKind>.91){
      float a=abs(mod(atan(q.y,q.x)+.5236,1.0472)-.5236);
      vec2 k=r*vec2(cos(a),sin(a));
      g=exp(-k.y*22.)+.6*exp(-abs(dot(k-vec2(.45,0.),vec2(-.866,.5)))*26.)*step(.45,k.x);
      g*=1.-smoothstep(.75,1.,r);
    }else if(vKind>.82){
      vec2 m=abs(q);
      g=exp(-r*r*16.)+.8*exp(-min(m.x,m.y)*20.-max(m.x,m.y)*2.6);
      g*=1.-smoothstep(.8,1.,r);
    }else g=exp(-r*r*4.5)*(1.-smoothstep(.7,1.,r));
    gl_FragColor=vec4(vTint.rgb*g*vTint.a,0.);
  }
`
