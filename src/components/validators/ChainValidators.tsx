import React, { useEffect, useMemo, useState } from 'react';
import { ChainFeed, ChainSymbol, Place, Validator, cleanName, isStale, label, short, uptimeBasis } from '../../services/validatorFeed';
import { MapPin } from 'lucide-react';
import DelegatePanel, { CopyButton } from './DelegatePanel';
import ValidatorMap from './ValidatorMap';

const PAGE = 50;
export const amount = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: n < 100 ? 2 : 0 });
export const pct = (n: number, dp = 1) => `${(n * 100).toFixed(dp)}%`;
export function ago(t: number | null): string {
  if (!t) return '';
  const s = Math.max(0, Date.now() / 1000 - t);
  return s < 60 ? `${Math.round(s)}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
}

const STATUS: Record<Validator['status'], [string, string]> = {
  active: ['Active', 'text-emerald-300 bg-emerald-500/15'], idle: ['Not staking', 'text-slate-300 bg-slate-500/20'],
  banned: ['Banned', 'text-red-300 bg-red-500/15'], jailed: ['Jailed', 'text-red-300 bg-red-500/15'],
};
const upColor = (u: number) => (u >= 0.99 ? 'bg-emerald-400' : u >= 0.9 ? 'bg-yellow-400' : 'bg-red-400');

export const Stat: React.FC<{ name: string; value: string }> = ({ name, value }) => (
  <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-3"><p className="text-xs text-slate-400">{name}</p><p className="text-lg font-semibold truncate">{value}</p></div>
);

const ChainValidators: React.FC<{ chain: ChainFeed; picked: string | null; onPick: (id: string | null) => void }> = ({ chain: c, picked, onPick }) => {
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [focus, setFocus] = useState<{ symbol: ChainSymbol; loc: Place } | null>(null);
  useEffect(() => { setQuery(''); setShown(PAGE); setFocus(null); }, [c.symbol]);
  const byId = useMemo(() => new Map(c.validators.map((v) => [v.id, v])), [c.validators]);
  const selected = picked ? byId.get(picked) ?? null : null;
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? c.validators.filter((v) => `${v.name ?? ''} ${v.address} ${v.id} ${v.loc?.place ?? ''}`.toLowerCase().includes(q)) : c.validators;
    // Keep the picked row visible even when it ranks below the current page.
    const page = list.slice(0, shown);
    return { page: selected && list.includes(selected) && !page.includes(selected) ? [selected, ...page] : page, total: list.length };
  }, [c.validators, query, shown, selected]);
  const active = c.validators.filter((v) => v.status === 'active').length;
  const utxo = c.symbol === 'WTX' || c.symbol === 'BITN' || c.symbol === 'GHOST';
  const fees = c.validators.some((v) => v.commission != null);
  const who = c.symbol === 'HTH' ? 'Masternodes' : utxo ? 'Staking addresses' : 'Validators';
  const actionable = c.symbol === 'WTX' || c.symbol === 'BZE' || c.symbol === 'NU';

  return (
    <div className="space-y-4">
      {isStale(c) && <p role="status" className="px-4 py-2 rounded-lg border border-yellow-500/40 bg-yellow-500/10 text-yellow-200 text-sm">These figures stopped updating at {new Date(c.updatedAt).toLocaleString()}.</p>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat name={`${who} active`} value={`${active} of ${c.validators.length}`} />
        <Stat name={c.symbol === 'HTH' ? 'Total collateral' : utxo ? 'Staked by these addresses' : 'Total staked'} value={`${amount(c.totalStaked)} ${c.symbol}`} />
        <Stat name="Latest block" value={c.height.toLocaleString()} />
        {c.apr != null ? <Stat name="Reward rate before commission" value={c.apr > 0 ? `${pct(c.apr)} a year` : 'None from inflation'} />
          : <Stat name="Stats cover" value={c.windowDays ? `Last ${c.windowDays} days` : `Since ${new Date(c.since ?? c.updatedAt).toLocaleDateString()}`} />}
      </div>

      <ValidatorMap key={c.symbol} chains={[c]} focus={focus} onPick={(_, v) => onPick(v.id)} />

      <div className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <section className="bg-slate-800/50 border border-slate-700 rounded-lg min-w-0" aria-label={who}>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-700">
            <h3 className="font-semibold">{who}</h3>
            <input value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} placeholder="Search name, address or place" aria-label="Search validators"
              className="bg-slate-900 border border-slate-600 rounded px-3 py-1.5 text-sm w-full sm:w-64" />
          </div>
          <div className="relative overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-400 text-left">
                <tr>
                  <th className="px-4 py-2 font-medium">Rank</th><th className="px-2 py-2 font-medium">{c.symbol === 'HTH' ? 'Payout address' : 'Validator'}</th>
                  <th className="px-2 py-2 font-medium text-right">{c.symbol === 'HTH' ? 'Collateral' : 'Stake'}</th>
                  <th className="px-2 py-2 font-medium" title={uptimeBasis(c)}><span className="underline decoration-dotted cursor-help">Uptime</span></th>
                  {utxo && <th className="px-2 py-2 font-medium text-right" title="Blocks won in the period, and how that compares with what the stake should win (100% is as expected)."><span className="underline decoration-dotted cursor-help">Blocks</span></th>}
                  {fees && <th className="px-2 py-2 font-medium text-right">Commission</th>}
                  <th className="px-2 py-2 font-medium">Last {c.symbol === 'HTH' ? 'paid' : 'block'}</th><th className="px-2 py-2 font-medium">Status</th>
                  {actionable && <th className="px-4 py-2"><span className="sr-only">Delegate</span></th>}
                </tr>
              </thead>
              <tbody>
                {rows.page.map((v) => (
                  <tr key={v.id} className={`border-t border-slate-700/60 ${v.id === picked ? 'bg-blue-500/15' : 'hover:bg-slate-700/30'}`}>
                    <td className="px-4 py-2 font-mono text-slate-300">{v.rank}</td>
                    <td className="px-2 py-2">
                      {v.name && <div className="font-medium whitespace-nowrap">{v.website ? <a href={v.website} target="_blank" rel="noreferrer nofollow" className="hover:underline">{cleanName(v.name)}</a> : cleanName(v.name)}</div>}
                      <div className="flex items-center gap-1 text-slate-400"><span className="font-mono text-xs whitespace-nowrap" title={v.address}>{short(v.address)}</span><CopyButton text={v.address} what="address" /></div>
                      {v.loc && <button onClick={() => setFocus({ symbol: c.symbol, loc: v.loc! })} title="Zoom to this place on the map" className="flex items-center gap-1 text-xs text-slate-400 hover:text-white whitespace-nowrap"><MapPin size={12} />{v.loc.place}</button>}
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap"><div className="font-mono">{amount(v.stake)}</div><div className="text-xs text-slate-400">{pct(v.share, 2)} of total{v.delegators ? `, ${v.delegators} delegator${v.delegators > 1 ? 's' : ''}` : ''}</div></td>
                    <td className="px-2 py-2">{v.uptime == null ? <span className="text-slate-500">Unknown</span> : (
                      <div className="w-20"><div className="font-mono">{pct(v.uptime, 2)}</div><div className="h-1 rounded bg-slate-700 mt-1"><div className={`h-1 rounded ${upColor(v.uptime)}`} style={{ width: pct(v.uptime) }} /></div></div>)}</td>
                    {utxo && <td className="px-2 py-2 text-right whitespace-nowrap"><div className="font-mono">{v.blocks}</div>{v.blockRate != null && <div className="text-xs text-slate-400">{pct(v.blockRate, 0)}</div>}</td>}
                    {fees && <td className="px-2 py-2 text-right font-mono">{v.commission != null ? pct(v.commission) : '-'}</td>}
                    <td className="px-2 py-2 whitespace-nowrap text-slate-300">{v.lastBlock ? <><div className="font-mono text-xs">{v.lastBlock.height.toLocaleString()}</div><div className="text-xs text-slate-400">{v.lastBlock.time ? ago(v.lastBlock.time) : `${(c.height - v.lastBlock.height).toLocaleString()} blocks ago`}</div></> : <span className="text-slate-500">Not recently</span>}</td>
                    <td className="px-2 py-2"><span className={`px-2 py-0.5 rounded text-xs whitespace-nowrap ${STATUS[v.status][1]}`}>{STATUS[v.status][0]}</span></td>
                    {actionable && <td className="px-4 py-2 text-right"><button onClick={() => onPick(v.id === picked ? null : v.id)} aria-pressed={v.id === picked} aria-label={`Choose ${label(v)}`} className={`px-3 py-1 rounded text-xs font-medium ${v.id === picked ? 'bg-blue-600' : 'bg-slate-700 hover:bg-slate-600'}`}>{v.id === picked ? 'Chosen' : 'Choose'}</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.total && <p className="px-4 py-6 text-sm text-slate-400">Nothing matches "{query}".</p>}
          </div>
          {rows.total > shown && <button onClick={() => setShown(shown + PAGE)} className="w-full py-2 border-t border-slate-700 text-sm text-slate-300 hover:bg-slate-700/40">Show more ({rows.total - shown} left)</button>}
          <p className="px-4 py-3 border-t border-slate-700 text-xs text-slate-400">Uptime: {uptimeBasis(c)}</p>
        </section>

        <div className="space-y-4">
          <DelegatePanel symbol={c.symbol} validator={selected} />
          <section className="bg-slate-800/50 border border-slate-700 rounded-lg" aria-label="Latest blocks">
            <h3 className="font-semibold px-4 py-3 border-b border-slate-700">Latest blocks</h3>
            <ul className="divide-y divide-slate-700/60 text-sm">
              {c.recent.map((b) => {
                const v = b.by ? byId.get(b.by) : undefined;
                return (
                  <li key={b.height} className="flex items-center justify-between gap-2 px-4 py-2">
                    <span className="font-mono text-xs">{b.height.toLocaleString()}</span>
                    {b.by ? <button onClick={() => onPick(b.by)} className="truncate text-blue-300 hover:underline text-xs" title={b.by}>{c.symbol === 'HTH' && 'paid '}{v ? label(v) : short(b.by)}</button> : <span className="text-xs text-slate-400">{utxo ? 'Mined' : 'Unknown'}</span>}
                    <span className="text-xs text-slate-400 whitespace-nowrap">{ago(b.time)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
};

export default ChainValidators;
