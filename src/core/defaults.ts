import type { BlendMode, EffectId, EngineSettings, Layer, Preset } from './types';

export const BLEND_MODES: BlendMode[] = [
  'normal', 'difference', 'exclusion', 'multiply', 'screen', 'overlay',
  'add', 'subtract', 'lighten', 'darken', 'maximum', 'minimum',
];

export const EFFECT_IDS: EffectId[] = [
  'glow', 'trails', 'echo', 'ghosting', 'motionBlur', 'neonMotion',
  'rgbMotion', 'outline', 'silhouette', 'particles', 'temporalFeedback',
];

export const EFFECT_LABELS: Record<EffectId, string> = {
  glow: 'Motion Glow',
  trails: 'Motion Trails',
  echo: 'Motion Echo',
  ghosting: 'Ghosting',
  motionBlur: 'Motion Blur',
  neonMotion: 'Neon Motion',
  rgbMotion: 'RGB Motion',
  outline: 'Motion Outline',
  silhouette: 'Motion Silhouette',
  particles: 'Particle Motion',
  temporalFeedback: 'Temporal Feedback',
};

export const DEFAULT_SETTINGS: EngineSettings = {
  processingMode: 'difference',
  resolutionScale: 0.75,
  mirror: false,

  diffSensitivity: 1.25,
  diffThreshold: 0.06,
  diffNoiseReduction: 0.25,
  diffSmoothing: 0.2,
  diffNormalize: true,

  bgLearningRate: 0.025,
  bgSensitivity: 2.0,
  bgShadowHandling: true,
  bgNoiseRemoval: 0.3,

  maskMode: 'grayscale',
  maskThreshold: 0.18,
  maskSmoothing: 0.35,

  historyDepth: 8,
  temporalDecay: 0.86,
  frameDelay: 0,
  trailsAmount: 0.25,
  feedbackAmount: 0.35,
  temporalBlend: 0.35,

  flowIterations: 10,
  flowScale: 4,
  flowAlpha: 0.25,
  flowDisplay: 'off',
  flowGain: 4.0,

  invert: 0,
  brightness: 0,
  contrast: 1.15,
  exposure: 0,
  gamma: 1,
  levelsBlack: 0,
  levelsWhite: 1,
  levelsGamma: 1,
  saturation: 1,
  hue: 0,
  curveRed: [0, 0.25, 0.5, 0.75, 1],
  curveGreen: [0, 0.25, 0.5, 0.75, 1],
  curveBlue: [0, 0.25, 0.5, 0.75, 1],
  channelMix: [1, 0, 0, 0, 1, 0, 0, 0, 1],

  redIntensity: 1,
  greenIntensity: 1,
  blueIntensity: 1,
  channelOffsetX: 0,
  channelOffsetY: 0,
  channelSeparation: 0,
  channelDelay: 0,
  rgbGhosting: 0,

  effects: {
    glow: 0,
    trails: 0,
    echo: 0,
    ghosting: 0,
    motionBlur: 0,
    neonMotion: 0,
    rgbMotion: 0,
    outline: 0,
    silhouette: 0,
    particles: 0,
    temporalFeedback: 0,
  },
  glowRadius: 2.0,
  glowIntensity: 0.6,
  outlineThickness: 1.5,
  particleDensity: 0.5,

  regionsEnabled: false,
  regionsMinArea: 12,

  powerMode: 'balanced',
  adaptiveQuality: true,
  audioEnabled: false,
};

export function defaultLayers(): Layer[] {
  return [
    {
      id: 'layer-source',
      name: 'Source',
      enabled: true,
      source: 'raw',
      opacity: 0.35,
      blendMode: 'normal',
      transform: { x: 0, y: 0, scale: 1, rotation: 0 },
      delay: 0,
      invert: 0,
      brightness: 0,
      contrast: 1,
      redIntensity: 1,
      greenIntensity: 1,
      blueIntensity: 1,
      effects: {},
    },
    {
      id: 'layer-motion',
      name: 'Motion Difference',
      enabled: true,
      source: 'difference',
      opacity: 1,
      blendMode: 'screen',
      transform: { x: 0, y: 0, scale: 1, rotation: 0 },
      delay: 0,
      invert: 0,
      brightness: 0,
      contrast: 1.2,
      redIntensity: 1,
      greenIntensity: 1,
      blueIntensity: 1,
      effects: {},
    },
    {
      id: 'layer-motion-echo-1',
      name: 'Motion Echo +1',
      enabled: true,
      source: 'difference',
      opacity: 0.6,
      blendMode: 'add',
      transform: { x: 0, y: 0, scale: 1, rotation: 0 },
      delay: 1,
      invert: 0,
      brightness: 0,
      contrast: 1.2,
      redIntensity: 1,
      greenIntensity: 1,
      blueIntensity: 1,
      effects: {},
    },
    {
      id: 'layer-motion-mask-2',
      name: 'Mask Trail +2',
      enabled: true,
      source: 'mask',
      opacity: 0.35,
      blendMode: 'screen',
      transform: { x: 0, y: 0, scale: 1, rotation: 0 },
      delay: 2,
      invert: 0,
      brightness: 0,
      contrast: 1,
      redIntensity: 1,
      greenIntensity: 1,
      blueIntensity: 1,
      effects: {},
    },
  ];
}

