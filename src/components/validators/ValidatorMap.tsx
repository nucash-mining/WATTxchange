import React, { useMemo, useState } from 'react';
import { ChainFeed, ChainSymbol, COLORS, Validator, label } from '../../services/validatorFeed';
import { LAND, BORDERS } from './worldPath';

const W = 1000, H = 432;
const project = (lat: number, lon: number): [number, number] => [((lon + 180) * W) / 360, ((84 - lat) * W) / 360];

/** Zoom presets as x, y, width of the visible area (the aspect ratio stays fixed). */
const REGIONS: Record<string, [number, number, number]> = {
  World: [0, 0, W], Europe: [455, 40, 180], 'North America': [130, 70, 330], Asia: [640, 60, 330],
};

interface Pin { key: string; symbol: ChainSymbol; x: number; y: number; place: string; validators: Validator[]; nodes: number }

function pinsOf(c: ChainFeed): Pin[] {
  const at = new Map<string, Pin>();
  const pin = (l: { lat: number; lon: number; place: string }) => {
    const key = `${c.symbol}:${l.lat},${l.lon}`;
    let p = at.get(key);
    if (!p) { const [x, y] = project(l.lat, l.lon); at.set(key, (p = { key, symbol: c.symbol, x, y, place: l.place, validators: [], nodes: 0 })); }
    return p;
  };
  for (const v of c.validators) if (v.loc) pin(v.loc).validators.push(v);
  for (const n of c.nodes) pin(n).nodes++;
  return [...at.values()];
}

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

const ValidatorMap: React.FC<{ chains: ChainFeed[]; onPick: (symbol: ChainSymbol, v: Validator) => void }> = ({ chains, onPick }) => {
  const [region, setRegion] = useState('World');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const layers = useMemo(() => chains.map((c) => { const pins = pinsOf(c); return { c, pins, lines: links(pins) }; }), [chains]);
  const open = layers.flatMap((l) => l.pins).find((p) => p.key === openKey) ?? null;
  const [vx, vy, vw] = REGIONS[region];
  const k = vw / W; // keeps pins and lines the same size on screen at every zoom
  const missing = chains.map((c) => ({ c, n: c.validators.filter((v) => !v.loc).length })).filter((m) => m.n > 0);

  return (
    <section className="bg-slate-800/50 border border-slate-700 rounded-lg overflow-hidden" aria-label="Validator map">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-700">
        <h3 className="font-semibold">Validator map</h3>
        <div className="flex flex-wrap gap-1">
          {Object.keys(REGIONS).map((r) => (
            <button key={r} onClick={() => setRegion(r)} aria-pressed={region === r}
              className={`px-2.5 py-1 rounded text-xs ${region === r ? 'bg-slate-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-700'}`}>{r}</button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto bg-slate-900/60">
        <svg viewBox={`${vx} ${vy} ${vw} ${(vw * H) / W}`} className="block w-full min-w-[640px]" role="group" aria-label="World map of validator locations">
          <path d={LAND} fill="#1e293b" />
          <path d={BORDERS} fill="none" stroke="#334155" strokeWidth={0.6 * k} />
          {layers.map(({ c, lines }) => (
            <g key={c.symbol} stroke={COLORS[c.symbol]} strokeWidth={0.8 * k} opacity={0.35} fill="none">
              {lines.map(([a, b]) => <path key={a.key + b.key} d={`M${a.x} ${a.y}Q${(a.x + b.x) / 2} ${(a.y + b.y) / 2 - Math.hypot(a.x - b.x, a.y - b.y) * 0.15} ${b.x} ${b.y}`} />)}
            </g>
          ))}
          {layers.flatMap(({ pins }) => pins).sort((a, b) => b.validators.length - a.validators.length).map((p) => {
            const n = p.validators.length;
            const r = (n ? 3 + Math.min(6, Math.sqrt(n)) : 2.5) * k;
            const text = `${p.symbol}, ${p.place}: ${n ? `${n} validator${n > 1 ? 's' : ''}` : `${p.nodes} network node${p.nodes > 1 ? 's' : ''}`}`;
            const toggle = () => setOpenKey(p.key === openKey ? null : p.key);
            return (
              <circle key={p.key} cx={p.x} cy={p.y} r={r} role="button" tabIndex={0} aria-label={text}
                fill={n ? COLORS[p.symbol] : '#0f172a'} fillOpacity={n ? 0.85 : 0.6} stroke={p.key === openKey ? '#fff' : n ? '#0f172a' : COLORS[p.symbol]} strokeWidth={(p.key === openKey ? 2 : 1) * k}
                className="cursor-pointer focus:outline-none focus-visible:stroke-white"
                onClick={toggle} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}>
                <title>{text}</title>
              </circle>
            );
          })}
        </svg>
      </div>
      {open && (
        <div className="px-4 py-3 border-t border-slate-700 text-sm">
          <div className="flex justify-between gap-2 mb-2">
            <span className="font-medium">{open.place} <span className="text-slate-400">({open.symbol})</span></span>
            <button onClick={() => setOpenKey(null)} className="text-slate-400 hover:text-white">Close</button>
          </div>
          {open.validators.length ? (
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
              {open.validators.map((v) => (
                <button key={v.id} onClick={() => onPick(open.symbol, v)} className="px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-xs">
                  {label(v)} <span className="text-slate-400">#{v.rank}</span>
                </button>
              ))}
            </div>
          ) : <p className="text-slate-400">{open.nodes} connected network node{open.nodes > 1 ? 's' : ''}, not tied to a named validator.</p>}
        </div>
      )}
      <div className="px-4 py-3 border-t border-slate-700 text-xs text-slate-400 space-y-1">
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          {chains.map((c) => <span key={c.symbol} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: COLORS[c.symbol] }} />{c.name}</span>)}
          <span>Filled pin: validator. Ring: other network node.</span>
        </p>
        <p>Lines group the pins of one chain; they are not measured connections. Locations are approximate, from <a href="https://db-ip.com" target="_blank" rel="noreferrer" className="underline">IP Geolocation by DB-IP</a>.</p>
        {missing.length > 0 && <p>No public location: {missing.map((m) => `${m.n} ${m.c.symbol}`).join(', ')}.</p>}
      </div>
    </section>
  );
};

export default ValidatorMap;
