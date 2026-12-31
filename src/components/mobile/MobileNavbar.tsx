import React from 'react';
import { motion } from 'framer-motion';
import { MoreHorizontal, ExternalLink } from 'lucide-react';
import { MOBILE_TABS, NAV_ITEMS, NFT_MARKET, NavItem, NavView, ViewType } from '../../config/navigation';

interface MobileNavbarProps {
  currentView: string;
  onViewChange: (view: ViewType) => void;
  isNativeApp?: boolean;
}

const isTab = (item: NavItem): item is NavView => !item.href && item.id in MOBILE_TABS;
const TABS = NAV_ITEMS.filter(isTab);
const MORE_ITEMS: NavItem[] = [...NAV_ITEMS.filter((item) => !isTab(item)), NFT_MARKET];

const MobileNavbar: React.FC<MobileNavbarProps> = ({ currentView, onViewChange, isNativeApp }) => {
  const [showMore, setShowMore] = React.useState(false);
  const moreActive = showMore || MORE_ITEMS.some((item) => item.id === currentView);

  const open = (item: NavItem) => {
    if (item.href) window.open(item.href, '_blank', 'noopener,noreferrer');
    else onViewChange((item as NavView).id);
    setShowMore(false);
  };

  return (
    <>
      {/* More drawer */}
      {showMore && (
        <motion.div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          onClick={() => setShowMore(false)}
        >
          <motion.nav
            id="mobile-more"
            aria-label="More sections"
            className={`absolute ${isNativeApp ? 'bottom-20' : 'bottom-16'} left-0 right-0 max-h-[70vh] overflow-y-auto bg-gray-900/95 border-t border-gray-800 px-3 py-3 grid grid-cols-3 gap-2`}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: 'spring', damping: 20 }}
            onClick={e => e.stopPropagation()}
          >
            {MORE_ITEMS.map(item => {
              const Icon = item.icon;
              const isActive = currentView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => open(item)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center gap-1.5 min-h-[68px] px-1 py-2 rounded-xl text-xs font-medium border transition-colors ${
                    isActive
                      ? 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30'
                      : 'bg-gray-800/50 text-gray-300 border-transparent hover:bg-gray-700/50'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-center leading-tight">{item.label}</span>
                  {item.href && <ExternalLink className="absolute top-1.5 right-1.5 w-3 h-3 opacity-60" />}
                </button>
              );
            })}
          </motion.nav>
        </motion.div>
      )}

      {/* Bottom bar */}
      <motion.div
        className={`fixed bottom-0 left-0 right-0 bg-black/95 backdrop-blur-xl border-t border-gray-800 z-40 ${isNativeApp ? 'safe-area-bottom' : ''}`}
        initial={{ y: 100 }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', damping: 20 }}
      >
        <div className={`flex justify-around items-center ${isNativeApp ? 'h-20' : 'h-16'}`}>
          {TABS.map(item => {
            const Icon = item.icon;
            const isActive = currentView === item.id;
            return (
              <motion.button
                key={item.id}
                onClick={() => open(item)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center w-14 h-full ${
                  isActive
                    ? item.id === 'nuchain' ? 'text-purple-400' : 'text-yellow-400'
                    : 'text-gray-500'
                }`}
                whileTap={{ scale: 0.9 }}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] mt-0.5">{MOBILE_TABS[item.id]}</span>
                {isActive && (
                  <motion.div
                    className={`absolute bottom-0 w-10 h-0.5 rounded-t ${
                      item.id === 'nuchain' ? 'bg-purple-400' : 'bg-yellow-400'
                    }`}
                    layoutId="mobileTab"
                  />
                )}
              </motion.button>
            );
          })}

          {/* More button */}
          <motion.button
            onClick={() => setShowMore(v => !v)}
            aria-expanded={showMore}
            aria-controls="mobile-more"
            className={`flex flex-col items-center justify-center w-14 h-full ${moreActive ? 'text-yellow-400' : 'text-gray-500'}`}
            whileTap={{ scale: 0.9 }}
          >
            <MoreHorizontal className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">More</span>
          </motion.button>
        </div>
      </motion.div>
    </>
  );
};

export default MobileNavbar;
