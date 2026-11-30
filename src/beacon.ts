import * as THREE from 'three'

// Integrate light scattered in a twisting column of frost along the actual view ray.
export function createBeacon() {
  const uniforms = { t: { value: 0 }, power: { value: 0 } }
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 world;void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader: `
      varying vec3 world;uniform float t,power;
      void main(){
        vec3 dir=normalize(world-cameraPosition), inv=1./(dir+vec3(.000001));
        vec3 lo=(vec3(-2.7,.02,-2.7)-cameraPosition)*inv, hi=(vec3(2.7,10.,2.7)-cameraPosition)*inv;
        vec3 a=min(lo,hi),b=max(lo,hi);
        float start=max(0.,max(max(a.x,a.y),a.z)),end=min(min(b.x,b.y),b.z);
        float ds=max(0.,end-start)/14.,sum=0.;
        for(int i=0;i<14;i++){
          vec3 p=cameraPosition+dir*(start+(float(i)+.5)*ds);
          float y=p.y*.1;
          vec2 axis=.12*sin(p.y*.67+t*.38+vec2(0.,2.6));
          float r=length(p.xz-axis),w=.083+.30*y+.19*exp(-p.y*2.);
          float haze=exp(-r/(w*3.))*.12;
          float strands=.64+.36*sin(p.x*12.+p.y*.33+p.z*7.+t*.33);
          sum+=(exp(-r*r/(w*w))*strands+haze)*ds*(1.-smoothstep(.62,1.,y));
        }
        gl_FragColor=vec4(vec3(1.55,.74,.22)*sum*power,1.);
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(5.4, 9.98, 5.4), material)
  mesh.position.y = 5.01
  return {
    mesh,
    update(t: number, power: number) {
      mesh.visible = power > 0.003
      uniforms.t.value = t
      uniforms.power.value = power
    },
  }
}
