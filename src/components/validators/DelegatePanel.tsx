import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { ChainSymbol, Validator, label } from '../../services/validatorFeed';
import CosmosDelegate from './CosmosDelegate';

export const CopyButton: React.FC<{ text: string; what: string }> = ({ text, what }) => {
  const [ok, setOk] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); } catch { /* clipboard blocked */ } };
  return <button onClick={copy} aria-label={`Copy ${what}`} title={`Copy ${what}`} className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700 shrink-0">{ok ? <Check size={14} /> : <Copy size={14} />}</button>;
};

const Command: React.FC<{ text: string }> = ({ text }) => (
  <div className="flex items-start gap-2 bg-slate-900 border border-slate-700 rounded p-2"><code className="flex-1 break-all text-xs">{text}</code><CopyButton text={text} what="command" /></div>
);

const WtxDelegate: React.FC<{ validator: Validator | null }> = ({ validator }) => {
  const [addr, setAddr] = useState('');
  if (!validator) return <p className="text-sm text-slate-300">Pick a validator from the list to delegate WTX to it.</p>;
  const mine = /^W[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr.trim()) ? addr.trim() : null;
  const fee = validator.commission != null ? Math.round(validator.commission * 100) : 10;
  return (
    <div className="space-y-3 text-sm text-slate-300">
      <p>WTX delegation is done in the WATTx desktop wallet. Your coins stay in your own wallet, and no browser extension can sign it yet.</p>
      {!validator.delegators && <p className="text-yellow-300">Nobody delegates to this address today, so it may not be set up to stake for others. Ask its operator first, or pick one that has delegators.</p>}
      <label className="block">
        <span className="text-xs text-slate-400">Your WTX address (starts with W, holds the coins to delegate)</span>
        <input value={addr} onChange={(e) => setAddr(e.target.value)} spellCheck={false} className="mt-1 w-full bg-slate-900 border border-slate-600 rounded px-3 py-2 font-mono text-xs" />
      </label>
      {addr.trim() && !mine && <p className="text-red-300">That isn't a WTX address that can delegate.</p>}
      <p>In the wallet, open Window, then Console, and run this. The {fee} is the percentage of rewards the validator keeps.</p>
      <Command text={`setdelegateforaddress "${validator.address}" ${fee} "${mine ?? 'YOUR_WTX_ADDRESS'}"`} />
      <p>To stop delegating:</p>
      <Command text={`removedelegationforaddress "${mine ?? 'YOUR_WTX_ADDRESS'}"`} />
    </div>
  );
};

const DelegatePanel: React.FC<{ symbol: ChainSymbol; validator: Validator | null }> = ({ symbol, validator }) => (
  <section className="bg-slate-800/50 border border-slate-700 rounded-lg p-4 space-y-3" aria-label="Delegate">
    <h3 className="font-semibold">{symbol === 'HTH' ? 'Run a masternode' : symbol === 'BITN' || symbol === 'GHOST' ? `Stake ${symbol}` : validator ? `Delegate to ${label(validator)}` : `Delegate ${symbol}`}</h3>
    {(symbol === 'BZE' || symbol === 'NU') && (
      <>
        {!validator && <p className="text-sm text-slate-300">Pick a validator from the list, or connect to see what you already have staked.</p>}
        <CosmosDelegate key={symbol} symbol={symbol} validator={validator} />
      </>
    )}
    {symbol === 'WTX' && <WtxDelegate validator={validator} />}
    {symbol === 'BITN' && (
      <div className="space-y-3 text-sm text-slate-300">
        <p>No delegation has ever been recorded on Bitnet, so there is nobody to delegate to. You stake with your own Bitnet wallet: keep it open, synced and unlocked for staking.</p>
        <p>In the wallet's console, unlock it for staking only:</p>
        <Command text={'walletpassphrase "YOUR_PASSPHRASE" 99999999 true'} />
      </div>
    )}
    {symbol === 'GHOST' && (
      <div className="mt-2 text-sm text-slate-300 space-y-2">
        <p>GHOST is staked from its own wallet, not from this page. Keep the wallet open and unlocked for staking, or cold stake: your coins stay in your wallet while a staking node you choose signs blocks for you.</p>
        <p className="text-slate-400">The list counts coins that won a block in the last week, and what else their owners have staked with the same key.</p>
      </div>
    )}
    {symbol === 'HTH' && (
      <div className="space-y-3 text-sm text-slate-300">
        <p>HTH masternodes can't take delegations. Each one is backed by its owner's own 1,000,000 HTH, which never leaves the owner's wallet.</p>
        <a href="https://stake.hth.foundation" target="_blank" rel="noreferrer" className="inline-block px-3 py-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium">Set up a masternode</a>
      </div>
    )}
  </section>
);

export default DelegatePanel;
