import { makeLayer } from '../core/defaults';
import type { BlendMode, EngineSettings, Layer, LayerSource } from '../core/types';

export interface ExtractRecipe {
  id: string;
  label: string;
  patch: Partial<EngineSettings>;
  layers?: Layer[];
}

function stack(specs: Array<[string, LayerSource, number, BlendMode, number]>): Layer[] {
  return specs.map(([name, source, delay, blendMode, opacity]) => ({
    ...makeLayer(name, source), delay, blendMode, opacity,
  }));
}

const MASK_LAYERS = stack([
  ['Source', 'raw', 0, 'normal', 0.15],
  ['Motion Mask', 'mask', 0, 'screen', 1],
  ['Motion Echo +1', 'difference', 1, 'add', 0.5],
]);

const SILHOUETTE_LAYERS = stack([
  ['Background', 'background', 0, 'normal', 0.25],
  ['Foreground Mask', 'mask', 0, 'screen', 1],
  ['Mask Trail +1', 'mask', 1, 'add', 0.45],
  ['Mask Trail +2', 'mask', 2, 'add', 0.25],
]);

const TRAILS_LAYERS = stack([
  ['Source', 'raw', 0, 'normal', 0.2],
  ['Motion D0', 'difference', 0, 'screen', 1],
  ['Motion D1', 'difference', 1, 'add', 0.8],
  ['Motion D2', 'difference', 2, 'add', 0.6],
  ['Motion D3', 'difference', 3, 'add', 0.4],
]);

const FLOW_LAYERS = stack([
  ['Source', 'raw', 0, 'normal', 0.2],
  ['Optical Flow', 'flow', 0, 'screen', 1],
  ['Difference D1', 'difference', 1, 'add', 0.35],
]);

const ECHO_LAYERS = stack([
  ['Source', 'raw', 2, 'normal', 0.25],
  ['Difference D0', 'difference', 0, 'screen', 1],
  ['Difference D2', 'difference', 2, 'add', 0.65],
  ['Difference D4', 'difference', 4, 'add', 0.35],
]);

export const RECIPES: ExtractRecipe[] = [
  {
    id: 'mask',
    label: 'Motion Mask',
    patch: {
      processingMode: 'difference', maskMode: 'binary', maskThreshold: 0.25,
      flowDisplay: 'off', invert: 0, trailsAmount: 0, feedbackAmount: 0,
      effects: {
        glow: 0, trails: 0, echo: 0, ghosting: 0, motionBlur: 0,
        neonMotion: 0, rgbMotion: 0, outline: 0, silhouette: 0, particles: 0, temporalFeedback: 0,
      },
    },
    layers: MASK_LAYERS,
  },
  {
    id: 'silhouette',
    label: 'Silhouette',
    patch: {
      processingMode: 'background', maskMode: 'soft', maskThreshold: 0.18,
      flowDisplay: 'off', invert: 0, trailsAmount: 0, feedbackAmount: 0,
      effects: {
        glow: 0.2, trails: 0, echo: 0, ghosting: 0, motionBlur: 0,
        neonMotion: 0.6, rgbMotion: 0, outline: 0.8, silhouette: 0.9, particles: 0, temporalFeedback: 0,
      },
    },
    layers: SILHOUETTE_LAYERS,
  },
  {
    id: 'trails',
    label: 'Temporal Trails',
    patch: {
      processingMode: 'difference', maskMode: 'grayscale', maskThreshold: 0.12,
      flowDisplay: 'off', trailsAmount: 0.75, feedbackAmount: 0.65, temporalDecay: 0.92,
      effects: {
        glow: 0.35, trails: 0.9, echo: 0, ghosting: 0, motionBlur: 0,
        neonMotion: 0, rgbMotion: 0, outline: 0, silhouette: 0, particles: 0, temporalFeedback: 0.5,
      },
    },
    layers: TRAILS_LAYERS,
  },
  {
    id: 'flow',
    label: 'Optical Flow',
    patch: {
      processingMode: 'flow', flowDisplay: 'color', flowGain: 4,
      effects: {
        glow: 0, trails: 0, echo: 0, ghosting: 0, motionBlur: 0,
        neonMotion: 0, rgbMotion: 0, outline: 0, silhouette: 0, particles: 0, temporalFeedback: 0,
      },
    },
    layers: FLOW_LAYERS,
  },
  {
    id: 'echo',
    label: 'RGB Echo',
    patch: {
      processingMode: 'difference', maskMode: 'grayscale', flowDisplay: 'off',
      frameDelay: 2, channelDelay: 3, channelSeparation: 0.008, rgbGhosting: 0.5,
      effects: {
        glow: 0.25, trails: 0, echo: 0.7, ghosting: 0.4, motionBlur: 0,
        neonMotion: 0, rgbMotion: 0.9, outline: 0, silhouette: 0, particles: 0, temporalFeedback: 0.3,
      },
    },
    layers: ECHO_LAYERS,
  },
];
