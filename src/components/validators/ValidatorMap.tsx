import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { ChainFeed, ChainSymbol, COLORS, Mining, Place, Validator, label } from '../../services/validatorFeed';
import { LAND, BORDERS } from './worldPath';

const W = 1000, H = 432;
const project = (lat: number, lon: number): [number, number] => [((lon + 180) * W) / 360, ((84 - lat) * W) / 360];

/** The visible area as x, y, width (the aspect ratio stays fixed). */
type View = [number, number, number];
const REGIONS: Record<string, View> = {
  World: [0, 0, W], Europe: [455, 40, 180], 'North America': [130, 70, 330], Asia: [640, 60, 330],
};

const MIN_W = 20; // 50x; places are only given by state or region, so closer would show nothing more
const clamp = ([x, y, w]: View): View => {
  const cw = Math.min(W, Math.max(MIN_W, w));
  return [Math.min(W - cw, Math.max(0, x)), Math.min(H - (cw * H) / W, Math.max(0, y)), cw];
};
/** Zooms by `f`, keeping the map point at fractions fx, fy of the view in place. */
const zoomAt = ([x, y, w]: View, f: number, fx = 0.5, fy = 0.5): View => {
  const nw = Math.min(W, Math.max(MIN_W, w * f));
  return clamp([x + (w - nw) * fx, y + ((w - nw) * fy * H) / W, nw]);
};
const centerOn = (x: number, y: number, w: number): View => clamp([x - w / 2, y - (w * H) / W / 2, w]);

interface Pin { key: string; symbol: ChainSymbol; x: number; y: number; place: string; validators: Validator[]; nodes: number; pools: Mining['pools'] }

function pinsOf(c: ChainFeed): Pin[] {
  const at = new Map<string, Pin>();
  const pin = (l: { lat: number; lon: number; place: string }) => {
    const key = `${c.symbol}:${l.lat},${l.lon}`;
    let p = at.get(key);
    if (!p) { const [x, y] = project(l.lat, l.lon); at.set(key, (p = { key, symbol: c.symbol, x, y, place: l.place, validators: [], nodes: 0, pools: [] })); }
    return p;
  };
  for (const v of c.validators) if (v.loc) pin(v.loc).validators.push(v);
  for (const n of c.nodes) pin(n).nodes++;
  for (const m of c.mining?.pools ?? []) pin(m.loc).pools.push(m);
  return [...at.values()];
}

const NODE = '#22c55e', VALIDATOR = '#fbbf24', MINER = '#ef4444';
type Kind = 'nodes' | 'validators' | 'miners';
const KINDS: Record<Kind, string> = { nodes: 'Nodes', validators: 'Validators', miners: 'Miners' };
/** What stands at a pin, bottom to top. Each icon covers 1/16 of the one below it. A validator always runs on a node. */
const kindsOf = (p: Pin, show: Record<Kind, boolean>) => (['nodes', 'validators', 'miners'] as const).filter((t) =>
  show[t] && (t === 'miners' ? p.pools.length : t === 'validators' ? p.validators.length : p.nodes || p.validators.length) > 0);
