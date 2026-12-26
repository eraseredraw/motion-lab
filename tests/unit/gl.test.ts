import { describe, expect, it } from 'vitest';
import { FramebufferManager } from '../../src/gl/FramebufferManager';
import { ShaderManager } from '../../src/gl/ShaderManager';
import { FULLSCREEN_VERT, SHADERS, curveToLut } from '../../src/gl/shaders';
import { TextureManager } from '../../src/gl/TextureManager';

interface CompileIssue { label: string; message: string }

function checkGlsl(source: string, label: string, issues: CompileIssue[]): void {
  if (!source.startsWith('#version 300 es\n')) issues.push({ label, message: 'missing #version 300 es' });
  let braces = 0, parens = 0;
  for (const ch of source) {
    if (ch === '{') braces++;
    else if (ch === '}') braces--;
    else if (ch === '(') parens++;
    else if (ch === ')') parens--;
    if (braces < 0 || parens < 0) { issues.push({ label, message: 'unbalanced delimiters' }); return; }
  }
  if (braces !== 0 || parens !== 0) issues.push({ label, message: 'unbalanced delimiters' });
  if (!/void\s+main\s*\(\s*\)/.test(source)) issues.push({ label, message: 'missing main()' });
  if (/\btexture2D\s*\(/.test(source)) issues.push({ label, message: 'legacy texture2D in GLSL ES 3.00' });
  if (/\bgl_FragColor\b/.test(source)) issues.push({ label, message: 'legacy gl_FragColor in GLSL ES 3.00' });
}

/** Emulates WebGL2 compilation/linking with structural GLSL checks and uniform discovery. */
function createFakeGl() {
  const issues: CompileIssue[] = [];
  const sources = new Map<object, { type: string; source: string; label: string; issues: CompileIssue[] }>();
  const uniforms = new Map<object, string[]>();
  const calls: Record<string, number> = {};
  const count = (k: string) => { calls[k] = (calls[k] ?? 0) + 1; };
  const gl = {
    VERTEX_SHADER: 35633,
    FRAGMENT_SHADER: 35632,
    COMPILE_STATUS: 35713,
    LINK_STATUS: 35714,
    ACTIVE_UNIFORMS: 35718,
    TEXTURE_2D: 3553,
    TEXTURE_MIN_FILTER: 10241,
    TEXTURE_MAG_FILTER: 10240,
    TEXTURE_WRAP_S: 10242,
    TEXTURE_WRAP_T: 10243,
    LINEAR: 9729,
    NEAREST: 9728,
    CLAMP_TO_EDGE: 33071,
    RGBA: 6408,
    UNSIGNED_BYTE: 5121,
    FRAMEBUFFER: 36160,
    COLOR_ATTACHMENT0: 36064,
    FRAMEBUFFER_COMPLETE: 36053,
    TEXTURE0: 33984,
    createShader(type: number) { count('createShader'); return { type }; },
    shaderSource(sh: object, source: string) {
      sources.set(sh, { type: String((sh as { type: number }).type), source, label: '', issues: [] });
    },
    compileShader(sh: object) {
      const info = sources.get(sh)!;
      info.label = info.type === String(gl.VERTEX_SHADER) ? 'vert' : 'frag';
      checkGlsl(info.source, info.label, info.issues);
      issues.push(...info.issues);
    },
    getShaderParameter(sh: object, param: number) {
      return param === gl.COMPILE_STATUS && (sources.get(sh)?.issues.length ?? 1) === 0;
    },
    getShaderInfoLog: () => issues.map((i) => i.message).join('; '),
    deleteShader: () => count('deleteShader'),
    createProgram() { count('createProgram'); return {}; },
    attachShader(program: object, sh: object) {
      const u = uniforms.get(program) ?? [];
      const src = sources.get(sh)?.source ?? '';
      for (const m of src.matchAll(/uniform\s+\w+\s+(\w+)\s*;/g)) {
        if (!u.includes(m[1])) u.push(m[1]);
      }
      uniforms.set(program, u);
    },
    linkProgram: () => count('linkProgram'),
    getProgramParameter(program: object, param: number) {
      if (param === gl.LINK_STATUS) return true;
      if (param === gl.ACTIVE_UNIFORMS) return uniforms.get(program)?.length ?? 0;
      return 0;
    },
    getProgramInfoLog: () => '',
    deleteProgram: () => count('deleteProgram'),
    getActiveUniform(program: object, i: number) { return { name: uniforms.get(program)?.[i] ?? '' }; },
    getUniformLocation: (_program: object, name: string) => ({ name }),
    createVertexArray() { count('createVertexArray'); return {}; },
    deleteVertexArray: () => count('deleteVertexArray'),
    useProgram: () => count('useProgram'),
    bindVertexArray: () => count('bindVertexArray'),
    uniform1f: () => count('uniform1f'),
    uniform1i: () => count('uniform1i'),
    uniform2f: () => count('uniform2f'),
    uniform3f: () => count('uniform3f'),
    uniform4f: () => count('uniform4f'),
    uniformMatrix3fv: () => count('uniformMatrix3fv'),
    activeTexture: () => count('activeTexture'),
    bindTexture: () => count('bindTexture'),
    createTexture() { count('createTexture'); return {}; },
    deleteTexture: () => count('deleteTexture'),
    texParameteri: () => count('texParameteri'),
    texImage2D: () => count('texImage2D'),
    pixelStorei: () => count('pixelStorei'),
    createFramebuffer() { count('createFramebuffer'); return {}; },
    deleteFramebuffer: () => count('deleteFramebuffer'),
    bindFramebuffer: () => count('bindFramebuffer'),
    framebufferTexture2D: () => count('framebufferTexture2D'),
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    viewport: () => count('viewport'),
    isContextLost: () => false,
  };
  return { gl: gl as unknown as WebGL2RenderingContext, issues, calls };
}

describe('GLSL shaders & ShaderManager', () => {
  it('defines 14 GLSL ES 3.00 fragment shaders with valid structure', () => {
    const names = Object.keys(SHADERS);
    expect(names.length).toBeGreaterThanOrEqual(14);
    expect(names).toContain('diff');
    expect(names).toContain('bgSubtract');
    expect(names).toContain('flowSolve');
    expect(names).toContain('layer');
    expect(names).toContain('effects');
    expect(names).toContain('color');
    const issues: CompileIssue[] = [];
    checkGlsl(FULLSCREEN_VERT, 'vert', issues);
    for (const [name, src] of Object.entries(SHADERS)) checkGlsl(src, name, issues);
    expect(issues).toEqual([]);
  });

  it('compiles and links every shader via ShaderManager.validateAll', () => {
    const { gl, issues } = createFakeGl();
    const sm = new ShaderManager(gl);
    expect(sm.validateAll()).toEqual({ ok: true, errors: [] });
    expect(issues).toEqual([]);
    const info = sm.use('diff');
    expect(info.uniforms.size).toBeGreaterThan(0);
    sm.f1(info, 'uSensitivity', 1.5);
    sm.i1(info, 'uTex', 0);
    sm.f2(info, 'uTexel', 0.01, 0.01);
    sm.tex(info, 'uTex', 0, {} as WebGLTexture);
    expect(sm.getErrors()).toEqual([]);
    sm.dispose();
  });

  it('records compile errors on invalid GLSL', () => {
    const { gl } = createFakeGl();
    SHADERS.__brokenTest = `#version 300 es\nvoid main() { gl_FragColor = vec4(1.0); }`;
    try {
      const sm = new ShaderManager(gl);
      expect(sm.validateAll().ok).toBe(false);
      expect(sm.getErrors().length).toBeGreaterThan(0);
    } finally {
      delete SHADERS.__brokenTest;
    }
  });

  it('generates monotonic 256-step RGB curves', () => {
    const lut = curveToLut([0, 0.25, 0.5, 0.75, 1]);
    expect(lut).toHaveLength(256 * 4);
    expect(lut[0]).toBe(0);
    expect(lut[255 * 4]).toBe(255);
    for (let i = 1; i < 256; i++) expect(lut[i * 4]).toBeGreaterThanOrEqual(lut[(i - 1) * 4]);
  });
});

describe('GPU resource lifecycle', () => {
  it('creates, reuses, resizes and disposes textures & framebuffers', () => {
    const { gl, calls } = createFakeGl();
    const textures = new TextureManager(gl);
    const fbos = new FramebufferManager(gl, textures);
    const t = textures.create(64, 64, { nearest: true });
    expect(calls.createTexture).toBe(1);
    expect(calls.texParameteri).toBe(4);
    textures.delete(t);
    expect(calls.deleteTexture).toBe(1);

    const rt = fbos.create(64, 64);
    expect(calls.createFramebuffer).toBe(1);
    expect(fbos.ensure(rt, 64, 64)).toBe(rt);
    expect(calls.createFramebuffer).toBe(1);
    const resized = fbos.ensure(rt, 32, 32);
    expect(resized).not.toBe(rt);
    expect(calls.deleteFramebuffer).toBe(1);
    fbos.bind(resized, 32, 32);
    expect(calls.viewport).toBe(1);
    fbos.dispose();
    expect(calls.deleteFramebuffer).toBe(2);
    expect(calls.deleteTexture).toBe(3);
  });

  it('uploads video/canvas sources with UNPACK_FLIP_Y_WEBGL', () => {
    const { gl, calls } = createFakeGl();
    const textures = new TextureManager(gl);
    const tex = textures.create(16, 16);
    textures.upload({} as HTMLCanvasElement, tex, 16, 16);
    expect(calls.pixelStorei).toBe(2);
    expect(calls.texImage2D).toBe(2);
    textures.dispose();
    expect(calls.deleteTexture).toBe(1);
  });
});
