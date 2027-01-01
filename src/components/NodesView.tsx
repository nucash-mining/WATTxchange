import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Server, Activity, Shield, Cpu, Settings, Wifi } from 'lucide-react';
import NodeStatus from './wallet/NodeStatus';
import RPCNodeManager from './wallet/RPCNodeManager';
import RealNodeConnectionModal from './nodes/RealNodeConnectionModal';
import { NODE_ENDPOINTS, ORACLE_HOST, type NodeEndpoint } from '../config/nodeEndpoints';

/** Map each Nodes tab to its symbol in the nodeEndpoints registry. */
const TAB_TO_SYMBOL: Record<string, string> = {
  bitcoin: 'BTC',
  ethereum: 'ALT', // EVM node hosted on the Oracle fleet
  litecoin: 'LTC',
  monero: 'XMR',
  altcoin: 'ALT',
  ghost: 'GHOST',
  troll: 'TROLL',
  hth: 'HTH',
  raptoreum: 'RTM',
};

/**
 * Resolve the live network endpoint for a tab from nodeEndpoints.ts.
 * Returns the real Oracle Cloud host/IP + RPC, ElectrumX and explorer info so
 * the Nodes page reflects the actual fleet rather than mock data.
 */
const getNodeNetwork = (
  node: string,
  fallbackRpcPort: number
): {
  endpoint?: NodeEndpoint;
  host: string;
  isOracle: boolean;
  rpc: string;
  electrum?: string;
  electrumReady: boolean;
  explorer?: string;
} => {
  const endpoint = NODE_ENDPOINTS[TAB_TO_SYMBOL[node]];
  const electrumUrl = endpoint?.electrum?.[0]?.url;
  // A native/EVM RPC means we run the full node ourselves. Coins with only a
  // public Electrum server (BTC/LTC/DOGE) are NOT on our Oracle fleet — for
  // those, don't fabricate an Oracle RPC. Coins with no registry entry but a
  // known daemon (e.g. Monero) fall back to the Oracle host + port.
  const realRpc = endpoint?.nativeRpc || endpoint?.evmRpc;
  const rpc = realRpc || (electrumUrl ? undefined : `${ORACLE_HOST}:${fallbackRpcPort}`);
  const hostSource = rpc || electrumUrl || ORACLE_HOST;
  const host = hostSource.replace(/^https?:\/\//, '').split(/[:/]/)[0];
  return {
    endpoint,
    host,
    isOracle: host === ORACLE_HOST || host.endsWith('.wattxchange.app'),
    rpc,
    electrum: electrumUrl,
    electrumReady: !!endpoint?.electrumReady,
    explorer: endpoint?.explorer,
  };
};

const NodesView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'bitcoin' | 'ethereum' | 'litecoin' | 'monero' | 'altcoin' | 'ghost' | 'troll' | 'hth' | 'raptoreum'>('bitcoin');
  const [showNodeManager, setShowNodeManager] = useState(false);
  const [showRealNodeConnection, setShowRealNodeConnection] = useState(false);
  const getNodeIcon = (node: string) => {
    switch (node) {
      case 'bitcoin':
        return <img src={`${import.meta.env.BASE_URL}BTC logo.png`} alt="Bitcoin" className="w-6 h-6" />;
      case 'ethereum':
        return <img src={`${import.meta.env.BASE_URL}ETH logo.png`} alt="Ethereum" className="w-6 h-6" />;
      case 'litecoin':
        return <img src={`${import.meta.env.BASE_URL}LTC logo.png`} alt="Litecoin" className="w-6 h-6" />;
      case 'monero':
        return <img src={`${import.meta.env.BASE_URL}XMR logo.png`} alt="Monero" className="w-6 h-6" />;
      case 'altcoin':
        return <img src={`${import.meta.env.BASE_URL}Altcoinchain logo.png`} alt="Altcoinchain" className="w-6 h-6 rounded-full" />;
      case 'ghost':
        return <img src={`${import.meta.env.BASE_URL}GHOST logo.png`} alt="GHOST" className="w-6 h-6" />;
      case 'troll':
        return <img src={`${import.meta.env.BASE_URL}TROLL logo.png`} alt="Trollcoin" className="w-6 h-6" />;
      case 'hth':
        return <img src={`${import.meta.env.BASE_URL}HTH logo.webp`} alt="Help The Homeless" className="w-6 h-6" />;
      case 'raptoreum':
        return <img src={`${import.meta.env.BASE_URL}RTM logo.png`} alt="Raptoreum" className="w-6 h-6" />;
      default:
        return <Server className="w-6 h-6" />;
    }
  };

  const getConsensusType = (node: string) => {
    switch (node) {
      case 'ethereum':
      case 'ghost':
        return { type: 'PoS', icon: <Shield className="w-4 h-4 text-purple-400" /> };
      case 'bitcoin':
      case 'litecoin':
      case 'monero':
      case 'altcoin':
      case 'troll':
      case 'hth':
      case 'raptoreum':
        return { type: 'PoW', icon: <Cpu className="w-4 h-4 text-orange-400" /> };
      default:
        return { type: 'Unknown', icon: <Activity className="w-4 h-4 text-gray-400" /> };
    }
  };

  const getNodeDetails = (node: string) => {
    switch (node) {
      case 'bitcoin':
        return {
          name: 'Bitcoin Core',
          version: 'v25.0',
          dataDir: '~/.bitcoin',
          rpcPort: 8332,
          p2pPort: 8333,
          minRequirements: {
            storage: '500 GB SSD',
            memory: '8 GB RAM',
            cpu: '4 cores',
            network: '50 Mbps'
          }
        };
      case 'ethereum':
        return {
          name: 'Geth (Go Ethereum)',
          version: 'v1.13.5',
          dataDir: '~/.ethereum',
          rpcPort: 8545,
          p2pPort: 30303,
          minRequirements: {
            storage: '1 TB SSD',
            memory: '16 GB RAM',
            cpu: '4 cores',
            network: '50 Mbps'
          }
        };
      case 'litecoin':
        return {
          name: 'Litecoin Core',
          version: 'v0.21.2.2',
          dataDir: '~/.litecoin',
          rpcPort: 9332,
          p2pPort: 9333,
          minRequirements: {
            storage: '100 GB SSD',
            memory: '4 GB RAM',
            cpu: '2 cores',
            network: '10 Mbps'
          }
        };
      case 'monero':
        return {
          name: 'Monero Daemon',
          version: 'v0.18.3.1',
          dataDir: '~/.monero',
          rpcPort: 18081,
          p2pPort: 18080,
          minRequirements: {
            storage: '150 GB SSD',
            memory: '4 GB RAM',
            cpu: '2 cores',
            network: '10 Mbps'
          }
        };
      case 'altcoin':
        return {
          name: 'Altcoinchain',
          version: 'v1.0.0',
          dataDir: '~/.altcoin',
          rpcPort: 8645,
          p2pPort: 8646,
          minRequirements: {
            storage: '50 GB SSD',
            memory: '4 GB RAM',
            cpu: '2 cores',
            network: '10 Mbps'
          }
        };
      case 'ghost':
        return {
          name: 'GHOST Core',
          version: 'v2.0.0',
          dataDir: '~/.ghost',
          rpcPort: 51725,
          p2pPort: 51726,
          minRequirements: {
            storage: '20 GB SSD',
            memory: '2 GB RAM',
            cpu: '2 cores',
            network: '5 Mbps'
          }
        };
      case 'troll':
        return {
          name: 'Trollcoin Core',
          version: 'v2.0.0',
          dataDir: '~/.trollcoin',
          rpcPort: 9666,
          p2pPort: 9667,
          minRequirements: {
            storage: '10 GB SSD',
            memory: '2 GB RAM',
            cpu: '1 core',
            network: '5 Mbps'
          }
        };
      case 'hth':
        return {
          name: 'Help The Homeless Core',
          version: 'v0.14.1',
          dataDir: '~/.helpthehomeless',
          rpcPort: 13777,
          p2pPort: 13778,
          minRequirements: {
            storage: '10 GB SSD',
            memory: '2 GB RAM',
            cpu: '1 core',
            network: '5 Mbps'
          }
        };
      case 'raptoreum':
        return {
          name: 'Raptoreum Core',
          version: 'v1.3.17.02',
          dataDir: '~/.raptoreum',
          rpcPort: 9998,
          p2pPort: 9999,
          minRequirements: {
            storage: '50 GB SSD',
            memory: '4 GB RAM',
            cpu: '2 cores',
            network: '10 Mbps'
          }
        };
      default:
        return {
          name: 'Unknown Node',
          version: 'v0.0.0',
          dataDir: '~/.unknown',
          rpcPort: 0,
          p2pPort: 0,
          minRequirements: {
            storage: 'Unknown',
            memory: 'Unknown',
            cpu: 'Unknown',
            network: 'Unknown'
          }
        };
    }
  };

  const getHTHInfo = () => {
    return {
      name: 'Help The Homeless',
      ticker: 'HTH',
      algorithm: 'x25x',
      blockReward: '2500 HTH',
      blockTime: '60 seconds',
      matureTime: '101 blocks',
      difficultyAdjustment: 'DGW3',
      masternodeCollateral: '1,000,000 HTH',
      masternodeReward: '25% of block reward',
      powReward: '64.75% of block reward',
      devFunds: '10% of block reward',
      donations: '2.5% of block reward'
    };
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <motion.div 
        className="flex flex-col max-md:gap-4 md:flex-row md:items-center md:justify-between"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div>
          <h2 className="text-3xl font-bold">Blockchain Nodes</h2>
          <p className="text-slate-400 mt-1">Live status of the network's nodes, and how to run your own</p>
        </div>
        
        <div className="flex items-center space-x-3 max-md:text-sm max-md:[&>button]:whitespace-nowrap">
          <motion.button
            onClick={() => setShowRealNodeConnection(true)}
            className="flex items-center space-x-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            <Wifi className="w-4 h-4" />
            <span>Real RPC Connection</span>
          </motion.button>
          <motion.button
            onClick={() => setShowNodeManager(true)}
            className="flex items-center space-x-2 px-4 py-2 bg-slate-800/50 hover:bg-slate-700/50 rounded-lg transition-colors"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            <Settings className="w-4 h-4" />
            <span>RPC Settings</span>
          </motion.button>
        </div>
      </motion.div>

      <NodeStatus />

      {/* Node Selection Tabs */}
      <div className="flex items-center space-x-2 overflow-x-auto pb-2">
        {['bitcoin', 'ethereum', 'litecoin', 'monero', 'altcoin', 'ghost', 'troll', 'hth', 'raptoreum'].map((node) => (
          <motion.button
            key={node}
            onClick={() => setActiveTab(node as 'bitcoin' | 'litecoin' | 'monero' | 'ghost' | 'trollcoin' | 'hth' | 'rtm' | 'altcoinchain')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg whitespace-nowrap transition-colors ${
              activeTab === node
                ? 'bg-yellow-600 text-white'
                : 'bg-slate-800/50 hover:bg-slate-700/50 text-slate-300'
            }`}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            <span className="w-6 h-6 flex items-center justify-center">
              {getNodeIcon(node)}
            </span>
            <span className="capitalize">{node === 'hth' ? 'HTH' : node === 'raptoreum' ? 'RTM' : node}</span>
          </motion.button>
        ))}
      </div>

      {/* Node Dashboard */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <motion.div
          className="bg-slate-800/30 backdrop-blur-xl rounded-xl p-6 border border-slate-700/50"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-3">
              {getNodeIcon(activeTab)}
              <div>
                <h3 className="text-lg font-semibold capitalize">{activeTab === 'hth' ? 'HTH' : activeTab}</h3>
                <div className="flex items-center space-x-2">
                  <span className="text-xs bg-slate-700/50 px-2 py-1 rounded">
                    {getNodeDetails(activeTab).name}
                  </span>
                  <span className="text-xs bg-slate-700/50 px-2 py-1 rounded">
                    {getNodeDetails(activeTab).version}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex justify-between">
              <span className="text-slate-400">Consensus:</span>
              <div className="flex items-center space-x-1">
                {getConsensusType(activeTab).icon}
                <span>{getConsensusType(activeTab).type}</span>
              </div>
            </div>
          </div>

        </motion.div>

        <motion.div
          className="md:col-span-3 bg-slate-800/30 backdrop-blur-xl rounded-xl p-6 border border-slate-700/50"
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.1 }}
        >
          <h3 className="text-lg font-semibold mb-4">Node Configuration</h3>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h4 className="font-medium text-yellow-400 mb-3">Connection Details</h4>
              <div className="space-y-2 text-sm">
                {(() => {
                  const net = getNodeNetwork(activeTab, getNodeDetails(activeTab).rpcPort);
                  return (
                    <>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-400">Host:</span>
                        <span className="font-mono flex items-center gap-2 min-w-0 break-all">
                          {net.host}
                          {net.isOracle && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-orange-500/20 text-orange-300 border border-orange-500/30">
                              Oracle Cloud
                            </span>
                          )}
                        </span>
                      </div>
                      {net.rpc && (
                        <div className="flex justify-between">
                          <span className="text-slate-400">Node RPC:</span>
                          <span className="font-mono text-emerald-300">{net.rpc}</span>
                        </div>
                      )}
                      {net.electrum && (
                        <div className="flex justify-between items-center gap-3">
                          <span className="text-slate-400">ElectrumX:</span>
                          <span className="font-mono flex items-center gap-2 min-w-0 break-all">
                            {net.electrum}
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] border ${
                                net.electrumReady
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                  : 'bg-slate-500/20 text-slate-400 border-slate-500/30'
                              }`}
                            >
                              {net.electrumReady ? 'Live' : 'Pending'}
                            </span>
                          </span>
                        </div>
                      )}
                      {net.explorer && (
                        <div className="flex justify-between">
                          <span className="text-slate-400">Explorer:</span>
                          <a
                            href={net.explorer}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-blue-400 hover:underline truncate max-w-[60%] text-right"
                          >
                            {net.explorer.replace(/^https?:\/\//, '')}
                          </a>
                        </div>
                      )}
                    </>
                  );
                })()}
                <div className="flex justify-between">
                  <span className="text-slate-400">RPC Port:</span>
                  <span>{getNodeDetails(activeTab).rpcPort}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">P2P Port:</span>
                  <span>{getNodeDetails(activeTab).p2pPort}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Data Directory:</span>
                  <span className="font-mono">{getNodeDetails(activeTab).dataDir}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">RPC Username:</span>
                  <span className="font-mono">rpcuser</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">RPC Password:</span>
                  <span className="font-mono">•••••••••••••</span>
                </div>
              </div>
            </div>
            
            <div>
              <h4 className="font-medium text-yellow-400 mb-3">System Requirements</h4>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-400">Storage:</span>
                  <span>{getNodeDetails(activeTab).minRequirements.storage}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Memory:</span>
                  <span>{getNodeDetails(activeTab).minRequirements.memory}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">CPU:</span>
                  <span>{getNodeDetails(activeTab).minRequirements.cpu}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Network:</span>
                  <span>{getNodeDetails(activeTab).minRequirements.network}</span>
                </div>
              </div>
            </div>
          </div>

          {/* HTH Specific Information */}
          {activeTab === 'hth' && (
            <div className="mt-6 p-4 bg-blue-500/10 border border-blue-500/30 rounded-lg">
              <h4 className="font-medium text-blue-400 mb-3">Help The Homeless (HTH) Specifications</h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Algorithm:</span>
                    <span>{getHTHInfo().algorithm}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Block Reward:</span>
                    <span>{getHTHInfo().blockReward}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Block Time:</span>
                    <span>{getHTHInfo().blockTime}</span>
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Masternode Collateral:</span>
                    <span>{getHTHInfo().masternodeCollateral}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Masternode Reward:</span>
                    <span>{getHTHInfo().masternodeReward}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">PoW Reward:</span>
                    <span>{getHTHInfo().powReward}</span>
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Dev Funds:</span>
                    <span>{getHTHInfo().devFunds}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Donations:</span>
                    <span>{getHTHInfo().donations}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Difficulty Adjustment:</span>
                    <span>{getHTHInfo().difficultyAdjustment}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* GHOST Specific Information */}
          {activeTab === 'ghost' && (
            <div className="mt-6 p-4 bg-purple-500/10 border border-purple-500/30 rounded-lg">
              <h4 className="font-medium text-purple-400 mb-3">GHOST Proof-of-Stake Information</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Consensus:</span>
                    <span className="text-purple-400">Proof-of-Stake</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Staking Requirement:</span>
                    <span>Any amount of GHOST</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Staking Rewards:</span>
                    <span>~5% annually</span>
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Coin Maturity:</span>
                    <span>500 confirmations</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Minimum Stake Age:</span>
                    <span>3 hours</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Trollcoin Specific Information */}
          {activeTab === 'troll' && (
            <div className="mt-6 p-4 bg-orange-500/10 border border-orange-500/30 rounded-lg">
              <h4 className="font-medium text-orange-400 mb-3">Trollcoin Proof-of-Work Information</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Consensus:</span>
                    <span className="text-orange-400">Proof-of-Work</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Algorithm:</span>
                    <span>Scrypt</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Block Time:</span>
                    <span>60 seconds</span>
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Mining Hardware:</span>
                    <span>CPU/GPU</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Difficulty:</span>
                    <span>Variable</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Raptoreum Specific Information */}
          {activeTab === 'raptoreum' && (
            <div className="mt-6 p-4 bg-red-500/10 border border-red-500/30 rounded-lg">
              <h4 className="font-medium text-red-400 mb-3">Raptoreum Proof-of-Work Information</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Consensus:</span>
                    <span className="text-red-400">Proof-of-Work</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Algorithm:</span>
                    <span>GhostRider</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Block Time:</span>
                    <span>120 seconds</span>
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">SmartNodes:</span>
                    <span>Supported</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Assets:</span>
                    <span>Enabled</span>
                  </div>
                </div>
              </div>
            </div>
          )}

        </motion.div>
      </div>

      {/* Node Management Commands */}
      <motion.div
        className="bg-slate-800/30 backdrop-blur-xl rounded-xl p-6 border border-slate-700/50"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
      >
        <h3 className="text-lg font-semibold mb-4">Node Management Commands</h3>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <h4 className="font-medium text-yellow-400 mb-3">Basic Commands</h4>
            <div className="space-y-2 font-mono text-sm">
              <div className="bg-slate-900/50 rounded p-2">
                <span className="text-emerald-400">$</span> {activeTab === 'bitcoin' ? 'bitcoin-cli' : 
                                                            activeTab === 'ethereum' ? 'geth' :
                                                            activeTab === 'litecoin' ? 'litecoin-cli' :
                                                            activeTab === 'monero' ? 'monerod' :
                                                            activeTab === 'altcoin' ? 'altcoin-cli' :
                                                            activeTab === 'ghost' ? 'ghost-cli' :
                                                            activeTab === 'troll' ? 'trollcoind' :
                                                            activeTab === 'hth' ? 'helpthehomeless-cli' :
                                                            activeTab === 'raptoreum' ? 'raptoreum-cli' : 'node-cli'} getblockchaininfo
              </div>
              <div className="bg-slate-900/50 rounded p-2">
                <span className="text-emerald-400">$</span> {activeTab === 'bitcoin' ? 'bitcoin-cli' : 
                                                            activeTab === 'ethereum' ? 'geth' :
                                                            activeTab === 'litecoin' ? 'litecoin-cli' :
                                                            activeTab === 'monero' ? 'monerod' :
                                                            activeTab === 'altcoin' ? 'altcoin-cli' :
                                                            activeTab === 'ghost' ? 'ghost-cli' :
                                                            activeTab === 'troll' ? 'trollcoind' :
                                                            activeTab === 'hth' ? 'helpthehomeless-cli' :
                                                            activeTab === 'raptoreum' ? 'raptoreum-cli' : 'node-cli'} getnetworkinfo
              </div>
              <div className="bg-slate-900/50 rounded p-2">
                <span className="text-emerald-400">$</span> {activeTab === 'bitcoin' ? 'bitcoin-cli' : 
                                                            activeTab === 'ethereum' ? 'geth' :
                                                            activeTab === 'litecoin' ? 'litecoin-cli' :
                                                            activeTab === 'monero' ? 'monerod' :
                                                            activeTab === 'altcoin' ? 'altcoin-cli' :
                                                            activeTab === 'ghost' ? 'ghost-cli' :
                                                            activeTab === 'troll' ? 'trollcoind' :
                                                            activeTab === 'hth' ? 'helpthehomeless-cli' :
                                                            activeTab === 'raptoreum' ? 'raptoreum-cli' : 'node-cli'} getpeerinfo
              </div>
            </div>
          </div>
          
          <div>
            <h4 className="font-medium text-yellow-400 mb-3">Advanced Commands</h4>
            <div className="space-y-2 font-mono text-sm">
              {activeTab === 'ghost' && (
                <>
                  <div className="bg-slate-900/50 rounded p-2">
                    <span className="text-emerald-400">$</span> ghost-cli getstakinginfo
                  </div>
                  <div className="bg-slate-900/50 rounded p-2">
                    <span className="text-emerald-400">$</span> ghost-cli walletpassphrase "your_passphrase" 0 true
                  </div>
                </>
              )}
              
              {activeTab === 'troll' && (
                <>
                  <div className="bg-slate-900/50 rounded p-2">
                    <span className="text-emerald-400">$</span> trollcoind getmininginfo
                  </div>
                  <div className="bg-slate-900/50 rounded p-2">
                    <span className="text-emerald-400">$</span> trollcoind setgenerate true 4
                  </div>
                </>
              )}
              
              {activeTab === 'hth' && (
                <>
                  <div className="bg-slate-900/50 rounded p-2">
                    <span className="text-emerald-400">$</span> helpthehomeless-cli getmininginfo
                  </div>
                  <div className="bg-slate-900/50 rounded p-2">
                    <span className="text-emerald-400">$</span> helpthehomeless-cli masternode status
                  </div>
                </>
              )}
              
              {activeTab === 'raptoreum' && (
                <>
                  <div className="bg-slate-900/50 rounded p-2">
                    <span className="text-emerald-400">$</span> raptoreum-cli getmininginfo
                  </div>
                  <div className="bg-slate-900/50 rounded p-2">
                    <span className="text-emerald-400">$</span> raptoreum-cli smartnode status
                  </div>
                </>
              )}
              
              {(activeTab !== 'ghost' && activeTab !== 'troll' && activeTab !== 'hth' && activeTab !== 'raptoreum') && (
                <>
                  <div className="bg-slate-900/50 rounded p-2">
                    <span className="text-emerald-400">$</span> {activeTab === 'bitcoin' ? 'bitcoin-cli' : 
                                                              activeTab === 'ethereum' ? 'geth' :
                                                              activeTab === 'litecoin' ? 'litecoin-cli' :
                                                              activeTab === 'monero' ? 'monerod' :
                                                              activeTab === 'altcoin' ? 'altcoin-cli' : 'node-cli'} help
                  </div>
                  <div className="bg-slate-900/50 rounded p-2">
                    <span className="text-emerald-400">$</span> {activeTab === 'bitcoin' ? 'bitcoin-cli' : 
                                                              activeTab === 'ethereum' ? 'geth' :
                                                              activeTab === 'litecoin' ? 'litecoin-cli' :
                                                              activeTab === 'monero' ? 'monerod' :
                                                              activeTab === 'altcoin' ? 'altcoin-cli' :
                                                              activeTab === 'raptoreum' ? 'raptoreum-cli' : 'node-cli'} getwalletinfo
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      {/* RPC Node Manager Modal */}
      <RPCNodeManager
        isOpen={showNodeManager}
        onClose={() => setShowNodeManager(false)}
      />

      {/* Real Node Connection Modal */}
      <RealNodeConnectionModal
        isOpen={showRealNodeConnection}
        onClose={() => setShowRealNodeConnection(false)}
        chain={activeTab}
      />
    </div>
  );
};

export default NodesView;