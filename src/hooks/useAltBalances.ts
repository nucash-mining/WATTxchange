import { useCallback, useEffect, useRef, useState } from 'react';
import { ethers } from 'ethers';

const ALT_CHAIN_ID = 2330;
const ALT_RPCS = ['https://alt-rpc-live.wattxchange.app', 'https://alt-rpc.wattxchange.app'];
const WATT = '0x6645143e49B3a15d8F205658903a55E520444698';
const TIMEOUT_MS = 12000;

interface AltBalances {
  /** null until read, or when no node answered: an unread balance is not a zero balance. */
  alt: string | null;
  watt: string | null;
}

const EMPTY: AltBalances = { alt: null, watt: null };

async function readAltBalances(address: string): Promise<AltBalances> {
  let last: unknown;
  for (const url of ALT_RPCS) {
    const p = new ethers.JsonRpcProvider(url, ALT_CHAIN_ID, { staticNetwork: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const watt = new ethers.Contract(WATT, ['function balanceOf(address) view returns (uint256)'], p);
      const [alt, wattRaw] = await Promise.race([
        Promise.all([p.getBalance(address), watt.balanceOf(address).catch(() => null)]),
        new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(`${url} timed out`)), TIMEOUT_MS); }),
      ]);
      return { alt: ethers.formatEther(alt), watt: wattRaw === null ? null : ethers.formatEther(wattRaw) };
    } catch (e) {
      last = e;
    } finally {
      clearTimeout(timer);
      p.destroy();
    }
  }
  throw last;
}

/** ALT and WATT held on Altcoinchain, read from its public nodes whatever network the wallet is on. */
export function useAltBalances(address: string | null) {
  const [balances, setBalances] = useState<AltBalances>(EMPTY);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    if (!address || !ethers.isAddress(address)) {
      setBalances(EMPTY);
      return;
    }
    try {
      const next = await readAltBalances(address);
      if (id === request.current) setBalances(next);
    } catch (e) {
      console.error('Could not read Altcoinchain balances:', e);
    }
  }, [address]);

  useEffect(() => {
    setBalances(EMPTY);
    refresh();
    return () => { request.current++; };
  }, [refresh]);

  return { ...balances, refresh };
}
