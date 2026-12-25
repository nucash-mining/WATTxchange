import React, { useEffect, useMemo, useState } from 'react';
import { Layers, X } from 'lucide-react';
import { walletService } from '../../services/walletService';
import { tradeableCoins } from '../../config/nodeEndpoints';
import { floor8, planFill, type FillOrder, type FillPlan } from '../../services/fillPlanner';
import {
  cancelOffer, explain, findOrders, hasMarketPrice, marketPrices, postOffer, runPlan, spendable, watchOffers,
  type LegResult, type Offer, type Value,
} from '../../services/valueTrade';

/**
 * Trade by value: buy a coin from everyone selling it and pay with any coins you
 * hold, or sell a coin for whichever coins you're willing to accept.
 */

const input = 'bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white';
const label = 'flex flex-col gap-0.5 text-xs text-gray-400';
const primary = 'bg-yellow-500 hover:bg-yellow-400 disabled:opacity-40 text-black font-semibold px-4 py-1.5 rounded text-sm';
const fmt = (n: number, d = 8) => n.toLocaleString(undefined, { maximumFractionDigits: d });
const money = (n: number) => n.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: n < 1 ? 8 : 2 });
const optional = (s: string): number | undefined => (Number(s) > 0 ? Number(s) : undefined);
const SIGN_IN = 'Sign in on the Wallet tab first, so swaps use your own wallet and your funds stay recoverable.';

const CoinSelect: React.FC<{ coins: string[]; value: string; onChange: (c: string) => void }> = ({ coins, value, onChange }) => (
  <select value={value} onChange={(e) => onChange(e.target.value)} className={input}>
    {coins.map((c) => <option key={c}>{c}</option>)}
  </select>
);

