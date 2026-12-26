import { FULLSCREEN_VERT, SHADERS } from './shaders';

interface ProgramInfo {
  program: WebGLProgram;
  uniforms: Map<string, WebGLUniformLocation | null>;
}

export class ShaderManager {
  private gl: WebGL2RenderingContext;
  private programs = new Map<string, ProgramInfo>();
  private errors: string[] = [];
  private vao: WebGLVertexArrayObject | null = null;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.vao = gl.createVertexArray();
  }

  getErrors(): string[] { return [...this.errors]; }

  private compile(type: number, source: string, label: string): WebGLShader {
    const { gl } = this;
    const shader = gl.createShader(type);
    if (!shader) throw new Error(`Cannot create shader ${label}`);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) ?? 'unknown error';
      gl.deleteShader(shader);
      const msg = `[${label}] ${log}`;
      this.errors.push(msg);
      throw new Error(`Shader compile failed: ${msg}`);
    }
    return shader;
  }

  get(name: string): ProgramInfo {
    const existing = this.programs.get(name);
    if (existing) return existing;
    const fragSrc = SHADERS[name];
    if (!fragSrc) throw new Error(`Unknown shader: ${name}`);
    const { gl } = this;
    const vs = this.compile(gl.VERTEX_SHADER, FULLSCREEN_VERT, `${name}.vert`);
    const fs = this.compile(gl.FRAGMENT_SHADER, fragSrc, `${name}.frag`);
    const program = gl.createProgram();
    if (!program) throw new Error(`Cannot create program ${name}`);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) ?? 'unknown error';
      gl.deleteProgram(program);
      const msg = `[${name}] ${log}`;
      this.errors.push(msg);
      throw new Error(`Program link failed: ${msg}`);
    }
    const uniforms = new Map<string, WebGLUniformLocation | null>();
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i);
      if (info) uniforms.set(info.name.replace(/\[0\]$/, ''), gl.getUniformLocation(program, info.name));
    }
    const info = { program, uniforms };
    this.programs.set(name, info);
    return info;
  }

  use(name: string): ProgramInfo {
    const info = this.get(name);
    this.gl.useProgram(info.program);
    this.gl.bindVertexArray(this.vao);
    return info;
  }

  private loc(info: ProgramInfo, name: string): WebGLUniformLocation | null {
    return info.uniforms.get(name) ?? null;
  }

  f1(info: ProgramInfo, name: string, v: number): void { this.gl.uniform1f(this.loc(info, name), v); }
  i1(info: ProgramInfo, name: string, v: number): void { this.gl.uniform1i(this.loc(info, name), v); }
  f2(info: ProgramInfo, name: string, x: number, y: number): void { this.gl.uniform2f(this.loc(info, name), x, y); }
  f3(info: ProgramInfo, name: string, x: number, y: number, z: number): void { this.gl.uniform3f(this.loc(info, name), x, y, z); }
  f4(info: ProgramInfo, name: string, x: number, y: number, z: number, w: number): void { this.gl.uniform4f(this.loc(info, name), x, y, z, w); }
  mat3(info: ProgramInfo, name: string, m: Float32Array): void { this.gl.uniformMatrix3fv(this.loc(info, name), false, m); }

  tex(info: ProgramInfo, name: string, unit: number, texture: WebGLTexture): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    this.i1(info, name, unit);
  }

  /** Compile every shader to verify GLSL validity (used in QA/tests). */
  validateAll(): { ok: boolean; errors: string[] } {
    const errors: string[] = [];
    for (const name of Object.keys(SHADERS)) {
      try { this.get(name); } catch (err) { errors.push(String(err)); }
    }
    return { ok: errors.length === 0, errors };
  }

  dispose(): void {
    for (const { program } of this.programs.values()) this.gl.deleteProgram(program);
    this.programs.clear();
    if (this.vao) this.gl.deleteVertexArray(this.vao);
    this.vao = null;
  }
}