export function cloneSettings(s: EngineSettings): EngineSettings {
  return {
    ...s,
    curveRed: [...s.curveRed],
    curveGreen: [...s.curveGreen],
    curveBlue: [...s.curveBlue],
    channelMix: [...s.channelMix],
    effects: { ...s.effects },
  };
}

export function cloneLayers(layers: Layer[]): Layer[] {
  return layers.map((l) => ({
    ...l,
    transform: { ...l.transform },
    effects: { ...l.effects },
  }));
}

export function makeLayer(name: string, source: Layer['source'] = 'raw'): Layer {
  return {
    id: `layer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    enabled: true,
    source,
    opacity: 1,
    blendMode: 'normal',
    transform: { x: 0, y: 0, scale: 1, rotation: 0 },
    delay: 0,
    invert: 0,
    brightness: 0,
    contrast: 1,
    redIntensity: 1,
    greenIntensity: 1,
    blueIntensity: 1,
    effects: {},
  };
}

function preset(
  id: string,
  name: string,
  overrides: Partial<Omit<EngineSettings, 'effects'>> & { effects?: Partial<Record<EffectId, number>> },
  layers?: Layer[],
): Preset {
  return {
    id,
    name,
    builtin: true,
    createdAt: 0,
    settings: { ...cloneSettings(DEFAULT_SETTINGS), ...overrides, effects: { ...DEFAULT_SETTINGS.effects, ...(overrides.effects ?? {}) } },
    layers: layers ? cloneLayers(layers) : defaultLayers(),
  };
}

function singleLayer(name: string, source: Layer['source'], blendMode: BlendMode = 'normal', opacity = 1): Layer[] {
  return [{
    ...makeLayer(name, source),
    blendMode,
    opacity,
  }];
}

export const BUILTIN_PRESETS: Preset[] = [
  preset('classic-difference', 'Classic Difference', {
    processingMode: 'difference',
    diffSensitivity: 1.3,
    diffThreshold: 0.05,
    contrast: 1.3,
  }),
  preset('negative-motion', 'Negative Motion', {
    processingMode: 'difference',
    invert: 1,
    contrast: 1.5,
    brightness: 0.1,
  }),
  preset('high-contrast-motion', 'High Contrast Motion', {
    processingMode: 'difference',
    diffSensitivity: 1.8,
    diffThreshold: 0.14,
    contrast: 2.4,
    levelsBlack: 0.12,
    levelsWhite: 0.88,
  }),
  preset('white-motion', 'White Motion', {
    processingMode: 'difference',
    maskMode: 'binary',
    maskThreshold: 0.18,
    contrast: 1.5,
    saturation: 0,
  }, singleLayer('White Motion Mask', 'mask', 'normal', 1)),
  preset('black-motion', 'Black Motion', {
    processingMode: 'difference',
    maskMode: 'inverted',
    maskThreshold: 0.16,
    contrast: 1.4,
    saturation: 0,
  }, singleLayer('Black Motion Mask', 'mask', 'normal', 1)),
  preset('rgb-ghost', 'RGB Ghost', {
    processingMode: 'difference',
    channelSeparation: 0.012,
    channelDelay: 2,
    rgbGhosting: 0.65,
    effects: { ghosting: 0.55, rgbMotion: 0.4 },
  }),
  preset('long-exposure', 'Long Exposure', {
    processingMode: 'passthrough',
    temporalBlend: 0.92,
    historyDepth: 8,
    effects: { motionBlur: 0.8 },
  }, singleLayer('Long Exposure', 'temporal', 'normal', 1)),
  preset('motion-trails', 'Motion Trails', {
    processingMode: 'difference',
    temporalDecay: 0.94,
    trailsAmount: 0.85,
    effects: { trails: 0.9, temporalFeedback: 0.6 },
  }),
  preset('motion-glow', 'Motion Glow', {
    processingMode: 'difference',
    maskMode: 'soft',
    effects: { glow: 0.9 },
    glowRadius: 3.5,
    glowIntensity: 0.9,
    saturation: 1.4,
  }),
  preset('motion-silhouette', 'Motion Silhouette', {
    processingMode: 'background',
    bgSensitivity: 2.4,
    maskMode: 'binary',
    maskThreshold: 0.22,
    effects: { silhouette: 1 },
  }, singleLayer('Silhouette', 'mask', 'normal', 1)),
  preset('neon-motion', 'Neon Motion', {
    processingMode: 'difference',
    maskMode: 'soft',
    effects: { neonMotion: 0.95, glow: 0.7, outline: 0.6 },
    saturation: 1.8,
    contrast: 1.5,
    glowRadius: 3,
  }),
  preset('optical-flow', 'Optical Flow', {
    processingMode: 'flow',
    flowDisplay: 'color',
    flowIterations: 14,
    flowGain: 5,
  }, singleLayer('Flow Field', 'flow', 'normal', 1)),
  preset('experimental', 'Experimental', {
    processingMode: 'difference',
    channelOffsetX: 0.008,
    channelDelay: 3,
    curveRed: [0, 0.1, 0.65, 0.9, 1],
    curveGreen: [0, 0.35, 0.4, 0.8, 1],
    curveBlue: [0, 0.2, 0.75, 0.6, 1],
    effects: { particles: 0.7, outline: 0.75, echo: 0.5, rgbMotion: 0.6 },
    saturation: 1.6,
    contrast: 1.35,
  }),
];

export const CURVE_DEFAULT = [0, 0.25, 0.5, 0.75, 1];

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function sanitizeSettings(input: unknown): EngineSettings {
  const base = cloneSettings(DEFAULT_SETTINGS);
  if (!input || typeof input !== 'object') return base;
  const raw = input as Record<string, unknown>;
  const numericKeys = Object.keys(base).filter((k) => typeof base[k as keyof EngineSettings] === 'number') as (keyof EngineSettings)[];
  for (const key of numericKeys) {
    const val = raw[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      (base as unknown as Record<string, number>)[key] = val;
    }
  }
  const boolKeys = ['mirror', 'diffNormalize', 'bgShadowHandling', 'regionsEnabled', 'adaptiveQuality', 'audioEnabled'] as const;
  for (const key of boolKeys) {
    if (typeof raw[key] === 'boolean') base[key] = raw[key] as boolean;
  }
  if (BLEND_MODES.length && ['difference', 'background', 'flow', 'passthrough'].includes(String(raw.processingMode))) {
    base.processingMode = raw.processingMode as EngineSettings['processingMode'];
  }
  if (['binary', 'grayscale', 'inverted', 'soft'].includes(String(raw.maskMode))) {
    base.maskMode = raw.maskMode as EngineSettings['maskMode'];
  }
  if (['off', 'color', 'magnitude', 'vectors'].includes(String(raw.flowDisplay))) {
    base.flowDisplay = raw.flowDisplay as EngineSettings['flowDisplay'];
  }
  if (['low', 'balanced', 'high'].includes(String(raw.powerMode))) {
    base.powerMode = raw.powerMode as EngineSettings['powerMode'];
  }
  for (const key of ['curveRed', 'curveGreen', 'curveBlue'] as const) {
    const v = raw[key];
    if (Array.isArray(v) && v.length === 5 && v.every((n) => typeof n === 'number' && Number.isFinite(n))) {
      base[key] = v.map((n) => clamp(n, 0, 1));
    }
  }
  const cm = raw.channelMix;
  if (Array.isArray(cm) && cm.length === 9 && cm.every((n) => typeof n === 'number')) {
    base.channelMix = cm.map((n) => clamp(n, -1, 2));
  }
  const fx = raw.effects;
  if (fx && typeof fx === 'object') {
    for (const id of EFFECT_IDS) {
      const v = (fx as Record<string, unknown>)[id];
      if (typeof v === 'number' && Number.isFinite(v)) base.effects[id] = clamp(v, 0, 1);
    }
  }
  return base;
}

export function sanitizeLayers(input: unknown): Layer[] {
  if (!Array.isArray(input) || input.length === 0) return defaultLayers();
  const out: Layer[] = [];
  for (const raw of input.slice(0, 12)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const layer = makeLayer(typeof r.name === 'string' ? r.name.slice(0, 40) : 'Layer');
    if (typeof r.id === 'string') layer.id = r.id.slice(0, 64);
    if (typeof r.enabled === 'boolean') layer.enabled = r.enabled;
    if (typeof r.source === 'string' && ['raw', 'difference', 'mask', 'background', 'temporal', 'flow'].includes(r.source)) {
      layer.source = r.source as Layer['source'];
    }
    if (typeof r.blendMode === 'string' && BLEND_MODES.includes(r.blendMode as BlendMode)) {
      layer.blendMode = r.blendMode as BlendMode;
    }
    for (const k of ['opacity', 'invert', 'brightness', 'contrast', 'redIntensity', 'greenIntensity', 'blueIntensity'] as const) {
      if (typeof r[k] === 'number' && Number.isFinite(r[k])) layer[k] = r[k] as number;
    }
    if (typeof r.delay === 'number') layer.delay = Math.round(clamp(r.delay, 0, 8));
    if (r.transform && typeof r.transform === 'object') {
      const t = r.transform as Record<string, unknown>;
      for (const k of ['x', 'y', 'scale', 'rotation'] as const) {
        if (typeof t[k] === 'number' && Number.isFinite(t[k])) layer.transform[k] = t[k] as number;
      }
    }
    if (r.effects && typeof r.effects === 'object') {
      for (const id of EFFECT_IDS) {
        const v = (r.effects as Record<string, unknown>)[id];
        if (typeof v === 'number' && Number.isFinite(v)) layer.effects[id] = clamp(v, 0, 1);
      }
    }
    out.push(layer);
  }
  return out.length ? out : defaultLayers();
}
