// Render the full-sky photograph with the same viewing direction as the model.
// Positive yaw points right. Texture coordinates wrap at the anticentre.
function createPhotoSky(camera, sun) {
  const photo = new THREE.Scene();
  const uniforms = {
    image: { value: null },
    basis: { value: camera.matrixWorld },
    center: { value: Math.atan2(-sun.z, -sun.x) },
    lens: { value: new THREE.Vector2() },
  };
  const quad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
      varying vec2 screen;
      void main(){screen=position.xy;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
      varying vec2 screen;
      uniform sampler2D image;
      uniform mat4 basis;
      uniform float center;
      uniform vec2 lens;
      void main(){
        vec3 d=mat3(basis)*normalize(vec3(screen*lens,-1.));
        float u=fract(.5+(atan(d.z,d.x)-center)/6.28318530718);
        float v=.5+asin(clamp(d.y,-1.,1.))/3.14159265359;
        gl_FragColor=texture2D(image,vec2(u,v));
      }`,
    }),
  );
  quad.frustumCulled = false;
  photo.add(quad);
  let request;
  return {
    load() {
      if (request) return request;
      request = new Promise((resolve, reject) => {
        // A local file:// JPEG cannot be used directly as a WebGL texture in Chromium.
        const script = document.createElement('script');
        function cleanup() {
          delete window.loadSkyPhoto;
          script.remove();
        }
        window.loadSkyPhoto = (url) => {
          cleanup();
          new THREE.TextureLoader().load(
            url,
            (texture) => {
              texture.minFilter = THREE.LinearFilter;
              texture.generateMipmaps = false;
              uniforms.image.value = texture;
              resolve();
            },
            undefined,
            reject,
          );
        };
        script.onerror = () => {
          cleanup();
          reject(new Error('Sky photo unavailable'));
        };
        script.src = 'sky-photo.js';
        document.head.appendChild(script);
      }).catch((error) => {
        request = null;
        throw error;
      });
      return request;
    },
    draw(renderer) {
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      uniforms.lens.value.set(tan * camera.aspect, tan);
      camera.updateMatrixWorld();
      renderer.render(photo, camera);
    },
  };
}
