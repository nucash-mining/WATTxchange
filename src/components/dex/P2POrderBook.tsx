import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Users, Copy, X, Info } from 'lucide-react';
import { mm2Service } from '../../services/mm2Service';
import { walletService } from '../../services/walletService';
import { WATTXCHANGE_COINS } from '../../config/mm2Coins';
import { tradeableCoins } from '../../config/nodeEndpoints';
import { explain } from '../../services/valueTrade';
import { toDecimal } from '../../services/fillPlanner';

/**
 * P2P order book: every resting order people have posted for a pair, from two
 * places, side by side:
 *  - Atomic swap (kdf) maker orders on the WATTxchange P2P network — trustless
 *    HTLC swaps between two wallets, taken right here.
 *  - PartyBot escrow offers (Discord /trade) — custodial escrow, taken in
 *    Discord with the quoted command.
 * Signed-in users can post their own asks/bids (kdf maker orders) and cancel them.
 */

const PARTYBOT_API = (import.meta.env.VITE_PARTYBOT_API as string | undefined) || 'https://partybot-api.wattxchange.app';

/** Coins people trade on PartyBot/elsewhere that have no trustless browser swap. */
const NO_ATOMIC: Record<string, string> = {
  XMR: 'Monero has no HTLC script, so the swap engine cannot trade it trustlessly. Use PartyBot escrow or the Monero bridge.',
  BZE: 'BeeZee (Cosmos) has no HTLC module the swap engine can use. Trade it on Osmosis from the nuChain tab, or via PartyBot escrow.',
  VDL: 'Vidulum (Cosmos) has no HTLC module the swap engine can use. Trade it on Osmosis from the nuChain tab, or via PartyBot escrow.',
};

type Row = {
  venue: 'atomic' | 'partybot';
  side: 'ask' | 'bid';
  price: number;          // rel per 1 base
  volume: number;         // base amount
  id: string;
  mine?: boolean;
  take?: string;          // PartyBot command
  exact?: { numer: string; denom: string }; // price as the engine holds it
  min?: number;           // smallest fill, in base
  expires?: number;
};

type PbOrder = { id: number; sell: { coin: string; amount: string }; buy: { coin: string; amount: string }; expires: number; take: string };

const fmt = (n: number, d = 8) => (Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: d }) : '-');

