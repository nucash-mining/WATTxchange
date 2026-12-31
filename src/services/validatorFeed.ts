import { useEffect, useState } from 'react';

const API = import.meta.env.VITE_VALIDATORS_API || 'https://nodes-api.wattxchange.app/api/validators';
const REFRESH_MS = 15_000;
/** The feed updates every minute; older data than this means its source stopped answering. */
const STALE_MS = 10 * 60_000;

export type ChainSymbol = 'WTX' | 'BITN' | 'GHOST' | 'NU' | 'BZE' | 'HTH' | 'ALT';

export interface Place { lat: number; lon: number; place: string }

export interface Validator {
  id: string;
  address: string;
  name: string | null;
  website?: string | null;
  stake: number;
  /** Fraction of all stake listed for the chain. */
  share: number;
  rank: number;
  /** 0..1, measured differently per chain (see UPTIME_BASIS). */
  uptime: number | null;
  commission?: number | null;
  delegators?: number;
  delegated?: number;
  blocks?: number;
  /** Blocks won compared with what the stake should win: 1 = as expected. */
  blockRate?: number | null;
  lastBlock: { height: number; time: number | null } | null;
  registered?: number;
  status: 'active' | 'idle' | 'banned' | 'jailed';
  loc?: Place | null;
}

/** Proof-of-work side of a hybrid chain. Miners are known by payout address only, never by place. */
export interface Mining {
  blocks: number;
  windowBlocks: number;
  /** `share` is the fraction of the mined reward paid to the address. */
  miners: { address: string; blocks: number; share: number; lastBlock: { height: number; time: number } }[];
  pools: { name: string; url: string; loc: Place }[];
}

export interface ChainFeed {
  symbol: ChainSymbol;
  name: string;
  updatedAt: string;
  height: number;
  totalStaked: number;
  apr?: number | null;
  windowDays?: number;
  signedWindow?: number;
  since?: string;
  validators: Validator[];
  /** Newest first. `by` is a validator id, or null for a mined block. */
  recent: { height: number; time: number | null; by: string | null }[];
  /** Other network nodes that cannot be tied to one validator. */
  nodes: Place[];
  /** Nodes online whose address gives no usable place. */
  nodesUnplaced?: number;
  /** Public node list the nodes come from. */
  nodesFrom?: string | null;
  /** Only on hybrid PoW/PoS chains. */
  mining?: Mining;
}

export interface Feed { chains: ChainFeed[]; error: boolean; loaded: boolean }

export function useValidatorFeed(): Feed {
  const [feed, setFeed] = useState<Feed>({ chains: [], error: false, loaded: false });
  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const r = await fetch(API, { signal: AbortSignal.timeout(20_000) });
        if (!r.ok) throw new Error(String(r.status));
        const { chains } = await r.json();
        if (live) setFeed({ chains, error: false, loaded: true });
      } catch {
        if (live) setFeed((f) => ({ ...f, error: true, loaded: true }));
      }
    };
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => { live = false; clearInterval(t); };
  }, []);
  return feed;
}

export const isStale = (c: ChainFeed) => Date.now() - Date.parse(c.updatedAt) > STALE_MS;

export const COLORS: Record<ChainSymbol, string> = { WTX: '#facc15', BITN: '#fb923c', GHOST: '#e2e8f0', NU: '#a78bfa', BZE: '#38bdf8', HTH: '#4ade80', ALT: '#f472b6' };
export const logo = (sym: string) => `${import.meta.env.BASE_URL}pools/logos/${sym.toLowerCase()}.png`;

export function uptimeBasis(c: ChainFeed): string {
  if (c.symbol === 'HTH') return `Share of our checks in which the masternode was not banned by the network, since ${new Date(c.since ?? c.updatedAt).toLocaleDateString()}.`;
  if (c.symbol === 'ALT') return `Share of our checks in which the staking contract listed the validator as online, since ${new Date(c.since ?? c.updatedAt).toLocaleDateString()}.`;
  if (c.signedWindow) return `Share of the last ${c.signedWindow.toLocaleString()} blocks this validator signed.`;
  return `Share of the last ${c.windowDays} days on which this address staked at least one block. Small stakes win blocks rarely, so a low figure is not always downtime.`;
}

/** Validator names are free text; keep the words and drop pictographs. */
export const cleanName = (s: string) => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{1F1E6}-\u{1F1FF}]/gu, '').replace(/\s+/g, ' ').trim() || s;
export const short = (a: string) => (a.length > 24 ? `${a.slice(0, 14)}...${a.slice(-6)}` : a);
export const label = (v: Validator) => (v.name ? cleanName(v.name) : short(v.address));
