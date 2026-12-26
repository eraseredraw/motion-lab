export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

const HEADER = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
`;

export const SHADERS: Record<string, string> = {
  copy: `${HEADER}
uniform sampler2D uTex;
void main() { fragColor = texture(uTex, vUv); }
`,

  input: `${HEADER}
uniform sampler2D uTex;
uniform float uMirror;
void main() {
  vec2 uv = vUv;
  if (uMirror > 0.5) uv.x = 1.0 - uv.x;
  fragColor = texture(uTex, uv);
}
`,

  blur: `${HEADER}
uniform sampler2D uTex;
uniform vec2 uDirection;
uniform vec2 uTexel;
uniform float uRadius;
void main() {
  vec4 sum = texture(uTex, vUv) * 0.227027;
  vec2 step = uDirection * uTexel * max(0.001, uRadius);
  sum += texture(uTex, vUv + step * 1.0) * 0.1945946;
  sum += texture(uTex, vUv - step * 1.0) * 0.1945946;
  sum += texture(uTex, vUv + step * 2.0) * 0.1216216;
  sum += texture(uTex, vUv - step * 2.0) * 0.1216216;
  sum += texture(uTex, vUv + step * 3.0) * 0.054054;
  sum += texture(uTex, vUv - step * 3.0) * 0.054054;
  sum += texture(uTex, vUv + step * 4.0) * 0.016216;
  sum += texture(uTex, vUv - step * 4.0) * 0.016216;
  fragColor = sum;
}
`,

  diff: `${HEADER}
uniform sampler2D uCur;
uniform sampler2D uPrev;
uniform vec2 uTexel;
uniform float uSensitivity;
uniform float uThreshold;
uniform float uNoise;
uniform float uNormalize;
void main() {
  vec3 c = texture(uCur, vUv).rgb;
  vec3 p = texture(uPrev, vUv).rgb;
  if (uNoise > 0.001) {
    vec2 r = uTexel * uNoise * 1.5;
    vec3 cs = c * 0.4;
    vec3 ps = p * 0.4;
    cs += (texture(uCur, vUv + vec2(r.x, 0.0)).rgb + texture(uCur, vUv - vec2(r.x, 0.0)).rgb) * 0.15;
    cs += (texture(uCur, vUv + vec2(0.0, r.y)).rgb + texture(uCur, vUv - vec2(0.0, r.y)).rgb) * 0.15;
    ps += (texture(uPrev, vUv + vec2(r.x, 0.0)).rgb + texture(uPrev, vUv - vec2(r.x, 0.0)).rgb) * 0.15;
    ps += (texture(uPrev, vUv + vec2(0.0, r.y)).rgb + texture(uPrev, vUv - vec2(0.0, r.y)).rgb) * 0.15;
    c = cs; p = ps;
  }
  vec3 d = abs(c - p) * uSensitivity;
  float luma = dot(d, vec3(0.2126, 0.7152, 0.0722));
  if (uNormalize > 0.5) {
    float scale = 1.0 / max(0.15, luma);
    d = min(vec3(1.0), d * scale * smoothstep(uThreshold, uThreshold + 0.12, luma));
    luma = smoothstep(uThreshold, uThreshold + 0.12, luma);
  } else {
    d = smoothstep(uThreshold, uThreshold + 0.15, d);
    luma = smoothstep(uThreshold, uThreshold + 0.15, luma);
  }
  fragColor = vec4(d, luma);
}
`,

  bgUpdateMean: `${HEADER}
uniform sampler2D uMean;
uniform sampler2D uCur;
uniform float uAlpha;
uniform float uShadow;
void main() {
  vec3 m = texture(uMean, vUv).rgb;
  vec3 c = texture(uCur, vUv).rgb;
  float diff = length(c - m);
  // Slow adaptation on moving foreground, fast on stable background
  float rate = uAlpha * mix(1.0, 0.12, smoothstep(0.08, 0.45, diff));
  if (uShadow > 0.5) {
    float lm = dot(m, vec3(0.299, 0.587, 0.114));
    float lc = dot(c, vec3(0.299, 0.587, 0.114));
    float ratio = lc / max(0.02, lm);
    if (ratio > 0.55 && ratio < 0.95) rate *= 0.85;
  }
  fragColor = vec4(mix(m, c, clamp(rate, 0.001, 0.5)), 1.0);
}
`,

  bgUpdateVar: `${HEADER}