const OVERLAP = 1 / 16;
const Icon: React.FC<{ kind: Kind; x: number; y: number; size: number; edge?: string }> = ({ kind, x, y, size, edge = '#0f172a' }) => (
  <g transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 16})`} strokeLinejoin="round" strokeLinecap="round" fill="none">
    {kind === 'nodes' ? <>
      <rect x="0.5" y="0.5" width="15" height="15" rx="3" fill={NODE} stroke={edge} />
      <path d="M3.5 5.2H9M3.5 10.8H9M12.3 5.2h.1M12.3 10.8h.1M2 8H14" stroke="#052e16" strokeWidth="1.5" />
    </> : kind === 'miners' ? <>
      <circle cx="8" cy="8" r="7.5" fill={MINER} stroke={edge} />
      <path d="M4.600 12L10.300 5.400M5.800 3.900C8.600 3.200 11.900 5.700 12.300 9.200" stroke="#fff" strokeWidth="1.700" />
    </> : <>
      <path d="M8 .5L14.8 3V7.8C14.8 11.6 12.1 14.3 8 15.5C3.900 14.3 1.2 11.6 1.2 7.8V3Z" fill={VALIDATOR} stroke={edge} />
      <path d="M4.900 7.900L7.200 10.200L11.200 5.800" stroke="#422006" strokeWidth="1.8" />
    </>}
  </g>
);

export const MinerIcon: React.FC = () => <svg viewBox="0 0 16 16" className="w-4 h-4" aria-hidden="true"><Icon kind="miners" x={8} y={8} size={16} /></svg>;

/** Shortest set of lines that joins every pin of one chain. */
function links(pins: Pin[]): [Pin, Pin][] {
  if (pins.length < 2) return [];
  const best = pins.map((p) => ({ from: pins[0], d: Math.hypot(p.x - pins[0].x, p.y - pins[0].y) }));
  const left = new Set(pins.keys()); left.delete(0);
  const out: [Pin, Pin][] = [];
  while (left.size) {
    let i = -1;
    for (const k of left) if (i < 0 || best[k].d < best[i].d) i = k;
    left.delete(i); out.push([best[i].from, pins[i]]);
    for (const k of left) { const d = Math.hypot(pins[k].x - pins[i].x, pins[k].y - pins[i].y); if (d < best[k].d) best[k] = { from: pins[i], d }; }
  }
  return out;
}

/** `focus` zooms to one place; pass a new object to zoom there again. */
const ValidatorMap: React.FC<{ chains: ChainFeed[]; onPick: (symbol: ChainSymbol, v: Validator) => void; focus?: { symbol: ChainSymbol; loc: Place } | null }> = ({ chains, onPick, focus }) => {
  const [view, setView] = useState<View>(REGIONS.World);
  const [width, setWidth] = useState(W);
  const root = useRef<HTMLElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [show, setShow] = useState<Record<Kind, boolean>>({ nodes: true, validators: true, miners: true });
  const layers = useMemo(() => chains.map((c) => { const pins = pinsOf(c).filter((p) => kindsOf(p, show).length > 0); return { c, pins, lines: links(pins) }; }), [chains, show]);
  const open = layers.flatMap((l) => l.pins).find((p) => p.key === openKey) ?? null;
  const [vx, vy, vw] = view;
  // Keeps pins and lines the same size on screen at every zoom, and big enough to tap on a phone.
  const k = (vw / W) * Math.max(1, 800 / width);

  // Place names once zoomed in; the open pin and busier places first, skipping any that would overlap.
  const names: Pin[] = [];
  if (vw <= 130) {
    const half = (p: Pin) => p.place.split(',')[0].length * 3.2 * k;
    const all = layers.flatMap(({ pins }) => pins).filter((p) => p.x > vx && p.x < vx + vw && p.y > vy && p.y < vy + (vw * H) / W);
    all.sort((a, b) => Number(b.key === openKey) - Number(a.key === openKey) || b.validators.length - a.validators.length);
    for (const p of all) if (names.every((q) => Math.abs(p.y - q.y) > 14 * k || Math.abs(p.x - q.x) > half(p) + half(q))) names.push(p);
  }

  useEffect(() => {
    const el = svg.current; if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth || W)); ro.observe(el);
    // Ctrl + wheel, which is also what a trackpad pinch sends. A plain wheel keeps scrolling the page.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const b = el.getBoundingClientRect();
      setView((v) => zoomAt(v, Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.008), (e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => { ro.disconnect(); el.removeEventListener('wheel', wheel); };
  }, []);

  useEffect(() => {
    if (!focus) return;
    const [x, y] = project(focus.loc.lat, focus.loc.lon);
    setView(centerOn(x, y, 60));
    setShow((s) => ({ ...s, validators: true }));
    setOpenKey(`${focus.symbol}:${focus.loc.lat},${focus.loc.lon}`);
    root.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focus]);

  const down = (e: React.PointerEvent) => { if (!touches.current.size) dragged.current = false; touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const up = (e: React.PointerEvent) => { touches.current.delete(e.pointerId); };
  const move = (e: React.PointerEvent) => {
    const t = touches.current, was = t.get(e.pointerId), b = svg.current?.getBoundingClientRect();
    if (!was || !b) return;
    const now = { x: e.clientX, y: e.clientY };
    if (t.size === 1) {
      if (!dragged.current && Math.hypot(now.x - was.x, now.y - was.y) < 4) return; // still a click
      if (!dragged.current) { dragged.current = true; svg.current?.setPointerCapture(e.pointerId); }
      setView((v) => clamp([v[0] - ((now.x - was.x) * v[2]) / b.width, v[1] - ((now.y - was.y) * v[2]) / b.width, v[2]]));
    } else if (t.size === 2) {
      dragged.current = true;
      const other = [...t].find(([id]) => id !== e.pointerId)![1];
      const f = Math.hypot(was.x - other.x, was.y - other.y) / Math.max(1, Math.hypot(now.x - other.x, now.y - other.y));
      setView((v) => zoomAt(v, f, ((now.x + other.x) / 2 - b.left) / b.width, ((now.y + other.y) / 2 - b.top) / b.height));
    }
    t.set(e.pointerId, now);
  };
  // Zooms in on the open pin, else on the middle of the view, else (if that shows no pin) on the nearest pin.
  const step = (f: number) => {
    const next = zoomAt(view, f), [x, y, w] = next, h = (w * H) / W;
    const pins = layers.flatMap((l) => l.pins);
    const off = (p: Pin) => Math.hypot(p.x - x - w / 2, p.y - y - h / 2);
    const target = f > 1 ? null : open ?? (pins.length && !pins.some((p) => p.x > x && p.x < x + w && p.y > y && p.y < y + h) ? pins.reduce((m, p) => (off(p) < off(m) ? p : m)) : null);
    setView(target ? centerOn(target.x, target.y, w) : next);
  };
  const missing = chains.map((c) => ({ c, n: c.validators.filter((v) => !v.loc).length })).filter((m) => m.n > 0);

  return (
    <section className="bg-slate-800/50 border border-slate-700 rounded-lg overflow-hidden" aria-label="Node map" ref={root}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-700">
        <h3 className="font-semibold">Node map</h3>
        <div className="flex gap-1 md:ml-2 md:mr-auto" role="group" aria-label="Show on the map">
          {(Object.keys(KINDS) as Kind[]).filter((t) => t !== 'miners' || chains.some((c) => c.mining)).map((t) => (
            <button key={t} onClick={() => setShow((s) => ({ ...s, [t]: !s[t] }))} aria-pressed={show[t]}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs ${show[t] ? 'border-slate-500 bg-slate-700 text-white' : 'border-slate-700 text-slate-500 hover:text-white'}`}>
              <svg viewBox="0 0 16 16" className={`w-3.5 h-3.5 ${show[t] ? '' : 'opacity-40 grayscale'}`} aria-hidden="true"><Icon kind={t} x={8} y={8} size={16} /></svg>{KINDS[t]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {Object.keys(REGIONS).map((r) => (
            <button key={r} onClick={() => setView(REGIONS[r])} aria-pressed={view === REGIONS[r]}
              className={`px-2.5 py-1 rounded text-xs ${view === REGIONS[r] ? 'bg-slate-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-700'}`}>{r}</button>
          ))}
        </div>
      </div>
      <div className="relative bg-slate-900/60">
        <div className="absolute top-2 right-2 z-10 flex flex-col rounded-lg border border-slate-600 bg-slate-800/90 overflow-hidden">
          <button onClick={() => step(0.5)} disabled={vw <= MIN_W} aria-label="Zoom in" title="Zoom in" className="p-2 text-slate-200 hover:bg-slate-700 disabled:opacity-40"><Plus size={18} /></button>
          <button onClick={() => step(2)} disabled={vw >= W} aria-label="Zoom out" title="Zoom out" className="p-2 text-slate-200 hover:bg-slate-700 disabled:opacity-40 border-t border-slate-600"><Minus size={18} /></button>
        </div>
        <svg ref={svg} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
          onDoubleClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); setView((v) => zoomAt(v, 0.5, (e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height)); }}
          style={{ touchAction: vw < W ? 'none' : 'pan-y' }}
          viewBox={`${vx} ${vy} ${vw} ${(vw * H) / W}`} className={`block w-full select-none ${vw < W ? 'cursor-grab active:cursor-grabbing' : ''}`} role="group" aria-label="World map of nodes, validators and mining pools">
          <path d={LAND} fill="#1e293b" />
          <path d={BORDERS} fill="none" stroke="#334155" strokeWidth={0.6 * k} />
          {layers.map(({ c, lines }) => (
            <g key={c.symbol} stroke={COLORS[c.symbol]} strokeWidth={0.8 * k} opacity={0.35} fill="none">
              {lines.map(([a, b]) => <path key={a.key + b.key} d={`M${a.x} ${a.y}Q${(a.x + b.x) / 2} ${(a.y + b.y) / 2 - Math.hypot(a.x - b.x, a.y - b.y) * 0.15} ${b.x} ${b.y}`} />)}
            </g>
          ))}
          {layers.flatMap(({ pins }) => pins).sort((a, b) => b.validators.length - a.validators.length).map((p) => {
            const n = p.validators.length, kinds = kindsOf(p, show);
            const size = (n ? 10 + Math.min(6, Math.sqrt(n)) : 10) * k;
            const lift = size * (1 - OVERLAP);
            const text = `${p.symbol}, ${p.place}: ${n ? `${n} validator${n > 1 ? 's' : ''} on ${n > 1 ? 'their nodes' : 'its node'}` : ''}${n && p.nodes ? ', and ' : ''}${p.nodes ? `${p.nodes} network node${p.nodes > 1 ? 's' : ''}` : ''}${p.pools.length ? `${n || p.nodes ? ', and ' : ''}mining pool ${p.pools.map((m) => m.name).join(', ')}` : ''}`;
            const toggle = () => { if (!dragged.current) setOpenKey(p.key === openKey ? null : p.key); };
            const edge = p.key === openKey ? '#fff' : undefined;
            return (
              <g key={p.key} role="button" tabIndex={0} aria-label={text} className="cursor-pointer focus:outline-none focus-visible:opacity-70"
                onClick={toggle} onDoubleClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dragged.current = false; toggle(); } }}>
                <title>{text}</title>
                {kinds.map((t, i) => <Icon key={t} kind={t} x={p.x} y={p.y + ((kinds.length - 1) / 2 - i) * lift} size={size} edge={edge} />)}
              </g>
            );
          })}
          {names.map((p) => (
            <text key={p.place} x={p.x} y={p.y - (5 + 7 * kindsOf(p, show).length) * k} fontSize={11 * k} textAnchor="middle" fill="#e2e8f0" stroke="#0f172a" strokeWidth={2.5 * k} paintOrder="stroke" className="pointer-events-none">{p.place.split(',')[0]}</text>
          ))}
        </svg>
      </div>
      {open && (
        <div className="px-4 py-3 border-t border-slate-700 text-sm">
          <div className="flex justify-between gap-2 mb-2">
            <span className="font-medium">{open.place} <span className="text-slate-400">({open.symbol})</span></span>
            <span className="flex gap-3">
              <button onClick={() => setView(centerOn(open.x, open.y, 60))} className="text-blue-300 hover:text-white">Zoom in here</button>
              <button onClick={() => setOpenKey(null)} className="text-slate-400 hover:text-white">Close</button>
            </span>
          </div>
          {open.validators.length ? (
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
              {open.validators.map((v) => (
                <button key={v.id} onClick={() => onPick(open.symbol, v)} className="px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-xs">
                  {label(v)} <span className="text-slate-400">#{v.rank}</span>
                </button>
              ))}
            </div>
          ) : open.nodes > 0 && <p className="text-slate-400">{open.nodes} connected network node{open.nodes > 1 ? 's' : ''}, not tied to a named validator.</p>}
          {open.pools.map((m) => <p key={m.name} className="text-slate-400"><a href={m.url} target="_blank" rel="noreferrer" className="text-blue-300 hover:underline">{m.name}</a>: the server where {open.symbol} miners connect. The miners themselves can be anywhere.</p>)}
        </div>
      )}
      <div className="px-4 py-3 border-t border-slate-700 text-xs text-slate-400 space-y-1">
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          {chains.map((c) => <span key={c.symbol} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 " style={{ background: COLORS[c.symbol], height: 2 }} />{c.name}</span>)}
        </p>
        <p>Zoom with the + and - buttons, a pinch, a double-click, or Ctrl and the mouse wheel. Drag to move.</p>
        <p>Lines group the pins of one chain; they are not measured connections. For privacy, places are shown only by state or region, at its middle point, never the town. Based on <a href="https://db-ip.com" target="_blank" rel="noreferrer" className="underline">IP Geolocation by DB-IP</a>.</p>
        {chains.some((c) => c.mining) && <p>Red icons are mining pool servers. A blockchain does not record where a miner is, so miners are listed by payout address and never placed on the map.</p>}
        {missing.length > 0 && <p>No public location: {missing.map((m) => `${m.n} ${m.c.symbol}`).join(', ')}. For privacy, WATTx, Bitnet, Ghost and nuChain nodes are shown only when they run in a data centre, never at someone's home.</p>}
        {chains.map((c) => c.nodesFrom && <p key={c.symbol}>{c.name} nodes come from the community's <a href={c.nodesFrom} target="_blank" rel="noreferrer" className="underline">public node list</a>: {`${c.nodes.length + (c.nodesUnplaced ?? 0)} online`}{c.nodesUnplaced ? `, ${c.nodesUnplaced} without a usable location` : ''}.</p>)}
      </div>
    </section>
  );
};

export default ValidatorMap;
