const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2D; precision highp usampler3D;
`;
const HASH = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+17.; a*=.5; } return s; }
`;
// Portal state shared by most shaders
const PORTAL = `
uniform vec3 uPC[2], uPR[2], uPU[2], uPN[2], uPCol[2]; uniform vec2 uPS;   // uPS = opening scale per portal
uniform float uLinked;
vec3 portalLight(vec3 w, vec3 N){ vec3 s=vec3(0);
  for(int i=0;i<2;i++){ float k=i==0?uPS.x:uPS.y; if(k<=0.) continue; vec3 d=uPC[i]+uPN[i]*.35-w; float r2=dot(d,d); if(r2>30.) continue; s+=uPCol[i]*k*(max(dot(N,d)/sqrt(r2),0.)*.8+.2)*.5/(.35+r2)*(1.-r2/30.); }
  return s; }`;

export const staticVS = HEAD + `
layout(location=0) in vec3 aP; layout(location=1) in vec2 aL; layout(location=2) in vec2 aF;
uniform mat4 uVP; out vec3 vW; out vec2 vL; flat out int vFace; flat out int vLayer;
void main(){ vW=aP; vL=aL; vFace=int(aF.x+.5); vLayer=int(aF.y+.5); gl_Position=uVP*vec4(aP,1.); }`;