const Buy: React.FC<{ coins: string[] }> = ({ coins }) => {
  const [coin, setCoin] = useState('WTX');
  const [amount, setAmount] = useState('');
  const [limit, setLimit] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [found, setFound] = useState<{ orders: FillOrder[]; have: Record<string, number>; market: Record<string, number> } | null>(null);
  /** Dollar values the user gives for coins without a market price. */
  const [values, setValues] = useState<Record<string, string>>({});
  const [results, setResults] = useState<LegResult[]>([]);

  const reset = () => { setFound(null); setResults([]); setMsg(''); };
  const payCoins = useMemo(() => [...new Set(found?.orders.map((o) => o.payCoin) ?? [])], [found]);
  const unpriced = payCoins.filter((c) => !found?.market[c] && (found?.have[c] ?? 0) > 0);

  const plan: FillPlan | null = useMemo(() => {
    if (!found || !(Number(amount) > 0)) return null;
    const usd = { ...found.market };
    for (const [c, v] of Object.entries(values)) if (!usd[c] && Number(v) > 0) usd[c] = Number(v);
    return planFill(found.orders, Number(amount), found.have, usd, optional(limit));
  }, [found, amount, limit, values]);

  const search = async () => {
    reset();
    if (!walletService.getMnemonic()) { setMsg(SIGN_IN); return; }
    if (!(Number(amount) > 0)) { setMsg(`Enter how much ${coin} you want.`); return; }
    setBusy(true);
    try {
      setMsg(`Looking for everyone selling ${coin}…`);
      const orders = (await findOrders(coin)).filter((o) => coins.includes(o.payCoin));
      if (!orders.length) { setMsg(`Nobody is selling ${coin} right now.`); return; }
      setMsg('Checking what you can pay with…');
      const [have, market] = await Promise.all([
        spendable([...new Set(orders.map((o) => o.payCoin))]),
        marketPrices().catch(() => ({} as Record<string, number>)),
      ]);
      setFound({ orders, have, market }); setMsg('');
    } catch (e) { setMsg(`Could not search: ${explain(e)}`); } finally { setBusy(false); }
  };

  const fill = async () => {
    if (!plan?.legs.length) return;
    setBusy(true); setResults([]);
    try {
      const done = await runPlan(coin, plan.legs, setMsg);
      const started = done.filter((r) => r.ok).length;
      setResults(done); setFound(null);
      setMsg(`${started} of ${done.length} swaps started.${started ? ' Keep this tab open until they finish. Progress is on the Atomic Swap tab.' : ''}`);
    } catch (e) { setMsg(`Could not start: ${explain(e)}`); } finally { setBusy(false); }
  };

  const reasons = [...new Set(plan?.skipped.map((s) => s.reason) ?? [])];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className={label}>Buy<CoinSelect coins={coins} value={coin} onChange={(c) => { setCoin(c); reset(); }} /></label>
        <label className={label}>Amount<input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={`${input} w-36`} /></label>
        <label className={label}>Most to pay per {coin}, in $ (optional)<input value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" className={`${input} w-44`} /></label>
        <button disabled={busy} onClick={() => void search()} className={primary}>Find orders</button>
      </div>
      {found && unpriced.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <span className="text-xs text-gray-400 max-w-xs">These coins have no market price. Say what they're worth to you to pay with them:</span>
          {unpriced.map((c) => (
            <label key={c} className={label}>1 {c} in $<input value={values[c] ?? ''} onChange={(e) => setValues({ ...values, [c]: e.target.value })} inputMode="decimal" className={`${input} w-28`} /></label>
          ))}
        </div>
      )}
      {plan && (
        <div className="space-y-2">
          {plan.legs.length > 0 && (
            <table className="w-full text-xs">
              <thead className="text-gray-500"><tr>
                <th className="text-left px-2 font-normal">You pay</th><th className="text-right px-2 font-normal">You get</th>
                <th className="text-right px-2 font-normal">Per {coin}</th><th className="text-right px-2 font-normal">Value</th>
              </tr></thead>
              <tbody>{plan.legs.map((l) => (
                <tr key={l.order.uuid} className="border-t border-gray-800/60 font-mono">
                  <td className="px-2 py-1">{fmt(l.pay)} {l.order.payCoin}</td><td className="px-2 py-1 text-right">{fmt(l.amount)} {coin}</td>
                  <td className="px-2 py-1 text-right text-gray-400">{money(l.usd / l.amount)}</td><td className="px-2 py-1 text-right">{money(l.usd)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          <div className="text-sm">
            {plan.legs.length ? `Fills ${fmt(plan.filled)} of ${fmt(floor8(Number(amount)))} ${coin} for about ${money(plan.usd)}, plus network and trading fees.` : 'None of the orders can be filled with what you hold.'}
          </div>
          {reasons.length > 0 && <div className="text-xs text-gray-400">Orders left out: {reasons.join('; ')}.</div>}
          {plan.legs.length > 1 && <div className="text-xs text-gray-400">Each line is its own swap with a different seller. If one fails, the others still go through.</div>}
          {plan.legs.length > 0 && <button disabled={busy} onClick={() => void fill()} className={primary}>Swap now</button>}
        </div>
      )}
      {msg && <div className="text-sm text-gray-200" role="status">{msg}</div>}
      {results.map((r) => (
        <div key={r.leg.order.uuid} className={`text-xs ${r.ok ? 'text-emerald-300' : 'text-amber-200'}`}>{fmt(r.leg.pay)} {r.leg.order.payCoin} for {fmt(r.leg.amount)} {coin}: {r.message}</div>
      ))}
    </div>
  );
};

const Sell: React.FC<{ coins: string[] }> = ({ coins }) => {
  const [coin, setCoin] = useState('WTX');
  const [amount, setAmount] = useState('');
  const [fixed, setFixed] = useState('');
  const [pct, setPct] = useState('0');
  const [min, setMin] = useState('');
  const [accept, setAccept] = useState<string[]>(['LTC', 'BTC', 'DOGE']);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [offers, setOffers] = useState<Offer[]>([]);
  useEffect(() => watchOffers(setOffers), []);

  const market = hasMarketPrice(coin);
  const chosen = accept.filter((c) => c !== coin);
  const toggle = (c: string) => setAccept((a) => (a.includes(c) ? a.filter((x) => x !== c) : [...a, c]));

  const post = async () => {
    setMsg('');
    if (!walletService.getMnemonic()) { setMsg(SIGN_IN); return; }
    if (!(Number(amount) > 0)) { setMsg(`Enter how much ${coin} to sell.`); return; }
    const byMarket = market && !optional(fixed);
    if (byMarket && !(Number(pct) > -50 && Number(pct) < 1000)) { setMsg('Enter a percentage above the market, such as 1.'); return; }
    if (!byMarket && !optional(fixed)) { setMsg(`Enter what one ${coin} is worth in dollars.`); return; }
    if (!chosen.length) { setMsg('Choose at least one coin to accept.'); return; }
    const missing = chosen.filter((c) => !hasMarketPrice(c) && !optional(values[c] ?? ''));
    if (missing.length) { setMsg(`Enter a dollar value for ${missing.join(', ')}.`); return; }
    const value: Value = byMarket ? { marketPct: Number(pct) } : { fixed: Number(fixed) };
    setBusy(true);
    try {
      const r = await postOffer(coin, Number(amount), value,
        chosen.map((c) => ({ coin: c, value: hasMarketPrice(c) ? { marketPct: 0 } : { fixed: Number(values[c]) } })), optional(min), setMsg);
      setMsg([r.posted ? `Your offer is up in ${r.posted} ${r.posted === 1 ? 'coin' : 'coins'}. It lasts while this page is open.` : 'Your offer was not posted.',
        ...r.failed.map((f) => `${f.coin}: ${f.reason}.`)].join(' '));
    } catch (e) { setMsg(`Could not post: ${explain(e)}`); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className={label}>Sell<CoinSelect coins={coins} value={coin} onChange={(c) => { setCoin(c); setFixed(''); setMsg(''); }} /></label>
        <label className={label}>Amount<input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={`${input} w-36`} /></label>
        <label className={label}>{market ? `$ per ${coin} (blank follows the market)` : `$ per ${coin}`}<input value={fixed} onChange={(e) => setFixed(e.target.value)} inputMode="decimal" className={`${input} w-52`} /></label>
        {market && !optional(fixed) && <label className={label}>% above market<input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" className={`${input} w-28`} /></label>}
        <label className={label}>Smallest fill (optional)<input value={min} onChange={(e) => setMin(e.target.value)} inputMode="decimal" className={`${input} w-36`} /></label>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-xs text-gray-400 mb-1">Accept any of these coins. Their market prices update every minute.</legend>
        <div className="flex flex-wrap gap-1.5">
          {coins.filter((c) => c !== coin).map((c) => (
            <button key={c} type="button" aria-pressed={accept.includes(c)} onClick={() => toggle(c)}
              className={`text-xs px-2 py-1 rounded border ${accept.includes(c) ? 'bg-yellow-500/15 border-yellow-500/40 text-yellow-200' : 'bg-gray-800 border-gray-700 text-gray-400 hover:text-white'}`}>{c}</button>
          ))}
        </div>
      </fieldset>
      {chosen.some((c) => !hasMarketPrice(c)) && (
        <div className="flex flex-wrap items-end gap-2">
          <span className="text-xs text-gray-400 max-w-xs">These have no reliable market price. Say what they're worth to you:</span>
          {chosen.filter((c) => !hasMarketPrice(c)).map((c) => (
            <label key={c} className={label}>1 {c} in $<input value={values[c] ?? ''} onChange={(e) => setValues({ ...values, [c]: e.target.value })} inputMode="decimal" className={`${input} w-28`} /></label>
          ))}
        </div>
      )}
      <button disabled={busy} onClick={() => void post()} className={primary}>Post offer</button>
      {msg && <div className="text-sm text-gray-200" role="status">{msg}</div>}
      {offers.map((o) => (
        <div key={o.id} className="border border-gray-800 rounded p-2 text-xs space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm">Selling up to {fmt(o.amount)} {o.sell}</span>
            <button onClick={() => void cancelOffer(o.id)} className="text-gray-400 hover:text-white inline-flex items-center gap-1"><X className="w-3 h-3" />Cancel offer</button>
          </div>
          <div className="font-mono text-gray-400">{o.orders.map((x) => `${x.price.toLocaleString(undefined, { maximumSignificantDigits: 5 })} ${x.coin}`).join(' · ')} per {o.sell}</div>
          {o.note && <div className="text-amber-200">{o.note}</div>}
        </div>
      ))}
    </div>
  );
};

const ValueTradePanel: React.FC = () => {
  const [mode, setMode] = useState<'buy' | 'sell'>('buy');
  const coins = useMemo(() => tradeableCoins().sort(), []);
  const tab = (m: 'buy' | 'sell', text: string) => (
    <button onClick={() => setMode(m)} aria-pressed={mode === m} className={`px-3 py-1.5 text-sm ${mode === m ? 'bg-yellow-500/20 text-yellow-200' : 'bg-gray-800 text-gray-400'}`}>{text}</button>
  );
  return (
    <div className="bg-gray-900/60 border border-gray-800 rounded-lg p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Layers className="w-4 h-4 text-yellow-400" /><h2 className="font-semibold">Trade with any coin</h2></div>
        <div className="flex rounded overflow-hidden border border-gray-700">{tab('buy', 'Pay with any coin')}{tab('sell', 'Sell for any coin')}</div>
      </div>
      {/* Both stay mounted so a posted offer or a running purchase survives switching tabs. */}
      <div hidden={mode !== 'buy'}><Buy coins={coins} /></div>
      <div hidden={mode !== 'sell'}><Sell coins={coins} /></div>
    </div>
  );
};

export default ValueTradePanel;
