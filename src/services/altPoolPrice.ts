/**
 * ALT's dollar price, read live from the Uniswap v4 ALT/USDT0 pool on Polygon
 * (0.25% fee, no hooks) that holds position 132578:
 * https://app.uniswap.org/positions/v4/polygon/132578
 *
 * This is the site's only ALT price. When it can't be read, callers get null
 * (shown as "—") and must not fall back to the relay feed: that one is derived
 * from a different market and differs by orders of magnitude, so falling back
 * would make the price jump between two unrelated numbers.
 */
const STATE_VIEW = '0x5eA1bD7974c8A611cBAB0bDCAFcB1D9CC9b3BA5a';
/** keccak256 of the pool key (ALT 0x8D4c…40BA, USDT0 0xc213…8e8F, 2500, 25, no hooks). */
const POOL_ID = '125649f5855305f09194b136aecc5d35eff6dcfbd9260a9ce9678db8e7270cdc';
const GET_SLOT0 = '0xc815641c';
const RPCS = ['https://polygon-bor-rpc.publicnode.com', 'https://polygon.drpc.org'];

/** ALT has 18 decimals, USDT0 has 6. */
const DECIMALS_SCALE = 1e12;
const FRESH_MS = 30_000;
/** How long the last good price may stand in while the RPCs are failing. */
const STALE_MS = 10 * 60_000;

let last: { usd: number; at: number } | null = null;
let pending: Promise<number | null> | null = null;

/** Dollars per ALT from getSlot0's return data; its first word is sqrtPriceX96. */
export function usdFromSlot0(result: unknown): number | null {
  if (typeof result !== 'string' || !/^0x[0-9a-f]{256}$/i.test(result)) return null;
  const ratio = Number(BigInt(result.slice(0, 66))) / 2 ** 96;
  const usd = ratio * ratio * DECIMALS_SCALE;
  return Number.isFinite(usd) && usd > 0 ? usd : null;
}

async function read(): Promise<number | null> {
  for (const rpc of RPCS) {
    try {
      const res = await fetch(rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_call',
          params: [{ to: STATE_VIEW, data: GET_SLOT0 + POOL_ID }, 'latest'],
        }),
        signal: AbortSignal.timeout(8000),
      });
      const usd = res.ok ? usdFromSlot0((await res.json())?.result) : null;
      if (usd != null) {
        last = { usd, at: Date.now() };
        return usd;
      }
    } catch { /* try the next RPC */ }
  }
  return last && Date.now() - last.at < STALE_MS ? last.usd : null;
}

export function altUsdFromPool(): Promise<number | null> {
  if (last && Date.now() - last.at < FRESH_MS) return Promise.resolve(last.usd);
  pending ??= read().finally(() => { pending = null; });
  return pending;
}
