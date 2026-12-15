'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  ChevronDown,
  ChevronUp,
  Settings2,
  Vault,
} from 'lucide-react';
import type { HealthState, TokenPhase } from '@funongiwa/sdk/types';
import { formatUsd } from '../format.js';
import { AmountInput } from './AmountInput.js';
import { Badge } from './Badge.js';
import { Button } from './Button.js';
import { Card } from './Card.js';

export type TradeSide = 'buy' | 'sell';
export type SellVenue = 'market' | 'floor';

export interface TradeBoxProps {
  symbol: string;
  phase: TokenPhase;
  healthState: HealthState;
  side: TradeSide;
  onSideChange: (side: TradeSide) => void;
  sellVenue: SellVenue;
  onSellVenueChange: (venue: SellVenue) => void;
  amount: string;
  onAmountChange: (value: string) => void;
  slippageBps: number;
  onSlippageChange: (bps: number) => void;
  ethBalanceFormatted: string;
  tokenBalanceFormatted: string;
  expectedOutFormatted: string;
  ethUsd?: number | null;
  tokenPriceWei?: string;
  marketQuoteEth?: string;
  floorQuoteEth?: string;
  floorCapLeftEth?: string;
  priceImpactBps: number;
  feeSummary: string;
  feeDetails?: string;
  buyQuickChips?: { label: string; value: string }[];
  submitting?: boolean;
  disabledReason?: string | null;
  onSubmit: () => void;
}

