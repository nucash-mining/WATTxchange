// The one list of sections. The desktop sidebar and the mobile menu both render
// from it, so a section added here shows up on every screen size.
import type { ComponentType } from 'react';
import { Wallet, TrendingUp, Gamepad2, ArrowLeftRight, Settings, ShoppingCart, Server, Zap, Search, Cpu, Coins, Link2, ShieldCheck, BookOpen, Boxes, Droplets, Bot, Store, Sun } from 'lucide-react';
import DatcordLogo from '../components/DatcordLogo';

export type ViewType = 'wallet' | 'nodes' | 'dex' | 'defi' | 'bridge' | 'mining' | 'marketplace' | 'swap' | 'settings' | 'nuchain' | 'explorer' | 'pool' | 'validators' | 'orderbook' | 'datcord' | 'liquidity' | 'ghostboy' | 'energy';

type NavIcon = ComponentType<{ className?: string }>;
export interface NavView { id: ViewType; label: string; icon: NavIcon; href?: undefined }
export interface NavLink { id: string; label: string; icon: NavIcon; href: string }
export type NavItem = NavView | NavLink;

export const NAV_ITEMS: NavItem[] = [
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'nodes', label: 'Nodes', icon: Server },
  { id: 'validators', label: 'Validators', icon: ShieldCheck },
  { id: 'explorer', label: 'Explorer', icon: Search },
  { id: 'explorers', label: 'Block Explorers', icon: Boxes, href: 'https://explorers.wattxchange.app' },
  { id: 'pool', label: 'Mining Pools', icon: Cpu },
  { id: 'dex', label: 'DEX', icon: TrendingUp },
  { id: 'liquidity', label: 'Liquidity', icon: Droplets },
  { id: 'orderbook', label: 'Orderbook', icon: BookOpen },
  { id: 'defi', label: 'DeFi Hub', icon: Coins },
  { id: 'bridge', label: 'Bridge', icon: Link2 },
  { id: 'mining', label: 'Mining Game', icon: Gamepad2 },
  { id: 'nuchain', label: 'nuChain L2', icon: Zap },
  { id: 'datcord', label: 'Datcord', icon: DatcordLogo },
  { id: 'ghostboy', label: 'GH0ST_B0Y AI', icon: Bot },
  { id: 'energy', label: 'WATTx Energy', icon: Sun },
  { id: 'marketplace', label: 'Tech Marketplace', icon: ShoppingCart },
  { id: 'swap', label: 'Atomic Swap', icon: ArrowLeftRight },
  { id: 'settings', label: 'Settings', icon: Settings },
];

// The bottom bar has room for five sections with short labels. Everything else
// in NAV_ITEMS goes into its "More" menu.
export const MOBILE_TABS: Partial<Record<ViewType, string>> = {
  wallet: 'Wallet', dex: 'DEX', pool: 'Pools', mining: 'Game', nuchain: 'nuChain',
};

// In the header on desktop; phones have no room there, so it's in "More".
export const NFT_MARKET: NavLink = { id: 'nfts', label: 'NFTs', icon: Store, href: 'https://nft.wattxchange.app' };
