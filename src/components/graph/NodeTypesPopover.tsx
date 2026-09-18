/**
 * Node Types legend, redesigned as a hover/click popover.
 *
 * Default state: only the trigger icon ("Node Types") is visible. The legend
 * panel itself is hidden until the user hovers/focuses/taps the trigger, or
 * until it is pinned open.
 *
 * Behavior:
 *  - Hover or keyboard-focus the trigger → opens.
 *  - Move into the popover → stays open (the popover is part of the hover region).
 *  - Leave both trigger and popover → closes after a short delay (no flicker).
 *  - Click the pin → locks open; the mouse can leave freely. Click pin again → unlock.
 *  - While unpinned, a click outside closes it. While pinned, outside clicks are ignored.
 *  - Keyboard: Enter/Space toggles, Escape closes (when unpinned).
 *  - Position is computed from the trigger's viewport rect and flips above / clamps
 *    to the viewport on resize / scroll / zoom so it never sits over the toolbar.
 *
 * The popover is portaled to document.body because the toolbar applies
 * `backdrop-blur`, which would otherwise become the containing block for a
 * `position: fixed` descendant and break viewport-relative placement.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Boxes, Pin } from 'lucide-react';
import { NODE_COLORS, NODE_ICONS } from './nodeVisuals';

const NODE_ENTRIES: { key: keyof typeof NODE_COLORS; label: string }[] = [
  { key: 'function', label: 'Function' },
  { key: 'class', label: 'Class' },
  { key: 'variable', label: 'Variable' },
  { key: 'loop', label: 'Loop' },
  { key: 'condition', label: 'Condition' },
  { key: 'call', label: 'Call' },
  { key: 'return', label: 'Return' },
  { key: 'error', label: 'Error' },
];

// Relationship (edge) legend. Colors reuse the existing node/edge palette.
const EDGE_ENTRIES: { label: string; color: string }[] = [
  { label: 'Dependencies', color: '#ff9d5d' },
  { label: 'External APIs', color: '#ff5d6c' },
  { label: 'Imports', color: '#7fd1ff' },
  { label: 'Returns', color: '#9affd0' },
  { label: 'Errors', color: '#ff7a7a' },
  { label: 'Data Flow', color: '#5fe0c0' },
  { label: 'Inherits', color: '#a06bff' },
  { label: 'Implements', color: '#c08bff' },
  { label: 'Pointer to', color: '#ff9d5d' },
  { label: 'Borrows', color: '#46f0a0' },
  { label: 'Spawns', color: '#ffc24b' },
  { label: 'Awaits', color: '#38e8ff' },
];

const CLOSE_DELAY = 160;

interface PopoverPos { top: number; left: number; placement: 'top' | 'bottom'; }

export function NodeTypesPopover() {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<PopoverPos>({ top: 0, left: 0, placement: 'bottom' });

  const wrapRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);

  const clearTimer = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const openNow = useCallback(() => {
    clearTimer();
    setOpen(true);
  }, []);

  const scheduleClose = useCallback(() => {
    if (pinned) return; // pinned stays open regardless of hover
    clearTimer();
    closeTimer.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY);
  }, [pinned]);

  // Position the popover from the trigger's live viewport rect. Left-aligned so it
  // drops straight down into the graph area (below the toolbar), flipping above
  // only when there isn't room below. Clamped inside the viewport.
  const reposition = useCallback(() => {
    const wrap = wrapRef.current;
    const pop = popRef.current;
    if (!wrap || !pop) return;
    const r = wrap.getBoundingClientRect();
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    let placement: 'top' | 'bottom' = 'bottom';
    let top = r.bottom + margin;
    if (top + ph > vh - margin) {
      const above = r.top - margin - ph;
      if (above >= margin) {
        placement = 'top';
        top = above;
      }
    }

    let left = r.left;
    if (left < margin) left = margin;
    if (left + pw > vw - margin) left = Math.max(margin, vw - pw - margin);

    setPos({ top, left, placement });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    reposition();
  }, [open, reposition]);

  useEffect(() => {
    if (!open) return;
    const onReflow = () => reposition();
    window.addEventListener('resize', onReflow);
    // Capture scrolls (the graph canvas / panels may scroll internally).
    window.addEventListener('scroll', onReflow, true);
    return () => {
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [open, reposition]);

  // Close on outside pointer-down, but only when not pinned. The popover lives in
  // a portal under <body>, so the check must include both the trigger and the
  // portaled popover element.
  useEffect(() => {
    if (!open || pinned) return;
    const onDocPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (wrapRef.current?.contains(t)) return;
      if (popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDocPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, pinned]);

  useEffect(() => () => clearTimer(), []);

  const onTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (pinned) return; // pinned is persistent; space/enter won't dismiss it
      setOpen((o) => !o);
    } else if (e.key === 'Escape') {
      if (!pinned) setOpen(false);
    }
  };

  const popover = open && (
    <div
      ref={popRef}
      role="dialog"
      aria-label="Node types legend"
      onMouseEnter={openNow}
      onMouseLeave={scheduleClose}
      style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 50 }}
      className="w-60 rounded-lg border border-space-600 bg-space-850/95 p-3 shadow-glow backdrop-blur"
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[12px] font-semibold text-slate-100">Node types</span>
        <button
          type="button"
          aria-pressed={pinned}
          aria-label={pinned ? 'Unpin node types legend' : 'Pin node types legend'}
          title={pinned ? 'Unpin' : 'Pin'}
          onClick={() => setPinned((p) => !p)}
          onMouseEnter={openNow}
          onMouseLeave={scheduleClose}
          className={`flex items-center gap-1 rounded px-1.5 py-1 text-[11px] transition-colors ${
            pinned
              ? 'bg-plasma-blue/20 text-plasma-blue'
              : 'text-slate-500 hover:bg-space-700 hover:text-slate-300'
          }`}
        >
          <Pin size={13} fill={pinned ? 'currentColor' : 'none'} />
          {pinned ? 'Pinned' : 'Pin'}
        </button>
      </div>

      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        Nodes
      </div>
      <div className="mb-2 grid grid-cols-2 gap-x-2 gap-y-1">
        {NODE_ENTRIES.map((e) => {
          const Icon = NODE_ICONS[e.key];
          const color = NODE_COLORS[e.key];
          return (
            <div key={e.key} className="flex items-center gap-1.5 text-[11px] text-slate-300">
              <span
                className="flex h-3.5 w-3.5 items-center justify-center rounded-sm"
                style={{ background: `${color}22`, color }}
              >
                <Icon size={10} />
              </span>
              {e.label}
            </div>
          );
        })}
      </div>

      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        Relationships
      </div>
      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
        {EDGE_ENTRIES.map((e) => (
          <div key={e.label} className="flex items-center gap-1.5 text-[11px] text-slate-300">
            <span className="h-0.5 w-4 shrink-0 rounded" style={{ background: e.color }} />
            {e.label}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Node types legend"
        title="Node types"
        onClick={() => {
          if (pinned) return;
          setOpen((o) => !o);
        }}
        onMouseEnter={openNow}
        onMouseLeave={scheduleClose}
        onFocus={openNow}
        onBlur={scheduleClose}
        onKeyDown={onTriggerKeyDown}
        className="flex items-center gap-1 rounded-md border border-space-600 px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-space-700 hover:text-slate-100"
      >
        <Boxes size={13} /> Node Types
      </button>

      {createPortal(popover, document.body)}
    </div>
  );
}
