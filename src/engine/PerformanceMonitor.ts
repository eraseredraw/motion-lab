import { clamp } from '../core/defaults';
import type { MotionRegion, PerformanceMetrics, PowerMode } from '../core/types';

export class PerformanceMonitor {
  private frameTimes: number[] = [];
  private processingTimes: number[] = [];
  private renderTimes: number[] = [];
  private latencyTimes: number[] = [];
  private lastFrameTs = 0;
  private droppedFrames = 0;
  private framesProcessed = 0;

  private static avg(arr: number[]): number {
    if (!arr.length) return 0;
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }

  beginFrame(now: number): number {
    if (this.lastFrameTs > 0 && now - this.lastFrameTs > 45) this.droppedFrames++;
    this.lastFrameTs = now;
    return now;
  }

  record(
    captureStart: number,
    processEnd: number,
    renderEnd: number,
    inputWidth: number,
    inputHeight: number,
    outputWidth: number,
    outputHeight: number,
    effectiveScale: number,
    backend: PerformanceMetrics['backend'],
    qualityLevel: number,
    regions: MotionRegion[],
  ): PerformanceMetrics {
    const frameMs = Math.max(0.1, renderEnd - captureStart);
    this.frameTimes.push(frameMs);
    this.processingTimes.push(Math.max(0, processEnd - captureStart));
    this.renderTimes.push(Math.max(0, renderEnd - processEnd));
    this.latencyTimes.push(frameMs);
    if (this.frameTimes.length > 45) this.frameTimes.shift();
    if (this.processingTimes.length > 45) this.processingTimes.shift();
    if (this.renderTimes.length > 45) this.renderTimes.shift();
    if (this.latencyTimes.length > 45) this.latencyTimes.shift();
    this.framesProcessed++;
    const avgFrame = PerformanceMonitor.avg(this.frameTimes);
    return {
      fps: Math.min(120, 1000 / Math.max(1, avgFrame)),
      frameTimeMs: frameMs,
      processingTimeMs: PerformanceMonitor.avg(this.processingTimes),
      renderTimeMs: PerformanceMonitor.avg(this.renderTimes),
      pipelineLatencyMs: PerformanceMonitor.avg(this.latencyTimes),
      droppedFrames: this.droppedFrames,
      inputWidth,
      inputHeight,
      outputWidth,
      outputHeight,
      effectiveScale,
      backend,
      qualityLevel,
      framesProcessed: this.framesProcessed,
      regions,
    };
  }

  reset(): void {
    this.frameTimes = [];
    this.processingTimes = [];
    this.renderTimes = [];
    this.latencyTimes = [];
    this.droppedFrames = 0;
    this.framesProcessed = 0;
    this.lastFrameTs = 0;
  }
}

export class AdaptiveQualityController {
  private level = 1;
  private lowStreak = 0;
  private highStreak = 0;

  getLevel(): number { return this.level; }
  reset(): void { this.level = 1; this.lowStreak = 0; this.highStreak = 0; }

  private cap(mode: PowerMode): number {
    return mode === 'low' ? 0.6 : mode === 'balanced' ? 0.9 : 1;
  }

  update(fps: number, mode: PowerMode, enabled: boolean): number {
    const cap = this.cap(mode);
    if (!enabled) {
      this.level = cap;
      this.lowStreak = 0;
      this.highStreak = 0;
      return this.level;
    }
    if (fps < 24) {
      this.lowStreak++;
      this.highStreak = 0;
      if (this.lowStreak >= 20) {
        this.level = clamp(this.level - 0.15, 0.3, cap);
        this.lowStreak = 0;
      }
    } else if (fps > 50) {
      this.highStreak++;
      this.lowStreak = 0;
      if (this.highStreak >= 60) {
        this.level = clamp(this.level + 0.05, 0.3, cap);
        this.highStreak = 0;
      }
    } else {
      this.lowStreak = Math.max(0, this.lowStreak - 1);
      this.highStreak = Math.max(0, this.highStreak - 1);
    }
    return Math.min(this.level, cap);
  }
}