uniform sampler2D uMean;
uniform sampler2D uVar;
uniform sampler2D uCur;
uniform float uAlpha;
void main() {
  vec3 m = texture(uMean, vUv).rgb;
  vec3 v = texture(uVar, vUv).rgb;
  vec3 c = texture(uCur, vUv).rgb;
  vec3 delta = c - m;
  vec3 nv = (1.0 - uAlpha) * (v + uAlpha * delta * delta);
  fragColor = vec4(clamp(nv, 0.0004, 1.0), 1.0);
}
`,

  bgSubtract: `${HEADER}
uniform sampler2D uCur;
uniform sampler2D uMean;
uniform sampler2D uVar;
uniform vec2 uTexel;
uniform float uSensitivity;
uniform float uShadow;
uniform float uNoiseRemove;
void main() {
  vec3 c = texture(uCur, vUv).rgb;
  vec3 m = texture(uMean, vUv).rgb;
  vec3 v = texture(uVar, vUv).rgb;
  vec3 sigma = sqrt(max(v, vec3(0.0004)));
  vec3 z = abs(c - m) / (sigma * 2.5 + 0.045);
  float dist = max(z.r, max(z.g, z.b)) / max(0.2, uSensitivity);
  float fg = smoothstep(0.35, 1.0, dist);
  if (uShadow > 0.5) {
    float lc = dot(c, vec3(0.299, 0.587, 0.114));
    float lm = dot(m, vec3(0.299, 0.587, 0.114));
    float ratio = lc / max(0.02, lm);
    float chroma = length((c / max(0.02, lc)) - (m / max(0.02, lm)));
    float shadow = step(0.5, ratio) * step(ratio, 0.95) * (1.0 - smoothstep(0.04, 0.18, chroma));
    fg *= (1.0 - shadow * 0.85);
  }
  if (uNoiseRemove > 0.001) {
    vec2 r = uTexel * uNoiseRemove * 2.0;
    float n = 0.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 sc = texture(uCur, vUv + vec2(float(x), float(y)) * r).rgb;
        vec3 sm = texture(uMean, vUv + vec2(float(x), float(y)) * r).rgb;
        vec3 sv = texture(uVar, vUv + vec2(float(x), float(y)) * r).rgb;
        vec3 sz = abs(sc - sm) / (sqrt(max(sv, vec3(0.0004))) * 2.5 + 0.045);
        n += smoothstep(0.35, 1.0, max(sz.r, max(sz.g, sz.b)) / max(0.2, uSensitivity));
      }
    }
    fg = mix(fg, n / 9.0, clamp(uNoiseRemove * 0.8, 0.0, 0.8));
  }
  fragColor = vec4(c * fg, fg);
}
`,

  mask: `${HEADER}
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform int uMode;
uniform float uThreshold;
uniform float uSmoothing;
void main() {
  float v = 0.0;
  if (uSmoothing > 0.001) {
    vec2 r = uTexel * (0.5 + uSmoothing * 2.0);
    v = texture(uSource, vUv).r * 0.36;
    v += (texture(uSource, vUv + vec2(r.x, 0.0)).r + texture(uSource, vUv - vec2(r.x, 0.0)).r) * 0.16;
    v += (texture(uSource, vUv + vec2(0.0, r.y)).r + texture(uSource, vUv - vec2(0.0, r.y)).r) * 0.16;
    v += (texture(uSource, vUv + r).r + texture(uSource, vUv - r).r) * 0.08;
  } else {
    v = texture(uSource, vUv).r;
  }
  float soft = smoothstep(uThreshold, min(1.0, uThreshold + 0.14), v);
  float outVal = v;
  if (uMode == 0) outVal = step(uThreshold, v);
  else if (uMode == 1) outVal = clamp((v - uThreshold) / max(0.05, 1.0 - uThreshold), 0.0, 1.0);
  else if (uMode == 2) outVal = 1.0 - soft;
  else outVal = soft;
  fragColor = vec4(vec3(outVal), outVal);
}
`,

  flowGradient: `${HEADER}