export const staticFS = HEAD + HASH + PORTAL + `
in vec3 vW; in vec2 vL; flat in int vFace; flat in int vLayer; out vec4 o;
uniform sampler2DArray uTex; uniform sampler2D uLM, uLD; uniform usampler3D uOccT, uTiles;
uniform vec3 uEye, uSize; uniform float uTime, uOrg; uniform int uSteps, uRes, uPer, uLMH, uOccN; uniform vec4 uOcc[12]; uniform float uShadow;
const vec3 LAMP=vec3(1.,.985,.95);
vec3 trace(vec3 ro, vec3 rd){
  rd+=vec3(equal(rd,vec3(0)))*1e-5; ro.x+=uOrg; vec3 g=ro; ivec3 c=ivec3(floor(g)), st=ivec3(sign(rd)); vec3 td=abs(1./rd), tm=(mix(g-vec3(c),vec3(c)+1.-g,greaterThan(rd,vec3(0))))*td; float t=0.; int ax=0; vec3 col=vec3(0); bool hit=false; ivec3 sz=ivec3(uSize);
  for(int i=0;i<72;i++){ if(i>=uSteps) break;
    if(tm.x<tm.y&&tm.x<tm.z){ t=tm.x; tm.x+=td.x; c.x+=st.x; ax=0; } else if(tm.y<tm.z){ t=tm.y; tm.y+=td.y; c.y+=st.y; ax=1; } else { t=tm.z; tm.z+=td.z; c.z+=st.z; ax=2; }
    if(any(lessThan(c,ivec3(0)))||any(greaterThanEqual(c,sz))) break;
    uint m=texelFetch(uOccT,c,0).r;
    if(m>0u){ hit=true; vec3 p=g+rd*t-vec3(c); int f=ax*2+(st[ax]>0?1:0); vec2 lc=clamp(ax==0?p.zy:ax==1?p.xz:p.xy,0.,1.);
      if(m==3u){ vec2 e=min(lc,1.-lc); col=LAMP*3.*smoothstep(0.,.08,min(e.x,e.y)); break; }
      int T=int(texelFetch(uTiles,ivec3(c.x*6+f,c.y,c.z),0).r)-1; if(T<0) break;
      vec2 uv=(vec2(T%uPer,T/uPer)*float(uRes)+.5+lc*float(uRes-1))/vec2(1024.,float(uLMH));
      vec3 cg=vec3(c); vec2 w=(ax==0?cg.zy:ax==1?cg.xz:cg.xy-vec2(uOrg,0.))+lc; if(ax==1) w.x-=uOrg; vec2 q=abs(fract(w*.5)-.5); float sm=smoothstep(.497,.485,max(q.x,q.y));
      float a=m==1u?.74:m==2u?.2:.1; col=textureLod(uLM,uv,0.).rgb*a*(.55+.45*sm); break; }
  }
  float best=hit?t:1e4; vec3 wo=ro-vec3(uOrg,0,0);
  for(int i=0;i<2;i++){ float k=i==0?uPS.x:uPS.y; if(k<=0.) continue; float dn=dot(rd,uPN[i]); if(dn>=0.) continue; float s=dot(uPC[i]-wo,uPN[i])/dn; if(s<0.||s>best+.05) continue; vec3 l=wo+rd*s-uPC[i]; float e=length(vec2(dot(l,uPR[i])/.6,dot(l,uPU[i])))/k; if(e<1.12) col=mix(uPCol[i]*.35,uPCol[i]*2.2,smoothstep(.72,1.,e)); }
  return col; }
void main(){
  vec3 N=vec3(0),T=vec3(0),B=vec3(0); int ax=vFace>>1; float sg=(vFace&1)==1?-1.:1.; N[ax]=sg; vec2 uv; if(ax==0){ uv=vW.zy; T.z=1.; B.y=1.; } else if(ax==1){ uv=vW.xz; T.x=1.; B.z=1.; } else { uv=vW.xy; T.x=1.; B.y=1.; }
  if(uLinked>0.) for(int i=0;i<2;i++){ vec3 d=vW-uPC[i]; if(dot(N,uPN[i])>.9&&abs(dot(d,uPN[i]))<.03){ vec2 e=vec2(dot(d,uPR[i])/.6,dot(d,uPU[i]))/max(i==0?uPS.x:uPS.y,.001); if(dot(e,e)<.985) discard; } }
  vec3 V=normalize(uEye-vW); float ly=float(vLayer); if(vLayer==2&&h21(floor(uv*.5)+vec2(float(ax)*3.,floor(dot(vW,abs(N))+.5)*5.))<.7) ly=6.; vec4 tx=texture(uTex,vec3(uv*.5,ly)); vec3 E=texture(uLM,vL).rgb; vec4 D=texture(uLD,vL); vec3 Ld=normalize(D.xyz*2.-1.+1e-4);
  if(vLayer==4){ o=vec4(LAMP*2.9*tx.r,1.); return; }
  vec3 alb; float rough=tx.g; vec2 nm=tx.ba*2.-1.; vec3 Nm;
  if(vLayer==5){ vec2 q=vW.xz; float t=uTime*.12; float a=fbm(q*.55+vec2(t,-t*.7)), b=fbm(q*.8+a*2.2-vec2(t*.6,t)); float e=.05; float bx=fbm((q+vec2(e,0))*.8+a*2.2-vec2(t*.6,t))-b, by=fbm((q+vec2(0,e))*.8+a*2.2-vec2(t*.6,t))-b;
    Nm=normalize(vec3(-bx*5.,1.,-by*5.)); alb=mix(vec3(.10,.115,.05),vec3(.30,.33,.12),smoothstep(.3,.75,b)); rough=.06; E+=.32*smoothstep(.35,.8,b); }
  else { vec2 pc=floor(uv*.5); float v=h21(pc+vec2(float(ax)*7.,floor(dot(vW,abs(N))+.5)*3.)); alb=(vLayer<2?vec3(.80,.815,.82)*(.93+.1*v):vec3(.33,.345,.365)*(.8+.35*v))*tx.r; Nm=normalize(N+(T*nm.x+B*nm.y)); }
  // shadows and contact occlusion from moving things, treated as spheres
  float occ=1.; for(int i=0;i<uOccN;i++){ vec3 d=uOcc[i].xyz-vW; float r=uOcc[i].w, l2=dot(d,d), l=sqrt(l2); if(l>6.*r+2.) continue; float nd=dot(N,d)/l; occ*=1.-clamp(nd*.6+.4,0.,1.)*clamp(r*r/l2,0.,1.)*.75;
    if(uShadow>0.){ float s=dot(d,Ld); if(s>0.){ float ds=sqrt(max(l2-s*s,0.)); float pen=r*.35+s*.22; occ*=1.-uShadow*D.a*.62*smoothstep(r+pen,r-pen*.8,ds)*smoothstep(7.,1.5,s); } } }
  float dn=max(dot(N,Ld),.15), df=mix(1.,clamp(dot(Nm,Ld)/dn,0.,1.8),D.a*.9);
  vec3 col=alb*(E*df*occ+portalLight(vW,Nm));
  vec3 R=reflect(-V,normalize(mix(N,Nm,vLayer==5?1.:.3))); float gl=1.-rough, nv=max(dot(N,V),0.), F=(.04+.96*pow(1.-nv,5.))*gl*sqrt(gl);
  float sp=pow(max(dot(reflect(-V,Nm),Ld),0.),mix(8.,90.,gl*gl)); col+=E*sp*D.a*gl*(uSteps>0?.12:.3)*occ;
  if(uSteps>0){ if(F>.012) col=mix(col,trace(vW+N*.004,R)*mix(1.,occ,.5),min(F,.85)); } else col+=E*F*.35;
  o=vec4(col,1.); }`;

