import { useStore } from '@/store';
import { useEscape } from '@/hooks/useEscape';
import { X, Sparkles, Zap, Type, Grid3x3, Eye, Waves, Atom } from 'lucide-react';

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const settings = useStore((s) => s.settings);
  const setSetting = useStore((s) => s.setSetting);
  useEscape(onClose);

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="glass-strong max-h-[85vh] w-full max-w-[440px] overflow-y-auto rounded-2xl p-5 shadow-glow"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-100">
            <Sparkles size={16} className="text-plasma-violet" /> Settings
          </h2>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-space-700">
            <X size={16} />
          </button>
        </div>

        <Section icon={<Eye size={13} />} title="Display">
          <Toggle label="Show node labels" checked={settings.nodeLabels} onChange={(v) => setSetting('nodeLabels', v)} />
          <Toggle label="Show edge labels" checked={settings.edgeLabels} onChange={(v) => setSetting('edgeLabels', v)} />
          <Toggle label="Show background grid" checked={settings.showGrid} onChange={(v) => setSetting('showGrid', v)} />
          <Toggle label="Auto-focus selected node" checked={settings.autoFocus} onChange={(v) => setSetting('autoFocus', v)} />
        </Section>

        <Section icon={<Waves size={13} />} title="Animation">
          <Toggle label="Enable animations" checked={settings.animation} onChange={(v) => setSetting('animation', v)} />
          <Toggle label="Flowing particles" checked={settings.particles} onChange={(v) => setSetting('particles', v)} />
          <Toggle label="Bloom glow (3D)" checked={settings.bloom} onChange={(v) => setSetting('bloom', v)} />
          <Toggle label="Reduce motion" checked={settings.reducedMotion} onChange={(v) => setSetting('reducedMotion', v)} />
          <RangeRow
            icon={<Zap size={13} />}
            label="Animation speed"
            value={settings.animationSpeed}
            min={0.25}
            max={5}
            step={0.25}
            onChange={(v) => setSetting('animationSpeed', v)}
            format={(v) => `${v}×`}
          />
        </Section>

        <Section icon={<Type size={13} />} title="Editor">
          <RangeRow
            icon={<Type size={13} />}
            label="Code font size"
            value={settings.codeFontSize}
            min={10}
            max={22}
            step={1}
            onChange={(v) => setSetting('codeFontSize', v)}
            format={(v) => `${v}px`}
          />
        </Section>

        <Section icon={<Atom size={13} />} title="Theme">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSetting('theme', 'dark')}
              aria-pressed={settings.theme === 'dark'}
              className={`flex-1 rounded-md border py-1.5 text-[12px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plasma-blue/60 ${
                settings.theme === 'dark'
                  ? 'border-plasma-blue/60 bg-plasma-blue/20 text-plasma-blue'
                  : 'border-space-600 bg-space-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              Dark
            </button>
            <button
              type="button"
              onClick={() => setSetting('theme', 'light')}
              aria-pressed={settings.theme === 'light'}
              className={`flex-1 rounded-md border py-1.5 text-[12px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plasma-blue/60 ${
                settings.theme === 'light'
                  ? 'border-plasma-blue/60 bg-plasma-blue/20 text-plasma-blue'
                  : 'border-space-600 bg-space-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              Light
            </button>
          </div>
        </Section>
      </div>
    </div>
  );
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="mb-4 border-t border-space-800 pt-3">
      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        {icon} {title}
      </div>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between text-[12.5px] text-slate-300">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-[22px] w-[40px] shrink-0 rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-plasma-blue/60 ${
          checked ? 'bg-plasma-blue' : 'bg-space-700'
        }`}
      >
        <span
          className={`absolute top-1/2 h-[16px] w-[16px] -translate-y-1/2 rounded-full bg-white shadow transition-transform duration-200 ${
            checked ? 'left-[22px]' : 'left-[3px]'
          }`}
        />
      </button>
    </label>
  );
}

function RangeRow({ icon, label, value, min, max, step, onChange, format }: {
  icon: React.ReactNode; label: string; value: number; min: number; max: number; step: number;
  onChange: (v: number) => void; format: (v: number) => string;
}) {
  // Paint the accent fill from the left edge up to the current thumb position.
  const pct = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const fill = `linear-gradient(to right, #4d7dff 0%, #4d7dff ${pct * 100}%, rgba(120,150,255,0.18) ${pct * 100}%, rgba(120,150,255,0.18) 100%)`;
  return (
    <div className="flex items-center justify-between gap-3 text-[12.5px] text-slate-300">
      <span className="flex items-center gap-1.5">{icon} {label}</span>
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="settings-range w-28"
          style={{ background: fill }}
        />
        <span className="w-10 text-right font-mono text-[11px] text-slate-400">{format(value)}</span>
      </div>
    </div>
  );
}