uniform sampler2D uPrev;
uniform sampler2D uCur;
uniform vec2 uTexel;
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  float l = lum(texture(uCur, vUv).rgb);
  float lx1 = lum(texture(uCur, vUv + vec2(uTexel.x, 0.0)).rgb);
  float lx0 = lum(texture(uCur, vUv - vec2(uTexel.x, 0.0)).rgb);
  float ly1 = lum(texture(uCur, vUv + vec2(0.0, uTexel.y)).rgb);
  float ly0 = lum(texture(uCur, vUv - vec2(0.0, uTexel.y)).rgb);
  float p = lum(texture(uPrev, vUv).rgb);
  float ix = (lx1 - lx0) * 0.5;
  float iy = (ly1 - ly0) * 0.5;
  float it = l - p;
  fragColor = vec4(ix, iy, it, 1.0);
}
`,

  flowSolve: `${HEADER}
uniform sampler2D uFlow;
uniform sampler2D uGrad;
uniform vec2 uTexel;
uniform float uAlpha;
void main() {
  vec4 c = texture(uFlow, vUv);
  vec2 avg = (
    texture(uFlow, vUv + vec2(uTexel.x, 0.0)).rg +
    texture(uFlow, vUv - vec2(uTexel.x, 0.0)).rg +
    texture(uFlow, vUv + vec2(0.0, uTexel.y)).rg +
    texture(uFlow, vUv - vec2(0.0, uTexel.y)).rg
  ) * 0.25;
  vec3 g = texture(uGrad, vUv).rgb;
  float ix = g.r, iy = g.g, it = g.b;
  float num = ix * avg.x + iy * avg.y + it;
  float den = ix * ix + iy * iy + uAlpha * uAlpha;
  vec2 v = avg - vec2(ix, iy) * (num / max(0.0001, den));
  v = clamp(v, vec2(-1.0), vec2(1.0));
  fragColor = vec4(v, length(v), 1.0);
}
`,

  temporal: `${HEADER}
uniform sampler2D uCur;
uniform sampler2D uPrev;
uniform vec2 uTexel;
uniform float uDecay;
uniform float uTrails;
uniform float uFeedback;
uniform float uBlend;
void main() {
  vec3 cur = texture(uCur, vUv).rgb;
  vec3 prev = texture(uPrev, vUv).rgb;
  vec3 trail = max(cur, prev * uDecay);
  vec3 avg = mix(cur, prev, uBlend);
  vec3 outc = mix(avg, trail, clamp(uTrails, 0.0, 1.0));
  outc = mix(outc, prev, uFeedback * 0.35);
  fragColor = vec4(outc, 1.0);
}
`,

  layer: `${HEADER}