export function TradeBox({
  symbol,
  phase,
  healthState,
  side,
  onSideChange,
  sellVenue,
  onSellVenueChange,
  amount,
  onAmountChange,
  slippageBps,
  onSlippageChange,
  ethBalanceFormatted,
  tokenBalanceFormatted,
  expectedOutFormatted,
  ethUsd,
  tokenPriceWei,
  marketQuoteEth,
  floorQuoteEth,
  floorCapLeftEth,
  priceImpactBps,
  feeSummary,
  feeDetails,
  buyQuickChips,
  submitting = false,
  disabledReason,
  onSubmit,
}: TradeBoxProps) {
  const [showFees, setShowFees] = useState(false);
  const [showSlippage, setShowSlippage] = useState(false);
  const [highImpactConfirmed, setHighImpactConfirmed] = useState(false);

  const highImpactWarning = priceImpactBps > 500;
  const requiresHighImpactConfirm = priceImpactBps > 1500;

  const tradingBlocked =
    Boolean(disabledReason) ||
    healthState === 'WindDown' ||
    healthState === 'Closed' ||
    (phase === 'expired' && side === 'buy');

  const canSubmit =
    !tradingBlocked && Number(amount) > 0 && (!requiresHighImpactConfirm || highImpactConfirmed);

  const marketNum = Number(marketQuoteEth ?? 0);
  const floorNum = Number(floorQuoteEth ?? 0);
  const diffPct =
    marketNum > 0 && floorNum > 0
      ? Math.abs(((floorNum - marketNum) / marketNum) * 100).toFixed(1)
      : null;

  const hasUsd = ethUsd != null && Number.isFinite(ethUsd) && ethUsd > 0;
  const ethBalNum = Number(ethBalanceFormatted.replace(/,/g, ''));
  const ethBalUsd =
    hasUsd && Number.isFinite(ethBalNum) && ethBalNum > 0 ? formatUsd(ethBalNum * ethUsd) : null;
  const tokenPriceUsdNum = hasUsd && tokenPriceWei ? (Number(tokenPriceWei) / 1e18) * ethUsd : null;
  const tokBalNum = Number(tokenBalanceFormatted.replace(/,/g, ''));
  const tokBalUsd =
    tokenPriceUsdNum != null && Number.isFinite(tokBalNum) && tokBalNum > 0
      ? formatUsd(tokBalNum * tokenPriceUsdNum)
      : null;

  const amountNum = Number(amount);
  const inputUsd =
    Number.isFinite(amountNum) && amountNum > 0
      ? side === 'buy'
        ? hasUsd
          ? formatUsd(amountNum * ethUsd)
          : null
        : tokenPriceUsdNum != null
          ? formatUsd(amountNum * tokenPriceUsdNum)
          : null
      : null;

  const expectedOutNum = Number(expectedOutFormatted.replace(/,/g, ''));
  const expectedOutUsd =
    side === 'sell' && hasUsd && Number.isFinite(expectedOutNum) && expectedOutNum > 0
      ? formatUsd(expectedOutNum * ethUsd)
      : side === 'buy'
        ? inputUsd
        : null;

  const marketQuoteUsd = hasUsd && marketNum > 0 ? formatUsd(marketNum * ethUsd) : null;
  const floorQuoteUsd = hasUsd && floorNum > 0 ? formatUsd(floorNum * ethUsd) : null;
  const floorCapNum = Number(floorCapLeftEth ?? 0);
  const floorCapUsd =
    hasUsd && Number.isFinite(floorCapNum) && floorCapNum > 0
      ? formatUsd(floorCapNum * ethUsd, { compact: true })
      : null;

  return (
    <Card className="flex flex-col gap-4 border-border/90">
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Trade side"
          className="grid flex-1 grid-cols-2 gap-1 rounded-md border border-border bg-surface-2 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={side === 'buy'}
            onClick={() => onSideChange('buy')}
            className={`min-h-[44px] rounded-sm text-sm font-bold transition-colors sm:min-h-[38px] ${
              side === 'buy'
                ? 'bg-primary text-on-primary'
                : 'text-muted hover:bg-surface/60 hover:text-text'
            }`}
          >
            Buy
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={side === 'sell'}
            onClick={() => onSideChange('sell')}
            className={`min-h-[44px] rounded-sm text-sm font-bold transition-colors sm:min-h-[38px] ${
              side === 'sell'
                ? 'bg-accent text-on-accent'
                : 'text-muted hover:bg-surface/60 hover:text-text'
            }`}
          >
            Sell
          </button>
        </div>
        <button
          type="button"
          onClick={() => setShowSlippage((v) => !v)}
          aria-label="Slippage settings"
          className="inline-flex h-[44px] items-center gap-1 rounded-md border border-border bg-surface-2 px-2.5 font-mono text-xs font-semibold text-text transition-colors hover:border-primary/50"
        >
          <Settings2 className="h-4 w-4 text-muted" aria-hidden="true" />
          <span>{(slippageBps / 100).toFixed(1)}%</span>
        </button>
      </div>

      {showSlippage ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-2 p-2.5">
          <span className="text-xs font-medium text-muted">Max slippage</span>
          <div className="flex gap-1.5">
            {[100, 300, 500].map((bps) => (
              <button
                key={bps}
                type="button"
                onClick={() => onSlippageChange(bps)}
                className={`min-h-[32px] rounded-sm px-2.5 font-mono text-xs font-semibold transition-colors ${
                  slippageBps === bps
                    ? 'bg-primary text-on-primary'
                    : 'border border-border bg-surface text-text hover:border-primary/40'
                }`}
              >
                {(bps / 100).toFixed(0)}%
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {disabledReason ? <Badge tone="warning">{disabledReason}</Badge> : null}

      <AmountInput
        id="trade-amount"
        label={side === 'buy' ? 'You pay' : 'You sell'}
        value={amount}
        onChange={onAmountChange}
        unit={side === 'buy' ? 'ETH' : `$${symbol}`}
        balanceLabel={`Balance: ${
          side === 'buy'
            ? `${ethBalanceFormatted} ETH${ethBalUsd ? ` (${ethBalUsd})` : ''}`
            : `${tokenBalanceFormatted} $${symbol}${tokBalUsd ? ` (${tokBalUsd})` : ''}`
        }`}
        disabled={tradingBlocked}
        quickChips={
          side === 'buy'
            ? [
                ...(buyQuickChips ?? [
                  { label: '0.01 ETH', value: '0.01' },
                  { label: '0.05 ETH', value: '0.05' },
                  { label: '0.1 ETH', value: '0.1' },
                ]),
                { label: 'Max', value: ethBalanceFormatted },
              ]
            : [
                { label: '25%', value: String((Number(tokenBalanceFormatted) * 0.25).toFixed(4)) },
                { label: '50%', value: String((Number(tokenBalanceFormatted) * 0.5).toFixed(4)) },
                { label: 'Max', value: tokenBalanceFormatted },
              ]
        }
      />

      {side === 'sell' && phase === 'graduated' ? (
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Sell route">
          <button
            type="button"
            role="radio"
            aria-checked={sellVenue === 'market'}
            onClick={() => onSellVenueChange('market')}
            className={`flex items-center justify-between gap-2 rounded-md border p-3 text-left transition-colors ${
              sellVenue === 'market'
                ? 'border-primary bg-primary/15'
                : 'border-border bg-surface-2/60 hover:border-text/30'
            }`}
          >
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 shrink-0 text-success-text" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-text">Market (Official pool)</p>
                <p className="text-xs text-muted">Instant swap</p>
              </div>
            </div>
            <span className="text-right font-mono text-sm font-semibold tabular-nums text-text">
              <span className="block">{marketQuoteEth ?? '0'} ETH</span>
              {marketQuoteUsd ? (
                <span className="block text-[11px] font-normal text-muted">{marketQuoteUsd}</span>
              ) : null}
            </span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={sellVenue === 'floor'}
            onClick={() => onSellVenueChange('floor')}
            className={`flex items-center justify-between gap-2 rounded-md border p-3 text-left transition-colors ${
              sellVenue === 'floor'
                ? 'border-highlight bg-highlight/20'
                : 'border-border bg-surface-2/60 hover:border-text/30'
            }`}
          >
            <div className="flex items-center gap-2">
              <Vault className="h-4 w-4 shrink-0 text-warning-text" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-text">Floor (Vault redeem)</p>
                <p className="text-xs text-muted">
                  Capacity left: {floorCapLeftEth ?? '0'} ETH
                  {floorCapUsd ? ` (${floorCapUsd})` : ''}
                  {diffPct ? ` · ${floorNum >= marketNum ? '+' : '-'}${diffPct}% vs market` : ''}
                </p>
              </div>
            </div>
            <span className="text-right font-mono text-sm font-semibold tabular-nums text-text">
              <span className="block">{floorQuoteEth ?? '0'} ETH</span>
              {floorQuoteUsd ? (
                <span className="block text-[11px] font-normal text-muted">{floorQuoteUsd}</span>
              ) : null}
            </span>
          </button>
        </div>
      ) : null}

      <div className="rounded-md border border-border bg-surface-2 p-3 text-xs">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-muted">You get</span>
          <span className="text-right font-mono text-sm font-bold tabular-nums text-text">
            ~{expectedOutFormatted} {side === 'buy' ? `$${symbol}` : 'ETH'}
            {expectedOutUsd ? (
              <span className="ml-1.5 text-xs font-medium text-muted">({expectedOutUsd})</span>
            ) : null}
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/60 pt-2">
          <span className="text-muted">Price impact</span>
          <span
            className={`font-mono tabular-nums ${
              highImpactWarning ? 'font-semibold text-warning-text' : 'text-text'
            }`}
          >
            {(priceImpactBps / 100).toFixed(2)}%
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowFees((v) => !v)}
          className="mt-2 flex w-full items-center justify-between text-left text-muted hover:text-text"
        >
          <span>Fee ({feeSummary})</span>
          {showFees ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
        {showFees && feeDetails ? (
          <p className="mt-1.5 leading-relaxed text-muted">{feeDetails}</p>
        ) : null}
      </div>

      {highImpactWarning ? (
        <div className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/15 p-3 text-xs text-warning-text">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Price impact is above {requiresHighImpactConfirm ? '15%' : '5%'}.</span>
          </div>
          {requiresHighImpactConfirm ? (
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={highImpactConfirmed}
                onChange={(e) => setHighImpactConfirmed(e.target.checked)}
              />
              <span>I understand the high price impact and want to proceed.</span>
            </label>
          ) : null}
        </div>
      ) : null}

      <Button
        variant={side === 'buy' ? 'primary' : 'danger-trade'}
        size="lg"
        className="w-full font-bold"
        loading={submitting}
        disabled={!canSubmit}
        onClick={onSubmit}
      >
        {side === 'buy'
          ? `Buy $${symbol}`
          : sellVenue === 'floor' && phase === 'graduated'
            ? `Redeem $${symbol}`
            : `Sell $${symbol}`}
      </Button>
    </Card>
  );
}
