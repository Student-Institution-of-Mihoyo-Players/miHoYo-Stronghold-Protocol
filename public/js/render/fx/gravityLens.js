// Shared by the Pixi battlefield and the separate Three.js board canvas.
export const LENS_LIMIT = 12;

export const gravityLensGLSL = `
uniform vec4 uLenses[${LENS_LIMIT}];
uniform vec2 uViewport;

vec2 lensSource(vec2 pixel) {
  vec2 source = pixel;
  for (int i = 0; i < ${LENS_LIMIT}; ++i) {
    vec4 lens = uLenses[i];
    if (lens.z <= 0.0) break;
    vec2 offset = pixel - lens.xy;
    float radius = distance(pixel, lens.xy) / max(lens.z, 1.0);
    float influence = smoothstep(0.53, 0.92, radius) * (1.0 - smoothstep(1.0, 2.65, radius));
    source -= offset * (0.59 * influence * lens.w / max(radius * radius, 0.6));
  }
  return clamp(source, vec2(0.5), uViewport - vec2(0.5));
}
`;

export class BoardGravityLens {
  constructor(T, renderer) {
    const samples = renderer.getContextAttributes()?.antialias ? Math.min(4, renderer.capabilities.maxSamples) : 0;
    this.target = new T.WebGLRenderTarget(1, 1, { depthBuffer: true, samples });
    this.uniforms = {
      uBoard: { value: this.target.texture },
      uViewport: { value: new T.Vector2() },
      uLenses: { value: new Float32Array(LENS_LIMIT * 4) },
    };
    this.material = new T.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
        varying vec2 vBoard;
        void main() {
          vBoard = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vBoard;
        uniform sampler2D uBoard;
        ${gravityLensGLSL}
        void main() {
          vec2 pixel = vec2(vBoard.x, 1.0 - vBoard.y) * uViewport;
          vec2 source = lensSource(pixel) / uViewport;
          gl_FragColor = texture2D(uBoard, vec2(source.x, 1.0 - source.y));
          #include <colorspace_fragment>
        }`,
    });
    this.scene = new T.Scene();
    this.camera = new T.Camera();
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.bufferSize = new T.Vector2();
  }

  render(renderer, scene, camera, size, lenses) {
    renderer.getDrawingBufferSize(this.bufferSize);
    this.target.setSize(this.bufferSize.x, this.bufferSize.y);
    this.uniforms.uViewport.value.set(size.w, size.h);
    this.uniforms.uLenses.value.set(lenses);
    renderer.setRenderTarget(this.target);
    try {
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(null);
    }
    renderer.render(this.scene, this.camera);
  }

  destroy() {
    this.target.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}