uniform sampler2D uBase;
uniform sampler2D uSource;
uniform sampler2D uMask;
uniform vec4 uTransform; // x, y, scale, rotation
uniform vec3 uRGB;
uniform float uOpacity;
uniform float uInvert;
uniform float uBrightness;
uniform float uContrast;
uniform int uBlendMode;
uniform float uNeon;
uniform float uOutline;
uniform float uSilhouette;
uniform float uRgbShift;
uniform vec2 uTexel;
void main() {
  vec2 uv = vUv - 0.5;
  float rot = uTransform.w;
  float cs = cos(rot), sn = sin(rot);
  uv = vec2(uv.x * cs - uv.y * sn, uv.x * sn + uv.y * cs);
  uv = uv / max(0.05, uTransform.z) + 0.5 - uTransform.xy;
  vec4 base = texture(uBase, vUv);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = base;
    return;
  }
  vec3 s;
  if (uRgbShift > 0.001) {
    vec2 o = vec2(uRgbShift, 0.0);
    s = vec3(texture(uSource, uv + o).r, texture(uSource, uv).g, texture(uSource, uv - o).b);
  } else {
    s = texture(uSource, uv).rgb;
  }
  s *= uRGB;
  s = (s - 0.5) * uContrast + 0.5 + uBrightness;
  s = mix(s, 1.0 - s, uInvert);
  float mask = texture(uMask, vUv).r;
  if (uOutline > 0.001) {
    float e = abs(mask - texture(uMask, vUv + vec2(uTexel.x, 0.0)).r)
            + abs(mask - texture(uMask, vUv + vec2(0.0, uTexel.y)).r);
    s += vec3(smoothstep(0.06, 0.4, e) * uOutline);
  }
  if (uNeon > 0.001) {
    vec3 neon = vec3(0.15, 0.95, 0.85) * mask + vec3(1.0, 0.15, 0.65) * mask * mask;
    s = mix(s, s + neon * uNeon, clamp(uNeon, 0.0, 1.0));
  }
  if (uSilhouette > 0.001) {
    s = mix(s, vec3(mask) * vec3(0.9, 0.95, 1.0), clamp(uSilhouette, 0.0, 1.0));
  }
  s = clamp(s, 0.0, 1.0);
  vec3 b = base.rgb;
  vec3 res;
  if (uBlendMode == 0) res = s;
  else if (uBlendMode == 1) res = abs(b - s);
  else if (uBlendMode == 2) res = b + s - 2.0 * b * s;
  else if (uBlendMode == 3) res = b * s;
  else if (uBlendMode == 4) res = 1.0 - (1.0 - b) * (1.0 - s);
  else if (uBlendMode == 5) res = mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, b));
  else if (uBlendMode == 6) res = b + s;
  else if (uBlendMode == 7) res = b - s;
  else if (uBlendMode == 8) res = max(b, s);
  else if (uBlendMode == 9) res = min(b, s);
  else if (uBlendMode == 10) res = max(b, s);
  else res = min(b, s);
  fragColor = vec4(mix(b, clamp(res, 0.0, 1.0), uOpacity), 1.0);
}
`,

  effects: `${HEADER}
uniform sampler2D uBase;
uniform sampler2D uMask;
uniform sampler2D uGlow;
uniform sampler2D uFlow;
uniform sampler2D uHistory1;
uniform sampler2D uHistory2;
uniform sampler2D uTemporal;
uniform vec2 uTexel;
uniform float uTime;
uniform float uGlow;
uniform float uGlowIntensity;
uniform float uTrails;
uniform float uEcho;
uniform float uGhosting;
uniform float uMotionBlur;
uniform float uNeon;
uniform float uRgbMotion;
uniform float uOutline;
uniform float uSilhouette;
uniform float uParticles;
uniform float uParticleDensity;
uniform float uFeedback;
uniform float uOutlineThickness;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }

