interface CoinMarketCapResponse {
  data: {
    [key: string]: {
      quote: {
        USD: {
          price: number;
          percent_change_24h: number;
          volume_24h: number;
          market_cap: number;
        };
      };
    };
  };
}

interface CoinGeckoResponse {
  [key: string]: {
    usd: number;
    usd_24h_change: number;
    usd_24h_vol: number;
    usd_market_cap: number;
  };
}

interface PriceData {
  symbol: string;
  price: number;
  change24h: number;
  changePercent24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  marketCap: number;
  lastUpdated: Date;
  source: string;
}

interface GasFees {
  slow: { gasPrice: string; estimatedTime: string };
  normal: { gasPrice: string; estimatedTime: string };
  fast: { gasPrice: string; estimatedTime: string };
  custom?: { gasPrice: string; estimatedTime: string };
}

/** The WATTxchange price collector — Kraken + CMC + CoinPaprika + CoinGecko +
 *  DexScreener, aggregated server-side so no visitor hits a rate limit. */
const STATS_RELAY_URL = 'https://stats-api.wattxchange.app/api/prices';

/** On-chain price aggregator for WATTxchange's own tokens (ALT, WATT, WTX),
 *  which are listed on no CEX or general DEX aggregator. It derives USD from
 *  DEX pool reserves (QuickSwap WATTv2/WPOL, SwapinDEX wALT/WATT) and the
 *  WATT⇄WTX desk ratio. The stats relay above now also carries these three, so
 *  this is a direct fallback for when the relay is mid-restart. */
const BRIDGE_PRICES_URL = 'https://bridge.wattxchange.app/api/prices';
const ECOSYSTEM_SYMBOLS = ['ALT', 'WATT', 'WTX'];

/** One coin as served by /api/prices on the stats collector. */
interface RelayCoin {
  symbol: string;
  price: number;
  changePercent24h?: number;
  volume24h?: number;
  marketCap?: number;
  source?: string;
}

class PriceService {
  private cache = new Map<string, { data: PriceData; timestamp: number }>();
  private cacheTimeout = 30000; // 30 seconds
  private gasFeeCache = new Map<number, { data: GasFees; timestamp: number }>();
  private gasCacheTimeout = 15000; // 15 seconds

  // API configurations
  private apis = {
    coinMarketCap: {
      baseUrl: 'https://pro-api.coinmarketcap.com/v1',
      key: import.meta.env.VITE_CMC_API_KEY || '',
      symbolMap: {
        'ALT': 'ALT',
        'BTC': 'BTC',
        'ETH': 'ETH',
        'LTC': 'LTC',
        'XMR': 'XMR',
        'DOGE': 'DOGE',
        'GHOST': 'GHOST',
        'TROLL': 'TROLL',
        'HTH': 'HTH',
        'RTM': 'RTM',
        'SOL': 'SOL'
      }
    },
    coinGecko: {
      baseUrl: 'https://api.coingecko.com/api/v3',
      symbolMap: {
        'ALT': 'altcoinchain',
        'BTC': 'bitcoin',
        'ETH': 'ethereum',
        'LTC': 'litecoin',
        'XMR': 'monero',
        'DOGE': 'dogecoin',
        'GHOST': 'ghost',
        'TROLL': 'trollcoin',
        'HTH': 'help-the-homeless',
        'RTM': 'raptoreum',
        'SOL': 'solana'
      }
    },
    coinPaprika: {
      baseUrl: 'https://api.coinpaprika.com/v1',
      symbolMap: {
        'ALT': 'alt-altcoinchain',
        'BTC': 'btc-bitcoin',
        'ETH': 'eth-ethereum',
        'LTC': 'ltc-litecoin',
        'XMR': 'xmr-monero',
        'DOGE': 'doge-dogecoin',
        'GHOST': 'ghost-ghost',
        'TROLL': 'troll-trollcoin',
        'HTH': 'hth-help-the-homeless',
        'RTM': 'rtm-raptoreum',
        'SOL': 'sol-solana'
      }
    },
  };

