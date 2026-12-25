/**
 * Trading by value instead of by pair, on the atomic-swap engine:
 *  - postOffer: sell a coin for any of several others. One maker order is posted per
 *    accepted coin, all backed by the same balance. When one is filled the engine
 *    shrinks or cancels the rest, so the balance can't be sold twice.
 *  - findOrders / runPlan: buy a coin from everyone selling it, whatever they accept,
 *    paying with whichever coins you hold.
 * Every fill is a single direct swap between two wallets.
 */
import { mm2Service, TRACKED_OFFERS_KEY } from './mm2Service';
import { agreedPrice, crossPrice, toDecimal, type FillLeg, type FillOrder } from './fillPlanner';

/** Coins with a dependable market price: [CoinGecko id, Coinbase symbol]. */
const MARKET: Record<string, [string, string]> = {
  BTC: ['bitcoin', 'BTC'], LTC: ['litecoin', 'LTC'], DOGE: ['dogecoin', 'DOGE'], ETH: ['ethereum', 'ETH'],
  BNB: ['binancecoin', 'BNB'], MATIC: ['polygon-ecosystem-token', 'POL'], AVAX: ['avalanche-2', 'AVAX'],
  BCH: ['bitcoin-cash', 'BCH'], DASH: ['dash', 'DASH'], ZEC: ['zcash', 'ZEC'],
  'USDT-ERC20': ['tether', 'USDT'], 'USDT-PLG20': ['tether', 'USDT'], 'USDT-BEP20': ['tether', 'USDT'],
  'USDC-ERC20': ['usd-coin', 'USDC'], 'USDC-PLG20': ['usd-coin', 'USDC'], 'USDC-BEP20': ['usd-coin', 'USDC'],
};
const REFRESH_MS = 60_000;
/** Offers are cancelled once their market price is older than this. */
const STALE_MS = 5 * 60_000;
/** Re-price only when the market has moved at least this much. */
const DRIFT = 0.0025;

export const hasMarketPrice = (coin: string): boolean => coin in MARKET;

let cache: { at: number; usd: Record<string, number> } = { at: 0, usd: {} };

/** Dollar prices that CoinGecko and Coinbase agree on. Throws if either is unavailable. */
export async function marketPrices(maxAgeMs = 45_000): Promise<Record<string, number>> {
  if (Date.now() - cache.at < maxAgeMs) return cache.usd;
  const get = async (url: string) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`price source answered ${r.status}`);
    return r.json();
  };
  const ids = [...new Set(Object.values(MARKET).map((m) => m[0]))].join(',');
  const [gecko, coinbase] = await Promise.all([
    get(`https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_last_updated_at=true`),
    get('https://api.coinbase.com/v2/exchange-rates?currency=USD'),
  ]);
  const usd: Record<string, number> = {};
  for (const [coin, [id, symbol]] of Object.entries(MARKET)) {
    const g = gecko[id];
    const fresh = g && Date.now() / 1000 - g.last_updated_at < 1800;
    const price = agreedPrice(fresh ? g.usd : undefined, 1 / Number(coinbase.data.rates[symbol]));
    if (price) usd[coin] = price;
  }
  cache = { at: Date.now(), usd };
  return usd;
}

/** Makes a coin usable. The engine refuses to enable one twice, so ask what's on first. */
async function connect(coin: string): Promise<boolean> {
  const isOn = async () => !!(await mm2Service.getEnabledCoins())?.result.some((c) => c.ticker === coin);
  if (await isOn()) return true;
  return !!(await mm2Service.enableCoinAuto(coin)) || isOn();
}

// ── Selling for any coin ─────────────────────────────────────────────────────

/** A dollar value: a fixed number, or the market price plus a percentage. */
export type Value = { fixed: number } | { marketPct: number };

export interface OfferOrder { uuid: string; coin: string; value: Value; price: number }
export interface Offer {
  id: string;
  sell: string;
  amount: number;
  value: Value;
  orders: OfferOrder[];
  note?: string;
}

let offers: Offer[] = [];
let pricedAt = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<(o: Offer[]) => void>();

export function watchOffers(fn: (o: Offer[]) => void): () => void {
  listeners.add(fn); fn(offers);
  return () => { listeners.delete(fn); };
}
const publish = () => { offers = [...offers]; listeners.forEach((fn) => fn(offers)); };

const tracked = (): string[] => { try { return JSON.parse(localStorage.getItem(TRACKED_OFFERS_KEY) || '[]'); } catch { return []; } };
const track = (uuid: string) => localStorage.setItem(TRACKED_OFFERS_KEY, JSON.stringify([...tracked(), uuid]));
const untrack = (uuid: string) => localStorage.setItem(TRACKED_OFFERS_KEY, JSON.stringify(tracked().filter((u) => u !== uuid)));

