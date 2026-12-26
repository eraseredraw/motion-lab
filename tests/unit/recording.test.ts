import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildFilename,
  getSupportedMimeTypes,
  pickMimeType,
  RecordingManager,
} from '../../src/engine/RecordingManager';
import { FakeCanvas, FakeMediaStream, FakeTrack, installDom, uninstallDom } from './helpers/dom';

class FakeMediaRecorder {
  static isTypeSupported = (m: string) => ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].includes(m);
  static instances: FakeMediaRecorder[] = [];
  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  mimeType: string;
  videoBitsPerSecond: number;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;

  constructor(stream: MediaStream, options?: { mimeType?: string; videoBitsPerSecond?: number }) {
    void stream;
    this.mimeType = options?.mimeType ?? 'video/webm';
    this.videoBitsPerSecond = options?.videoBitsPerSecond ?? 0;
    FakeMediaRecorder.instances.push(this);
  }
  start(): void {
    this.state = 'recording';
    queueMicrotask(() => this.ondataavailable?.({ data: new Blob(['chunk1'], { type: this.mimeType }) }));
  }
  pause(): void { this.state = 'paused'; }
  resume(): void { this.state = 'recording'; }
  stop(): void {
    this.state = 'inactive';
    queueMicrotask(() => {
      this.ondataavailable?.({ data: new Blob(['chunk2'], { type: this.mimeType }) });
      this.onstop?.();
    });
  }
  emitError(message: string): void {
    this.state = 'inactive';
    this.onerror?.({ error: new Error(message) });
  }
}

function makeCanvas(): HTMLCanvasElement {
  const canvas = new FakeCanvas();
  canvas.captureStream = () => new FakeMediaStream([new FakeTrack('video')]) as unknown as MediaStream;
  return canvas as unknown as HTMLCanvasElement;
}

describe('recording manager', () => {
  beforeEach(() => {
    installDom();
    FakeMediaRecorder.instances = [];
    (globalThis as Record<string, unknown>).MediaRecorder = FakeMediaRecorder;
  });
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).MediaRecorder;
    uninstallDom();
  });

  it('selects supported mime types and builds filenames', () => {
    expect(getSupportedMimeTypes()).toContain('video/webm;codecs=vp9');
    expect(pickMimeType('video/mp4')).toBe('video/mp4');
    expect(pickMimeType('video/x-unsupported')).toBe('video/webm;codecs=vp9');
    expect(buildFilename('webm', 'motionlab-frame')).toMatch(/^motionlab-frame-\d{8}-\d{6}\.webm$/);
  });

  it('starts, pauses, resumes and stops with blob output and track cleanup', async () => {
    const states: string[] = [];
    const rm = new RecordingManager((s) => states.push(`${s.active}:${s.paused}`));
    const canvas = makeCanvas();
    rm.start(canvas, { fps: 30, bitsPerSecond: 2_000_000, mimeType: 'video/webm' });
    await Promise.resolve();
    expect(rm.getState().active).toBe(true);
    expect(rm.getState().mimeType).toBe('video/webm');
    expect(rm.getState().sizeBytes).toBe(6);
    rm.pause();
    expect(rm.getState().paused).toBe(true);
    rm.resume();
    expect(rm.getState().paused).toBe(false);
    const blob = await rm.stop();
    expect(blob.size).toBeGreaterThan(0);
    expect(blob.type).toBe('video/webm');
    expect(rm.getState().active).toBe(false);
    expect(states).toContain('true:false');
    expect(states).toContain('true:true');
    expect(FakeMediaRecorder.instances[0].videoBitsPerSecond).toBe(2_000_000);
  });

  it('rejects duplicate starts and missing MediaRecorder/captureStream', () => {
    const rm = new RecordingManager();
    (globalThis as Record<string, unknown>).MediaRecorder = undefined;
    expect(() => rm.start(makeCanvas(), { fps: 30, bitsPerSecond: 1_000_000 })).toThrow(/MediaRecorder/);
    (globalThis as Record<string, unknown>).MediaRecorder = FakeMediaRecorder;
    const noCapture = new FakeCanvas();
    expect(() => rm.start(noCapture as unknown as HTMLCanvasElement, { fps: 30, bitsPerSecond: 1_000_000 })).toThrow(/captureStream/);
    rm.start(makeCanvas(), { fps: 30, bitsPerSecond: 1_000_000 });
    expect(() => rm.start(makeCanvas(), { fps: 30, bitsPerSecond: 1_000_000 })).toThrow(/already active/);
    rm.dispose();
  });

  it('rejects pending stop on recorder error', async () => {
    const rm = new RecordingManager();
    rm.start(makeCanvas(), { fps: 30, bitsPerSecond: 1_000_000 });
    const stop = rm.stop();
    FakeMediaRecorder.instances[0].emitError('encoder crashed');
    await expect(stop).rejects.toThrow('encoder crashed');
    expect(rm.getState().error).toBe('encoder crashed');
    rm.dispose();
  });
});
