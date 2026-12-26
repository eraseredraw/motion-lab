import type { FlowDisplay, MaskMode } from '../core/types';
import type { EngineApi } from '../hooks/useEngine';
import { Button, Section, Segmented, Slider, Toggle } from '../components/Controls';

export function MotionPanel({ api }: { api: EngineApi }) {
  const s = api.settings;
  if (!s) return null;
  const set = api.updateSettings;

  return (
    <div className="stack">
      <Section title="Frame Differencing" subtitle="Temporal pixel delta" badge="CORE">
        <Slider label="Sensitivity" value={s.diffSensitivity} min={0.2} max={4} step={0.05}
          onChange={(diffSensitivity) => set({ diffSensitivity })} />
        <Slider label="Threshold" value={s.diffThreshold} min={0} max={0.6} step={0.005}
          onChange={(diffThreshold) => set({ diffThreshold })} />
        <Slider label="Noise Reduction" value={s.diffNoiseReduction} min={0} max={1} step={0.01}
          onChange={(diffNoiseReduction) => set({ diffNoiseReduction })} />
        <Slider label="Smoothing" value={s.diffSmoothing} min={0} max={1} step={0.01}
          onChange={(diffSmoothing) => set({ diffSmoothing })} />
        <Toggle label="Normalize Difference" checked={s.diffNormalize}
          onChange={(diffNormalize) => set({ diffNormalize })} />
      </Section>

      <Section title="Background Subtraction" subtitle="Adaptive Gaussian model" defaultOpen={false}>
        <Slider label="Learning Rate" value={s.bgLearningRate} min={0.001} max={0.25} step={0.001} digits={3}
          onChange={(bgLearningRate) => set({ bgLearningRate })} />
        <Slider label="Sensitivity" value={s.bgSensitivity} min={0.5} max={6} step={0.1} digits={1}
          onChange={(bgSensitivity) => set({ bgSensitivity })} />
        <Slider label="Noise Removal" value={s.bgNoiseRemoval} min={0} max={1} step={0.01}
          onChange={(bgNoiseRemoval) => set({ bgNoiseRemoval })} />
        <Toggle label="Shadow Handling" checked={s.bgShadowHandling}
          onChange={(bgShadowHandling) => set({ bgShadowHandling })} />
        <Button onClick={api.resetBackground} variant="accent">Relearn Background</Button>
      </Section>

      <Section title="Motion Mask" subtitle="Binary / grayscale / soft">
        <Segmented<MaskMode>
          label="Mask Output"
          value={s.maskMode}
          options={[
            { value: 'binary', label: 'Binary' },
            { value: 'grayscale', label: 'Gray' },
            { value: 'inverted', label: 'Inverted' },
            { value: 'soft', label: 'Soft' },
          ]}
          onChange={(maskMode) => set({ maskMode })}
        />
        <Slider label="Mask Threshold" value={s.maskThreshold} min={0} max={0.9} step={0.01}
          onChange={(maskThreshold) => set({ maskThreshold })} />
        <Slider label="Morphology / Smoothing" value={s.maskSmoothing} min={0} max={1} step={0.01}
          onChange={(maskSmoothing) => set({ maskSmoothing })} />
      </Section>

      <Section title="Temporal Processing" subtitle="History, echo, trails">
        <Slider label="History Depth" value={s.historyDepth} min={2} max={8} step={1} digits={0}
          onChange={(historyDepth) => set({ historyDepth })} />
        <Slider label="Temporal Decay" value={s.temporalDecay} min={0} max={0.99} step={0.01}
          onChange={(temporalDecay) => set({ temporalDecay })} />
        <Slider label="Frame Delay" value={s.frameDelay} min={0} max={7} step={1} digits={0}
          onChange={(frameDelay) => set({ frameDelay })} />
        <Slider label="Trails Amount" value={s.trailsAmount} min={0} max={1} step={0.01}
          onChange={(trailsAmount) => set({ trailsAmount })} />
        <Slider label="Feedback" value={s.feedbackAmount} min={0} max={0.98} step={0.01}
          onChange={(feedbackAmount) => set({ feedbackAmount })} />
        <Slider label="Accumulation Blend" value={s.temporalBlend} min={0} max={0.99} step={0.01}
          onChange={(temporalBlend) => set({ temporalBlend })} />
      </Section>

      <Section title="Optical Flow" subtitle="Dense Horn–Schunck field" defaultOpen={false}>
        <Segmented<FlowDisplay>
          label="Flow Visualization"
          value={s.flowDisplay}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'color', label: 'Color' },
            { value: 'magnitude', label: 'Magnitude' },
            { value: 'vectors', label: 'Vectors' },
          ]}
          onChange={(flowDisplay) => set({ flowDisplay, processingMode: flowDisplay === 'off' ? s.processingMode : 'flow' })}
        />
        <Slider label="Iterations" value={s.flowIterations} min={2} max={24} step={1} digits={0}
          onChange={(flowIterations) => set({ flowIterations })} />
        <Slider label="Flow Scale" value={s.flowScale} min={2} max={12} step={1} digits={0}
          onChange={(flowScale) => set({ flowScale })} />
        <Slider label="Regularization α" value={s.flowAlpha} min={0.02} max={2} step={0.02}
          onChange={(flowAlpha) => set({ flowAlpha })} />
        <Slider label="Vector Gain" value={s.flowGain} min={0.5} max={12} step={0.5} digits={1}
          onChange={(flowGain) => set({ flowGain })} />
      </Section>
    </div>
  );
}
