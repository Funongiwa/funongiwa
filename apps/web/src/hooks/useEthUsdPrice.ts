'use client';

import { useQuery } from '@tanstack/react-query';
import { getEthUsdPrice } from '../lib/api.js';

export function useEthUsdPrice(): {
  ethUsd: number | null;
  updatedAt: number | null;
  source: string | null;
} {
  const { data } = useQuery({
    queryKey: ['eth-usd-price'],
    queryFn: async () => {
      try {
        return await getEthUsdPrice();
      } catch {
        return { ethUsd: null, updatedAt: 0, source: 'unavailable' };
      }
    },
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: 1,
  });

  return {
    ethUsd: data?.ethUsd ?? null,
    updatedAt: data?.updatedAt ?? null,
    source: data?.source ?? null,
  };
}
