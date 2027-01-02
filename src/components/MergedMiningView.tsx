import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Copy, Check, Info, Activity, Wrench } from 'lucide-react';
import HashrateChart from './mining/HashrateChart';
import {
  hashrateStatsService,
  type HashrateSnapshot,
  type HashrateHistory,
} from '../services/hashrateStatsService';

const WATT_LOGO = 'https://raw.githubusercontent.com/nucash-mining/WATTxchange/main/WATT%20logo.png';

const DEFAULT_HOST = 'pools.wattxchange.app';

interface MinerConfig {
  name: string;
  command: string;
  note?: string;
}

interface CoinData {
  id: string;
  ticker: string;
  name: string;
  logo: string;
  logoFallback?: string;
  sub: string;
  algorithm: string;
  port: number; // 0: no stratum
  portLabel: string;
  portColor: 'green' | 'yellow';
  wtxRewardAlgo: string;
  statusLabel: string;
  statusColor: 'green' | 'yellow';
  userField: string;
  passField: string;
  miners: MinerConfig[];
  infoHtml: string;
}

const COINS: CoinData[] = [
  {
    id: 'xmr',
    ticker: 'XMR',
    name: 'Monero',
    logo: 'https://assets.coingecko.com/coins/images/69/large/monero_logo.png',
    sub: 'RandomX · Mine Monero and WATTx with your CPU',
    algorithm: 'RandomX',
    port: 3333,
    portLabel: '3333',
    portColor: 'green',
    wtxRewardAlgo: 'RandomX',
    statusLabel: 'Open',
    statusColor: 'green',
    userField: 'XMR_ADDRESS+WTX_ADDRESS.rig1',
    passField: 'x',
    miners: [
      {
        name: 'XMRig: Monero and WATTx',
        command: `xmrig -o pools.wattxchange.app:3333 --coin monero \\
  -u XMR_ADDRESS+WTX_ADDRESS.rig1 -p x`,
        note: 'Mines both coins. Run it in XMRig’s folder (on Linux, start it with ./xmrig) and replace XMR_ADDRESS and WTX_ADDRESS with your own.',
      },
      {
        name: 'WATTx wallet’s built-in miner: WATTx only',
        command: `Pool URL:    stratum+tcp://pools.wattxchange.app:3333
Worker Name: rig1`,
        note: 'Mines WATTx only and pays the address chosen under Reward Address. It has no box for a Monero address, so don’t paste the User line above into Worker Name. Leave Password empty.',
      },
    ],
    infoHtml:
      'You earn WTX for your share of the work. Don\'t count on XMR as well: this pool hasn\'t confirmed any XMR payouts to miners yet. <a href="/miner-setup.html#monero" target="_blank" rel="noopener" style="color:#facc15;text-decoration:underline"><strong>Open the setup form</strong></a> to check your addresses and save a ready-made file.',
  },
  {
    id: 'bit',
    ticker: 'BITN',
    name: 'Bitnet',
    logo: 'https://avatars.githubusercontent.com/u/121768826?v=4',
    logoFallback: WATT_LOGO,
    sub: 'SHA-256d · Mine Bitnet and WATTx with an ASIC',
    algorithm: 'SHA-256d',
    port: 3334,
    portLabel: '3334',
    portColor: 'green',
    wtxRewardAlgo: 'SHA-256d',
    statusLabel: 'Open',
    statusColor: 'green',
    userField: 'BITN_ADDRESS+WTX_ADDRESS.rig1',
    passField: 'x',
    miners: [
      {
        name: 'ASIC pool settings',
        command: `URL:      stratum+tcp://pools.wattxchange.app:3334
User:     BITN_ADDRESS+WTX_ADDRESS.rig1
Password: x`,
      },
    ],
    infoHtml:
      'You earn WTX for your share of the work. Don\'t count on BITN as well: this pool hasn\'t confirmed any BITN payouts to miners yet. <a href="/miner-setup.html#bitnet" target="_blank" rel="noopener" style="color:#facc15;text-decoration:underline"><strong>Open the setup form</strong></a> to check your addresses and save a ready-made file.',
  },
  {
    id: 'chta',
    ticker: 'CHTA',
    name: 'Cheetahcoin',
    logo: '/pools/logos/chta.png',
    logoFallback: WATT_LOGO,
    sub: 'SHA-256d · Mine Cheetahcoin and WATTx with an ASIC',
    algorithm: 'SHA-256d',
    port: 3338,
    portLabel: '3338',
    portColor: 'green',
    wtxRewardAlgo: 'SHA-256d',
    statusLabel: 'Open',
    statusColor: 'green',
    userField: 'CHTA_ADDRESS+WTX_ADDRESS.rig1',
    passField: 'x',
    miners: [
      {
        name: 'ASIC pool settings',
        command: `URL:      stratum+tcp://pools.wattxchange.app:3338
User:     CHTA_ADDRESS+WTX_ADDRESS.rig1
Password: x`,
      },
    ],
    infoHtml:
      'You earn WTX for your share of the work. Don\'t count on CHTA as well: this pool hasn\'t confirmed any CHTA payouts to miners yet. <a href="/miner-setup.html#cheetahcoin" target="_blank" rel="noopener" style="color:#facc15;text-decoration:underline"><strong>Open the setup form</strong></a> to check your addresses and save a ready-made file.',
  },
  {
    id: 'alt',
    ticker: 'ALT',
    name: 'Altcoinchain',
    logo: 'https://avatars.githubusercontent.com/u/115709361?v=4',
    sub: 'Ethash · Mine Altcoinchain and WATTx with your GPU',
    algorithm: 'Ethash',
    port: 3336,
    portLabel: '3336',
    portColor: 'green',
    wtxRewardAlgo: 'Ethash',
    statusLabel: 'Open',
    statusColor: 'green',
    userField: 'ALT_ADDRESS+WTX_ADDRESS.rig1',
    passField: 'x',
    miners: [
      {
        name: 'lolMiner',
        command: `lolMiner --algo ETHASH --ethstratum ETHPROXY \\
  --pool pools.wattxchange.app:3336 \\
  --user ALT_ADDRESS+WTX_ADDRESS.rig1 --pass x`,
      },
    ],
    infoHtml:
      'You earn WTX for your share of the work. Don\'t count on ALT as well: this pool hasn\'t confirmed any ALT payouts to miners yet. <a href="/miner-setup.html#altcoinchain" target="_blank" rel="noopener" style="color:#facc15;text-decoration:underline"><strong>Open the setup form</strong></a> to check your addresses and save a ready-made file.',
  },
  {
    id: 'btcz',
    ticker: 'BTCZ',
    name: 'BitcoinZ',
    logo: 'https://avatars.githubusercontent.com/u/33205606?s=200&v=4',
    logoFallback: 'https://btczexplorer.blockhub.info/img/bitcoinz-logo.png',
    sub: 'Equihash 144,5 · Mine BitcoinZ and WATTx with your GPU',
    algorithm: 'Equihash 144,5',
    port: 3337,
    portLabel: '3337',
    portColor: 'green',
    wtxRewardAlgo: 'Equihash 144,5',
    statusLabel: 'Open',
    statusColor: 'green',
    userField: 'BTCZ_ADDRESS+WTX_ADDRESS.rig1',
    passField: 'x',
    miners: [
      {
        name: 'lolMiner',
        command: `lolMiner --algo EQUI144_5 --pers BitcoinZ \\
  --pool pools.wattxchange.app:3337 \\
  --user BTCZ_ADDRESS+WTX_ADDRESS.rig1 --pass x`,
      },
    ],
    infoHtml:
      'You earn WTX for your share of the work. Don\'t count on BTCZ as well: this pool hasn\'t confirmed any BTCZ payouts to miners yet. <a href="/miner-setup.html#bitcoinz" target="_blank" rel="noopener" style="color:#facc15;text-decoration:underline"><strong>Open the setup form</strong></a> to check your addresses and save a ready-made file.',
  },
  {
    id: 'goose',
    ticker: 'GOOSE',
    name: 'GooseCoin',
    logo: '/GOOSE logo.png',
    sub: 'GPU science, switching to GH0ST_B0Y LLM jobs when they arrive',
    algorithm: 'Kessler@Home',
    port: 0,
    portLabel: 'None',
    portColor: 'yellow',
    wtxRewardAlgo: 'None',
    statusLabel: 'GPU science',
    statusColor: 'green',
    userField: '',
    passField: '',
    miners: [
      {
        name: 'GPU on Linux: GH0ST_B0Y agent, science when idle',
        command: `python3 ghostboy-agent.py \\
  --token YOUR_AGENT_TOKEN \\
  --science ~/.local/share/GOOSECOIN-MAIN/science \\
  --science-port 31429 \\
  --science-share 70`,
      },
      {
        name: 'GPU on Windows (Command Prompt): GH0ST_B0Y agent, science when idle',
        command: `py -3 ghostboy-agent.py --token YOUR_AGENT_TOKEN --science "%LOCALAPPDATA%\\GOOSECOIN-MAIN\\science" --science-port 31429`,
      },
    ],
    infoHtml:
      '<a href="/miner-setup.html#goosecoin" target="_blank" rel="noopener" style="color:#facc15;text-decoration:underline"><strong>Open the setup form</strong></a> to enter your Kessler@Home account key and save a ready-made file for your GPU.<br><br><strong>How it works:</strong> 80% of each GooseCoin block pays for Kessler@Home science. When you use the LLM in Ollama, or a job arrives from another user on the network, the agent pauses science and gives the LLM your GPU. After about four minutes without LLM work, science gets the GPU back. The two take turns, so an hour spent on LLM jobs earns LLM host pay, not science credit. To be paid GOOSE, link your Kessler@Home account to your address in the GooseCoin wallet.<br><br>GooseCoin is not merge-mined with WATTx.',
  },
];

