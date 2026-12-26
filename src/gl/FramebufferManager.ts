import type { TextureManager } from './TextureManager';

export interface RenderTarget {
  fbo: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
}

export class FramebufferManager {
  private gl: WebGL2RenderingContext;
  private textures: TextureManager;
  private targets = new Set<RenderTarget>();

  constructor(gl: WebGL2RenderingContext, textures: TextureManager) {
    this.gl = gl;
    this.textures = textures;
  }

  create(width: number, height: number, nearest = false): RenderTarget {
    const { gl } = this;
    const texture = this.textures.create(width, height, { nearest });
    const fbo = gl.createFramebuffer();
    if (!fbo) throw new Error('Cannot create framebuffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(fbo);
      this.textures.delete(texture);
      throw new Error(`Framebuffer incomplete: 0x${status.toString(16)}`);
    }
    const target = { fbo, texture, width, height };
    this.targets.add(target);
    return target;
  }

  ensure(target: RenderTarget | null, width: number, height: number): RenderTarget {
    if (target && target.width === width && target.height === height) return target;
    if (target) this.delete(target);
    return this.create(width, height);
  }

  bind(target: RenderTarget | null, width: number, height: number): void {
    const { gl } = this;
    if (target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, target.width, target.height);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
    }
  }

  delete(target: RenderTarget | null): void {
    if (!target) return;
    this.gl.deleteFramebuffer(target.fbo);
    this.textures.delete(target.texture);
    this.targets.delete(target);
  }

  dispose(): void {
    for (const t of this.targets) {
      this.gl.deleteFramebuffer(t.fbo);
      this.textures.delete(t.texture);
    }
    this.targets.clear();
  }
}
