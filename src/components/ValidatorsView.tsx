import React, { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { COLORS, ChainFeed, ChainSymbol, isStale, label, logo, uptimeBasis, useValidatorFeed } from '../services/validatorFeed';
import ChainValidators, { amount } from './validators/ChainValidators';
import MinerList from './validators/MinerList';
import { pct } from './validators/format';
import ValidatorMap from './validators/ValidatorMap';

type Tab = 'all' | 'wtx' | 'bitn' | 'ghost' | 'nu' | 'vdl' | 'bze' | 'hth' | 'alt';
const TABS: { id: Tab; name: string }[] = [
  { id: 'all', name: 'All chains' }, { id: 'wtx', name: 'WATTx' }, { id: 'bitn', name: 'Bitnet' }, { id: 'ghost', name: 'Ghost' }, { id: 'nu', name: 'nuChain' },
  { id: 'vdl', name: 'Vidulum' }, { id: 'bze', name: 'BeeZee' }, { id: 'hth', name: 'Help The Homeless' }, { id: 'alt', name: 'Altcoinchain' },
];

/** Its wallets are kept in the browser under its own address, so it opens in a tab of its own, never in a frame. */
const ALT_GUI = 'https://altcoinchain.github.io/web-wallet/';

/** #validators/bze opens the BeeZee tab. */
const tabFromHash = (): Tab => {
  const [view, sub] = window.location.hash.replace(/^#\/?/, '').toLowerCase().split('/');
  return (view === 'validators' && TABS.find((t) => t.id === sub)?.id) || 'all';
};

const ChainCard: React.FC<{ chain: ChainFeed; onOpen: () => void }> = ({ chain: c, onOpen }) => (
  <button onClick={onOpen} className="text-left bg-slate-800/50 border border-slate-700 hover:border-slate-500 rounded-lg p-4">
    <div className="flex items-center gap-2 mb-3"><img src={logo(c.symbol)} alt="" className="w-7 h-7 object-contain" /><span className="font-semibold">{c.name}</span>
      <span className="ml-auto w-2.5 h-2.5 rounded-full" style={{ background: COLORS[c.symbol] }} /></div>
    <dl className="grid grid-cols-2 gap-y-1 text-sm">
      <dt className="text-slate-400">{c.symbol === 'HTH' ? 'Masternodes' : 'Validators'}</dt><dd className="text-right">{c.validators.filter((v) => v.status === 'active').length} active</dd>
      <dt className="text-slate-400">{c.symbol === 'HTH' ? 'Collateral' : 'Staked'}</dt><dd className="text-right truncate">{amount(c.totalStaked)} {c.symbol}</dd>
      <dt className="text-slate-400">Block</dt><dd className="text-right">{c.height.toLocaleString()}</dd>
    </dl>
    {isStale(c) && <p className="mt-2 text-xs text-yellow-300">Not updating</p>}
  </button>
);

/** Altcoinchain's map and blocks. The list, wallet connection and delegation are in the staking page below it. */
const AltSummary: React.FC<{ chain: ChainFeed }> = ({ chain: c }) => (
  <>
    {isStale(c) && <p role="status" className="px-4 py-2 rounded-lg border border-yellow-500/40 bg-yellow-500/10 text-yellow-200 text-sm">These figures stopped updating at {new Date(c.updatedAt).toLocaleString()}.</p>}
    <ValidatorMap chains={[c]} onPick={() => {}} />
    <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3" title={uptimeBasis(c)}>
      {c.validators.map((v) => (
        <div key={v.id} className="bg-slate-800/50 border border-slate-700 rounded-lg p-3 text-sm">
          <p className="flex justify-between gap-2 font-medium"><span className="truncate" title={v.address}>#{v.rank} {label(v)}</span><span className={v.status === 'active' ? 'text-emerald-300' : 'text-slate-400'}>{v.status === 'active' ? 'Online' : v.status === 'banned' ? 'Slashed' : 'Offline'}</span></p>
          <p className="text-slate-300">{amount(v.stake)} ALT, {pct(v.share)} of total</p>
          <p className="text-slate-400">Uptime {v.uptime == null ? 'unknown' : pct(v.uptime)}, commission {pct(v.commission ?? 0, 0)}</p>
        </div>
      ))}
    </div>
    <MinerList chain={c} />
  </>
);

const ValidatorsView: React.FC = () => {
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [picked, setPicked] = useState<string | null>(null);
  const { chains, error, loaded } = useValidatorFeed();
  useEffect(() => {
    const f = () => { setTab(tabFromHash()); setPicked(null); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  const go = (t: Tab, pick: string | null = null) => {
    setTab(t); setPicked(pick);
    window.history.replaceState(null, '', t === 'all' ? '#validators' : `#validators/${t}`);
  };
  // Vidulum has no chain of its own any more; its token lives on BeeZee.
  const symbol = (tab === 'vdl' ? 'BZE' : tab.toUpperCase()) as ChainSymbol;
  const chain = chains.find((c) => c.symbol === symbol);

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div>
        <h2 className="text-2xl font-bold">Validators</h2>
        <p className="text-sm text-slate-400">Who is securing each chain right now, and how to stake with them.</p>
      </div>
      <nav className="flex gap-1 overflow-x-auto scrollbar-hide pb-1" aria-label="Chains">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => go(t.id)} aria-current={tab === t.id ? 'page' : undefined}
            className={`flex shrink-0 items-center gap-2 px-3 py-2 rounded-lg text-sm whitespace-nowrap ${tab === t.id ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}>
            {t.id !== 'all' && <img src={logo(t.id)} alt="" className="w-5 h-5 object-contain" />}{t.name}
          </button>
        ))}
      </nav>

      {error && <p role="status" className="px-4 py-2 rounded-lg border border-yellow-500/40 bg-yellow-500/10 text-yellow-200 text-sm">Can't reach the validator feed{chains.length ? '; showing the last figures received' : ''}. Trying again every few seconds.</p>}

      {tab === 'alt' ? (
        <>
        <nav className="flex gap-1 border-b border-slate-700" aria-label="Altcoinchain">
          <span aria-current="page" className="px-3 py-2 text-sm font-medium border-b-2 border-yellow-400">Validators and staking</span>
          <a href={ALT_GUI} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 px-3 py-2 text-sm text-slate-400 hover:text-white">
            <img src={logo('alt')} alt="" className="w-4 h-4 object-contain" />Altcoinchain GUI<ExternalLink size={14} aria-label="opens in a new tab" />
          </a>
        </nav>
        {chain && <AltSummary chain={chain} />}
        {/* Altcoinchain (2330) hybrid PoW/PoS staking is a self-contained page in public/alt-stake. */}
        <iframe src={`${import.meta.env.BASE_URL}alt-stake/index.html`} title="Altcoinchain Validator Staking" allow="clipboard-write"
          className="w-full h-[calc(100vh-14rem)] min-h-[640px] rounded-xl border border-white/10 bg-transparent" />
        </>
      ) : !loaded ? <p className="text-slate-400 py-10 text-center">Loading validators...</p>
      : tab === 'all' ? (
        chains.length > 0 && <>
          <ValidatorMap chains={chains} onPick={(s, v) => go(s.toLowerCase() as Tab, v.id)} />
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{chains.map((c) => <ChainCard key={c.symbol} chain={c} onOpen={() => go(c.symbol.toLowerCase() as Tab)} />)}</div>
        </>
      ) : (
        <>
          {tab === 'vdl' && (
            <div className="flex gap-3 px-4 py-3 rounded-lg border border-sky-500/40 bg-sky-500/10 text-sm text-slate-200">
              <img src={logo('vdl')} alt="" className="w-8 h-8 object-contain" />
              <p>Vidulum's own chain has shut down, so it has no validators. VDL is now a token on BeeZee, and the BeeZee validators below secure it. Staking with them uses BZE, not VDL. The Vidulum extension works here.</p>
            </div>
          )}
          {chain ? <ChainValidators chain={chain} picked={picked} onPick={setPicked} />
            : !error && <p className="text-slate-400 py-10 text-center">No data for this chain yet.</p>}
        </>
      )}
    </div>
  );
};

export default ValidatorsView;
