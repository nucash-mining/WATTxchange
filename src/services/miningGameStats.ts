// Live Mining Game totals, read from the staking contracts that
// stake.mining-game.wattxchange.app uses. Keep the addresses in step with its CFG.
import { ethers } from 'ethers';

/** The staking contract has the same address on both chains. */
export const MINING_GAME = '0x856f59F1729f6e107EbCD75d21c64AB897c5681f';

export const GAME_CHAINS = [
  { chainId: 137, name: 'Polygon', rpcs: ['https://polygon-bor-rpc.publicnode.com', 'https://polygon.drpc.org', 'https://1rpc.io/matic'],
    items: '0x0CDbf4926a8EdFFaa803B96f8fa90B065DE19Eb2', watt: '0x387693eCEC037C61943404F03c097d2ADA15ae3f', wattPool: '0x7E8FC9d7D7588F410E1399aC690F901268B08a8d' },
  { chainId: 2330, name: 'Altcoinchain', rpcs: ['https://alt-rpc-live.wattxchange.app'],
    items: '0x851fd0205348783444Fc9EDe99Ca2321681EC99b', watt: '0xB7635E386283CAE6FB1A710f19CaA8220beF630D', wattPool: '0xa3f8B04310380cD13Ec85B11420d1fc848af36C4' },
];
type GameChain = typeof GAME_CHAINS[number];

const ITEM_IDS = Array.from({ length: 64 }, (_, i) => i);

async function onChain<T>(chain: GameChain, read: (p: ethers.JsonRpcProvider) => Promise<T>): Promise<T> {
  let last: unknown;
  for (const url of chain.rpcs) {
    const p = new ethers.JsonRpcProvider(url, chain.chainId, { staticNetwork: true });
    try {
      return await Promise.race([read(p), new Promise<never>((_, no) => setTimeout(() => no(new Error(`${url} timed out`)), 12000))]);
    } catch (e) { last = e; } finally { p.destroy(); }
  }
  throw last;
}

const pool = (c: GameChain, p: ethers.Provider) => new ethers.Contract(c.wattPool, [
  'function totalStaked() view returns (uint256)', 'function totalClaimed() view returns (uint256)', 'function pending(address) view returns (uint256)'], p);
const sum = (xs: bigint[]) => xs.reduce((a, b) => a + b, 0n);

export interface GameTotals { nftsStaked: number; wattStaked: number; wattPaid: number }

/** Totals over both chains. Rejects if either can't be read, so a partial sum is never shown as the total. */
export async function gameTotals(): Promise<GameTotals> {
  const rows = await Promise.all(GAME_CHAINS.map((c) => onChain(c, async (p) => {
    const items = new ethers.Contract(c.items, ['function balanceOfBatch(address[],uint256[]) view returns (uint256[])'], p);
    const [held, staked, paid] = await Promise.all([
      items.balanceOfBatch(ITEM_IDS.map(() => MINING_GAME), ITEM_IDS) as Promise<bigint[]>,
      pool(c, p).totalStaked() as Promise<bigint>, pool(c, p).totalClaimed() as Promise<bigint>]);
    return { held: sum([...held]), staked, paid };
  })));
  return {
    nftsStaked: Number(sum(rows.map((r) => r.held))),
    wattStaked: Number(ethers.formatEther(sum(rows.map((r) => r.staked)))),
    wattPaid: Number(ethers.formatEther(sum(rows.map((r) => r.paid)))),
  };
}

/** WATT this address can claim now, from NFT and WATT staking on both chains. */
export async function pendingWatt(address: string): Promise<number> {
  const rows = await Promise.all(GAME_CHAINS.map((c) => onChain(c, async (p) => sum(await Promise.all([
    new ethers.Contract(MINING_GAME, ['function pendingWatt(address) view returns (uint256)'], p).pendingWatt(address) as Promise<bigint>,
    pool(c, p).pending(address) as Promise<bigint>])))));
  return Number(ethers.formatEther(sum(rows)));
}
