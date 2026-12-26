import { useState, useEffect } from 'react';
import { priceService, PriceData } from '../services/priceService';

export const usePrices = (symbols: string[] = ['ALT', 'BTC', 'ETH', 'LTC', 'XMR', 'DOGE', 'GHOST', 'TROLL', 'HTH', 'RTM', 'BNB', 'MATIC', 'AVAX', 'OP'], refreshInterval: number = 30000) => {
  const [prices, setPrices] = useState<Map<string, PriceData>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);

  const fetchPrices = async () => {
    try {
      setLoading(true);
      setError(null);
      
      // Test API connectivity first
      const isConnected = await priceService.testConnection();
      setApiConnected(isConnected);
      
      const priceData = await priceService.getMultiplePrices(symbols);
      
      // Validate that we got valid price data
      let hasValidPrices = false;
      priceData.forEach((price) => {
        if (price && !isNaN(price.price) && price.price > 0) {
          hasValidPrices = true;
        }
      });

      if (!hasValidPrices) {
        throw new Error('No valid price data received');
      }

      setPrices(priceData);
      setLastUpdated(new Date());
    } catch (err) {
      console.error('Error fetching prices:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch prices');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPrices();

    const interval = setInterval(fetchPrices, refreshInterval);
    return () => clearInterval(interval);
  }, [symbols.join(','), refreshInterval]);

  const getPrice = (symbol: string): PriceData | null => {
    return prices.get(symbol) || null;
  };

  const formatPrice = (symbol: string, decimals: number = 6): string => {
    const price = getPrice(symbol);
    if (!price || isNaN(price.price)) return '—';
    
    if (price.price < 0.01) {
      // Enough digits to show a tiny price instead of rounding it to $0.00.
      const digits = Math.max(decimals, Math.min(12, 2 - Math.floor(Math.log10(price.price))));
      return `$${price.price.toFixed(digits)}`;
    }
    return `$${price.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const formatChange = (symbol: string): { value: string; isPositive: boolean } => {
    const price = getPrice(symbol);
    if (!price || price.changePercent24h === null || price.changePercent24h === undefined || isNaN(price.changePercent24h)) {
      return { value: '—', isPositive: true };
    }
    
    const isPositive = price.changePercent24h >= 0;
    const value = `${isPositive ? '+' : ''}${price.changePercent24h.toFixed(2)}%`;
    
    return { value, isPositive };
  };

  const getTotalValue = (balances: Record<string, number>): number => {
    let total = 0;
    Object.entries(balances).forEach(([symbol, balance]) => {
      const price = getPrice(symbol);
      if (price && !isNaN(price.price) && !isNaN(balance)) {
        total += price.price * balance;
      }
    });
    return total;
  };

  // Get exchange rate between two cryptocurrencies
  const getExchangeRate = async (fromSymbol: string, toSymbol: string): Promise<number> => {
    return await priceService.getExchangeRate(fromSymbol, toSymbol);
  };

  // Convert ALT to BTC using fixed rate
  const convertAltToBtc = (altAmount: number): number => {
    return priceService.convertAltToBtc(altAmount);
  };

  // Convert BTC to ALT using fixed rate
  const convertBtcToAlt = (btcAmount: number): number => {
    return priceService.convertBtcToAlt(btcAmount);
  };

  return {
    prices,
    loading,
    error,
    lastUpdated,
    apiConnected,
    getPrice,
    formatPrice,
    formatChange,
    getTotalValue,
    getExchangeRate,
    convertAltToBtc,
    convertBtcToAlt,
    refetch: fetchPrices
  };
};