import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CameraManager, RESOLUTION_MAP } from '../../src/input/CameraManager';
import { attachVideoFrameCallback, normalizeSourceError } from '../../src/input/InputSource';
import { FakeMediaStream, FakeTrack, FakeVideo, installDom, uninstallDom } from './helpers/dom';

interface MediaDevicesMock {
  getUserMedia: (constraints?: unknown) => Promise<MediaStream>;
}

function setMediaDevices(mock: Partial<MediaDevicesMock> | null): void {
  const g = globalThis as Record<string, unknown>;
  if (mock === null) delete g.navigator;
  else g.navigator = { mediaDevices: mock };
}

function makeDomException(name: string): Error {
  const err = new Error(name);
  err.name = name;
  return err;
}

describe('input source errors & camera lifecycle', () => {
  beforeEach(installDom);
  afterEach(() => {
    setMediaDevices(null);
    uninstallDom();
  });

  it('normalizes standard DOM camera error names', () => {
    expect(normalizeSourceError(makeDomException('NotAllowedError')).message).toContain('permission denied');
    expect(normalizeSourceError(makeDomException('NotFoundError')).message).toContain('No camera');
    expect(normalizeSourceError(makeDomException('NotReadableError')).message).toContain('busy');
    expect(normalizeSourceError(makeDomException('OverconstrainedError')).message).toContain('not supported');
    expect(normalizeSourceError('weird')).toEqual({ code: 'UnknownError', message: 'weird' });
  });

  it('reports SecurityError when camera API is unavailable', async () => {
    setMediaDevices(null);
    const errors: Array<{ code: string; message: string }> = [];
    const camera = new CameraManager((e) => errors.push(e));
    await expect(camera.start()).rejects.toMatchObject({ name: 'SecurityError' });
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('SecurityError');
    camera.dispose();
  });

  it('does not re-prompt on permission denial and relaxes constraints once when unsupported', async () => {
    const denyCalls: unknown[] = [];
    setMediaDevices({
      getUserMedia: async (c) => {
        denyCalls.push(c);
        throw makeDomException('NotAllowedError');
      },
    });
    const errors: Array<{ code: string; message: string }> = [];
    const camera = new CameraManager((e) => errors.push(e));
    await expect(camera.start()).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(denyCalls).toHaveLength(1);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('NotAllowedError');
    expect(errors[0].message).toContain('permission denied');
    camera.dispose();

    const calls: unknown[] = [];
    setMediaDevices({
      getUserMedia: async (c) => {
        calls.push(c);
        if (calls.length === 1) throw makeDomException('OverconstrainedError');
        return new FakeMediaStream([new FakeTrack('video')]) as unknown as MediaStream;
      },
    });
    const relaxed = new CameraManager();
    await relaxed.start();
    expect(calls).toHaveLength(2);
    expect(relaxed.getStream()).not.toBeNull();
    relaxed.dispose();
  });

  it('starts, streams frames, switches camera, releases tracks and reports lost track', async () => {
    const streams: FakeMediaStream[] = [];
    setMediaDevices({
      getUserMedia: async () => {
        const s = new FakeMediaStream([new FakeTrack('video')]);
        streams.push(s);
        return s as unknown as MediaStream;
      },
    });
    const errors: Array<{ code: string; message: string }> = [];
    const camera = new CameraManager((e) => errors.push(e));
    const elem = camera.element as unknown as { videoWidth: number; videoHeight: number };
    elem.videoWidth = 0;
    elem.videoHeight = 0;
    let frames = 0;
    const off = camera.onFrame(() => frames++);
    await camera.start();
    expect(streams).toHaveLength(1);
    expect(streams[0].getVideoTracks()[0].stopped).toBe(false);
    expect(camera.getConstraints().facingMode).toBe('environment');
    expect(camera.width).toBe(RESOLUTION_MAP.medium.width);
    await camera.switchCamera();
    expect(camera.getConstraints().facingMode).toBe('user');
    expect(streams).toHaveLength(2);
    expect(streams[0].getVideoTracks()[0].stopped).toBe(true);
    expect(streams[1].getVideoTracks()[0].stopped).toBe(false);
    // Track loss notification
    streams[1].getVideoTracks()[0].onended?.();
    expect(errors.some((e) => e.code === 'TrackEnded')).toBe(true);
    camera.stop();
    expect(streams[1].getVideoTracks()[0].stopped).toBe(true);
    off();
    camera.dispose();
    expect(camera.getStream()).toBeNull();
  });

  it('cancels stale start generation when restarted mid-flight', async () => {
    const streams: FakeMediaStream[] = [];
    let calls = 0;
    let resolveFirst!: (s: MediaStream) => void;
    let resolveSecond!: (s: MediaStream) => void;
    setMediaDevices({
      getUserMedia: () => new Promise<MediaStream>((resolve) => {
        calls++;
        if (calls === 1) resolveFirst = resolve;
        else resolveSecond = resolve;
      }),
    });
    const camera = new CameraManager();
    const p1 = camera.start();
    const p2 = camera.start();
    const first = new FakeMediaStream([new FakeTrack('video')]);
    const second = new FakeMediaStream([new FakeTrack('video')]);
    streams.push(first, second);
    resolveFirst(first as unknown as MediaStream);
    await p1;
    expect(first.getVideoTracks()[0].stopped).toBe(true); // stale stream killed
    resolveSecond(second as unknown as MediaStream);
    await p2;
    expect(camera.getStream()).toBe(second);
    expect(second.getVideoTracks()[0].stopped).toBe(false);
    camera.dispose();
  });

  it('falls back to rAF frame callback when requestVideoFrameCallback is missing', async () => {
    const video = new FakeVideo();
    video.currentTime = 1;
    let called = 0;
    const handle = attachVideoFrameCallback(video as unknown as HTMLVideoElement, () => called++);
    await new Promise((r) => setTimeout(r, 45));
    expect(called).toBeGreaterThanOrEqual(1);
    handle.cancel();
    const afterCancel = called;
    await new Promise((r) => setTimeout(r, 45));
    expect(called).toBe(afterCancel);
  });
});
