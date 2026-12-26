export type ProcessingMode = 'difference' | 'background' | 'flow' | 'passthrough';
export type MaskMode = 'binary' | 'grayscale' | 'inverted' | 'soft';
export type FlowDisplay = 'off' | 'color' | 'magnitude' | 'vectors';
export type PowerMode = 'low' | 'balanced' | 'high';
export type SourceKind = 'demo' | 'camera' | 'video' | 'screen' | 'webrtc' | 'sequence';

export type BlendMode =
  | 'normal'
  | 'difference'
  | 'exclusion'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'add'
  | 'subtract'
  | 'lighten'
  | 'darken'
  | 'maximum'
  | 'minimum';

export type EffectId =
  | 'glow'
  | 'trails'
  | 'echo'
  | 'ghosting'
  | 'motionBlur'
  | 'neonMotion'
  | 'rgbMotion'
  | 'outline'
  | 'silhouette'
  | 'particles'
  | 'temporalFeedback';

export type LayerSource =
  | 'raw'
  | 'difference'
  | 'mask'
  | 'background'
  | 'temporal'
  | 'flow';

export interface LayerTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

export interface Layer {
  id: string;
  name: string;
  enabled: boolean;
  source: LayerSource;
  opacity: number;
  blendMode: BlendMode;
  transform: LayerTransform;
  delay: number;
  invert: number;
  brightness: number;
  contrast: number;
  redIntensity: number;
  greenIntensity: number;
  blueIntensity: number;
  effects: Partial<Record<EffectId, number>>;
}

export interface EngineSettings {
  processingMode: ProcessingMode;
  resolutionScale: number;
  mirror: boolean;

  diffSensitivity: number;
  diffThreshold: number;
  diffNoiseReduction: number;
  diffSmoothing: number;
  diffNormalize: boolean;

  bgLearningRate: number;
  bgSensitivity: number;
  bgShadowHandling: boolean;
  bgNoiseRemoval: number;

  maskMode: MaskMode;
  maskThreshold: number;
  maskSmoothing: number;

  historyDepth: number;
  temporalDecay: number;
  frameDelay: number;
  trailsAmount: number;
  feedbackAmount: number;
  temporalBlend: number;

  flowIterations: number;
  flowScale: number;
  flowAlpha: number;
  flowDisplay: FlowDisplay;
  flowGain: number;

  invert: number;
  brightness: number;
  contrast: number;
  exposure: number;
  gamma: number;
  levelsBlack: number;
  levelsWhite: number;
  levelsGamma: number;
  saturation: number;
  hue: number;
  curveRed: number[];
  curveGreen: number[];
  curveBlue: number[];
  channelMix: number[];

  redIntensity: number;
  greenIntensity: number;
  blueIntensity: number;
  channelOffsetX: number;
  channelOffsetY: number;
  channelSeparation: number;
  channelDelay: number;
  rgbGhosting: number;

  effects: Record<EffectId, number>;
  glowRadius: number;
  glowIntensity: number;
  outlineThickness: number;
  particleDensity: number;

  regionsEnabled: boolean;
  regionsMinArea: number;

  powerMode: PowerMode;
  adaptiveQuality: boolean;
  audioEnabled: boolean;
}

export interface MotionRegion {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  area: number;
  intensity: number;
  age: number;
  vx: number;
  vy: number;
}

export interface PerformanceMetrics {
  fps: number;
  frameTimeMs: number;
  processingTimeMs: number;
  renderTimeMs: number;
  pipelineLatencyMs: number;
  droppedFrames: number;
  inputWidth: number;
  inputHeight: number;
  outputWidth: number;
  outputHeight: number;
  effectiveScale: number;
  backend: 'webgl2' | 'canvas2d' | 'none';
  qualityLevel: number;
  framesProcessed: number;
  regions: MotionRegion[];
}

export interface Preset {
  id: string;
  name: string;
  builtin: boolean;
  createdAt: number;
  settings: EngineSettings;
  layers: Layer[];
}

export interface CameraConstraints {
  facingMode: 'user' | 'environment';
  resolution: 'low' | 'medium' | 'high' | 'ultra';
  frameRate: number;
  deviceId?: string;
}

export interface SourceCapabilities {
  kind: SourceKind;
  label: string;
  width: number;
  height: number;
  frameRate: number;
  hasAudio: boolean;
  canSeek: boolean;
  canSwitchCamera: boolean;
}

export interface SourceError {
  code: string;
  message: string;
}

export interface RecordingState {
  active: boolean;
  paused: boolean;
  elapsedMs: number;
  mimeType: string;
  sizeBytes: number;
  error: string | null;
}

export interface ExportOptions {
  format: 'png' | 'jpeg';
  quality: number;
  filename?: string;
}

export type EngineEventMap = {
  metrics: PerformanceMetrics;
  source: { kind: SourceKind; capabilities: SourceCapabilities | null; error: SourceError | null };
  recording: RecordingState;
  settings: EngineSettings;
  layers: Layer[];
  error: SourceError;
  backend: 'webgl2' | 'canvas2d';
};
