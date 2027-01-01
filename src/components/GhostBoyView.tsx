import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ethers } from 'ethers';
import { Bot, Send, Wallet, Shield, Coins, Server, ExternalLink, RefreshCw, Lock, Scale } from 'lucide-react';

/**
 * GH0ST_B0Y EV-LLM — decentralized AI chat served by community hardware.
 *
 * Chat: sign in with your wallet (personal_sign) against the GH0ST_B0Y oracle;
 * the oracle routes each prompt to a host node and bills your wallet's plan.
 *
 * Subscriptions: paid in WATT on the WattSubscriptions contract (Altcoinchain).
 * The contract — not the oracle — holds the money and the rules: at least 70% of
 * every payment is locked for compute hosts, revenue is booked to the months the
 * subscription covers, prices change only through a public 7-day timelock, and
 * hosts claim their share themselves with a Merkle proof.
 */

const ORACLE = (import.meta.env.VITE_GHOST_ORACLE_URL as string | undefined) || 'https://llm-api.wattxchange.app';
const SITE = 'https://llm.wattxchange.app';
const SUBS_ADDRESS = (import.meta.env.VITE_WATT_SUBS_ADDRESS as string | undefined) || '';
const WATT_ADDRESS = (import.meta.env.VITE_WATT_SUBS_TOKEN as string | undefined) || '0xB7635E386283CAE6FB1A710f19CaA8220beF630D';
const ALT_CHAIN_ID = 2330;
const ALT_RPC = 'https://rpc.wattxchange.app';
const ALT_EXPLORER = 'https://alt-exp.wattxchange.app';

const SUBS_ABI = [
  'function plans(uint8) view returns (uint128 price, bool active)',
  'function pendingPlans(uint8) view returns (uint128 price, bool active, uint64 eta)',
  'function providerBps() view returns (uint16)',
  'function burnBps() view returns (uint16)',
  'function pendingShares() view returns (uint16 providerBps, uint16 burnBps, uint64 eta)',
  'function activeUntil(address) view returns (uint64)',
  'function currentEpoch() view returns (uint256)',
  'function epochEnd(uint256) view returns (uint256)',
  'function epochs(uint256) view returns (uint128 providerPool, uint128 burnAmt, uint128 treasuryAmt, uint128 rootTotal, uint128 claimed, bytes32 root, uint64 rootPostedAt, bool closed, bool settled)',
  'function hasClaimed(uint256, address) view returns (bool)',
  'function reporter() view returns (address)',
  'function subscribe(uint8 planId, uint8 periods, uint256 maxPricePerPeriod)',
  'function claim(uint256 e, address host, uint256 amount, bytes32[] proof)',
  'function postRoot(uint256 e, bytes32 root, uint256 total)',
  'function closeEpoch(uint256 e)',
];
const ERC20_ABI = [
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address, address) view returns (uint256)',
  'function approve(address, uint256) returns (bool)',
];

type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
const eth = (): Eip1193 | undefined => (window as unknown as { ethereum?: Eip1193 }).ethereum;

type Msg = { role: 'user' | 'assistant'; content: string };
type Model = { id: string; label: string; status?: string };
type PlanInfo = { chainPlanId: number; id: string; name: string; priceUsd: number; features: string[] };
type ChainPlan = PlanInfo & { priceWei: bigint; active: boolean; pending?: { price: bigint; active: boolean; eta: number } };
type Fairness = { providerBps: number; burnBps: number; epoch: number; epochEnd: number; pool: bigint; pendingShares?: { providerBps: number; burnBps: number; eta: number } };

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const fmtWatt = (v: bigint) => Number(ethers.formatUnits(v, 18)).toLocaleString(undefined, { maximumFractionDigits: 2 });
const tokKey = (a: string) => `ghostTok:${a.toLowerCase()}`;
const readTok = (a: string) => { try { return localStorage.getItem(tokKey(a)); } catch { return null; } };
const writeTok = (a: string, t: string | null) => { try { if (t) localStorage.setItem(tokKey(a), t); else localStorage.removeItem(tokKey(a)); } catch { /* private mode */ } };

