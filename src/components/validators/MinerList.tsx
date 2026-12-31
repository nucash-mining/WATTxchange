import React from 'react';
import { ChainFeed, short } from '../../services/validatorFeed';
import { CopyButton } from './DelegatePanel';
import { MinerIcon } from './ValidatorMap';
import { ago, pct } from './format';

/** Who mined the proof-of-work blocks of a hybrid chain. */
const MinerList: React.FC<{ chain: ChainFeed }> = ({ chain: c }) => {
  const m = c.mining;
  if (!m) return null;
  return (
    <section className="bg-slate-800/50 border border-slate-700 rounded-lg min-w-0" aria-label="Miners">
      <h3 className="font-semibold px-4 py-3 border-b border-slate-700 flex items-center gap-2"><MinerIcon />Miners</h3>
      <p className="px-4 pt-3 text-sm text-slate-400">{m.blocks.toLocaleString()} of the last {m.windowBlocks.toLocaleString()} blocks were mined{m.blocks ? '' : '; the rest were staked, so there are no miners to list'}.</p>
      {m.miners.length > 0 && (
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm mt-2">
            <thead className="text-xs text-slate-400 text-left"><tr>
              <th className="px-4 py-2 font-medium">Payout address</th><th className="px-2 py-2 font-medium text-right">Blocks</th>
              <th className="px-2 py-2 font-medium text-right">Share of mined reward</th><th className="px-4 py-2 font-medium">Last block</th>
            </tr></thead>
            <tbody>{m.miners.map((x) => (
              <tr key={x.address} className="border-t border-slate-700/60">
                <td className="px-4 py-2"><span className="flex items-center gap-1"><span className="font-mono text-xs whitespace-nowrap" title={x.address}>{short(x.address)}</span><CopyButton text={x.address} what="address" /></span></td>
                <td className="px-2 py-2 text-right font-mono">{x.blocks.toLocaleString()}</td>
                <td className="px-2 py-2 text-right font-mono">{pct(x.share)}</td>
                <td className="px-4 py-2 whitespace-nowrap text-xs text-slate-400"><span className="font-mono">{x.lastBlock.height.toLocaleString()}</span> {ago(x.lastBlock.time)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {m.pools.map((p) => <p key={p.name} className="px-4 py-3 border-t border-slate-700 text-sm text-slate-400">Mine {c.symbol} at <a href={p.url} target="_blank" rel="noreferrer" className="text-blue-300 hover:underline">{p.name}</a>.</p>)}
    </section>
  );
};

export default MinerList;