const VALID_IDS = COINS.map((c) => c.id);

const GUIDES: { label: string; href: string }[] = [
  { label: 'All mining pools', href: '/pools/' },
  { label: 'Pool stats and charts', href: '/pools/stats/' },
  { label: 'Miner setup form', href: '/miner-setup.html' },
  { label: 'CPU mining with GPU science or LLM jobs', href: '/pools/randomx/' },
  { label: 'GH0ST_B0Y LLM', href: 'https://llm.wattxchange.app/' },
  { label: 'Run a GH0ST_B0Y node', href: 'https://llm.wattxchange.app/run-a-node' },
  { label: 'GH0ST_B0Y hosting docs', href: 'https://llm.wattxchange.app/docs/hosting' },
];

// ── Stat card ─────────────────────────────────────────────────────────────────
interface StatCardProps {
  label: string;
  value: string;
  color?: 'default' | 'green' | 'yellow';
}

const StatCard: React.FC<StatCardProps> = ({ label, value, color = 'default' }) => {
  const valueClass =
    color === 'green'
      ? 'text-green-400'
      : color === 'yellow'
      ? 'text-yellow-400'
      : 'text-indigo-300';

  return (
    <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl px-5 py-4">
      <p className="text-xs uppercase tracking-wider text-slate-500 mb-1">{label}</p>
      <p className={`text-xl font-bold ${valueClass}`}>{value}</p>
    </div>
  );
};

