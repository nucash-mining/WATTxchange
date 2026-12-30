import React, { useCallback, useEffect, useState } from 'react';
import type { EncodeObject } from '@cosmjs/proto-signing';
import { COSMOS_CHAINS, COSMOS_WALLETS, Position, Session, claimMsg, connectCosmos, delegateMsg, loadPosition, send, toBase, undelegateMsg } from '../../services/cosmosStaking';
import { Validator, label, short } from '../../services/validatorFeed';

const num = (n: number, dp = 4) => n.toLocaleString(undefined, { maximumFractionDigits: dp });

const CosmosDelegate: React.FC<{ symbol: 'BZE' | 'NU'; validator: Validator | null }> = ({ symbol, validator }) => {
  const chain = COSMOS_CHAINS[symbol];
  const [session, setSession] = useState<Session | null>(null);
  const [pos, setPos] = useState<Position | null>(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const unit = 10 ** chain.decimals;

  const refresh = useCallback(async (address: string) => {
    try { setPos(await loadPosition(chain, address)); }
    catch { setMsg({ text: `Can't reach the ${symbol} network right now, so balances and staking are unavailable.`, bad: true }); }
  }, [chain, symbol]);

  // Extensions fire this when the user switches account; the old signer no longer matches.
  useEffect(() => {
    const drop = () => { setSession(null); setPos(null); };
    const events = ['keplr_keystorechange', 'leap_keystorechange', 'cosmostation_keystorechange'];
    events.forEach((e) => window.addEventListener(e, drop));
    return () => events.forEach((e) => window.removeEventListener(e, drop));
  }, []);

  const connect = async (id: string) => {
    setBusy(true); setMsg(null);
    try { const s = await connectCosmos(chain, id); setSession(s); await refresh(s.address); }
    catch (e) { setMsg({ text: (e as Error).message || 'The wallet refused the connection', bad: true }); }
    finally { setBusy(false); }
  };

  const run = async (doing: string, msgs: EncodeObject[]) => {
    if (!session) return;
    setBusy(true); setMsg({ text: `${doing}: approve it in ${session.wallet}` });
    try {
      const hash = await send(chain, session, msgs);
      setAmount(''); await refresh(session.address);
      setMsg({ text: `${doing}: confirmed. Transaction ${hash}` });
    } catch (e) { setMsg({ text: `${doing} failed: ${(e as Error).message.slice(0, 200)}`, bad: true }); }
    finally { setBusy(false); }
  };

  const base = toBase(amount, chain.decimals);
  const mine = validator && pos ? BigInt(pos.staked[validator.id] ?? '0') : 0n;
  const totalStaked = pos ? Object.values(pos.staked).reduce((s, a) => s + Number(a), 0) / unit : 0;
  const installed = COSMOS_WALLETS.filter((x) => x.get());
  const btn = 'px-3 py-2 rounded text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="space-y-3 text-sm">
      {!session ? (
        installed.length ? (
          <div className="flex flex-wrap gap-2">
            {installed.map((x) => <button key={x.id} disabled={busy} onClick={() => connect(x.id)} className={`${btn} bg-blue-600 hover:bg-blue-500`}>Connect {x.name}</button>)}
          </div>
        ) : (
          <p className="text-slate-300">To delegate {symbol}, install one of these browser extensions, then reload:{' '}
            {COSMOS_WALLETS.map((x, i) => <React.Fragment key={x.id}>{i > 0 && ', '}<a href={x.url} target="_blank" rel="noreferrer" className="underline text-blue-300">{x.name}</a></React.Fragment>)}.
          </p>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
            <span title={session.address}>{session.wallet}: <span className="font-mono">{short(session.address)}</span></span>
            <button onClick={() => { setSession(null); setPos(null); setMsg(null); }} className="text-slate-400 hover:text-white">Disconnect</button>
          </div>
          {pos && (
            <dl className="grid grid-cols-3 gap-2">
              {[['Available', pos.balance], ['Staked', totalStaked], ['Rewards', pos.rewards]].map(([k, v]) => (
                <div key={k as string} className="bg-slate-900/60 rounded p-2"><dt className="text-xs text-slate-400">{k}</dt><dd className="font-mono truncate">{num(v as number)} {symbol}</dd></div>
              ))}
            </dl>
          )}
          {pos && validator && (
            <>
              <p className="text-slate-300">{mine > 0n ? <>You have <b>{num(Number(mine) / unit)} {symbol}</b> with {label(validator)}.</> : `You have nothing staked with ${label(validator)}.`}</p>
              <label className="block">
                <span className="text-xs text-slate-400">Amount in {symbol}</span>
                <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.0"
                  className="mt-1 w-full bg-slate-900 border border-slate-600 rounded px-3 py-2 font-mono" />
              </label>
              <div className="flex flex-wrap gap-2">
                <button disabled={busy || !base || Number(amount) >= pos.balance} onClick={() => run('Delegate', [delegateMsg(session.address, validator.id, chain.denom, base!)])}
                  className={`${btn} bg-emerald-600 hover:bg-emerald-500`}>Delegate</button>
                <button disabled={busy || !base || BigInt(base) > mine} onClick={() => run('Undelegate', [undelegateMsg(session.address, validator.id, chain.denom, base!)])}
                  className={`${btn} bg-slate-700 hover:bg-slate-600`}>Undelegate</button>
              </div>
              <p className="text-xs text-slate-400">Undelegated {symbol} is locked for {pos.unbondingDays} days and earns nothing in that time. Keep a little {symbol} for fees.</p>
            </>
          )}
          {pos && pos.rewardsFrom.length > 0 && (
            <button disabled={busy} onClick={() => run('Claim rewards', pos.rewardsFrom.map((v) => claimMsg(session.address, v)))} className={`${btn} bg-slate-700 hover:bg-slate-600`}>
              Claim {num(pos.rewards)} {symbol}
            </button>
          )}
        </>
      )}
      {msg && <p role="status" className={`break-words ${msg.bad ? 'text-red-300' : 'text-slate-300'}`}>{msg.text}</p>}
    </div>
  );
};

export default CosmosDelegate;
