import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";

/**
 * A curve through [position, ...values] keys that never overshoots and keeps its speed through each key,
 * so the camera glides instead of stopping at every point (monotone cubic interpolation).
 */
export function glide(keys: number[][]) {
  const n = keys.length;
  const dims = keys[0].length - 1;
  const slope = (i: number, d: number) => (keys[i + 1][d + 1] - keys[i][d + 1]) / (keys[i + 1][0] - keys[i][0]);
  const tangents = keys.map((_, i) =>
    Array.from({ length: dims }, (_, d) => {
      if (i === 0 || i === n - 1) return 0;
      const a = slope(i - 1, d);
      const b = slope(i, d);
      if (a * b <= 0) return 0;
      const ha = keys[i][0] - keys[i - 1][0];
      const hb = keys[i + 1][0] - keys[i][0];
      const wa = 2 * hb + ha;
      const wb = hb + 2 * ha;
      return (wa + wb) / (wa / a + wb / b);
    }));
  return (x: number, out: number[]) => {
    let i = 0;
    while (i < n - 2 && keys[i + 1][0] <= x) i++;
    const h = keys[i + 1][0] - keys[i][0];
    const t = Math.min(1, Math.max(0, (x - keys[i][0]) / h));
    const t2 = t * t;
    const t3 = t2 * t;
    for (let d = 0; d < dims; d++)
      out[d] =
        (2 * t3 - 3 * t2 + 1) * keys[i][d + 1] + (t3 - 2 * t2 + t) * h * tangents[i][d] +
        (3 * t2 - 2 * t3) * keys[i + 1][d + 1] + (t3 - t2) * h * tangents[i + 1][d];
    return out;
  };
}

/** A value that follows its target with weight, like something hanging on a spring. */
export class Spring {
  value: number;
  speed = 0;
  constructor(value: number, private stiffness: number, private damping: number) {
    this.value = value;
  }
  step(target: number, dt: number, push = 0) {
    const parts = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / parts;
    for (let i = 0; i < parts; i++) {
      this.speed += ((target - this.value) * this.stiffness - this.speed * this.damping + push) * h;
      this.value += this.speed * h;
    }
    return this.value;
  }
}

/** Blurs only what is outside the window, in the direction and at the speed it goes by. */
export class WindowBlur extends Pass {
  /** metres that went by while the "shutter" was open */
  amount = 0;
  private quad: FullScreenQuad;
  private material: THREE.ShaderMaterial;
  constructor(private camera: THREE.PerspectiveCamera) {
    super();
    this.material = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, shift: { value: 0 }, near: { value: 0 }, far: { value: 0 }, cut: { value: 2.6 } },
      vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }",
      fragmentShader: `
        varying vec2 v; uniform sampler2D tDiffuse, tDepth; uniform float shift, near, far, cut;
        float away(vec2 p){ return near*far/(far-texture2D(tDepth,p).x*(far-near)); }
        void main(){
          vec4 c=texture2D(tDiffuse,v); float d=away(v);
          if(d>cut){
            float s=shift/d; float n=1.;
            // starting each pixel's samples at a slightly different place hides the steps
            float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
            for(int i=-8;i<=8;i++){
              vec2 p=vec2(v.x+s*(float(i)+j)/17.,v.y);
              if(p.x>0. && p.x<1. && away(p)>cut){ c+=texture2D(tDiffuse,p); n+=1.; }
            }
            c/=n;
          }
          gl_FragColor=c;
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }
  set cut(x: number) {
    this.material.uniforms.cut.value = x;
  }
  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const u = this.material.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = readBuffer.depthTexture;
    u.near.value = this.camera.near;
    u.far.value = this.camera.far;
    u.shift.value = this.amount * this.camera.projectionMatrix.elements[0] * 0.5;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}
