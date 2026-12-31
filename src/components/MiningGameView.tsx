import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Gamepad2, Coins, Trophy, Gift, ExternalLink, Maximize2, Minimize2, Download, AppWindow, FileText, BookOpen } from 'lucide-react';
import { useWallet } from '../hooks/useWallet';
import { GAME_CHAINS, GameTotals, MINING_GAME, gameTotals, pendingWatt } from '../services/miningGameStats';

// The game and the staking/claims site live on their own subdomains (GitHub
// Pages, CNAMEd from Cloudflare). The embed uses the same-origin /mining-game/
// mount for the game (instant, no cross-origin quirks); the buttons open the
// canonical subdomains.
const GAME_URL = 'https://mining-game.wattxchange.app/';
const GAME_EMBED = '/mining-game/';
const STAKE_URL = 'https://stake.mining-game.wattxchange.app/';
const WHITEPAPER_URL = 'https://mining-game.wattxchange.app/whitepaper.html';
const DOCS_URL = 'https://docs.mining-game.wattxchange.app/';

const MiningGameView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'dapp' | 'stakeclaim'>('dapp');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [gameLoaded, setGameLoaded] = useState(false);
  const installEvent = useRef<Event & { prompt?: () => void } | null>(null);
  const [installReady, setInstallReady] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); installEvent.current = e as Event & { prompt?: () => void }; setInstallReady(true); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  // Totals across Polygon and Altcoinchain, straight from the staking contracts.
  const { address } = useWallet();
  const [totals, setTotals] = useState<GameTotals | 'error' | null>(null);
  const [pending, setPending] = useState<number | 'error' | null>(null);
  useEffect(() => {
    let on = true;
    gameTotals().then((t) => { if (on) setTotals(t); }).catch(() => { if (on) setTotals('error'); });
    return () => { on = false; };
  }, []);
  useEffect(() => {
    let on = true;
    setPending(null);
    if (address) pendingWatt(address).then((p) => { if (on) setPending(p); }).catch(() => { if (on) setPending('error'); });
    return () => { on = false; };
  }, [address]);
  const total = (pick: (t: GameTotals) => number) =>
    totals === 'error' ? 'Unavailable' : totals ? pick(totals).toLocaleString(undefined, { maximumFractionDigits: 0 }) : '…';

  const installApp = () => {
    // Prefer the browser's native install prompt (installs the WATTxchange PWA
    // including this tab). Fallback: open the game standalone — its own
    // manifest + in-game INSTALL button make the game itself installable.
    if (installEvent.current?.prompt) { installEvent.current.prompt(); return; }
    window.open(GAME_URL, '_blank', 'noopener');
    alert('Install from the game window: use the "INSTALL APP" button in its corner, or the install icon in the browser address bar.');
  };
  const openWindow = (url: string) =>
    window.open(url, 'mining-game', 'popup,noopener,width=1360,height=860');

  return (
    <div className="space-y-6">
      {/* Header */}
      <motion.div 
        className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div>
          <h2 className="text-3xl font-bold">Mining Game</h2>
          <p className="text-slate-400 mt-1">Stake NFTs and earn rewards through virtual mining</p>
        </div>
        
        <div className="flex items-center gap-2 bg-slate-800/50 rounded-lg p-1 max-w-full overflow-x-auto [scrollbar-width:none]">
          <button
            onClick={() => setActiveTab('dapp')}
            className={`px-4 py-2 rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'dapp'
                ? 'bg-yellow-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Play Game
          </button>
          <button
            onClick={() => setActiveTab('stakeclaim')}
            className={`px-4 py-2 rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'stakeclaim'
                ? 'bg-yellow-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Stake &amp; Claim
          </button>
        </div>
      </motion.div>

      {/* Mining Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {[
          { label: 'NFTs staked', value: total((t) => t.nftsStaked), icon: Gamepad2, color: 'text-yellow-400' },
          { label: 'WATT staked', value: total((t) => t.wattStaked), icon: Coins, color: 'text-yellow-400' },
          { label: 'WATT paid to stakers', value: total((t) => t.wattPaid), icon: Trophy, color: 'text-emerald-400' },
          { label: 'Your pending WATT', value: !address ? 'Connect wallet' : typeof pending === 'number' ? pending.toLocaleString(undefined, { maximumFractionDigits: 2 }) : pending === 'error' ? 'Unavailable' : '…', icon: Gift, color: 'text-purple-400' }
        ].map((stat, index) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={stat.label}
              className="bg-slate-800/30 backdrop-blur-xl rounded-xl p-6 border border-slate-700/50"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: index * 0.1 }}
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-slate-400 text-sm">{stat.label}</p>
                  <p className="text-2xl font-bold">{stat.value}</p>
                </div>
                <Icon className={`w-8 h-8 ${stat.color}`} />
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Contract Addresses */}
      <motion.div
        className="bg-slate-800/30 backdrop-blur-xl rounded-xl p-6 border border-slate-700/50"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
      >
        <h3 className="text-lg font-semibold mb-4">Contract Addresses</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {GAME_CHAINS.map((c) => (
            <div key={c.chainId}>
              <h4 className="font-medium text-yellow-400 mb-2">{c.name}</h4>
              <div className="space-y-2 text-sm">
                {[['NFTs', c.items], ['WATT', c.watt], ['NFT staking', MINING_GAME], ['WATT staking', c.wattPool]].map(([label, a]) => (
                  <div key={label} className="flex justify-between gap-3 min-w-0">
                    <span className="text-slate-400 shrink-0">{label}:</span>
                    <span className="font-mono break-all text-right min-w-0">{a}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </motion.div>

      {/* Tab Content */}
      <motion.div
        key={activeTab}
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
      >
        {activeTab === 'dapp' && (
          <div className={`bg-slate-800/30 backdrop-blur-xl rounded-xl border border-slate-700/50 ${
            isFullscreen ? 'fixed inset-4 z-50' : 'relative'
          }`}>
            {/* dApp Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-6 border-b border-slate-700/50">
              <div className="flex items-center space-x-3">
                <Gamepad2 className="w-6 h-6 text-yellow-400" />
                <div>
                  <h3 className="text-xl font-semibold">The Mining Game dApp</h3>
                  <p className="text-slate-400 text-sm">
                    Fully integrated mining game experience
                  </p>
                </div>
              </div>
              
              <div className="flex flex-wrap items-center gap-2">
                <motion.button
                  onClick={installApp}
                  className="flex items-center space-x-2 px-3 py-2 bg-yellow-600 hover:bg-yellow-500 rounded-lg transition-colors text-sm"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  title={installReady ? 'Install to this computer' : 'Open the game and install it from there'}
                >
                  <Download className="w-4 h-4" />
                  <span>Install App</span>
                </motion.button>

                <motion.a
                  href={WHITEPAPER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center space-x-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors text-sm"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  title="Read The Mining Game whitepaper"
                >
                  <FileText className="w-4 h-4" />
                  <span>Whitepaper</span>
                </motion.a>

                <motion.a
                  href={DOCS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center space-x-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors text-sm"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  title="How to claim, migrate, mine, host a pool and use the bridges"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Docs</span>
                </motion.a>

                <motion.button
                  onClick={() => openWindow(GAME_URL)}
                  className="flex items-center space-x-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors text-sm"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <AppWindow className="w-4 h-4" />
                  <span>Open in New Window</span>
                </motion.button>

                <motion.a
                  href={GAME_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center space-x-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors text-sm"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>New Tab</span>
                </motion.a>

                <motion.button
                  onClick={() => setIsFullscreen(!isFullscreen)}
                  className="p-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </motion.button>
              </div>
            </div>
            
            {/* Embedded 3D game (same-origin mount; WASD/X walk, F for mouse-look) */}
            <div className={`relative ${isFullscreen ? 'h-[calc(100vh-8rem)]' : 'h-[600px]'}`}>
              <iframe
                src={GAME_EMBED}
                className="w-full h-full rounded-b-xl"
                title="The Mining Game"
                allow="clipboard-read; clipboard-write; web-share; pointer-lock; fullscreen"
                loading="lazy"
                onLoad={() => setGameLoaded(true)}
              />

              {!gameLoaded && (
                <div className="absolute inset-0 bg-slate-900/50 flex items-center justify-center rounded-b-xl pointer-events-none">
                  <div className="text-center">
                    <motion.div
                      className="w-12 h-12 border-4 border-yellow-400 border-t-transparent rounded-full mx-auto mb-4"
                      animate={{ rotate: 360 }}
                      transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                    />
                    <p className="text-slate-400">Loading Mining Game...</p>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Actions */}
            <div className="p-4 border-t border-slate-700/50 bg-slate-900/30 rounded-b-xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-400">
                  <span>🎮 Interactive mining simulation</span>
                  <span>💎 NFT staking rewards</span>
                  <span>⚡ Real-time WATT earnings</span>
                </div>
                <div className="flex items-center space-x-2">
                  <div className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse"></div>
                  <span className="text-sm text-emerald-400">Live</span>
                </div>
              </div>
            </div>
          </div>
        )}
        {activeTab === 'stakeclaim' && (
          <div className="bg-slate-800/30 backdrop-blur-xl rounded-xl border border-slate-700/50">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-6 border-b border-slate-700/50">
              <div className="flex items-center space-x-3">
                <Trophy className="w-6 h-6 text-yellow-400" />
                <div>
                  <h3 className="text-xl font-semibold">Staking &amp; Claims</h3>
                  <p className="text-slate-400 text-sm">
                    NFT + WATT staking, inventory, rigs and cross-chain claims — stake.mining-game.wattxchange.app
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <motion.button
                  onClick={() => openWindow(STAKE_URL)}
                  className="flex items-center space-x-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors text-sm"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <AppWindow className="w-4 h-4" />
                  <span>Open in New Window</span>
                </motion.button>
                <motion.a
                  href={STAKE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center space-x-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors text-sm"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>New Tab</span>
                </motion.a>
              </div>
            </div>
            <div className="relative h-[700px]">
              <iframe
                src={STAKE_URL}
                className="w-full h-full rounded-b-xl"
                title="Mining Game Staking and Claims"
                allow="clipboard-read; clipboard-write; web-share"
                loading="lazy"
              />
            </div>
          </div>
        )}
      </motion.div>

      {/* Fullscreen overlay backdrop */}
      {isFullscreen && (
        <motion.div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-40"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          onClick={() => setIsFullscreen(false)}
        />
      )}

    </div>
  );
};

export default MiningGameView;