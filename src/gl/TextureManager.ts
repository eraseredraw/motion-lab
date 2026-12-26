export class TextureManager {
  private gl: WebGL2RenderingContext;
  private textures = new Set<WebGLTexture>();

  constructor(gl: WebGL2RenderingContext) { this.gl = gl; }

  create(width: number, height: number, options?: { nearest?: boolean; data?: Uint8Array }): WebGLTexture {
    const { gl } = this;
    const tex = gl.createTexture();
    if (!tex) throw new Error('Cannot create WebGL texture');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const filter = options?.nearest ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, options?.data ?? null);
    this.textures.add(tex);
    return tex;
  }

  upload(
    source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap,
    tex: WebGLTexture,
    width: number,
    height: number,
  ): void {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    void width; void height;
  }

  delete(tex: WebGLTexture | null): void {
    if (!tex) return;
    this.gl.deleteTexture(tex);
    this.textures.delete(tex);
  }

  dispose(): void {
    for (const tex of this.textures) this.gl.deleteTexture(tex);
    this.textures.clear();
  }
}