  // Exchange rates - 100,000 ALT = 0.00016 BTC
  private readonly ALT_TO_BTC_RATE = 0.00016 / 100000;

  // The hardcoded fallback price table was removed: it had drifted years out
  // of date (BTC $50,000, XMR $180) and any source outage rendered those as if
  // they were live quotes. Missing prices now surface as "—" instead.

  async getPrice(symbol: string): Promise<PriceData | null> {
    try {
      // Check cache first
      const cached = this.cache.get(symbol);
      if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
        return cached.data;
      }

      // Our own cached feed first. Browsers calling CoinGecko/Paprika directly
      // share an IP pool and get 429/402, which silently dropped every visitor
      // onto the hardcoded fallback table (BTC $50k). The collector polls
      // Binance + CoinGecko server-side and serves one warm snapshot.
      const relayed = await this.fetchFromStatsRelay(symbol);
      if (relayed) {
        this.cache.set(symbol, { data: relayed, timestamp: Date.now() });
        return relayed;
      }

      // ALT/WATT/WTX are on no CEX, so the relay is the only feed that carries
      // them — if it is briefly down, go straight to the on-chain aggregator
      // the relay itself sources them from, rather than letting them blank out.
      const onchain = await this.fetchFromBridgeAggregator(symbol);
      if (onchain) {
        this.cache.set(symbol, { data: onchain, timestamp: Date.now() });
        return onchain;
      }

      // Secondary: CoinGecko straight from the visitor's own browser. Their IP
      // is not the shared server pool, so the free tier often works for them
      // even while our collector is being 429'd.
      //
      // CoinMarketCap was removed from this path: it has no key configured so
      // it failed 100% of the time, adding latency and console noise to every
      // lookup. Xeggex was removed entirely. CoinPaprika is also gone — its
      // free tier answers 402 once the hourly cap is hit and it sends no CORS
      // header on that response, so the browser only ever sees a network error.
      const prices = await Promise.allSettled([
        this.fetchFromCoinGecko(symbol),
      ]);

      const validPrices = prices
        .filter((result): result is PromiseFulfilledResult<PriceData> => 
          result.status === 'fulfilled' && result.value !== null
        )
        .map(result => result.value);

      if (validPrices.length === 0) {
        // Last resort for ALT only: derive USD from the fixed ALT/BTC peg and a
        // live BTC price. This is a labelled estimate, not a stale constant, so
        // it reflects today's BTC — far better than "—" for the chain's own coin
        // when every live source is unreachable.
        const altPeg = await this.deriveAltFromPeg(symbol);
        if (altPeg) {
          this.cache.set(symbol, { data: altPeg, timestamp: Date.now() });
          return altPeg;
        }

        // Return null rather than a hardcoded guess. The old fallback table
        // shipped BTC at $50,000 and XMR at $180 and was years out of date, so
        // an outage showed confidently wrong numbers instead of nothing. The UI
        // renders null as "—".
        console.warn(`No price source available for ${symbol}`);
        return null;
      }

      // Calculate average price from multiple sources
      const averagePrice = this.calculateAveragePrice(validPrices);
      
      // Cache the result
      this.cache.set(symbol, { data: averagePrice, timestamp: Date.now() });
      
      return averagePrice;
    } catch (error) {
      console.error(`Error fetching price for ${symbol}:`, error);
      return null;
    }
  }

  // Shared snapshot from our stats collector (Kraken primary, CoinGecko for the
  // long tail). One upstream call serves every visitor, so no rate limits.
  // Binance was dropped from the collector — it answers 451 to that host.
  private statsRelayCache: {
    data: Record<string, RelayCoin>;
    timestamp: number;
  } | null = null;

  private async fetchFromStatsRelay(symbol: string): Promise<PriceData | null> {
    try {
      if (!this.statsRelayCache || Date.now() - this.statsRelayCache.timestamp > this.cacheTimeout) {
        const res = await fetch(STATS_RELAY_URL, {
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return null;
        const body = await res.json();
        if (!body?.coins) return null;
        this.statsRelayCache = { data: body.coins, timestamp: Date.now() };
      }
      const c = this.statsRelayCache.data[symbol];
      if (!c || typeof c.price !== 'number') return null;
      // FreiExchange reports its 1-satoshi floor as the last price even when a coin has
      // no trades at all. That is an empty market, not a price.
      if (c.source?.startsWith('freiexchange') && !c.volume24h) return null;
      return {
        symbol,
        price: c.price,
        change24h: c.price * ((c.changePercent24h || 0) / 100),
        changePercent24h: c.changePercent24h || 0,
        high24h: c.price * 1.1,
        low24h: c.price * 0.9,
        volume24h: c.volume24h || 0,
        marketCap: c.marketCap || 0,
        lastUpdated: new Date(),
        source: 'WATTxchange feed',
      };
    } catch {
      return null;
    }
  }

  // On-chain aggregator cache (shared snapshot of ALT/WATT/WTX USD prices).
  private bridgeCache: { data: Record<string, number>; timestamp: number } | null = null;

  private async fetchFromBridgeAggregator(symbol: string): Promise<PriceData | null> {
    // Only our own ecosystem tokens come from here; every other symbol is served
    // by the relay / CoinGecko and must not depend on the bridge being up.
    if (!ECOSYSTEM_SYMBOLS.includes(symbol)) return null;
    try {
      if (!this.bridgeCache || Date.now() - this.bridgeCache.timestamp > this.cacheTimeout) {
        const res = await fetch(BRIDGE_PRICES_URL, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) return null;
        const body = await res.json();
        if (!body?.usd) return null;
        this.bridgeCache = { data: body.usd, timestamp: Date.now() };
      }
      const price = this.bridgeCache.data[symbol];
      if (typeof price !== 'number' || !(price > 0)) return null;
      return {
        symbol,
        price,
        change24h: 0,
        changePercent24h: 0,
        high24h: price * 1.1,
        low24h: price * 0.9,
        volume24h: 0,
        marketCap: 0,
        lastUpdated: new Date(),
        source: 'WATTxchange on-chain',
      };
    } catch {
      return null;
    }
  }

  private async deriveAltFromPeg(symbol: string): Promise<PriceData | null> {
    if (symbol !== 'ALT') return null;
    const btc = await this.fetchFromStatsRelay('BTC');
    if (!btc || !(btc.price > 0)) return null;
    const price = btc.price * this.ALT_TO_BTC_RATE;
    return {
      symbol,
      price,
      change24h: 0,
      changePercent24h: 0,
      high24h: price * 1.1,
      low24h: price * 0.9,
      volume24h: 0,
      marketCap: 0,
      lastUpdated: new Date(),
      source: 'ALT/BTC peg (est.)',
    };
  }

  private async fetchFromCoinMarketCap(symbol: string): Promise<PriceData | null> {
    try {
      if (!this.apis.coinMarketCap.key) {
        throw new Error('CoinMarketCap API key not configured');
      }

      const cmcSymbol = this.apis.coinMarketCap.symbolMap[symbol];
      if (!cmcSymbol) return null;

      const response = await fetch(
        `${this.apis.coinMarketCap.baseUrl}/cryptocurrency/quotes/latest?symbol=${cmcSymbol}`,
        {
          headers: {
            'X-CMC_PRO_API_KEY': this.apis.coinMarketCap.key,
            'Accept': 'application/json'
          },
          signal: AbortSignal.timeout(10000)
        }
      );

      if (!response.ok) throw new Error(`CMC API error: ${response.status}`);

      const data: CoinMarketCapResponse = await response.json();
      const coinData = data.data[cmcSymbol];

      if (!coinData) return null;

      return {
        symbol,
        price: coinData.quote.USD.price,
        change24h: coinData.quote.USD.price * (coinData.quote.USD.percent_change_24h / 100),
        changePercent24h: coinData.quote.USD.percent_change_24h,
        high24h: coinData.quote.USD.price * 1.1, // Estimated
        low24h: coinData.quote.USD.price * 0.9, // Estimated
        volume24h: coinData.quote.USD.volume_24h,
        marketCap: coinData.quote.USD.market_cap,
        lastUpdated: new Date(),
        source: 'CoinMarketCap'
      };
    } catch (error) {
      console.warn(`CoinMarketCap API failed for ${symbol}:`, error);
      return null;
    }
  }

  private async fetchFromCoinGecko(symbol: string): Promise<PriceData | null> {
    try {
      const geckoId = this.apis.coinGecko.symbolMap[symbol];
      if (!geckoId) return null;

      const response = await fetch(
        `${this.apis.coinGecko.baseUrl}/simple/price?ids=${geckoId}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_market_cap=true`,
        { signal: AbortSignal.timeout(10000) }
      );

      if (!response.ok) throw new Error(`CoinGecko API error: ${response.status}`);

      const data: CoinGeckoResponse = await response.json();
      const coinData = data[geckoId];

      if (!coinData) return null;

      return {
        symbol,
        price: coinData.usd,
        change24h: coinData.usd * (coinData.usd_24h_change / 100),
        changePercent24h: coinData.usd_24h_change,
        high24h: coinData.usd * 1.1, // Estimated
        low24h: coinData.usd * 0.9, // Estimated
        volume24h: coinData.usd_24h_vol,
        marketCap: coinData.usd_market_cap,
        lastUpdated: new Date(),
        source: 'CoinGecko'
      };
    } catch (error) {
      console.warn(`CoinGecko API failed for ${symbol}:`, error);
      return null;
    }
  }

  private async fetchFromCoinPaprika(symbol: string): Promise<PriceData | null> {
    try {
      const paprikaId = this.apis.coinPaprika.symbolMap[symbol];
      if (!paprikaId) return null;

      const response = await fetch(
        `${this.apis.coinPaprika.baseUrl}/tickers/${paprikaId}`,
        { signal: AbortSignal.timeout(10000) }
      );

      if (!response.ok) throw new Error(`CoinPaprika API error: ${response.status}`);

      const data = await response.json();

      return {
        symbol,
        price: data.quotes.USD.price,
        change24h: data.quotes.USD.price * (data.quotes.USD.percent_change_24h / 100),
        changePercent24h: data.quotes.USD.percent_change_24h,
        high24h: data.quotes.USD.price * 1.1, // Estimated
        low24h: data.quotes.USD.price * 0.9, // Estimated
        volume24h: data.quotes.USD.volume_24h,
        marketCap: data.quotes.USD.market_cap,
        lastUpdated: new Date(),
        source: 'CoinPaprika'
      };
    } catch (error) {
      console.warn(`CoinPaprika API failed for ${symbol}:`, error);
      return null;
    }
  }


  private calculateAveragePrice(prices: PriceData[]): PriceData {
    if (prices.length === 1) return prices[0];

    const avgPrice = prices.reduce((sum, p) => sum + p.price, 0) / prices.length;
    const avgChange = prices.reduce((sum, p) => sum + p.changePercent24h, 0) / prices.length;
    const avgVolume = prices.reduce((sum, p) => sum + p.volume24h, 0) / prices.length;
    const avgMarketCap = prices.reduce((sum, p) => sum + p.marketCap, 0) / prices.length;

    return {
      symbol: prices[0].symbol,
      price: avgPrice,
      change24h: avgPrice * (avgChange / 100),
      changePercent24h: avgChange,
      high24h: Math.max(...prices.map(p => p.high24h)),
      low24h: Math.min(...prices.map(p => p.low24h)),
      volume24h: avgVolume,
      marketCap: avgMarketCap,
      lastUpdated: new Date(),
      source: `Average of ${prices.map(p => p.source).join(', ')}`
    };
  }


  async getGasFees(chainId: number): Promise<GasFees> {
    try {
      // Check cache first
      const cached = this.gasFeeCache.get(chainId);
      if (cached && Date.now() - cached.timestamp < this.gasCacheTimeout) {
        return cached.data;
      }

      let gasFees: GasFees;

      switch (chainId) {
        case 1: // Ethereum
          gasFees = await this.fetchEthereumGasFees();
          break;
        case 2330: // Altcoinchain
          gasFees = await this.fetchAltcoinchainGasFees();
          break;
        default:
          gasFees = this.getDefaultGasFees();
      }

      // Cache the result
      this.gasFeeCache.set(chainId, { data: gasFees, timestamp: Date.now() });
      
      return gasFees;
    } catch (error) {
      console.error(`Error fetching gas fees for chain ${chainId}:`, error);
      return this.getDefaultGasFees();
    }
  }

  private async fetchEthereumGasFees(): Promise<GasFees> {
    try {
      const response = await fetch('https://api.etherscan.io/api?module=gastracker&action=gasoracle');
      const data = await response.json();

      if (data.status === '1') {
        return {
          slow: { gasPrice: data.result.SafeGasPrice + ' gwei', estimatedTime: '5-10 min' },
          normal: { gasPrice: data.result.ProposeGasPrice + ' gwei', estimatedTime: '2-5 min' },
          fast: { gasPrice: data.result.FastGasPrice + ' gwei', estimatedTime: '< 2 min' }
        };
      }
    } catch (error) {
      console.warn('Failed to fetch Ethereum gas fees:', error);
    }

    return this.getDefaultGasFees();
  }

  private async fetchAltcoinchainGasFees(): Promise<GasFees> {
    // Altcoinchain typically has very low fees
    return {
      slow: { gasPrice: '1 gwei', estimatedTime: '1-2 min' },
      normal: { gasPrice: '2 gwei', estimatedTime: '30-60 sec' },
      fast: { gasPrice: '5 gwei', estimatedTime: '< 30 sec' }
    };
  }

  private getDefaultGasFees(): GasFees {
    return {
      slow: { gasPrice: '10 gwei', estimatedTime: '5-10 min' },
      normal: { gasPrice: '20 gwei', estimatedTime: '2-5 min' },
      fast: { gasPrice: '50 gwei', estimatedTime: '< 2 min' }
    };
  }

  async getMultiplePrices(symbols: string[]): Promise<Map<string, PriceData>> {
    const prices = new Map<string, PriceData>();
    
    const promises = symbols.map(async (symbol) => {
      try {
        const price = await this.getPrice(symbol);
        if (price) {
          prices.set(symbol, price);
        }
      } catch (error) {
        // Omit the symbol entirely rather than substituting a stale constant —
        // callers already handle a missing price by rendering "—".
        console.error(`Failed to get price for ${symbol}:`, error);
      }
    });

    await Promise.allSettled(promises);
    return prices;
  }

  // Convert ALT to BTC using the fixed exchange rate
  convertAltToBtc(altAmount: number): number {
    return altAmount * this.ALT_TO_BTC_RATE;
  }

  // Convert BTC to ALT using the fixed exchange rate
  convertBtcToAlt(btcAmount: number): number {
    return btcAmount / this.ALT_TO_BTC_RATE;
  }

  // Get ALT price in BTC
  getAltPriceInBtc(): number {
    return this.ALT_TO_BTC_RATE;
  }

  clearCache(): void {
    this.cache.clear();
    this.gasFeeCache.clear();
  }

  /**
   * Is the app actually getting live prices?
   *
   * This must test the feed the app USES, which is our own collector — not
   * CoinGecko. It previously pinged CoinGecko, which is permanently rate-limited
   * from a shared IP, so the UI showed "Fallback Data" while the WATTxchange
   * feed was serving perfectly good live prices.
   */
  async testConnection(): Promise<boolean> {
    try {
      const res = await fetch(STATS_RELAY_URL, { signal: AbortSignal.timeout(6000) });
      if (res.ok) {
        const body = await res.json();
        // A payload with no coins is a dead feed, not a healthy one.
        if (body && body.coins && Object.keys(body.coins).length > 0) return true;
      }
    } catch { /* fall through to the secondary check */ }
    try {
      const res = await fetch('https://api.coingecko.com/api/v3/ping', {
        signal: AbortSignal.timeout(5000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}

export const priceService = new PriceService();
export type { PriceData, GasFees };