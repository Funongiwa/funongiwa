import { create } from 'zustand';
import type { SellVenue, TradeSide } from '@funongiwa/ui';

interface TradeBoxState {
  side: TradeSide;
  sellVenue: SellVenue;
  amount: string;
  slippageBps: number;
  setSide: (side: TradeSide) => void;
  setSellVenue: (venue: SellVenue) => void;
  setAmount: (amount: string) => void;
  setSlippageBps: (bps: number) => void;
  reset: () => void;
}

export const useTradeStore = create<TradeBoxState>((set) => ({
  side: 'buy',
  sellVenue: 'market',
  amount: '',
  slippageBps: 300, // 3% default per Section 10
  setSide: (side) => set({ side, amount: '' }),
  setSellVenue: (sellVenue) => set({ sellVenue }),
  setAmount: (amount) => set({ amount }),
  setSlippageBps: (slippageBps) => set({ slippageBps }),
  reset: () => set({ amount: '', side: 'buy', sellVenue: 'market', slippageBps: 300 }),
}));
