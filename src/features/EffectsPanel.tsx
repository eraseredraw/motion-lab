import { EFFECT_IDS, EFFECT_LABELS } from '../core/defaults';
import type { EffectId } from '../core/types';
import type { EngineApi } from '../hooks/useEngine';
import { Button, Section, Slider } from '../components/Controls';

export function EffectsPanel({ api }: { api: EngineApi }) {
  const s = api.settings;
  if (!s) return null;
  const set = api.updateSettings;
  const setEffect = (id: EffectId, value: number) =>
    set({ effects: { ...s.effects, [id]: value } });

  return (
    <div className="stack">
      <Section title="Motion Effects" subtitle="Per-frame GPU effect stack" badge="11 FX">
        <div className="effects-grid">
          {EFFECT_IDS.map((id) => (
            <div key={id} className={`effect-tile ${s.effects[id] > 0.01 ? 'active' : ''}`}>
              <div className="effect-tile-head">
                <span>{EFFECT_LABELS[id]}</span>
                <span className="ctrl-value">{Math.round(s.effects[id] * 100)}%</span>
              </div>
              <input
                type="range" min={0} max={1} step={0.01}
                value={s.effects[id]}
                onChange={(e) => setEffect(id, Number(e.target.value))}
              />
            </div>
          ))}
        </div>
        <div className="btn-row">
          <Button onClick={() => set({ effects: Object.fromEntries(EFFECT_IDS.map((id) => [id, 0])) as typeof s.effects })}>
            Clear All
          </Button>
          <Button variant="accent" onClick={() => set({ effects: {
            glow: 0, trails: 0, echo: 0, ghosting: 0, motionBlur: 0,
            neonMotion: 0.9, rgbMotion: 0.5, outline: 0.6, silhouette: 0,
            particles: 0.3, temporalFeedback: 0.4,
          } })}>
            Neon Mix
          </Button>
        </div>
        <Slider label="Glow Radius" value={s.glowRadius} min={0.5} max={8} step={0.1} digits={1}
          onChange={(glowRadius) => set({ glowRadius })} />
        <Slider label="Glow Intensity" value={s.glowIntensity} min={0} max={2} step={0.05}
          onChange={(glowIntensity) => set({ glowIntensity })} />
        <Slider label="Outline Thickness" value={s.outlineThickness} min={0.5} max={5} step={0.1} digits={1}
          onChange={(outlineThickness) => set({ outlineThickness })} />
        <Slider label="Particle Density" value={s.particleDensity} min={0} max={1} step={0.01}
          onChange={(particleDensity) => set({ particleDensity })} />
      </Section>

      <Section title="Color Processing" subtitle="Tone, levels, saturation" defaultOpen={false}>
        <Slider label="Brightness" value={s.brightness} min={-0.8} max={0.8} step={0.01}
          onChange={(brightness) => set({ brightness })} />
        <Slider label="Contrast" value={s.contrast} min={0.2} max={3} step={0.05}
          onChange={(contrast) => set({ contrast })} />
        <Slider label="Exposure" value={s.exposure} min={-2} max={2} step={0.05}
          onChange={(exposure) => set({ exposure })} />
        <Slider label="Gamma" value={s.gamma} min={0.3} max={2.5} step={0.05}
          onChange={(gamma) => set({ gamma })} />
        <Slider label="Levels Black" value={s.levelsBlack} min={0} max={0.5} step={0.01}
          onChange={(levelsBlack) => set({ levelsBlack })} />
        <Slider label="Levels White" value={s.levelsWhite} min={0.5} max={1} step={0.01}
          onChange={(levelsWhite) => set({ levelsWhite })} />
        <Slider label="Levels Gamma" value={s.levelsGamma} min={0.3} max={2.5} step={0.05}
          onChange={(levelsGamma) => set({ levelsGamma })} />
        <Slider label="Saturation" value={s.saturation} min={0} max={2.5} step={0.05}
          onChange={(saturation) => set({ saturation })} />
        <Slider label="Hue Shift" value={s.hue} min={-1} max={1} step={0.01}
          onChange={(hue) => set({ hue })} />
        <Slider label="Invert" value={s.invert} min={0} max={1} step={0.01}
          onChange={(invert) => set({ invert })} />
      </Section>

      <Section title="RGB Separation" subtitle="Channels, offset, ghosting" defaultOpen={false}>
        <Slider label="Red Channel" value={s.redIntensity} min={0} max={2} step={0.05}
          onChange={(redIntensity) => set({ redIntensity })} />
        <Slider label="Green Channel" value={s.greenIntensity} min={0} max={2} step={0.05}
          onChange={(greenIntensity) => set({ greenIntensity })} />
        <Slider label="Blue Channel" value={s.blueIntensity} min={0} max={2} step={0.05}
          onChange={(blueIntensity) => set({ blueIntensity })} />
        <Slider label="Channel Offset X" value={s.channelOffsetX} min={-0.05} max={0.05} step={0.001} digits={3}
          onChange={(channelOffsetX) => set({ channelOffsetX })} />
        <Slider label="Channel Offset Y" value={s.channelOffsetY} min={-0.05} max={0.05} step={0.001} digits={3}
          onChange={(channelOffsetY) => set({ channelOffsetY })} />
        <Slider label="RGB Separation" value={s.channelSeparation} min={0} max={0.05} step={0.001} digits={3}
          onChange={(channelSeparation) => set({ channelSeparation })} />
        <Slider label="Channel Delay" value={s.channelDelay} min={0} max={7} step={1} digits={0}
          onChange={(channelDelay) => set({ channelDelay })} />
        <Slider label="RGB Ghosting" value={s.rgbGhosting} min={0} max={1} step={0.01}
          onChange={(rgbGhosting) => set({ rgbGhosting })} />
      </Section>
    </div>
  );
}