const follows = (v: Value): v is { marketPct: number } => 'marketPct' in v;
const usdOf = (coin: string, v: Value, market: Record<string, number>): number | null =>
  follows(v) ? (market[coin] ? market[coin] * (1 + v.marketPct / 100) : null) : v.fixed;

export async function postOffer(
  sell: string, amount: number, value: Value, accept: { coin: string; value: Value }[], minFill: number | undefined,
  onStep: (s: string) => void
): Promise<{ posted: number; failed: { coin: string; reason: string }[] }> {
  const needMarket = follows(value) || accept.some((a) => follows(a.value));
  const market = needMarket ? await marketPrices() : {};
  const sellUsd = usdOf(sell, value, market);
  if (!sellUsd) throw new Error(`The price sources don't agree on ${sell} right now. Set its value yourself.`);
  onStep(`Connecting ${sell}…`);
  if (!(await connect(sell))) throw new Error(`Could not connect ${sell}.`);

  const offer: Offer = { id: crypto.randomUUID(), sell, amount, value, orders: [] };
  const failed: { coin: string; reason: string }[] = [];
  for (const a of accept) {
    onStep(`Posting your offer in ${a.coin}…`);
    try {
      const payUsd = usdOf(a.coin, a.value, market);
      if (!payUsd) throw new Error("the price sources don't agree on its value right now");
      if (!(await connect(a.coin))) throw new Error('could not connect this coin');
      const price = crossPrice(sellUsd, payUsd);
      const res = await mm2Service.request<{ result: { uuid: string } }>('setprice', {
        base: sell, rel: a.coin, price: toDecimal(price, 18), volume: toDecimal(amount),
        ...(minFill ? { min_volume: toDecimal(minFill) } : {}), cancel_previous: false,
      });
      track(res.result.uuid);
      offer.orders.push({ uuid: res.result.uuid, coin: a.coin, value: a.value, price });
    } catch (e) { failed.push({ coin: a.coin, reason: explain(e) }); }
  }
  if (offer.orders.length) {
    offers.push(offer);
    if (needMarket) pricedAt = cache.at;
    timer ??= setInterval(() => void reprice(), REFRESH_MS);
    publish();
  }
  return { posted: offer.orders.length, failed };
}

async function cancel(uuid: string): Promise<boolean> {
  const ok = await mm2Service.request('cancel_order', { uuid }).then(() => true, () => false);
  if (ok) untrack(uuid);
  return ok;
}

export async function cancelOffer(id: string): Promise<boolean> {
  const offer = offers.find((o) => o.id === id);
  if (!offer) return true;
  const left: OfferOrder[] = [];
  const live = await liveOrders();
  for (const o of offer.orders) if ((!live || live.has(o.uuid)) && !(await cancel(o.uuid))) left.push(o);
  offer.orders = left;
  if (!left.length) offers = offers.filter((o) => o.id !== id);
  else offer.note = 'Part of this offer is being swapped right now, so it can\'t be cancelled.';
  publish();
  return !left.length;
}

async function liveOrders(): Promise<Set<string> | null> {
  const mine = await mm2Service.getMyOrders();
  return mine ? new Set(Object.keys(mine.maker_orders)) : null;
}

let repricing = false;
/** Keeps market-following offers at the market, and withdraws them if prices go stale. */
async function reprice(): Promise<void> {
  if (repricing) return;
  repricing = true;
  try {
    // Drop orders that were filled, or that the engine cancelled as the balance ran out.
    const live = await liveOrders();
    if (live) for (const offer of offers) {
      for (const o of offer.orders) if (!live.has(o.uuid)) untrack(o.uuid);
      offer.orders = offer.orders.filter((o) => live.has(o.uuid));
    }
    offers = offers.filter((o) => o.orders.length);

    let market: Record<string, number> | null = null;
    try { market = await marketPrices(); pricedAt = cache.at; } catch { /* handled as stale below */ }
    const stale = Date.now() - pricedAt > STALE_MS;
    for (const offer of offers) {
      for (const o of [...offer.orders]) {
        if (!follows(offer.value) && !follows(o.value)) continue;
        const a = market && usdOf(offer.sell, offer.value, market);
        const b = market && usdOf(o.coin, o.value, market);
        if (a && b) {
          const price = crossPrice(a, b);
          if (Math.abs(price / o.price - 1) < DRIFT) continue;
          const ok = await mm2Service.request('update_maker_order', { uuid: o.uuid, new_price: toDecimal(price, 18) }).then(() => true, () => false);
          if (ok) { o.price = price; continue; }
        } else if (market === null && !stale) continue;
        // No trustworthy price, or the engine refused the new one: don't leave the old price up.
        if (await cancel(o.uuid)) {
          offer.orders = offer.orders.filter((x) => x !== o);
          offer.note = `Withdrew the ${o.coin} side: its price could not be updated.`;
        }
      }
    }
    publish();
  } finally { repricing = false; }
}

