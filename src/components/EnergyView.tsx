import React, { useEffect } from 'react';
import { ExternalLink, Sun } from 'lucide-react';

const ENERGY_URL = 'https://energy.wattxchange.app';

/** WATTx Energy (solar, metering and alerts), its own site shown inside the app. */
const EnergyView: React.FC = () => {
  // The menu is taller than most screens, so its lower items are clicked with the page scrolled down.
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
  <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-xl bg-yellow-500/10 border border-yellow-500/30">
          <Sun className="w-6 h-6 text-yellow-400" />
        </div>
        <div>
          <h2 className="text-2xl font-bold">WATTx Energy</h2>
          <p className="text-sm text-slate-400">Solar panels, metering and grid-use alerts</p>
        </div>
      </div>
      <a
        href={ENERGY_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors text-sm font-medium"
      >
        Open full site <ExternalLink className="w-4 h-4" />
      </a>
    </div>
    <iframe
      src={ENERGY_URL}
      title="WATTx Energy"
      className="w-full block rounded-xl border border-slate-800 bg-white h-[calc(100vh-12rem)] min-h-[480px]"
      allow="clipboard-write"
    />
  </div>
  );
};

export default EnergyView;
