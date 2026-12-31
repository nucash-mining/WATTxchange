import React, { useState } from 'react';
import { motion } from 'framer-motion';
import MM2SwapInterface from './dex/MM2SwapInterface';
import P2POrderBook from './dex/P2POrderBook';

const TABS = [{ id: 'swap', label: 'Swap' }, { id: 'orders', label: 'Order Book' }] as const;

const AtomicSwapView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<typeof TABS[number]['id']>('swap');

  return (
    <div className="space-y-6">
      <motion.div
        className="flex flex-col max-md:gap-4 md:flex-row md:items-center md:justify-between"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div>
          <h2 className="text-3xl font-bold">Atomic Swaps</h2>
          <p className="text-slate-400 mt-1">Trustless P2P cryptocurrency trading</p>
        </div>
        <div className="flex items-center space-x-2 bg-slate-800/50 rounded-lg p-1 max-md:self-start">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              aria-current={activeTab === t.id ? 'page' : undefined}
              className={`px-4 py-2 rounded-md transition-colors ${activeTab === t.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </motion.div>

      {activeTab === 'swap' ? <MM2SwapInterface /> : <P2POrderBook />}
    </div>
  );
};

export default AtomicSwapView;
