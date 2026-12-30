/* The same density volume is integrated for orbital and solar views. */
function createGalaxyRenderer(renderer, scene, camera, data, compact) {
  const field = new THREE.DataTexture(densityMap(384), 384, 384, THREE.RGBAFormat);
  field.magFilter = field.minFilter = THREE.LinearFilter;
  field.needsUpdate = true;
  const grain = new Uint8Array(256 * 256 * 4);
  let seed = 12;
  for (let i = 0; i < grain.length; i++) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    grain[i] = seed >>> 24;
  }
  const noiseTex = new THREE.DataTexture(grain, 256, 256, THREE.RGBAFormat);
  noiseTex.magFilter = noiseTex.minFilter = THREE.LinearFilter;
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.needsUpdate = true;
  const uniforms = {
    field: { value: field },
    grain: { value: noiseTex },
    basis: { value: camera.matrixWorld },
    shift: { value: 0 },
    lens: { value: new THREE.Vector2() },
    steps: { value: 48 },
    pixel: { value: 1 },
    dust: { value: 1 },
    eye: { value: 0 },
  };
  // Use the same dust clouds for diffuse light and individual stars.
  const extinction = `
  float extinction(vec3 p,float column,out float n){
    vec2 q=p.xz+vec2(.63,-.47)*p.y;
    n=texture2D(grain,q*.007).r*.54+texture2D(grain,q*.021).g*.31+texture2D(grain,q*.064).b*.15;
    float broad=texture2D(grain,p.xz*.00054).b-.5;
    float warp=texture2D(grain,p.xz*.0024+vec2(broad*.008)).r-.5;
    float h=abs(p.y+(n-.5)*1.3+1.65*broad+1.15*warp);
    float cloud=texture2D(grain,vec2(p.x+p.z*.46,p.y*1.35+p.z*.16)*.0021+warp*.009).g;
    float clumps=.18+2.7*smoothstep(.28,.85,cloud*.64+n*.36);
    return column*clumps*exp(-h*1.48)*(.065+6.5*n*n*n);
  }
  `;
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const sky = new THREE.Scene();
  const quad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
 varying vec2 screen;
 void main(){ screen=position.xy; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: `
 varying vec2 screen;
 uniform mat4 basis;
 uniform sampler2D field,grain;
 uniform vec2 lens;
 uniform float steps,dust,eye,shift;
 ${extinction}
  void main(){
  vec3 ro=basis[3].xyz,rd=mat3(basis)*normalize(vec3((screen-vec2(0.,shift))*lens,-1.));
  vec3 inv=1./(rd+vec3(.000001)),halfBox=vec3(100.,15.,100.);
  vec3 a=(-halfBox-ro)*inv,b=(halfBox-ro)*inv;
  vec3 lo=min(a,b),hi=max(a,b);
  float start=max(0.,max(lo.x,max(lo.y,lo.z))),end=min(hi.x,min(hi.y,hi.z));
  vec3 light=vec3(0.),through=vec3(1.);
  float jitter=texture2D(grain,gl_FragCoord.xy/256.).a;
  if(end>start){
   float interval=(end-start)/steps;
   for(int i=0;i<112;i++){
    if(float(i)>=steps)break;
    // Spend more samples on nearby clouds when observing inside the disk.
    float u=float(i)/steps;
    float dt=interval*mix(1.,2.*u+1./steps,eye);
    float t=start+mix(u,u*u,eye)*(end-start)+(.5+.46*(jitter-.5))*dt;
    vec3 p=ro+rd*t;
    vec4 f=texture2D(field,p.xz*.005+.5);
    float y=abs(p.y);
    float n;
    float tau=dust*dt*extinction(p,f.b,n);
    vec3 trans=exp(-tau*vec3(.76,1.,1.29));
    vec3 sq=p*p;
    float bulge=exp(-dot(sq,vec3(.007,.026,.011)));
    float bar=exp(-dot(sq,vec3(.0018,.106,.037)));
    float core=exp(-dot(sq,vec3(.067,.19,.087)));
    vec3 emit=vec3(1.,.76,.55)*(.125*bulge+.17*bar+.56*core);
    emit+=vec3(.86,.84,1.)*f.r*(.15*exp(-y*.66)+.012*exp(-y*.24));
    emit+=(vec3(.42,.65,1.)*f.g*.39+vec3(1.,.13,.32)*f.a*.43)*exp(-y*1.1)*(.36+1.35*n);
    light+=through*sqrt(trans)*emit*dt;
    through*=trans;
   }
  }
  float exposure=mix(1.,.78,eye)*(.23+.77*sqrt(abs(rd.y)));
  vec3 rgb=light*exposure/(.91+light*exposure);
  gl_FragColor=vec4(vec3(.009,.014,.033)+rgb+(jitter-.5)*.009,1.);
 }`,
    }),
  );
  quad.frustumCulled = false;
  sky.add(quad);
  scene.background = target.texture;
  const geo = new THREE.BufferGeometry();
  for (const [name, arr, len] of [
    ['position', data.positions, 3],
    ['tint', data.colors, 3],
    ['diameter', data.sizes, 1],
  ])
    geo.setAttribute(name, new THREE.BufferAttribute(arr, len));
  const stars = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
 attribute float diameter;
 attribute vec3 tint;
 uniform float pixel,dust,eye;
 uniform sampler2D field,grain;
 #if MAX_VERTEX_TEXTURE_IMAGE_UNITS > 1
 ${extinction}
 #endif
 varying vec3 flux;
 void main(){
  vec4 v=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*v;
  vec3 ray=cameraPosition-position;
  float d=length(ray);
  float size=diameter*pixel*clamp(220./d,.55,mix(5.,2.7,eye));
  gl_PointSize=max(1.,size);
  float tau=0.;
  #if MAX_VERTEX_TEXTURE_IMAGE_UNITS > 1
  float span=min(d, (abs(position.y)+3.)*d/(abs(ray.y)+.01));
  for(int j=0;j<6;j++){
    vec3 p=position+ray*((float(j)+.5)/6.*span/d);
    float n;
    tau+=extinction(p,texture2D(field,p.xz*.005+.5).b,n)*span/6.;
  }
  #endif
  flux=tint*exp(-dust*tau*vec3(.47,.65,.84))*min(1.,size*size)*mix(.24,.58,eye)*mix(.28,1.,smoothstep(5.,27.,length(position)))*mix(.5,1.,smoothstep(0.,.4,abs(cameraPosition.y)/max(1.,length(cameraPosition)))+eye*.25);
 }`,
      fragmentShader: `
 varying vec3 flux;
 void main(){
   float r=length(gl_PointCoord-.5)*2.;
   float glow=exp(-r*r*9.)+.125*exp(-r*r*3.);
   gl_FragColor=vec4(flux*glow,1.);
 }`,
      defines: { MAX_VERTEX_TEXTURE_IMAGE_UNITS: renderer.capabilities.maxVertexTextures },
    }),
  );
  scene.add(stars);
  let last = '',
    movingUntil = 0,
    quality = compact ? 0.56 : 0.8;
  return function draw(eyeMode, time, photo) {
    const mode = document.querySelector('#quality').value;
    const opacity = document.querySelector('#dust').checked ? 1 : 0;
    const key = [
      ...camera.position.toArray().map((x) => x.toFixed(5)),
      ...camera.quaternion.toArray().map((x) => x.toFixed(7)),
      camera.fov,
      innerWidth,
      innerHeight,
      mode,
      opacity,
      eyeMode,
      Boolean(photo),
    ].join(',');
    const changed = key !== last;
    if (!changed && (!movingUntil || time < movingUntil)) return;
    if (photo) {
      if (changed) photo.draw(renderer);
      last = key;
      movingUntil = 0;
      return;
    }
    const settled = !changed || !last;
    if (changed && last && mode === 'auto' && time < movingUntil) {
      const elapsed = time - (movingUntil - 180);
      quality = THREE.MathUtils.clamp(quality * (elapsed > 42 ? 0.88 : elapsed < 21 ? 1.025 : 1), 0.34, 0.9);
    }
    movingUntil = settled ? 0 : time + 180;
    last = key;
    const high = mode === 'high',
      low = mode === 'low';
    const scale = high ? 1 : low ? 0.5 : settled ? 1 : quality;
    const ratio = Math.min(
      Math.round(scale * 12) / 12,
      Math.sqrt((high ? 2100000 : low ? 320000 : 980000) / (innerWidth * innerHeight)),
    );
    target.setSize(Math.ceil(innerWidth * ratio), Math.ceil(innerHeight * ratio));
    camera.updateMatrixWorld();
    uniforms.shift.value = camera.view?.enabled ? (2 * camera.view.offsetY) / innerHeight : 0;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    uniforms.lens.value.set(tan * camera.aspect, tan);
    uniforms.steps.value = high ? 96 : low ? 24 : settled ? 72 : quality < 0.55 ? 24 : 40;
    uniforms.pixel.value = renderer.getPixelRatio() * 1.55 * Math.min(1.5, innerHeight / 850) ** 0.6;
    uniforms.dust.value = opacity;
    uniforms.eye.value = eyeMode
      ? Math.max(
          0,
          1 - camera.position.distanceTo(new THREE.Vector3(data.sun.x, data.sun.y, data.sun.z)) / 65,
        )
      : 0;
    renderer.setRenderTarget(target);
    renderer.render(sky, camera);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  };
}