export const propVS = HEAD + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC; layout(location=3) in vec2 aM;
uniform mat4 uVP, uM; out vec3 vW, vN, vC; out vec2 vM;
void main(){ vec4 w=uM*vec4(aP,1.); vW=w.xyz; vN=mat3(uM)*aN; vC=aC; vM=aM; gl_Position=uVP*w; }`;
export const propFS = HEAD + PORTAL + `
in vec3 vW, vN, vC; in vec2 vM; out vec4 o; uniform vec3 uAC[6], uEye, uGlow, uTint; uniform float uFade;
vec3 amb(vec3 n){ vec3 s=n*n; return s.x*(n.x>0.?uAC[0]:uAC[1])+s.y*(n.y>0.?uAC[2]:uAC[3])+s.z*(n.z>0.?uAC[4]:uAC[5]); }
void main(){ vec3 N=normalize(vN), V=normalize(uEye-vW), R=reflect(-V,N); vec3 c=vC*uTint; float g=vM.x;
  vec3 E=amb(N)+portalLight(vW,N); float F=(.05+.95*pow(1.-max(dot(N,V),0.),5.))*g; vec3 r=amb(R); r*=.6+1.6*smoothstep(.55,1.,R.y);
  vec3 col=mix(c*E,r,F)+uGlow*vM.y;
  if(uFade>0.){ float n=fract(sin(dot(floor(vW*26.),vec3(12.98,78.2,37.7)))*43758.5); if(n<uFade) discard; col+=vec3(1.6,1.9,2.2)*smoothstep(.25,0.,n-uFade); }
  o=vec4(col,1.); }`;

export const signVS = HEAD + `
uniform mat4 uVP; uniform vec3 uC,uU,uV; out vec2 vUV; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vUV=vec2(q.x*.5+.5,.5-q.y*.5); gl_Position=uVP*vec4(uC+uU*q.x+uV*q.y,1.); }`;
export const signFS = HEAD + `in vec2 vUV; out vec4 o; uniform sampler2D uT; uniform float uL; void main(){ o=vec4(pow(texture(uT,vUV).rgb,vec3(2.2))*uL,1.); }`;

export const maskVS = HEAD + `layout(location=0) in vec3 aP; uniform mat4 uVP; uniform vec3 uC,uR,uU,uN; uniform float uS,uFull;
void main(){ gl_Position=uFull>0.?vec4(aP.xy,1.,1.):uVP*vec4(uC+uR*aP.x*.6*uS+uU*aP.y*uS+uN*aP.z,1.); }`;
export const maskFS = HEAD + `out vec4 o; uniform vec3 uCol; void main(){ o=vec4(uCol,1.); }`;

// Translucent effects. Blend is ONE, ONE_MINUS_SRC_ALPHA so alpha 0 means additive.
export const fxVS = HEAD + `
uniform mat4 uVP; uniform vec3 uC,uU,uV; out vec2 vQ; out vec3 vW;
void main(){ vQ=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vW=uC+uU*vQ.x+uV*vQ.y; gl_Position=uVP*vec4(vW,1.); }`;
export const fxFS = HEAD + HASH + `
in vec2 vQ; in vec3 vW; out vec4 o; uniform int uMode; uniform vec3 uCol, uEye; uniform float uTime, uA; uniform vec2 uLen;
void main(){
  if(uMode==0){ float d=length(vQ); float g=exp(-d*d*5.)-.0067; o=vec4(uCol*uA*max(g,0.),0.); }
  else if(uMode==1){ vec2 p=vQ*1.5; float r=length(p), a=atan(p.y,p.x); float n=fbm(vec2(a*3.+sin(a)*2.,r*3.-uTime*1.4)), n2=fbm(vec2(-a*5.,r*5.+uTime*2.));
    float e=r-1.-.05*(n-.5); float rim=exp(-abs(e)*(e<0.?26.:18.))*(1.1+n2); float halo=exp(-max(e,0.)*7.)*.35*step(0.,e)+exp(-max(-e,0.)*14.)*.25; float fade=smoothstep(1.5,1.2,r);
    vec3 c=mix(uCol,vec3(1),clamp(rim*.32,0.,.6)); o=vec4(c*(rim*2.6+halo*(.4+n))*fade,clamp(rim,0.,1.)*.8*fade); }
  else if(uMode==2){ float r=length(vQ); if(r>1.) discard; float a=atan(vQ.y,vQ.x); float s=fbm(vec2(a*1.6+r*3.-uTime*.5,r*4.-uTime*.6)), t=fbm(vQ*3.+uTime*.25+s); vec3 c=uCol*(.10+.75*pow(t,2.)+.9*pow(r,5.)); o=vec4(c,1.); }
  else if(uMode==3){ float y=abs(vQ.y); float fl=.92+.08*sin(uTime*60.); float c=smoothstep(.16,.03,y), h=exp(-y*y*9.)-.0001; float n=.7+.6*vn(vec2(vQ.x*uLen.x*3.-uTime*9.,vQ.y*3.)); o=vec4((uCol*h*.55*n+mix(uCol,vec3(1.,.9,.85),.75)*c*3.2)*fl,c*.5); }
  else if(uMode==4){ float x=vQ.x*uLen.x, y=vQ.y*uLen.y; float ed=smoothstep(.09,.0,uLen.y-abs(y)); float ln=smoothstep(.06,.0,abs(fract(y*4.)-.5)*.5); float sc=pow(.5+.5*sin(x*2.2-uTime*5.),6.); float gr=smoothstep(.94,1.,abs(fract(x)-.5)*2.); float n=vn(vec2(x*6.-uTime*3.,y*6.));
    float a=.32+.1*n+.5*ed; vec3 c=uCol*(.42+.35*ln+.45*sc*.5+.3*gr+2.2*ed+.12*n); o=vec4(c,a); }
  else if(uMode==5){ vec2 p=vQ*uLen; float n=fbm(vec2(p.x*3.,p.y*.7+uTime*.35)), m=vn(vec2(p.x*22.,p.y*1.4-uTime*1.8)); float ed=smoothstep(.12,0.,uLen.x-abs(p.x)); float sp=pow(m,9.)*2.5; o=vec4(uCol*(.10+.26*n+sp*.7+ed*.8),.10+.12*n); }
  else if(uMode==6){ vec2 p=vQ*uLen; vec2 e=uLen-abs(p); float ed=smoothstep(.06,0.,min(e.x,e.y)); vec3 V=normalize(uEye-vW); vec3 N=normalize(cross(dFdx(vW),dFdy(vW))); float f=pow(1.-abs(dot(N,V)),4.); float st=smoothstep(.1,.0,abs(fract((p.x+p.y)*.16)-.5)-.12); o=vec4(vec3(.62,.72,.74)*(.045+.35*f+.035*st+.3*ed),.08+.35*f+.3*ed); }
  else o=vec4(uCol*uA,uA);
}`;

export const ptVS = HEAD + `layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; uniform mat4 uVP; uniform float uH; out vec4 vC; void main(){ gl_Position=uVP*vec4(aP.xyz,1.); gl_PointSize=clamp(aP.w*uH/max(gl_Position.w,.05),1.,64.); vC=aC; }`;
export const ptFS = HEAD + `in vec4 vC; out vec4 o; void main(){ float d=length(gl_PointCoord*2.-1.); if(d>1.) discard; o=vec4(vC.rgb*vC.a*(1.-d)*(1.-d)*2.,0.); }`;

export const fullVS = HEAD + `out vec2 vUV; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUV=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
export const downFS = HEAD + `in vec2 vUV; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst; vec3 s(vec2 d){ vec3 c=min(textureLod(uT,vUV+d*uPx,0.).rgb,vec3(12.)); if(uFirst>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.85,1.9,l); } return c; }
void main(){ o=vec4((s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.25,1.); }`;
export const upFS = HEAD + `in vec2 vUV; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; void main(){ vec3 c=textureLod(uT,vUV,0.).rgb*4.; for(int i=0;i<4;i++){ vec2 d=vec2(i&1,i>>1)*2.-1.; c+=textureLod(uT,vUV+d*uPx,0.).rgb*2.; vec2 e=i<2?vec2(d.x,0.):vec2(0.,d.x); c+=textureLod(uT,vUV+e*uPx*1.5,0.).rgb; } o=vec4(c/16.,1.); }`;
export const compFS = HEAD + HASH + `in vec2 vUV; out vec4 o; uniform sampler2D uT,uB; uniform float uBloom,uTime,uHurt,uFade,uGamma; uniform vec2 uPx;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec3 c=textureLod(uT,vUV,0.).rgb; if(uBloom>0.) c+=textureLod(uB,vUV,0.).rgb*uBloom; vec2 q=vUV*2.-1.; float v=dot(q,q); c*=1.-.13*v; c=aces(c*.86); c=pow(c,vec3(1./uGamma));
  c=mix(c,vec3(.75,.12,.05)*c+vec3(.35,.03,.0),uHurt*smoothstep(.1,1.6,v)); c+=(h21(gl_FragCoord.xy+fract(uTime)*61.)-.5)/160.; o=vec4(c*(1.-uFade),1.); }`;
