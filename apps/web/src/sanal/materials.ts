import * as THREE from 'three';

export const shared = { time: { value: 0 }, night: { value: 0 } };

const HASH = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}`;

/** Cephe: pencere, balkon, dükkân katı ve gece ışıkları gölgelendiricide çizilir */
export function facadeMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = shared.night;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec2 fuv; attribute vec4 finfo; varying vec2 vF; flat varying vec4 vI;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vF=fuv; vI=finfo;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vF; flat varying vec4 vI; uniform float uNight; ${HASH}
      float gGlass=0.; vec3 gEmit=vec3(0.);
      float bx(vec2 p, vec2 a, vec2 b, vec2 w){ vec2 q=smoothstep(a-w,a+w,p)*(1.-smoothstep(b-w,b+w,p)); return q.x*q.y; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      if(vI.x>0.){
        float shop=step(9.5,vI.z); float kind=vI.z-shop*10.; float fh=kind>.5&&kind<1.5?3.8:3.1;
        float fl=floor(vF.y/fh), bay=floor(vF.x);
        vec2 q=vec2(fract(vF.x)*vI.x, mod(vF.y,fh)); vec2 w=vec2(fwidth(vF.x)*vI.x, fwidth(vF.y))*.75+.004;
        float far=smoothstep(.35,1.5,max(w.x,w.y));
        float r=h21(vec2(bay+vI.w*91.,fl+vI.w*37.)), rc=h21(vec2(bay,vI.w*53.));
        float top=step((fl+1.)*fh, vI.y+.3);
        vec3 wall=diffuseColor.rgb;
        wall*=.93+.07*smoothstep(0.,.12,abs(q.y-.06)); // kat silmesi
        wall*=mix(.8,1.,smoothstep(0.,2.5,vF.y));
        bool isShop=shop>.5&&fl<.5;
        vec3 c=wall; float gl=0.;
        if(isShop){
          float sh=floor(vF.x/2.); float rs=h21(vec2(sh,vI.w*17.));
          gl=bx(q,vec2(.15,.35),vec2(vI.x-.15,2.35),w);
          vec3 aw=.5+.42*cos(6.28*(rs+vec3(0.,.33,.67))); aw=mix(aw,vec3(.85,.3,.08),step(.86,rs));
          c=mix(c,aw*.8,bx(q,vec2(-1.,2.45),vec2(99.,2.98),w));
          c=mix(c,mix(vec3(.10,.12,.14),vec3(.35,.3,.24),rs),gl);
          gEmit+=(vec3(1.,.82,.55)*gl*.9+aw*bx(q,vec2(.3,2.55),vec2(vI.x-.3,2.88),w)*.8)*uNight*step(.25,rs);
        } else {
          float balc=(kind<.5&&fl>.5)?step(rc,.36):0.;
          vec2 a=vec2(vI.x*mix(.24,.14,balc), mix(.95,.12,balc)), b=vec2(vI.x*mix(.76,.86,balc), 2.35);
          float fr=bx(q,a-.09,b+.09,w); gl=bx(q,a,b,w);
          gl*=1.-bx(q,vec2(vI.x*.5-.035,0.),vec2(vI.x*.5+.035,9.),w)*.9;
          fr*=top; gl*=top;
          c=mix(c,vec3(.86,.85,.82),fr);
          vec3 glass=mix(vec3(.09,.12,.16),vec3(.25,.33,.4),r*.6+.25*q.y/2.4);
          glass=mix(glass,vec3(.72,.69,.62),step(.72,r)*.75*step(.9+r*.8,q.y)); // perde
          c=mix(c,glass,gl);
          float rail=balc*top*bx(q,vec2(vI.x*.04,.0),vec2(vI.x*.96,1.),w);
          float bars=mix(step(.5,fract(q.x*7.)),.5,smoothstep(.02,.08,w.x));
          c=mix(c,mix(wall*.62,vec3(.8),.3)*(.75+.25*bars),rail*.85); gl*=1.-rail*.85;
          float ac=step(.8,h21(vec2(r*77.,bay)))*top*(1.-balc)*bx(q,vec2(vI.x*.8,1.),vec2(vI.x*.8+.55,1.45),w);
          c=mix(c,vec3(.88),ac);
          float lit=step(1.-.42,fract(r*7.3));
          gEmit+=mix(vec3(1.,.72,.38),vec3(.85,.92,1.),step(.8,fract(r*13.)))*gl*lit*uNight*.85;
        }
        vec3 avg=mix(wall,vec3(.3,.33,.36),.3*top);
        diffuseColor.rgb=mix(c,avg,far); gGlass=gl*(1.-far);
        gEmit=mix(gEmit,vec3(1.,.75,.45)*.12*uNight,far);
      }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,.12,gGlass);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance+=gEmit;`);
  };
  return m;
}