void main() {
  vec3 base = texture(uBase, vUv).rgb;
  vec3 h1 = texture(uHistory1, vUv).rgb;
  vec3 h2 = texture(uHistory2, vUv).rgb;
  float mask = texture(uMask, vUv).r;
  vec2 flow = (texture(uFlow, vUv).rg - 0.5) * 2.0;

  if (uMotionBlur > 0.001) {
    vec3 mb = (h1 + h2 + base) / 3.0;
    base = mix(base, mb, uMotionBlur);
  }
  if (uGhosting > 0.001) {
    base = mix(base, h1, uGhosting * 0.5);
  }
  if (uEcho > 0.001) {
    vec2 shift = vec2(0.018, 0.0) * (1.0 + flow * 0.5);
    vec3 e1 = texture(uHistory1, vUv - shift).rgb;
    vec3 e2 = texture(uHistory2, vUv - shift * 2.0).rgb;
    base += (e1 * 0.55 + e2 * 0.35) * uEcho;
  }
  if (uTrails > 0.001) {
    vec3 trail = max(base, texture(uTemporal, vUv).rgb);
    base = mix(base, trail, uTrails);
  }
  if (uFeedback > 0.001) {
    vec2 adv = vUv - flow * 0.006;
    vec3 fb = texture(uTemporal, adv).rgb;
    base = mix(base, max(base, fb * 0.94), uFeedback * 0.65);
  }
  if (uRgbMotion > 0.001) {
    vec2 d = flow * 0.012 * uRgbMotion;
    base.r = texture(uBase, vUv + d).r;
    base.b = texture(uBase, vUv - d).b;
  }
  if (uGlow > 0.001) {
    vec3 tint = vec3(0.3, 0.8, 1.0) * 0.5 + vec3(0.7, 0.35, 1.0) * 0.5;
    base += texture(uGlow, vUv).rgb * tint * uGlow * uGlowIntensity * 1.8;
  }
  if (uNeon > 0.001) {
    float phase = vUv.x * 3.0 + vUv.y * 2.0 + uTime * 0.4;
    vec3 neon = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + phase));
    base += neon * mask * uNeon * 1.2;
    base += texture(uGlow, vUv).rgb * neon * uNeon * 0.7;
  }
  if (uOutline > 0.001) {
    vec2 r = uTexel * uOutlineThickness;
    float gx = texture(uMask, vUv + vec2(r.x, 0.0)).r - texture(uMask, vUv - vec2(r.x, 0.0)).r;
    float gy = texture(uMask, vUv + vec2(0.0, r.y)).r - texture(uMask, vUv - vec2(0.0, r.y)).r;
    float edge = smoothstep(0.05, 0.45, length(vec2(gx, gy)));
    base = mix(base, vec3(0.2, 1.0, 0.9) * edge + base * (1.0 - edge * 0.5), uOutline);
  }
  if (uSilhouette > 0.001) {
    base = mix(base, vec3(mask) * vec3(0.06, 0.08, 0.14) + vec3(1.0, 0.4, 0.2) * mask * 0.2, uSilhouette);
  }
  if (uParticles > 0.001) {
    vec2 grid = vec2(28.0, 28.0);
    vec2 cell = floor(vUv * grid);
    vec2 local = fract(vUv * grid) - 0.5;
    float seed = hash(cell);
    vec2 jitter = vec2(hash(cell + 13.7), hash(cell + 41.2)) - 0.5;
    vec2 pos = jitter * 0.55 + flow * 0.35 * uParticles;
    float d = length(local - pos);
    float m = texture(uMask, (cell + 0.5) / grid).r;
    float size = (0.04 + 0.1 * seed) * (0.4 + m);
    float spark = smoothstep(size, 0.0, d) * step(seed, uParticleDensity);
    base += spark * m * uParticles * vec3(0.55, 0.95, 1.0);
  }
  fragColor = vec4(clamp(base, 0.0, 1.0), 1.0);
}
`,

  color: `${HEADER}