const P2POrderBook: React.FC<{ initialBase?: string; initialRel?: string }> = ({ initialBase, initialRel }) => {
  const swappable = useMemo(() => new Set(tradeableCoins()), []);
  const [base, setBase] = useState(initialBase || 'WTX');
  const [rel, setRel] = useState(initialRel || 'ALT');
  const coins = useMemo(() => [...new Set([...WATTXCHANGE_COINS.map(c => c.coin), ...Object.keys(NO_ATOMIC), base, rel])].sort(), [base, rel]);
  useEffect(() => { if (initialBase && initialRel) { setBase(initialBase); setRel(initialRel); } }, [initialBase, initialRel]);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState('');
  const [pbState, setPbState] = useState<'ok' | 'down' | 'idle'>('idle');
  const [side, setSide] = useState<'sell' | 'buy'>('sell');
  const [price, setPrice] = useState('');
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState('');
  const [taking, setTaking] = useState<{ id: string; amount: string } | null>(null);

  const atomicOk = swappable.has(base) && swappable.has(rel);

  const load = useCallback(async () => {
    if (base === rel) return;
    setLoading(true); setNote('');
    const out: Row[] = [];
    // PartyBot escrow offers
    try {
      const j: { orders: PbOrder[] } = await fetch(`${PARTYBOT_API}/orders?base=${base}&rel=${rel}`).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
      for (const o of j.orders) {
        const pairOk = (o.sell.coin === base && o.buy.coin === rel) || (o.sell.coin === rel && o.buy.coin === base);
        if (!pairOk) continue;
        const sa = Number(o.sell.amount), ba = Number(o.buy.amount);
        if (o.sell.coin === base) out.push({ venue: 'partybot', side: 'ask', price: ba / sa, volume: sa, id: `pb-${o.id}`, take: o.take, expires: o.expires });
        else out.push({ venue: 'partybot', side: 'bid', price: sa / ba, volume: ba, id: `pb-${o.id}`, take: o.take, expires: o.expires });
      }
      setPbState('ok');
    } catch { setPbState('down'); }
    // Atomic swap maker orders
    if (atomicOk && !walletService.getMnemonic()) {
      setNote('Sign in on the Wallet tab to see atomic swap orders. The swap engine runs in your browser on your own wallet.');
    } else if (atomicOk) {
      const ob = await mm2Service.getOrderbook(base, rel).catch(() => null);
      type E = { price: string; max_volume?: string; base_max_volume?: string; maxvolume?: string; uuid: string; is_mine?: boolean; price_fraction?: Row['exact']; base_min_volume?: string };
      const more = (e: E) => ({ exact: e.price_fraction, min: e.base_min_volume ? Number(e.base_min_volume) : undefined });
      const vol = (e: E, isBid: boolean) => {
        if (e.base_max_volume) return Number(e.base_max_volume);
        const v = Number(e.max_volume ?? e.maxvolume ?? 0);
        return isBid ? v / Number(e.price) : v;   // legacy bids quote volume in rel
      };
      for (const e of (ob?.asks ?? []) as unknown as E[]) out.push({ venue: 'atomic', side: 'ask', price: Number(e.price), volume: vol(e, false), id: e.uuid, mine: e.is_mine, ...more(e) });
      for (const e of (ob?.bids ?? []) as unknown as E[]) out.push({ venue: 'atomic', side: 'bid', price: Number(e.price), volume: vol(e, true), id: e.uuid, mine: e.is_mine, ...more(e) });
      if (!ob) setNote('Swap engine not connected yet — atomic orders appear once it boots (it runs in your browser).');
    } else {
      const why = NO_ATOMIC[base] || NO_ATOMIC[rel];
      setNote(why || `${!swappable.has(base) ? base : rel} is not tradeable on the swap engine yet (no WSS electrum or no swap contract on its chain). PartyBot escrow offers still show here.`);
    }
    setRows(out);
    setLoading(false);
  }, [base, rel, atomicOk, swappable]);

  useEffect(() => { void load(); const t = setInterval(() => void load(), 20000); return () => clearInterval(t); }, [load]);

  const asks = rows.filter(r => r.side === 'ask').sort((a, b) => a.price - b.price);
  const bids = rows.filter(r => r.side === 'bid').sort((a, b) => b.price - a.price);
  const spread = asks.length && bids.length ? ((asks[0].price - bids[0].price) / asks[0].price) * 100 : null;

  const requireLogin = () => {
    if (!walletService.getMnemonic()) { setMsg('Sign in on the Wallet tab first: the swap engine must use your own seed so your funds are recoverable.'); return false; }
    return true;
  };

  const post = async () => {
    setMsg('');
    if (!atomicOk) { setMsg('This pair cannot be posted as an atomic swap order.'); return; }
    if (!requireLogin()) return;
    const p = Number(price), a = Number(amount);
    if (!(p > 0) || !(a > 0)) { setMsg('Enter a price and an amount.'); return; }
    try {
      setMsg(`Enabling ${base} and ${rel}…`);
      await mm2Service.enableCoinAuto(base);
      await mm2Service.enableCoinAuto(rel);
      setMsg('Posting your order to the P2P network…');
      // An ask sells `a` base at `p` rel each. A bid sells `a*p` rel for base at 1/p.
      const order = side === 'sell'
        ? await mm2Service.setPrice(base, rel, String(p), String(a), { cancelPrevious: false })
        : await mm2Service.setPrice(rel, base, String(1 / p), String(a * p), { cancelPrevious: false });
      setMsg(order ? `Order posted (${order.uuid.slice(0, 8)}). It stays live while this page is open — the swap engine runs in your browser.` : 'The engine rejected the order (check your balance and that both coins are enabled).');
      void load();
    } catch (e) { setMsg(`Could not post: ${(e as Error).message}`); }
  };

  const take = async (r: Row) => {
    setMsg('');
    if (r.venue === 'partybot') { void navigator.clipboard?.writeText(r.take || ''); setMsg(`Copied "${r.take}". Run it in any Discord server with PartyBot to take this escrow offer.`); return; }
    if (!requireLogin()) return;
    const n = Number(taking?.amount);
    if (!(n > 0) || n > r.volume) { setMsg(`Enter an amount up to ${fmt(r.volume)} ${base}.`); return; }
    if (r.min && n < r.min) { setMsg(`The smallest fill for this order is ${fmt(r.min)} ${base}.`); return; }
    try {
      setMsg('Contacting the other wallet…');
      await mm2Service.enableCoinAuto(base); await mm2Service.enableCoinAuto(rel);
      // Take this exact order or nothing: an unmatched request must not turn into a resting order.
      const res = await mm2Service.request<{ result: { uuid: string } }>(r.side === 'ask' ? 'buy' : 'sell', {
        base, rel, volume: toDecimal(n), price: r.exact ?? toDecimal(r.price, 18),
        order_type: { type: 'FillOrKill' }, match_by: { type: 'Orders', data: [r.id] },
      });
      setTaking(null);
      setMsg(`Swap requested (${res.result.uuid.slice(0, 8)}). If the other wallet is online it starts within 30 seconds. Keep this tab open until it completes; progress is on the Atomic Swap tab.`);
    } catch (e) { setMsg(`Could not start the swap: ${explain(e)}`); }
  };

  const cancel = async (r: Row) => {
    const ok = await mm2Service.cancelOrder(r.id).catch(() => false);
    setMsg(ok ? 'Order cancelled.' : 'Could not cancel that order.');
    void load();
  };

  const rowView = (r: Row) => (
    <tr key={r.id} className="border-t border-gray-800/60">
      <td className={`px-2 py-1 font-mono ${r.side === 'ask' ? 'text-red-300' : 'text-emerald-300'}`}>{fmt(r.price)}</td>
      <td className="px-2 py-1 font-mono text-right">{fmt(r.volume, 6)}</td>
      <td className="px-2 py-1 font-mono text-right text-gray-400">{fmt(r.price * r.volume, 6)}</td>
      <td className="px-2 py-1">
        <span className={`text-[10px] px-1.5 py-0.5 rounded ${r.venue === 'atomic' ? 'bg-yellow-500/15 text-yellow-300' : 'bg-indigo-500/15 text-indigo-300'}`}>{r.venue === 'atomic' ? 'Atomic swap' : 'PartyBot escrow'}</span>
      </td>
      <td className="px-2 py-1 text-right">
        {r.mine ? <button onClick={() => void cancel(r)} className="text-gray-400 hover:text-white inline-flex items-center gap-1"><X className="w-3 h-3" />Cancel</button>
          : taking?.id === r.id ? <span className="inline-flex items-center gap-1">
              <input autoFocus aria-label={`Amount of ${base}`} value={taking.amount} onChange={e => setTaking({ id: r.id, amount: e.target.value })} inputMode="decimal" className="w-24 bg-gray-800 border border-gray-700 rounded px-1.5 py-0.5 text-white" />
              <button onClick={() => void take(r)} className="text-yellow-300 hover:text-yellow-200">Confirm</button>
              <button onClick={() => setTaking(null)} aria-label="Back" className="text-gray-400 hover:text-white"><X className="w-3 h-3" /></button>
            </span>
          : <button onClick={() => r.venue === 'partybot' ? void take(r) : setTaking({ id: r.id, amount: toDecimal(r.volume) })} className="text-yellow-300 hover:text-yellow-200 inline-flex items-center gap-1">{r.venue === 'partybot' && <Copy className="w-3 h-3" />}{r.side === 'ask' ? 'Buy' : 'Sell'}</button>}
      </td>
    </tr>
  );

  const table = (title: string, list: Row[]) => (
    <div className="min-w-0">
      <div className="text-xs text-gray-400 mb-1">{title} ({list.length})</div>
      <table className="w-full text-xs">
        <thead className="text-gray-500"><tr>
          <th className="text-left px-2 font-normal">Price ({rel})</th><th className="text-right px-2 font-normal">Amount ({base})</th>
          <th className="text-right px-2 font-normal">Total ({rel})</th><th className="text-left px-2 font-normal">Venue</th><th />
        </tr></thead>
        <tbody>{list.length ? list.map(rowView) : <tr><td colSpan={5} className="px-2 py-3 text-gray-500">No orders yet. Post the first one.</td></tr>}</tbody>
      </table>
    </div>
  );

  return (
    <div className="bg-gray-900/60 border border-gray-800 rounded-lg p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-yellow-400" />
          <h2 className="font-semibold">P2P order book</h2>
          <span className="text-xs text-gray-400">atomic swaps + PartyBot escrow {pbState === 'down' && '(PartyBot feed offline)'}</span>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <select value={base} onChange={e => setBase(e.target.value)} className="bg-gray-800 border border-gray-700 rounded px-2 py-1">{coins.map(c => <option key={c}>{c}</option>)}</select>
          <span className="text-gray-500">/</span>
          <select value={rel} onChange={e => setRel(e.target.value)} className="bg-gray-800 border border-gray-700 rounded px-2 py-1">{coins.map(c => <option key={c}>{c}</option>)}</select>
          <button onClick={() => void load()} className="p-1.5 rounded bg-gray-800 hover:bg-gray-700"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>
      </div>
      {note && <div className="text-xs text-amber-200 flex gap-1.5"><Info className="w-4 h-4 flex-shrink-0" />{note}</div>}
      <div className="grid md:grid-cols-2 gap-4">
        {table(`Asks: selling ${base}`, asks)}
        {table(`Bids: buying ${base}`, bids)}
      </div>
      {spread !== null && <div className="text-xs text-gray-400">Best ask {fmt(asks[0].price)} · best bid {fmt(bids[0].price)} · spread {spread.toFixed(2)}%</div>}

      <div className="border-t border-gray-800 pt-3 flex flex-wrap items-end gap-2 text-sm">
        <div className="flex rounded overflow-hidden border border-gray-700">
          <button onClick={() => setSide('sell')} className={`px-3 py-1.5 ${side === 'sell' ? 'bg-red-500/30 text-red-200' : 'bg-gray-800 text-gray-400'}`}>Ask (sell {base})</button>
          <button onClick={() => setSide('buy')} className={`px-3 py-1.5 ${side === 'buy' ? 'bg-emerald-500/30 text-emerald-200' : 'bg-gray-800 text-gray-400'}`}>Bid (buy {base})</button>
        </div>
        <label className="flex flex-col text-xs text-gray-400">Price ({rel} per {base})
          <input value={price} onChange={e => setPrice(e.target.value)} inputMode="decimal" className="bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white w-40" /></label>
        <label className="flex flex-col text-xs text-gray-400">Amount ({base})
          <input value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" className="bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white w-40" /></label>
        <button disabled={!atomicOk} onClick={() => void post()} className="bg-yellow-500 hover:bg-yellow-400 disabled:opacity-40 text-black font-semibold px-4 py-1.5 rounded">Post order</button>
        {Number(price) > 0 && Number(amount) > 0 && <span className="text-xs text-gray-400">Total {fmt(Number(price) * Number(amount))} {rel}</span>}
      </div>
      {msg && <div className="text-sm text-gray-200">{msg}</div>}
    </div>
  );
};

export default P2POrderBook;