/** Asfalt ve şerit çizgileri */
export function roadMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#4c4d52', roughness: 0.95, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec2 ruv; attribute vec3 rinfo; varying vec2 vR; varying vec3 vN2; varying vec2 vW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vR=ruv; vN2=rinfo; vW=position.xz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vR; varying vec3 vN2; varying vec2 vW; ${HASH}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float fw=length(fwidth(vW)); float n=h21(floor(vW*9.))*.10+h21(floor(vW*.6))*.05;
      diffuseColor.rgb*=1.+(n-.07)*(1.-smoothstep(.05,.4,fw));
      if(vN2.y<8.5&&vR.y>=0.){
        float w=fwidth(vR.x)*.8+.01, d=abs(vR.x), line=0.;
        float dash=step(fract(vR.y/9.),.45);
        if(vN2.y<4.5) line=max(line,(1.-smoothstep(.07,.07+w,d))*(vN2.y<2.5?1.:dash));
        if(vN2.y<3.5){ line=max(line,(1.-smoothstep(.06,.06+w,abs(d-vN2.x*.5)))*dash); }
        if(vN2.y<4.5) line=max(line,1.-smoothstep(.07,.07+w,abs(d-vN2.x+.35)));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.85,.8),line*.8*(1.-smoothstep(.3,1.2,fw)));
      }`);
  };
  return m;
}

/** Trafik katmanı: yoğunluk renginde akan oklar */
export function trafficMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: shared.time },
    vertexShader: `attribute vec2 ruv; attribute vec3 rinfo; attribute vec4 lvl; varying vec2 vR; varying vec3 vI; varying vec4 vL;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main(){ vR=ruv; vI=rinfo; vL=lvl; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vR; varying vec3 vI; varying vec4 vL; uniform float uTime;
      void main(){
        float side=sign(vR.x), sp=mix(16.,1.5,(vL.a-1.)/4.);
        float t=fract((vR.y*-side + uTime*sp)/14. + abs(vR.x)/vI.x*.12);
        float a=.5+.45*smoothstep(.55,.95,t); if(vR.y<0.) discard;
        float e=smoothstep(1.,.75,abs(vR.x)/vI.x);
        gl_FragColor=vec4(vL.rgb*(1.+.35*smoothstep(.6,1.,t)),a*e);
        #include <colorspace_fragment>
      }`,
  });
}

/** Ağaç yaprakları: dünya konumuna bağlı benek ve alttan koyulaşma */
export function leafMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vL=position;\n #ifdef USE_INSTANCING\n vL+=instanceMatrix[3].xyz*.37;\n #endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n varying vec3 vL; ${HASH}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 k=floor(vL*5.5), k2=floor(vL*2.2); float n=h21(k.xy+k.z*7.13)*.6+h21(k2.xy+k2.z*3.7)*.4;
      float fd=1.-smoothstep(.08,.4,fwidth(vL.x)+fwidth(vL.y)); diffuseColor.rgb*=mix(1.,.55+n*.9,fd);`);
  };
  return m;
}

/** Sokak lambasının yere düşen ışığı (yalnızca gece) */
export function poolMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: shared.night },
    vertexShader: 'varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vU; uniform float uNight; void main(){ float d=1.-min(1.,length(vU)); gl_FragColor=vec4(vec3(1.,.66,.32)*d*d*.5*uNight,1.);
      #include <colorspace_fragment>
    }`,
  });
}

/** Mahalle sınırı: yerden yükselen, yukarı doğru sönen ışık duvarı */
export function borderMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: shared.time },
    vertexShader: `varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vU; uniform float uTime;
      void main(){ float g=pow(1.-vU.y,1.8); float s=.75+.25*sin(vU.x*.12-uTime*2.);
        float line=smoothstep(.05,.0,vU.y)*.5; gl_FragColor=vec4(vec3(1.,.3,.0),g*.62*s+line);
        #include <colorspace_fragment>
      }`,
  });
}

export function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uNight: shared.night, uSun: { value: new THREE.Vector3(0.5, 0.6, 0.4) }, uTime: shared.time },
    vertexShader: `varying vec3 vP; void main(){ vP=position; vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: `varying vec3 vP; uniform float uNight; uniform vec3 uSun; uniform float uTime; ${HASH}
      float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec3 d=normalize(vP); float h=max(d.y,0.);
        vec3 day=mix(vec3(.74,.83,.90),vec3(.20,.43,.74),pow(h,.55)); vec3 ni=mix(vec3(.10,.11,.19),vec3(.012,.018,.05),pow(h,.45));
        vec3 c=mix(day,ni,uNight); float s=max(dot(d,normalize(uSun)),0.);
        c+=(vec3(1.,.85,.6)*pow(s,900.)*4.+vec3(1.,.8,.55)*pow(s,8.)*.18)*(1.-uNight);
        if(d.y>.02){ vec2 u=d.xz/(d.y+.12)*1.3+uTime*.004; float k=ns(u*1.5)*.55+ns(u*3.3)*.28+ns(u*7.)*.17;
          c=mix(c,mix(vec3(1.),vec3(.12,.13,.2),uNight),smoothstep(.52,.82,k)*.75*smoothstep(.02,.22,d.y)); }
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
