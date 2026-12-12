import { Filter, GlProgram, UniformGroup } from 'pixi.js';

const BLOOM_VERTEX = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vTexelSize;
out vec2 vMaxCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition(void) {
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord(void) {
    return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void) {
    gl_Position = filterVertexPosition();
    vTextureCoord = filterTextureCoord();
    vTexelSize = uInputSize.zw;
    vMaxCoord = max(vec2(0.0), (uOutputFrame.zw - vec2(0.5)) * uInputSize.zw);
}
`;

const BLOOM_FRAGMENT = `
in vec2 vTextureCoord;
in vec2 vTexelSize;
in vec2 vMaxCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uThreshold;
uniform float uIntensity;
uniform float uRadius;

vec3 extractBright(vec2 uv) {
    vec2 clamped = clamp(uv, vec2(0.0), vMaxCoord);
    vec4 s = texture(uTexture, clamped);
    float lum = dot(s.rgb, vec3(0.2126, 0.7152, 0.0722));
    float knee = 0.14;
    float soft = clamp((lum - uThreshold + knee) / (2.0 * knee), 0.0, 1.0);
    float contrib = max(lum - uThreshold, 0.0) + soft * soft * knee;
    return s.rgb * (contrib / max(lum, 0.0001));
}

void main(void) {
    vec4 base = texture(uTexture, clamp(vTextureCoord, vec2(0.0), vMaxCoord));
    vec2 step1 = vTexelSize * (uRadius * 0.95);
    vec2 step2 = vTexelSize * (uRadius * 2.25);

    vec3 inner = vec3(0.0);
    inner += extractBright(vTextureCoord + vec2( step1.x,  step1.y));
    inner += extractBright(vTextureCoord + vec2(-step1.x,  step1.y));
    inner += extractBright(vTextureCoord + vec2( step1.x, -step1.y));
    inner += extractBright(vTextureCoord + vec2(-step1.x, -step1.y));
    inner *= 0.25;

    vec3 outer = vec3(0.0);
    outer += extractBright(vTextureCoord + vec2( step2.x,  0.0));
    outer += extractBright(vTextureCoord + vec2(-step2.x,  0.0));
    outer += extractBright(vTextureCoord + vec2( 0.0,      step2.y));
    outer += extractBright(vTextureCoord + vec2( 0.0,     -step2.y));
    outer += extractBright(vTextureCoord + vec2( step2.x * 0.707,  step2.y * 0.707));
    outer += extractBright(vTextureCoord + vec2(-step2.x * 0.707,  step2.y * 0.707));
    outer += extractBright(vTextureCoord + vec2( step2.x * 0.707, -step2.y * 0.707));
    outer += extractBright(vTextureCoord + vec2(-step2.x * 0.707, -step2.y * 0.707));
    outer *= 0.125;

    vec3 bloom = inner * 0.58 + outer * 0.42;
    finalColor = vec4(base.rgb + bloom * uIntensity * base.a, base.a);
}
`;

export interface BloomGlowOptions {
  threshold?: number;
  intensity?: number;
  radius?: number;
}

export class BloomGlowFilter extends Filter {
  private bloomUniforms: UniformGroup;

  constructor(options: BloomGlowOptions = {}) {
    const bloomUniforms = new UniformGroup({
      uThreshold: { value: options.threshold ?? 0.52, type: 'f32' },
      uIntensity: { value: options.intensity ?? 0.72, type: 'f32' },
      uRadius: { value: options.radius ?? 4.5, type: 'f32' },
    });

    const glProgram = GlProgram.from({
      vertex: BLOOM_VERTEX,
      fragment: BLOOM_FRAGMENT,
      name: 'pixi25d-post-bloom',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        bloomUniforms,
      },
    });

    this.bloomUniforms = bloomUniforms;
  }

  get threshold(): number {
    return this.bloomUniforms.uniforms.uThreshold as number;
  }
  set threshold(value: number) {
    this.bloomUniforms.uniforms.uThreshold = Math.min(0.98, Math.max(0.1, value));
  }

  get intensity(): number {
    return this.bloomUniforms.uniforms.uIntensity as number;
  }
  set intensity(value: number) {
    this.bloomUniforms.uniforms.uIntensity = Math.min(2.0, Math.max(0, value));
  }

  get radius(): number {
    return this.bloomUniforms.uniforms.uRadius as number;
  }
  set radius(value: number) {
    this.bloomUniforms.uniforms.uRadius = Math.min(12.0, Math.max(0.5, value));
  }
}
