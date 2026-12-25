import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Server, CheckCircle, AlertCircle, Clock } from 'lucide-react';

const API = import.meta.env.VITE_NODE_STATUS_API || 'https://nodes-api.wattxchange.app/api/nodes';
const REFRESH_MS = 30_000;
/** The feed probes every minute; older data than this means the feed itself stalled. */
const STALE_MS = 5 * 60_000;

type Status = 'synced' | 'syncing' | 'offline';

interface FleetNode {
  symbol: string;
  name: string;
  status: Status;
  height: number | null;
  peers: number | null;
}

interface Machine {
  checkedAt: string | null;
  nodes: FleetNode[];
}

/** Coins with a logo at public/pools/logos/<symbol>.png. */
const LOGOS = new Set(['WTX', 'ALT', 'LTC', 'XMR', 'GHOST', 'HTH', 'GOOSE', 'BITN', 'BTCZ', 'FLOP', 'IXC', 'THA', 'NU', 'KNX']);

const STATUS = {
  synced: { Icon: CheckCircle, text: 'text-emerald-400', card: 'border-emerald-500/30 bg-emerald-500/10' },
  syncing: { Icon: Clock, text: 'text-yellow-400', card: 'border-yellow-500/30 bg-yellow-500/10' },
  offline: { Icon: AlertCircle, text: 'text-red-400', card: 'border-red-500/30 bg-red-500/10' }
} as const;

interface Coin extends FleetNode {
  /** How many nodes run this coin, and how many of them answer. */
  total: number;
  up: number;
}

const RANK: Record<Status, number> = { synced: 2, syncing: 1, offline: 0 };

/** One entry per coin, showing its healthiest node, since any one of them can serve it. */
function byCoin(nodes: FleetNode[]): Coin[] {
  const coins = new Map<string, Coin>();
  for (const n of nodes) {
    const up = n.status === 'offline' ? 0 : 1;
    const c = coins.get(n.symbol);
    if (!c) {
      coins.set(n.symbol, { ...n, total: 1, up });
      continue;
    }
    const better = RANK[n.status] > RANK[c.status] || (n.status === c.status && (n.height ?? 0) > (c.height ?? 0));
    coins.set(n.symbol, { ...(better ? n : c), total: c.total + 1, up: c.up + up });
  }
  return [...coins.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const NodeCard: React.FC<{ node: Coin }> = ({ node }) => {
  const { Icon, text, card } = STATUS[node.status];
  return (
    <div className={`p-4 rounded-lg border ${card}`}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center space-x-2 min-w-0">
          {LOGOS.has(node.symbol) ? (
            <img src={`${import.meta.env.BASE_URL}pools/logos/${node.symbol.toLowerCase()}.png`} alt="" className="w-6 h-6 object-contain shrink-0" />
          ) : (
            <Server className="w-6 h-6 p-0.5 text-slate-400 shrink-0" />
          )}
          <span className="font-medium text-sm truncate" title={node.name}>{node.name}</span>
        </div>
        <Icon className={`w-4 h-4 shrink-0 ${text}`} />
      </div>
      <div className="text-xs text-slate-400">
        {node.symbol} · {node.total === 1 ? '1 node' : node.up === node.total ? `${node.total} nodes` : `${node.up} of ${node.total} nodes up`}
      </div>
      <div className="mt-1 text-xs">
        <span className={`capitalize ${text}`}>{node.status}</span>
        {node.height !== null && (
          <span className="text-slate-400">
            {node.status === 'offline' ? ' · last block ' : ' · block '}{node.height.toLocaleString()}
          </span>
        )}
      </div>
      {node.peers !== null && (
        <div className="text-xs text-slate-400">{node.peers} {node.peers === 1 ? 'peer' : 'peers'}</div>
      )}
    </div>
  );
};

const NodeStatus: React.FC = () => {
  const [machines, setMachines] = useState<Machine[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch(API, { signal: AbortSignal.timeout(15_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!active) return;
        setMachines(data.machines);
        setFailed(false);
      } catch {
        if (active) setFailed(true);
      }
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const nodes = machines?.flatMap((m) => m.nodes) ?? [];
  const running = nodes.filter((n) => n.status !== 'offline').length;
  const stale = machines?.some((m) => m.checkedAt && Date.now() - Date.parse(m.checkedAt) > STALE_MS);

  return (
    <motion.div
      className="bg-slate-800/30 backdrop-blur-xl rounded-xl p-6 border border-slate-700/50"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.2 }}
    >
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center space-x-2">
          <Server className="w-5 h-5 text-yellow-400" />
          <h3 className="text-xl font-semibold">Node Status</h3>
        </div>
        {nodes.length > 0 && (
          <span className="text-sm text-slate-400">{running} of {nodes.length} nodes running</span>
        )}
      </div>

      {(failed || stale) && (
        <p className="mb-4 text-sm text-yellow-400">
          {machines ? 'Live status is unavailable. Showing the last known state.' : 'Live node status is unavailable right now.'}
        </p>
      )}
      {!machines && !failed && <p className="text-sm text-slate-400">Checking nodes...</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {byCoin(nodes).map((coin) => (
          <NodeCard key={coin.symbol} node={coin} />
        ))}
      </div>
    </motion.div>
  );
};

export default NodeStatus;
