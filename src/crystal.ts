import * as THREE from 'three'
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js'

// The same convex hull supplies the visible cut and the optical boundary.
// Each ray enters its front facet, meets the pavilion, then exits or reflects internally.
export function createSolitaire() {
  const points = [new THREE.Vector3(0, -1.55, 0)]
  for (const [y, radius, twist] of [[-.26,.84,0],[.12,1,.5],[.56,.83,0],[.91,.41,.5]]) {
    for (let i=0;i<8;i++) {
      const a=(i+twist)*Math.PI/4
      points.push(new THREE.Vector3(Math.cos(a)*radius,y,Math.sin(a)*radius))
    }
  }
  const geometry = new ConvexGeometry(points)
  const positions = geometry.attributes.position
  const planes: THREE.Vector4[] = []
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3()
  for(let i=0;i<positions.count;i+=3) {
    a.fromBufferAttribute(positions,i); b.fromBufferAttribute(positions,i+1);c.fromBufferAttribute(positions,i+2)
    const n=b.sub(a).cross(c.sub(a)).normalize()
    const d=-n.dot(a)
    if(!planes.some(p=>Math.abs(p.x-n.x)+Math.abs(p.y-n.y)+Math.abs(p.z-n.z)+Math.abs(p.w-d)<.0001))
      planes.push(new THREE.Vector4(n.x,n.y,n.z,d))
  }
  const material=new THREE.MeshPhysicalMaterial({color:0xf4fbff,roughness:.028,transmission:1,
    thickness:1.4,ior:1.56,metalness:0,envMapIntensity:1.05,clearcoat:.18,clearcoatRoughness:.045})
  material.onBeforeCompile=shader=>{
    shader.uniforms.cutPlanes={value:planes}
    shader.vertexShader='varying vec3 cutPoint,cutNormal;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\ncutPoint=position; cutNormal=normal;')
    shader.fragmentShader=`varying vec3 cutPoint,cutNormal;
      uniform vec4 cutPlanes[${planes.length}];\n`+shader.fragmentShader.replace('#include <transmission_fragment>',`
      #include <transmission_fragment>
      #ifdef USE_TRANSMISSION
        vec3 incoming=normalize(transpose(mat3(modelMatrix))*(vWorldPosition-cameraPosition));
        vec3 inside=refract(incoming,normalize(cutNormal),1./1.56);
        vec3 at=cutPoint+inside*.0008;
        vec3 exitDir=inside;
        for(int bounce=0;bounce<3;bounce++){
          float nearest=1.e5;vec3 exitNormal=vec3(0.);
          for(int j=0;j<${planes.length};j++){
            vec4 face=cutPlanes[j];
            float den=dot(face.xyz,inside);
            if(den>.0001){
              float t=-(dot(face.xyz,at)+face.w)/den;
              if(t>.0001 && t<nearest){nearest=t;exitNormal=face.xyz;}
            }
          }
          if(nearest>1.e4)break;
          at+=nearest*inside;
          exitDir=refract(inside,-exitNormal,1.56);
          if(dot(exitDir,exitDir)>.01)break;
          inside=reflect(inside,exitNormal);at+=inside*.001;exitDir=inside;
        }
        vec3 rayWorld=normalize(mat3(modelMatrix)*exitDir);
        vec3 end=(modelMatrix*vec4(at,1.)).xyz+rayWorld*.82;
        vec4 screen=projectionMatrix*viewMatrix*vec4(end,1.);
        vec2 sampleUV=screen.xy/max(.0001,screen.w)*.5+.5;
        vec2 edge=min(sampleUV,1.-sampleUV);
        vec3 viewRay=mat3(viewMatrix)*rayWorld;
        float visible=smoothstep(.005,.075,min(edge.x,edge.y))*smoothstep(-.02,.38,-viewRay.z)*step(.01,screen.w);
        vec2 offset=viewRay.xy*.0033;
        vec2 coord=clamp(sampleUV,.006,.994);
        vec3 through=vec3(textureLod(transmissionSamplerMap,coord+offset,0.).r,
                          textureLod(transmissionSamplerMap,coord,.0).g,
                          textureLod(transmissionSamplerMap,coord-offset,0.).b);
        vec3 envLight=textureLod(envMap,envMapRotation*rayWorld,roughnessToMip(.06)).rgb;
        float fresnel=.05+.85*pow(1.-abs(dot(incoming,normalize(cutNormal))),5.);
        totalDiffuse=mix(envLight,through,visible)*vec3(.91,.99,1.)*(1.-fresnel);
      #endif
    `)
  }
  return new THREE.Mesh(geometry,material)
}
