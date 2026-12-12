import { Filter, GlProgram, UniformGroup } from 'pixi.js';

const DEFAULT_VERTEX = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vScreenUv;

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
    vScreenUv = aPosition;
}
`;

const ATMOSPHERIC_FOG_FRAGMENT = `
in vec2 vTextureCoord;
in vec2 vScreenUv;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uTime;
uniform float uFogDensity;
uniform float uVignetteStrength;
uniform vec3 uFogColor;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main(void) {
    vec4 base = texture(uTexture, vTextureCoord);
    vec2 screenUv = clamp(vScreenUv, vec2(0.0), vec2(1.0));

    // Subtle drifting horizon mist strongest toward upper screen (distant 2.5D depth)
    float horizonFactor = 1.0 - smoothstep(0.05, 0.95, screenUv.y);
    float mistNoise = noise(screenUv * vec2(3.5, 2.0) + vec2(uTime * 0.035, uTime * 0.01));
    float mist = clamp((0.25 + 0.75 * horizonFactor) * (0.45 + 0.55 * mistNoise) * uFogDensity, 0.0, 0.72);

    vec3 rgb = mix(base.rgb, uFogColor * base.a, mist);

    // Subtle atmospheric vignette
    vec2 centered = screenUv - vec2(0.5);
    float dist = dot(centered, centered);
    float vignette = 1.0 - smoothstep(0.18, 0.75, dist) * uVignetteStrength;
    rgb *= vignette;

    finalColor = vec4(rgb, base.a);
}
`;

export interface AtmosphericFogOptions {
  fogColor?: [number, number, number];
  density?: number;
  vignetteStrength?: number;
}

export class AtmosphericFogFilter extends Filter {
  private fogUniforms: UniformGroup;

  constructor(options: AtmosphericFogOptions = {}) {
    const fogUniforms = new UniformGroup({
      uTime: { value: 0, type: 'f32' },
      uFogDensity: { value: options.density ?? 0.24, type: 'f32' },
      uVignetteStrength: { value: options.vignetteStrength ?? 0.36, type: 'f32' },
      uFogColor: {
        value: new Float32Array(options.fogColor ?? [0.09, 0.16, 0.24]),
        type: 'vec3<f32>',
      },
    });

    const glProgram = GlProgram.from({
      vertex: DEFAULT_VERTEX,
      fragment: ATMOSPHERIC_FOG_FRAGMENT,
      name: 'pixi25d-atmospheric-fog',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        fogUniforms,
      },
    });

    this.fogUniforms = fogUniforms;
  }

  get time(): number {
    return this.fogUniforms.uniforms.uTime as number;
  }
  set time(value: number) {
    this.fogUniforms.uniforms.uTime = value;
  }

  get density(): number {
    return this.fogUniforms.uniforms.uFogDensity as number;
  }
  set density(value: number) {
    this.fogUniforms.uniforms.uFogDensity = value;
  }

  get vignetteStrength(): number {
    return this.fogUniforms.uniforms.uVignetteStrength as number;
  }
  set vignetteStrength(value: number) {
    this.fogUniforms.uniforms.uVignetteStrength = value;
  }

  setFogColor(r: number, g: number, b: number): void {
    const arr = this.fogUniforms.uniforms.uFogColor as Float32Array;
    arr[0] = r;
    arr[1] = g;
    arr[2] = b;
    this.fogUniforms.update();
  }
}