uniform sampler2D uTex;
uniform sampler2D uCurveR;
uniform sampler2D uCurveG;
uniform sampler2D uCurveB;
uniform sampler2D uDelay;
uniform sampler2D uFlow;
uniform vec2 uTexel;
uniform float uInvert;
uniform float uBrightness;
uniform float uContrast;
uniform float uExposure;
uniform float uGamma;
uniform vec3 uLevelsBlack;
uniform vec3 uLevelsWhite;
uniform vec3 uLevelsGamma;
uniform float uSaturation;
uniform float uHue;
uniform mat3 uChannelMix;
uniform vec2 uChannelOffset;
uniform float uChannelSeparation;
uniform float uRgbGhosting;
uniform int uFlowDisplay;
uniform float uFlowGain;
uniform float uTime;
void main() {
  vec2 uv = vUv;
  vec2 sep = vec2(uChannelSeparation, uChannelSeparation * 0.4) + uChannelOffset;
  vec3 c = vec3(
    texture(uTex, uv + sep).r,
    texture(uTex, uv).g,
    texture(uTex, uv - sep).b
  );
  vec3 delayed = texture(uDelay, uv - sep * 1.5).rgb;
  c = mix(c, vec3(max(c.r, delayed.r), c.g, max(c.b, delayed.b)), uRgbGhosting);
  c *= uChannelMix;
  c *= pow(2.0, uExposure);
  c = clamp((c - uLevelsBlack) / max(vec3(0.001), uLevelsWhite - uLevelsBlack), 0.0, 1.0);
  c = pow(c, 1.0 / max(0.05, uLevelsGamma));
  c = (c - 0.5) * uContrast + 0.5 + uBrightness;
  c = pow(max(c, 0.0), vec3(1.0 / max(0.05, uGamma)));
  c.r = texture(uCurveR, vec2(clamp(c.r, 0.0, 1.0), 0.5)).r;
  c.g = texture(uCurveG, vec2(clamp(c.g, 0.0, 1.0), 0.5)).r;
  c.b = texture(uCurveB, vec2(clamp(c.b, 0.0, 1.0), 0.5)).r;
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(luma), c, uSaturation);
  float ang = radians(uHue);
  float cs = cos(ang), sn = sin(ang);
  vec3 yiq = vec3(
    dot(c, vec3(0.299, 0.587, 0.114)),
    dot(c, vec3(0.596, -0.274, -0.322)),
    dot(c, vec3(0.211, -0.523, 0.312))
  );
  vec3 ry = vec3(yiq.x, yiq.y * cs - yiq.z * sn, yiq.y * sn + yiq.z * cs);
  c = vec3(
    ry.x + 0.956 * ry.y + 0.621 * ry.z,
    ry.x - 0.272 * ry.y - 0.647 * ry.z,
    ry.x - 1.106 * ry.y + 1.703 * ry.z
  );
  c = clamp(c, 0.0, 1.0);
  c = mix(c, 1.0 - c, clamp(uInvert, 0.0, 1.0));

  if (uFlowDisplay > 0) {
    vec2 f = (texture(uFlow, uv).rg - 0.5) * 2.0;
    float mag = clamp(length(f) * uFlowGain, 0.0, 1.0);
    float angle = atan(f.y, f.x) / 6.2831853 + 0.5;
    vec3 hueColor = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + angle));
    if (uFlowDisplay == 1) c = mix(c, hueColor * (0.25 + mag), 0.85);
    else if (uFlowDisplay == 2) c = mix(c, vec3(mag), 0.9);
    else if (uFlowDisplay == 3) {
      vec2 cell = fract(uv * vec2(16.0, 12.0)) - 0.5;
      vec2 cellUv = (floor(uv * vec2(16.0, 12.0)) + 0.5) / vec2(16.0, 12.0);
      vec2 cf = (texture(uFlow, cellUv).rg - 0.5) * 2.0;
      vec2 dir = normalize(cf + vec2(0.00001));
      float along = dot(cell, dir);
      float across = abs(dot(cell, vec2(-dir.y, dir.x)));
      float arrow = step(0.0, along) * step(along, 0.38) * step(across, 0.05)
                  + step(0.25, along) * step(along, 0.42) * step(across, 0.14);
      c = mix(c, hueColor, clamp(arrow * length(cf) * uFlowGain, 0.0, 1.0));
    }
  }
  fragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`,
};

export function curveToLut(points: number[]): Uint8Array {
  const lut = new Uint8Array(256 * 4);
  const n = Math.max(2, points.length);
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    const seg = Math.min(n - 2, Math.floor(x * (n - 1)));
    const t = x * (n - 1) - seg;
    // Catmull-Rom-ish smooth interpolation between control points
    const smooth = t * t * (3 - 2 * t);
    const y = points[seg] * (1 - smooth) + points[seg + 1] * smooth;
    const v = Math.round(Math.max(0, Math.min(1, y)) * 255);
    lut[i * 4] = v;
    lut[i * 4 + 1] = v;
    lut[i * 4 + 2] = v;
    lut[i * 4 + 3] = 255;
  }
  return lut;
}
