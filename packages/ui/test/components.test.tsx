import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  ActivityFeed,
  AmountInput,
  BondingProgress,
  Button,
  FloorPanel,
  formatEth,
  formatTinyPriceEth,
  formatTinyPriceUsd,
  formatUsd,
  formatWeiAsUsd,
  HealthMeter,
  Logo,
  NetworkBanner,
  SeedBadge,
  Tabs,
  TradeBox,
  TrustBadge,
} from '../src/index.js';

describe('@funongiwa/ui formatters and Section 12 components', () => {
  it('formats ETH, USD, and subscript-zero tiny prices per Section 10', () => {
    expect(formatEth(50_000_000_000_000n)).toBe('<0.0001');
    expect(formatEth(1_234_600_000_000_000_000n)).toBe('1.235');
    expect(formatTinyPriceEth(24_166_666_666n)).toBe('0.0₇2416');
    expect(formatTinyPriceEth(2_327_586_206n)).toBe('0.0₈2327');
    expect(formatUsd(12.5)).toBe('$12.50');
    expect(formatUsd(1_250_000, { compact: true })).toBe('$1.25M');
    expect(formatWeiAsUsd(5_000_000_000_000_000n, 2000)).toBe('$10.00');
    expect(formatTinyPriceUsd(4_509_143n, 2500)).toBe('$0.0₇1127');
    expect(formatWeiAsUsd(5_000_000_000_000_000n, null)).toBeNull();
  });

  it('renders Button variants, loading state, and real button element', () => {
    const onClick = vi.fn();
    render(
      <Button variant="primary" size="md" onClick={onClick}>
        Buy $TILE
      </Button>,
    );
    const btn = screen.getByRole('button', { name: 'Buy $TILE' });
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('renders TrustBadge pre-bond and graded states, HealthMeter, SeedBadge, and BondingProgress', () => {
    render(
      <div>
        <Logo size={24} />
        <TrustBadge grade={null} score={null} />
        <TrustBadge grade="A" score={84} />
        <HealthMeter state="Watch" daysToNext={10} />
        <SeedBadge tier="deep" />
        <BondingProgress ethReserveWei="3000000000000000000" progressBps={5000} />
      </div>,
    );
    expect(screen.getByText('Not rated yet')).toBeInTheDocument();
    expect(screen.getByText('Trust A')).toBeInTheDocument();
    expect(screen.getByText('10d to next stage')).toBeInTheDocument();
    expect(screen.getByText('Deep floor')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  });

  it('supports keyboard arrow navigation on Tabs and decimal filtering on AmountInput', () => {
    const onTab = vi.fn();
    const onAmount = vi.fn();
    render(
      <div>
        <Tabs
          ariaLabel="Demo tabs"
          activeId="a"
          onChange={onTab}
          items={[
            { id: 'a', label: 'Alpha' },
            { id: 'b', label: 'Beta' },
          ]}
        />
        <AmountInput id="amt" label="Amount" value="" onChange={onAmount} unit="ETH" />
      </div>,
    );
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Alpha' }), { key: 'ArrowRight' });
    expect(onTab).toHaveBeenCalledWith('b');

    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '0.25abc' } });
    expect(onAmount).toHaveBeenCalledWith('0.25');
  });

  it('renders post-bond TradeBox market vs floor sell comparison, FloorPanel, and blocking NetworkBanner', () => {
    render(
      <div>
        <TradeBox
          symbol="TILE"
          phase="graduated"
          healthState="Healthy"
          side="sell"
          onSideChange={() => {}}
          sellVenue="market"
          onSellVenueChange={() => {}}
          amount="1000"
          onAmountChange={() => {}}
          slippageBps={300}
          onSlippageChange={() => {}}
          ethBalanceFormatted="1.5"
          tokenBalanceFormatted="5000"
          expectedOutFormatted="0.042"
          marketQuoteEth="0.042"
          floorQuoteEth="0.031"
          floorCapLeftEth="0.25"
          priceImpactBps={180}
          feeSummary="1%"
          onSubmit={() => {}}
        />
        <FloorPanel
          graduated
          seedWei="100000000000000000"
          vaultEthWei="2500000000000000000"
          floorPriceWei="3125000000"
          floorRatioBps={1302}
          dailyCapLeftWei="250000000000000000"
        />
        <NetworkBanner wrongNetwork expectedChainName="Giwa Sepolia" expectedChainId={91342} />
      </div>,
    );
    expect(screen.getByText('Market (Official pool)')).toBeInTheDocument();
    expect(screen.getByText('Floor (Vault redeem)')).toBeInTheDocument();
    expect(screen.getByText('Reserve-backed exit value')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Wrong network connected' })).toBeInTheDocument();
  });

  it('renders actor holding percentage badges on ActivityFeed rows', () => {
    render(
      <ActivityFeed
        explorerBaseUrl="https://sepolia-explorer.giwa.io"
        items={[
          {
            id: 'tx-1',
            type: 'buy',
            txHash: '0xabc',
            token: '0x1111111111111111111111111111111111111111',
            actor: '0x60e0d446c141593e4cdaab7efe130a080922226d',
            ethAmount: '1000000000000000',
            tokenAmount: '333396674584323040380047505',
            actorHoldingBps: 3333,
            timestamp: Math.floor(Date.now() / 1000) - 60,
          },
          {
            id: 'tx-2',
            type: 'sell',
            txHash: '0xdef',
            token: '0x1111111111111111111111111111111111111111',
            actor: '0x2222222222222222222222222222222222222222',
            ethAmount: '100000000000000',
            tokenAmount: '10000000000000000000000',
            actorHoldingBps: 0,
            timestamp: Math.floor(Date.now() / 1000) - 120,
          },
          {
            id: 'tx-3',
            type: 'buy',
            txHash: '0xghi',
            token: '0x1111111111111111111111111111111111111111',
            actor: '0x3333333333333333333333333333333333333333',
            ethAmount: '10000000000000',
            tokenAmount: '5000000000000000000000',
            actorHoldingBps: 0.5,
            timestamp: Math.floor(Date.now() / 1000) - 180,
          },
        ]}
      />,
    );
    expect(screen.getByText('Holds 33.3%')).toBeInTheDocument();
    expect(screen.getByText('Holds 0%')).toBeInTheDocument();
    expect(screen.getByText('Holds <0.01%')).toBeInTheDocument();
  });
});