async function ensureAlt(p: Eip1193) {
  const hex = '0x' + ALT_CHAIN_ID.toString(16);
  try {
    await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
  } catch {
    await p.request({
      method: 'wallet_addEthereumChain',
      params: [{ chainId: hex, chainName: 'Altcoinchain', nativeCurrency: { name: 'ALT', symbol: 'ALT', decimals: 18 }, rpcUrls: [ALT_RPC], blockExplorerUrls: [ALT_EXPLORER] }],
    });
  }
}

const GhostBoyView: React.FC = () => {
  const [addr, setAddr] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<string>('');
  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState<string>('');
  const [netLine, setNetLine] = useState<string>('connecting to the oracle…');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  const [plans, setPlans] = useState<ChainPlan[]>([]);
  const [fair, setFair] = useState<Fairness | null>(null);
  const [until, setUntil] = useState<number>(0);
  const [wattBal, setWattBal] = useState<bigint>(0n);
  const [periods, setPeriods] = useState(1);
  const [subMsg, setSubMsg] = useState('');
  const [reporter, setReporter] = useState('');

  const [claimEpoch, setClaimEpoch] = useState('');
  const [claimMsg, setClaimMsg] = useState('');

  const ro = useRef(new ethers.JsonRpcProvider(ALT_RPC, ALT_CHAIN_ID, { staticNetwork: true }));
  const subsLive = /^0x[0-9a-fA-F]{40}$/.test(SUBS_ADDRESS);

  // ── oracle status + models ────────────────────────────────────────────────
  useEffect(() => {
    fetch(`${ORACLE}/api/models`).then(r => r.json()).then((j: { models?: Model[]; onlineNodes?: number; auto?: string; autoReason?: string }) => {
      const ms = j.models || [];
      setModels(ms);
      setModel(ms.find(m => m.status !== 'unavailable')?.id || '');
      setNetLine(`${j.onlineNodes || 0} host node(s) online · auto → ${j.auto || 'none'}${j.auto ? '' : ` — ${j.autoReason || 'no host online'}`}`);
    }).catch(() => setNetLine('oracle unreachable'));
  }, []);

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [msgs]);

  // ── on-chain subscription state ──────────────────────────────────────────
  const loadChain = useCallback(async (who: string | null) => {
    if (!subsLive) return;
    const c = new ethers.Contract(SUBS_ADDRESS, SUBS_ABI, ro.current);
    try {
      const cfg: { plans: PlanInfo[] } = await fetch(`${ORACLE}/api/watt/config`).then(r => r.json()).catch(() => ({ plans: [] }));
      const list = cfg.plans.length ? cfg.plans : [1, 2, 3].map(i => ({ chainPlanId: i, id: String(i), name: `Plan ${i}`, priceUsd: 0, features: [] }));
      const rows = await Promise.all(list.map(async p => {
        const [pr, pend] = await Promise.all([c.plans(p.chainPlanId), c.pendingPlans(p.chainPlanId)]);
        return { ...p, priceWei: pr.price as bigint, active: pr.active as boolean, pending: Number(pend.eta) ? { price: pend.price as bigint, active: pend.active as boolean, eta: Number(pend.eta) } : undefined };
      }));
      setPlans(rows);
      const [pb, bb, ps, e, rep] = await Promise.all([c.providerBps(), c.burnBps(), c.pendingShares(), c.currentEpoch(), c.reporter()]);
      const [end, ep] = await Promise.all([c.epochEnd(e), c.epochs(e)]);
      setFair({
        providerBps: Number(pb), burnBps: Number(bb), epoch: Number(e), epochEnd: Number(end), pool: ep.providerPool as bigint,
        pendingShares: Number(ps.eta) ? { providerBps: Number(ps.providerBps), burnBps: Number(ps.burnBps), eta: Number(ps.eta) } : undefined,
      });
      setReporter(String(rep));
      if (who) {
        const w = new ethers.Contract(WATT_ADDRESS, ERC20_ABI, ro.current);
        const [u, b] = await Promise.all([c.activeUntil(who), w.balanceOf(who)]);
        setUntil(Number(u)); setWattBal(b as bigint);
      }
    } catch (e) {
      setSubMsg(`Couldn't read the subscription contract: ${(e as Error).message}`);
    }
  }, [subsLive]);

  useEffect(() => { void loadChain(addr); }, [addr, loadChain]);

  // ── wallet + oracle sign-in ──────────────────────────────────────────────
  const connect = async () => {
    const p = eth();
    if (!p) { setStatus('No EVM wallet found — install Rabby or MetaMask.'); return; }
    const accts = (await p.request({ method: 'eth_requestAccounts' })) as string[];
    const a = ethers.getAddress(accts[0]);
    setAddr(a); setToken(readTok(a)); setStatus('');
  };

  const signIn = async () => {
    const p = eth();
    if (!p || !addr) return;
    setStatus('Waiting for your wallet signature…');
    try {
      const message = `Sign in to GH0ST_B0Y Oracle\nAddress: ${addr}\nTimestamp: ${Date.now()}`;
      const signature = (await p.request({ method: 'personal_sign', params: [ethers.hexlify(ethers.toUtf8Bytes(message)), addr] })) as string;
      const r = await fetch(`${ORACLE}/api/session`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'wallet', walletAddress: addr, signature, message }),
      });
      const j = await r.json();
      if (!r.ok || !j.token) throw new Error(j.error || `HTTP ${r.status}`);
      writeTok(addr, j.token); setToken(j.token); setStatus('');
    } catch (e) {
      setStatus(`Sign-in failed: ${(e as Error).message}`);
    }
  };

  const signOut = () => { if (addr) writeTok(addr, null); setToken(null); setMsgs([]); };

  // ── chat ─────────────────────────────────────────────────────────────────
  const send = async () => {
    const text = input.trim();
    if (!text || busy || !token || !addr) return;
    setBusy(true); setInput('');
    const history: Msg[] = [...msgs, { role: 'user', content: text }];
    setMsgs([...history, { role: 'assistant', content: '…' }]);
    const put = (content: string) => setMsgs([...history, { role: 'assistant', content }]);
    let acc = '';
    try {
      const r = await fetch(`${ORACLE}/api/chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages: history.slice(-20), model }),
      });
      if (r.status === 401) { signOut(); throw new Error('Session expired — sign in again'); }
      if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); throw new Error(j.error || `HTTP ${r.status}`); }
      if ((r.headers.get('content-type') || '').includes('application/json')) {
        const j = await r.json();
        if (j.error) throw new Error(j.error);
        if (!j.jobId) throw new Error('Unexpected oracle reply');
        put('Queued — waiting for a host node to pick it up…');
        for (let n = 0; n < 150 && !acc; n++) {
          await new Promise(s => setTimeout(s, 2000));
          const q = await fetch(`${ORACLE}/api/chat/poll?jobId=${encodeURIComponent(j.jobId)}`, { headers: { Authorization: `Bearer ${token}` } }).then(x => x.json());
          if (q.status === 'completed') { acc = String(q.result || ''); put(acc); }
          else if (q.status === 'failed') throw new Error(q.result || 'The host failed this job');
          else if (q.error) throw new Error(q.error);
        }
        if (!acc) throw new Error('No host answered within 5 minutes — try again when more hosts are online');
      } else {
        const rd = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
        for (;;) {
          const { done, value } = await rd.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const ev = buf.slice(0, i); buf = buf.slice(i + 2);
            const dl = ev.split('\n').find(l => l.startsWith('data:'));
            if (!dl) continue;
            let m: { token?: string; error?: string; done?: boolean; model?: string; usage?: { credits?: number; paidBy?: string } };
            try { m = JSON.parse(dl.slice(5)); } catch { continue; }
            if (m.error) throw new Error(m.error);
            if (m.token) { acc += m.token; put(acc); }
            if (m.done && m.usage) setNetLine(`${m.model || ''} · ${m.usage.credits ?? 0} credits · paid by ${m.usage.paidBy || 'plan'}`);
          }
        }
      }
    } catch (e) {
      const msg = (e as Error).message;
      put(acc || `Error: ${msg}${/credit|plan|subscri|insufficient|402/i.test(msg) ? ' — see the plans below.' : ''}`);
    }
    setBusy(false);
  };

  // ── subscribe with WATT ──────────────────────────────────────────────────
  const subscribe = async (p: ChainPlan) => {
    const w = eth();
    if (!w || !addr) return;
    try {
      setSubMsg('Switching to Altcoinchain…');
      await ensureAlt(w);
      const signer = await new ethers.BrowserProvider(w as ethers.Eip1193Provider).getSigner();
      const total = p.priceWei * BigInt(periods);
      const watt = new ethers.Contract(WATT_ADDRESS, ERC20_ABI, signer);
      if ((await watt.balanceOf(addr)) < total) throw new Error(`You need ${fmtWatt(total)} WATT`);
      if ((await watt.allowance(addr, SUBS_ADDRESS)) < total) {
        setSubMsg(`Approve ${fmtWatt(total)} WATT in your wallet…`);
        await (await watt.approve(SUBS_ADDRESS, total)).wait();
      }
      setSubMsg('Confirm the subscription in your wallet…');
      const subs = new ethers.Contract(SUBS_ADDRESS, SUBS_ABI, signer);
      const tx = await subs.subscribe(p.chainPlanId, periods, p.priceWei);
      setSubMsg('Waiting for Altcoinchain to confirm…');
      await tx.wait();
      if (token) {
        const r = await fetch(`${ORACLE}/api/subscriptions/watt`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ txHash: tx.hash }),
        });
        const j = await r.json().catch(() => ({}));
        setSubMsg(r.ok ? `Subscribed: ${p.name} for ${periods} month(s). Your chat allowance is topped up.` :
          `Paid on-chain (tx ${short(tx.hash)}), but the oracle said: ${j.error || r.status}. Sign in and it will retry.`);
      } else {
        setSubMsg(`Paid on-chain (tx ${short(tx.hash)}). Sign in to GH0ST_B0Y to apply it to your chat allowance.`);
      }
      void loadChain(addr);
    } catch (e) {
      setSubMsg(`Subscription failed: ${(e as Error).message}`);
    }
  };

  // ── host claims ──────────────────────────────────────────────────────────
  const claimHost = async () => {
    const w = eth();
    const e = Number(claimEpoch);
    if (!w || !addr || !Number.isInteger(e) || e < 0) { setClaimMsg('Enter an epoch number.'); return; }
    try {
      setClaimMsg('Fetching your payout proof…');
      const j = await fetch(`${ORACLE}/api/watt/epoch?e=${e}&host=${addr}`).then(r => r.json());
      if (j.error) throw new Error(j.error);
      if (!j.claim) throw new Error(`No payout for ${short(addr)} in epoch ${e} — your node's payout wallet must be this address`);
      await ensureAlt(w);
      const signer = await new ethers.BrowserProvider(w as ethers.Eip1193Provider).getSigner();
      const subs = new ethers.Contract(SUBS_ADDRESS, SUBS_ABI, signer);
      if (await subs.hasClaimed(e, addr)) throw new Error('Already claimed');
      setClaimMsg(`Claiming ${fmtWatt(BigInt(j.claim.amount))} WATT…`);
      await (await subs.claim(e, addr, j.claim.amount, j.claim.proof)).wait();
      setClaimMsg(`Claimed ${fmtWatt(BigInt(j.claim.amount))} WATT for epoch ${e}.`);
    } catch (err) {
      setClaimMsg(`Claim failed: ${(err as Error).message}`);
    }
  };

  const postRoot = async () => {
    const w = eth();
    const e = Number(claimEpoch);
    if (!w || !Number.isInteger(e) || e < 0) { setClaimMsg('Enter an epoch number.'); return; }
    try {
      const t = await fetch(`${ORACLE}/api/watt/epoch?e=${e}`).then(r => r.json());
      if (t.error) throw new Error(t.error);
      if (BigInt(t.total) === 0n) throw new Error('Nothing to pay this epoch — it rolls forward after the 30-day grace');
      await ensureAlt(w);
      const signer = await new ethers.BrowserProvider(w as ethers.Eip1193Provider).getSigner();
      const subs = new ethers.Contract(SUBS_ADDRESS, SUBS_ABI, signer);
      setClaimMsg(`Posting root for epoch ${e}: ${Object.keys(t.claims).length} host(s), ${fmtWatt(BigInt(t.total))} WATT…`);
      await (await subs.postRoot(e, t.root, t.total)).wait();
      setClaimMsg(`Root posted for epoch ${e}. Hosts can claim after the 2-day challenge window.`);
    } catch (err) {
      setClaimMsg(`Post root failed: ${(err as Error).message}`);
    }
  };

  const now = Math.floor(Date.now() / 1000);
  const isReporter = !!addr && !!reporter && addr.toLowerCase() === reporter.toLowerCase();

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center">
            <Bot className="w-6 h-6 text-purple-300" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">GH0ST_B0Y EV-LLM</h1>
            <p className="text-gray-400 text-sm">Open models served by community hardware.</p>
          </div>
        </div>
        {!addr ? (
          <button onClick={connect} className="flex items-center gap-2 bg-purple-600 hover:bg-purple-500 px-4 py-2 rounded-lg font-semibold">
            <Wallet className="w-4 h-4" /> Connect wallet
          </button>
        ) : (
          <div className="text-sm text-gray-300 flex items-center gap-3">
            <span className="font-mono">{short(addr)}</span>
            {token ? <button onClick={signOut} className="text-gray-500 hover:text-gray-300">sign out</button>
              : <button onClick={signIn} className="bg-purple-600 hover:bg-purple-500 px-3 py-1.5 rounded-lg font-semibold">Sign in to GH0ST_B0Y</button>}
          </div>
        )}
      </div>
      {status && <div className="text-sm text-amber-300">{status}</div>}

      <div className="grid lg:grid-cols-3 gap-6">
        {/* chat */}
        <div className={`${subsLive ? 'lg:col-span-2' : 'lg:col-span-3'} min-w-0 bg-gray-900/70 border border-gray-800 rounded-xl flex flex-col h-[560px]`}>
          <div className="flex items-center justify-between px-4 py-2 border-b border-gray-800 text-xs text-gray-400 gap-2">
            <span className="truncate min-w-0">{netLine}</span>
            <select value={model} onChange={e => setModel(e.target.value)} className="max-md:max-w-[50%] bg-gray-800 border border-gray-700 rounded px-2 py-1 text-gray-200">
              <option value="">auto</option>
              {models.map(m => <option key={m.id} value={m.id} disabled={m.status === 'unavailable'}>{m.label}{m.status === 'unavailable' ? ' (offline)' : ''}</option>)}
            </select>
          </div>
          <div ref={logRef} className="flex-1 overflow-y-auto p-4 space-y-3 text-sm">
            {!msgs.length && <p className="text-gray-500">Ask anything. Your prompt runs on a host's node; the host is paid for the hardware it shares.</p>}
            {msgs.map((m, i) => (
              <div key={i} className={m.role === 'user' ? 'text-amber-200' : 'text-purple-100 whitespace-pre-wrap'}>
                <span className="text-gray-500 mr-2">{m.role === 'user' ? 'you ›' : 'GH0ST_B0Y ›'}</span><span translate="no">{m.content}</span>
              </div>
            ))}
          </div>
          <div className="p-3 border-t border-gray-800 flex gap-2">
            <textarea value={input} onChange={e => setInput(e.target.value)} disabled={!token || busy} rows={2}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
              placeholder={token ? 'Message GH0ST_B0Y…' : 'Connect and sign in to chat'}
              className="flex-1 min-w-0 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 resize-none disabled:opacity-50" />
            <button onClick={() => void send()} disabled={!token || busy || !input.trim()} className="bg-purple-600 hover:bg-purple-500 disabled:opacity-40 px-4 rounded-lg">
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* fairness */}
        {subsLive && <div className="bg-gray-900/70 border border-gray-800 rounded-xl p-4 space-y-3 text-sm">
          <h2 className="font-semibold flex items-center gap-2"><Scale className="w-4 h-4 text-emerald-400" /> How the WATT is shared</h2>
          {fair ? (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-gray-800/70 rounded-lg p-2"><div className="text-lg font-bold text-emerald-300">{fair.providerBps / 100}%</div><div className="text-xs text-gray-400">compute hosts</div></div>
                <div className="bg-gray-800/70 rounded-lg p-2"><div className="text-lg font-bold text-orange-300">{fair.burnBps / 100}%</div><div className="text-xs text-gray-400">burned</div></div>
                <div className="bg-gray-800/70 rounded-lg p-2"><div className="text-lg font-bold text-sky-300">{(10000 - fair.providerBps - fair.burnBps) / 100}%</div><div className="text-xs text-gray-400">oracle upkeep</div></div>
              </div>
              <div className="text-gray-300">Epoch {fair.epoch} host pool: <b>{fmtWatt(fair.pool)} WATT</b>, ends {new Date(fair.epochEnd * 1000).toLocaleDateString()}.</div>
              {fair.pendingShares && <div className="text-amber-300 text-xs">Pending change to {fair.pendingShares.providerBps / 100}% hosts / {fair.pendingShares.burnBps / 100}% burn, can apply {new Date(fair.pendingShares.eta * 1000).toLocaleString()}.</div>}
            </>
          ) : <div className="text-gray-500">{subsLive ? 'Reading the contract…' : 'The WATT subscription contract is not deployed yet.'}</div>}
          <ul className="text-gray-400 text-xs space-y-1.5 list-disc pl-4">
            <li>The host share can never drop below 70%, and the owner has no way to withdraw it.</li>
            <li>A 12-month payment is paid out to hosts over those 12 months, not up front.</li>
            <li>Prices and shares change only after a public 7-day timelock; money already paid keeps its terms.</li>
            <li>Hosts are paid by contribution: served work plus hardware kept online, from the oracle's published Merkle tree, capped by the contract.</li>
            <li>Unclaimed host WATT rolls into the next month's host pool — never back to the owner.</li>
          </ul>
          {subsLive && <a href={`${ALT_EXPLORER}/address/${SUBS_ADDRESS}`} target="_blank" rel="noopener noreferrer" className="text-purple-300 text-xs inline-flex items-center gap-1">Contract on ALTScan <ExternalLink className="w-3 h-3" /></a>}
        </div>}
      </div>

      {/* plans */}
      <div className="bg-gray-900/70 border border-gray-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold flex items-center gap-2"><Coins className="w-4 h-4 text-yellow-400" /> {subsLive ? 'Subscribe with WATT' : 'Plans'}</h2>
          <div className="flex items-center gap-3 text-sm text-gray-300">
            {addr && subsLive && <span>Balance: <b>{fmtWatt(wattBal)} WATT</b></span>}
            {until > now && <span className="text-emerald-300 flex items-center gap-1"><Shield className="w-4 h-4" /> Active until {new Date(until * 1000).toLocaleDateString()}</span>}
            {subsLive && <>
            <label className="flex items-center gap-2">Months
              <select value={periods} onChange={e => setPeriods(Number(e.target.value))} className="bg-gray-800 border border-gray-700 rounded px-2 py-1">
                {Array.from({ length: 12 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <button onClick={() => void loadChain(addr)} className="text-gray-400 hover:text-white" title="Refresh"><RefreshCw className="w-4 h-4" /></button>
            </>}
          </div>
        </div>
        {!subsLive ? (
          <p className="text-gray-400 text-sm">Paying with WATT isn't open yet. You can buy a monthly plan with other coins on the <a href={`${SITE}/pricing`} target="_blank" rel="noopener noreferrer" className="text-purple-300 underline">GH0ST_B0Y pricing page</a>, using this same wallet.</p>
        ) : (
          <div className="grid md:grid-cols-3 gap-4">
            {plans.map(p => (
              <div key={p.chainPlanId} className="bg-gray-800/60 border border-gray-700 rounded-lg p-4 space-y-2">
                <div className="flex items-baseline justify-between"><b className="text-lg">{p.name}</b>{p.priceUsd > 0 && <span className="text-xs text-gray-400">≈ ${p.priceUsd}/mo list</span>}</div>
                <div className="text-2xl font-bold text-yellow-300">{fmtWatt(p.priceWei)} <span className="text-sm text-gray-400">WATT / month</span></div>
                <ul className="text-xs text-gray-400 list-disc pl-4">{p.features.map(f => <li key={f}>{f}</li>)}</ul>
                {p.pending && <div className="text-xs text-amber-300">Price change to {fmtWatt(p.pending.price)} WATT{p.pending.active ? '' : ' (closing)'} after {new Date(p.pending.eta * 1000).toLocaleString()}</div>}
                <button disabled={!addr || !p.active} onClick={() => void subscribe(p)}
                  className="w-full bg-yellow-500 hover:bg-yellow-400 text-black font-semibold rounded-lg py-2 disabled:opacity-40">
                  {p.active ? `Pay ${fmtWatt(p.priceWei * BigInt(periods))} WATT` : 'Not available'}
                </button>
              </div>
            ))}
          </div>
        )}
        {subMsg && <div className="text-sm text-gray-200">{subMsg}</div>}
      </div>

      {/* hosts */}
      <div className="bg-gray-900/70 border border-gray-800 rounded-xl p-4 space-y-3 text-sm">
        <h2 className="font-semibold flex items-center gap-2"><Server className="w-4 h-4 text-sky-400" /> Host a node</h2>
        <p className="text-gray-400">Share your GPU/CPU/RAM with the network from the GH0ST_B0Y desktop node manager. {subsLive ? "Set this wallet as your node's payout wallet; after each 30-day epoch, claim your share here." : ''}</p>
        <div className="flex flex-wrap items-center gap-2">
          {subsLive && <input value={claimEpoch} onChange={e => setClaimEpoch(e.target.value.replace(/\D/g, ''))} placeholder={fair ? `epoch (current ${fair.epoch})` : 'epoch'}
            className="bg-gray-800 border border-gray-700 rounded px-3 py-1.5 w-44" />}
          {subsLive && <button disabled={!addr} onClick={() => void claimHost()} className="bg-sky-600 hover:bg-sky-500 disabled:opacity-40 px-3 py-1.5 rounded-lg font-semibold">Claim my WATT</button>}
          {isReporter && <button onClick={() => void postRoot()} className="bg-gray-700 hover:bg-gray-600 px-3 py-1.5 rounded-lg flex items-center gap-1"><Lock className="w-3 h-3" /> Post epoch root (reporter)</button>}
          <a href={`${SITE}/run-a-node`} target="_blank" rel="noopener noreferrer" className="text-purple-300 inline-flex items-center gap-1 ml-auto">Run a node <ExternalLink className="w-3 h-3" /></a>
        </div>
        {claimMsg && <div className="text-gray-200">{claimMsg}</div>}
      </div>
    </div>
  );
};

export default GhostBoyView;