// ── Copy button ───────────────────────────────────────────────────────────────
interface CopyButtonProps {
  text: string;
  copyKey: string;
  activeKey: string;
  onCopy: (text: string, key: string) => void;
}

const CopyButton: React.FC<CopyButtonProps> = ({ text, copyKey, activeKey, onCopy }) => {
  const copied = activeKey === copyKey;
  return (
    <button
      onClick={() => onCopy(text, copyKey)}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium
        bg-slate-700/60 text-slate-400 hover:bg-slate-600/60 hover:text-slate-200
        border border-slate-600/50 transition-all duration-150 flex-shrink-0"
      aria-label="Copy to clipboard"
    >
      {copied ? (
        <>
          <Check className="w-3 h-3 text-green-400" />
          <span className="text-green-400">Copied!</span>
        </>
      ) : (
        <>
          <Copy className="w-3 h-3" />
          <span>Copy</span>
        </>
      )}
    </button>
  );
};

// ── Main component ────────────────────────────────────────────────────────────
const MergedMiningView: React.FC = () => {
  const [selectedId, setSelectedId] = useState<string>(() => {
    // The chain lives in the second segment ("#mm/xmr"); the first names this
    // view, so writing a bare coin id there would replace "#mm" and make the
    // link resolve to the wallet tab when shared.
    const segments = window.location.hash.replace(/^#\/?/, '').split('/');
    const chain = segments[1] ?? (VALID_IDS.includes(segments[0]) ? segments[0] : '');
    return VALID_IDS.includes(chain) ? chain : 'xmr';
  });
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'setup' | 'hashrate'>('setup');
  const [hashSnapshot, setHashSnapshot] = useState<HashrateSnapshot | null>(null);
  const [hashHistory, setHashHistory] = useState<HashrateHistory>({});

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [snap, hist] = await Promise.all([
          hashrateStatsService.getCurrent(),
          hashrateStatsService.getHistory(),
        ]);
        if (cancelled) return;
        setHashSnapshot(snap);
        setHashHistory(hist);
      } catch {
        // no numbers: the Hashrate tab stays hidden
      }
    };
    void load();
    const timer = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  // Sync hash on selection change, keeping the view segment intact so the URL
  // still identifies this page (replaceState fires no hashchange, so App's
  // listener can't loop on it).
  useEffect(() => {
    history.replaceState(null, '', '#mm/' + selectedId);
  }, [selectedId]);

  const handleCopy = useCallback((text: string, key: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1500);
    });
  }, []);

  const coin = COINS.find((c) => c.id === selectedId) ?? COINS[0];
  // The collector also reports test networks. Only mainnet numbers belong on this page.
  const mainnetChains = (hashSnapshot?.chains ?? [])
    .map((c) => ({ ...c, nets: c.nets.filter((n) => n.net === 'mainnet') }))
    .filter((c) => c.nets.length > 0);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Page-level header */}
      <div className="px-6 pt-6 max-md:px-2 max-md:pt-2 pb-0 flex-shrink-0">
        <h2 className="text-2xl font-bold text-white">WATTx Merged Mining</h2>
        <p className="text-slate-400 text-sm mt-1">
          Mine Monero, Bitnet, Cheetahcoin, Altcoinchain or BitcoinZ, and the same work earns WTX
        </p>

        <nav aria-label="Pools, stats and guides" className="flex flex-wrap gap-2 mt-3">
          {GUIDES.map((g) => (
            <a
              key={g.href}
              href={g.href}
              target="_blank"
              rel="noopener"
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-slate-700/60 text-slate-300
                hover:bg-slate-600/60 hover:text-white border border-slate-600/50 transition-colors"
            >
              {g.label}
            </a>
          ))}
        </nav>

        {/* Tab switcher */}
        <div className="flex gap-1 mt-4 mb-0 border-b border-slate-700/50">
          {mainnetChains.length > 0 && (
            <button
              onClick={() => setActiveTab('hashrate')}
              className={`px-5 py-2 text-sm font-medium rounded-t-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'hashrate'
                  ? 'bg-slate-800 text-yellow-400 border border-b-0 border-slate-700/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Activity className="w-4 h-4" /> Hashrate
            </button>
          )}
          <button
            onClick={() => setActiveTab('setup')}
            className={`px-5 py-2 text-sm font-medium rounded-t-lg transition-colors flex items-center gap-1.5 ${
              activeTab === 'setup'
                ? 'bg-slate-800 text-yellow-400 border border-b-0 border-slate-700/50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Wrench className="w-4 h-4" /> Miner Setup
          </button>
        </div>
      </div>

      {/* Per-chain hashrate charts: total network vs WATTx merged hashrate */}
      {activeTab === 'hashrate' && (
        <div className="flex-1 min-h-0 overflow-y-auto px-6 max-md:px-2 pt-4 pb-6">
          {hashSnapshot && (
            <>
              <p className="text-xs text-slate-500 mb-4">
                Total network hashrate per parent chain vs the hashrate merged-mining WATTx, with
                the pool's share of each chain. Updated{' '}
                {new Date(hashSnapshot.updated).toLocaleTimeString()} — refreshes every minute.
              </p>
              {mainnetChains.map((c) => (
                <div key={c.chain}>
                  <h2 className="text-sm font-semibold text-white mb-2 capitalize flex items-center gap-2">
                    {c.chain}
                    <span className="text-xs font-normal text-slate-500 uppercase">{c.algo}</span>
                    {c.nets.map((n) => (
                      <span
                        key={n.net}
                        className="text-[10px] font-normal px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700/50 text-slate-400"
                      >
                        {n.net}:{n.port} · {n.miners} miner{n.miners === 1 ? '' : 's'}
                      </span>
                    ))}
                  </h2>
                  <HashrateChart
                    stats={c}
                    history={hashHistory[c.chain] ?? []}
                    rewardWtx={
                      hashSnapshot.wtx_block_reward.mainnet ?? null
                    }
                  />
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* Body: sidebar + main — miner setup tab */}
      {activeTab === 'setup' && <div className="flex max-md:flex-col flex-1 min-h-0 overflow-hidden">
        {/* ── Sidebar ── */}
        <aside
          className="w-52 max-md:w-full flex-shrink-0 bg-slate-900/60 border-r max-md:border-r-0 max-md:border-b
            border-slate-700/50 overflow-y-auto flex flex-col"
        >
          <p className="text-xs uppercase tracking-widest text-slate-500 px-4 pt-5 pb-3 max-md:pt-3 max-md:pb-2">
            Parent Chains
          </p>
          <div className="flex flex-col max-md:flex-row gap-0.5 max-md:gap-1.5 px-2 pb-4 max-md:pb-3 max-md:overflow-x-auto scrollbar-hide">
            {COINS.map((c) => {
              const isActive = c.id === selectedId;
              return (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`flex items-center gap-2.5 w-full max-md:w-auto max-md:shrink-0 px-2.5 py-2 rounded-lg text-sm
                    text-left transition-all duration-150 ${
                      isActive
                        ? 'bg-yellow-600/20 border border-yellow-500/30 text-yellow-400'
                        : 'bg-transparent border border-transparent text-slate-300 hover:bg-slate-700/50'
                    }`}
                >
                  <img
                    src={c.logo}
                    alt={c.ticker}
                    className="w-6 h-6 rounded-full object-cover flex-shrink-0 bg-slate-700"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = c.logoFallback ?? WATT_LOGO;
                    }}
                  />
                  <span className="flex-1 truncate font-medium">{c.name}</span>
                  <span
                    className={`text-xs flex-shrink-0 ${
                      isActive ? 'text-yellow-400' : 'text-slate-500'
                    }`}
                  >
                    {c.ticker}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* ── Main panel ── */}
        <main className="flex-1 min-w-0 overflow-y-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={coin.id}
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.18 }}
              className="px-8 max-md:px-2 py-7 max-md:py-5 max-w-3xl"
            >
              {/* Page header */}
              <div className="flex items-center gap-4 mb-7">
                <img
                  src={coin.logo}
                  alt={coin.ticker}
                  className="w-14 h-14 rounded-full object-cover flex-shrink-0 bg-slate-700"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = coin.logoFallback ?? WATT_LOGO;
                  }}
                />
                <div>
                  <h1 className="text-2xl font-bold text-white">
                    {coin.name}{coin.port > 0 && <> <span className="text-slate-500">×</span> WATTx</>}
                  </h1>
                  <p className="text-slate-400 text-sm mt-0.5">{coin.sub}</p>
                </div>
              </div>

              {/* Stats row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-7">
                <StatCard label="Algorithm" value={coin.algorithm} />
                <StatCard label="Stratum Port" value={coin.portLabel} color={coin.portColor} />
                <StatCard label="WTX Reward Algo" value={coin.wtxRewardAlgo} color="yellow" />
                <StatCard
                  label={coin.id === 'alt' ? 'Chain ID' : 'Status'}
                  value={coin.statusLabel}
                  color={coin.statusColor}
                />
              </div>

              {/* Stratum Connection */}
              {coin.port > 0 && (<>
              <h2 className="text-sm font-semibold text-white mb-3 pb-2 border-b border-slate-700/50">
                Stratum Connection
              </h2>
              <div className="bg-slate-900/60 rounded-xl border border-slate-700/50 px-5 py-4 mb-7 space-y-3">
                {/* Host row */}
                <div className="flex items-center gap-3">
                  <span className="text-xs uppercase tracking-wider text-slate-500 w-16 flex-shrink-0">
                    Host
                  </span>
                  <span className="font-mono text-sm bg-black/40 border border-slate-700/50 rounded-md px-3 py-1.5 flex-1 min-w-0 break-all text-slate-200">
                    {DEFAULT_HOST}
                  </span>
                  <CopyButton
                    text={DEFAULT_HOST}
                    copyKey={`${coin.id}-host`}
                    activeKey={copiedKey}
                    onCopy={handleCopy}
                  />
                </div>
                {/* Port row */}
                <div className="flex items-center gap-3">
                  <span className="text-xs uppercase tracking-wider text-slate-500 w-16 flex-shrink-0">
                    Port
                  </span>
                  <span className="font-mono text-sm bg-black/40 border border-slate-700/50 rounded-md px-3 py-1.5 flex-1 min-w-0 break-all text-slate-200">
                    {coin.port}
                  </span>
                </div>
                {/* User row */}
                <div className="flex items-center gap-3">
                  <span className="text-xs uppercase tracking-wider text-slate-500 w-16 flex-shrink-0">
                    User
                  </span>
                  <span className="font-mono text-sm bg-black/40 border border-slate-700/50 rounded-md px-3 py-1.5 flex-1 min-w-0 break-all text-slate-400">
                    {coin.userField}
                  </span>
                </div>
                {/* Pass row */}
                <div className="flex items-center gap-3">
                  <span className="text-xs uppercase tracking-wider text-slate-500 w-16 flex-shrink-0">
                    Pass
                  </span>
                  <span className="font-mono text-sm bg-black/40 border border-slate-700/50 rounded-md px-3 py-1.5 flex-1 min-w-0 break-all text-slate-400">
                    {coin.passField}
                  </span>
                </div>
              </div>

              </>)}

              {/* Miner Configs */}
              <h2 className="text-sm font-semibold text-white mb-3 pb-2 border-b border-slate-700/50">
                Miner Configs
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-7">
                {coin.miners.map((miner) => (
                  <div
                    key={miner.name}
                    className="bg-slate-800/50 border border-slate-700/50 rounded-xl px-4 py-4"
                  >
                    <p className="text-sm font-semibold text-white mb-2">{miner.name}</p>
                    <pre className="bg-black/40 rounded-lg p-3 text-xs font-mono text-green-300 overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
                      {miner.command}
                    </pre>
                    {miner.note && <p className="text-xs text-slate-400 leading-relaxed mt-2">{miner.note}</p>}
                  </div>
                ))}
              </div>

              {/* Info box */}
              <div className="bg-blue-600/10 border border-blue-500/30 rounded-xl p-4 flex gap-3">
                <Info className="w-4 h-4 text-blue-400 flex-shrink-0 mt-0.5" />
                <p
                  className="text-sm text-slate-300 leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: coin.infoHtml }}
                />
              </div>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>}
    </div>
  );
};

export default MergedMiningView;