// ── Buying with any coin ─────────────────────────────────────────────────────

type Num = { decimal: string; fraction: { numer: string; denom: string } };
type Entry = { uuid: string; is_mine: boolean; price: Num; base_max_volume: Num; base_min_volume: Num };

const exactPrice = new Map<string, Num['fraction']>();

/** Everyone selling `coin`, in any coin the engine knows. */
export async function findOrders(coin: string): Promise<FillOrder[]> {
  let res: { result: { orders: Record<string, Entry[]> } };
  try {
    res = await mm2Service.request('best_orders', {
      mmrpc: '2.0', id: 1, params: { coin, action: 'buy', request_by: { type: 'number', value: 25 }, exclude_mine: true },
    });
  } catch (e) {
    // The network doesn't reply at all when nobody is selling the coin, so that only
    // means trouble if we aren't connected to it.
    if (!/No response from any peer/.test(String((e as Error).message))) throw e;
    const peers = await mm2Service.request<{ result: Record<string, unknown> }>('get_directly_connected_peers');
    if (Object.keys(peers.result).length) return [];
    throw new Error('not connected to the swap network yet, try again in a moment');
  }
  const seen = new Set<string>();
  const out: FillOrder[] = [];
  for (const [payCoin, entries] of Object.entries(res.result.orders)) for (const e of entries) {
    if (e.is_mine || seen.has(e.uuid)) continue;
    seen.add(e.uuid);
    exactPrice.set(e.uuid, e.price.fraction);
    out.push({ uuid: e.uuid, payCoin, price: Number(e.price.decimal), min: Number(e.base_min_volume.decimal), max: Number(e.base_max_volume.decimal) });
  }
  return out;
}

/** What can be spent of each coin once the engine has set fees aside. */
export async function spendable(coins: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  await Promise.all(coins.map(async (coin) => {
    try {
      if (!(await connect(coin))) return;
      const r = await mm2Service.request<{ result: { numer: string; denom: string } }>('max_taker_vol', { coin });
      // Leave 1% over: network fees can rise between planning and swapping.
      out[coin] = (Number(r.result.numer) / Number(r.result.denom)) * 0.99;
    } catch { out[coin] = 0; }
  }));
  return out;
}

export interface LegResult { leg: FillLeg; ok: boolean; message: string }

/** Starts each swap in turn. Every leg targets one exact order, and lapses if it isn't matched. */
export async function runPlan(coin: string, legs: FillLeg[], onStep: (s: string) => void): Promise<LegResult[]> {
  if (!(await connect(coin))) throw new Error(`Could not connect ${coin}.`);
  const results: LegResult[] = [];
  for (const [i, leg] of legs.entries()) {
    onStep(`Starting swap ${i + 1} of ${legs.length}: ${toDecimal(leg.pay)} ${leg.order.payCoin} for ${toDecimal(leg.amount)} ${coin}…`);
    try {
      const r = await mm2Service.request<{ result: { uuid: string } }>('buy', {
        base: coin, rel: leg.order.payCoin, volume: toDecimal(leg.amount),
        price: exactPrice.get(leg.order.uuid) ?? toDecimal(leg.order.price, 18),
        order_type: { type: 'FillOrKill' }, match_by: { type: 'Orders', data: [leg.order.uuid] },
      });
      results.push(await matched(r.result.uuid)
        ? { leg, ok: true, message: `Swap started (${r.result.uuid.slice(0, 8)})` }
        : { leg, ok: false, message: 'The seller did not respond, so nothing was sent' });
    } catch (e) { results.push({ leg, ok: false, message: explain(e) }); }
  }
  return results;
}

/** An unmatched order lapses after about 30 seconds; a matched one becomes a swap. */
async function matched(uuid: string): Promise<boolean> {
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const ok = await mm2Service.request<{ result?: unknown }>('my_swap_status', { params: { uuid } }).then((s) => !!s.result, () => false);
    if (ok) return true;
  }
  return false;
}

/** The engine's errors start with a trail of source locations; keep the readable end. */
export function explain(e: unknown): string {
  const text = String((e as Error)?.message ?? e).replace(/(?:[\w./-]+:\d+\]\s*)+/g, '').trim();
  if (/not enough|NotSufficient|insufficient/i.test(text)) return 'not enough balance, including network fees';
  return text.slice(0, 160) || 'the engine refused';
}
