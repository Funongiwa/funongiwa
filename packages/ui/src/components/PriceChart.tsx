'use client';

import { useEffect, useRef, useState } from 'react';
import { createChart, ColorType, type UTCTimestamp } from 'lightweight-charts';
import { Table } from 'lucide-react';
import type { Candle, CandleInterval } from '@funongiwa/sdk/types';
import { formatEth, formatTinyPriceEth } from '../format.js';

export interface PriceChartProps {
  candles: readonly Candle[];
  interval: CandleInterval;
  onIntervalChange: (interval: CandleInterval) => void;
  refreshing?: boolean;
}

const INTERVALS: readonly CandleInterval[] = ['1m', '5m', '15m', '1h', '4h', '1d'];

export function PriceChart({
  candles,
  interval,
  onIntervalChange,
  refreshing = false,
}: PriceChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    if (showTable || !containerRef.current || candles.length === 0) return;
    const el = containerRef.current;
    const style = getComputedStyle(document.documentElement);
    const borderColor = style.getPropertyValue('--border').trim() || '#D5DCD8';
    const textColor = style.getPropertyValue('--text-muted').trim() || '#5B6578';

    const maxEth = candles.reduce((acc, c) => {
      const h = Number(c.high) / 1e18;
      return h > acc ? h : acc;
    }, 0);
    const scale =
      maxEth > 0 && maxEth < 1e-9
        ? 1e12
        : maxEth > 0 && maxEth < 1e-6
          ? 1e9
          : maxEth > 0 && maxEth < 1e-3
            ? 1e6
            : 1;

    const chart = createChart(el, {
      width: el.clientWidth || 600,
      height: 300,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor,
        fontFamily: 'IBM Plex Mono, ui-monospace, monospace',
      },
      grid: {
        vertLines: { color: borderColor },
        horzLines: { color: borderColor },
      },
      timeScale: {
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 2,
        barSpacing: 16,
      },
      handleScroll: { mouseWheel: false, pressedMouseMove: true },
      handleScale: { mouseWheel: false, pinch: true },
    });

    const series = chart.addCandlestickSeries({
      upColor: '#7ED6BE',
      downColor: '#FF6A55',
      wickUpColor: '#7ED6BE',
      wickDownColor: '#FF6A55',
      borderVisible: false,
      priceFormat: {
        type: 'custom',
        minMove: 0.0001,
        formatter: (scaledPrice: number) => {
          const eth = scaledPrice / scale;
          if (eth <= 0) return '0';
          const wei = BigInt(Math.max(1, Math.round(eth * 1e18)));
          return formatTinyPriceEth(wei);
        },
      },
    });

    const data = candles.map((c) => ({
      time: c.bucket as UTCTimestamp,
      open: (Number(c.open) / 1e18) * scale,
      high: (Number(c.high) / 1e18) * scale,
      low: (Number(c.low) / 1e18) * scale,
      close: (Number(c.close) / 1e18) * scale,
    }));
    series.setData(data);
    chart.timeScale().fitContent();

    const observer = new ResizeObserver(() => {
      if (containerRef.current) {
        chart.applyOptions({ width: containerRef.current.clientWidth });
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.remove();
    };
  }, [candles, showTable]);

  const latest = candles[candles.length - 1];
  const summaryText = latest
    ? `Latest ${interval} close ${formatTinyPriceEth(latest.close)} ETH, volume ${formatEth(latest.volumeEth)} ETH across ${candles.length} candles.`
    : 'No candle data available yet.';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1" role="group" aria-label="Chart interval">
          {INTERVALS.map((iv) => (
            <button
              key={iv}
              type="button"
              onClick={() => onIntervalChange(iv)}
              aria-pressed={interval === iv}
              className={`min-h-[44px] min-w-[40px] rounded-sm px-2.5 font-mono text-xs font-medium transition-colors sm:min-h-[36px] ${
                interval === iv
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-2 text-muted hover:text-text'
              }`}
            >
              {iv}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {refreshing ? <span className="text-xs text-muted">Refreshing…</span> : null}
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            aria-pressed={showTable}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-border bg-surface px-3 text-xs font-medium text-text transition-colors hover:bg-surface-2 sm:min-h-[36px]"
          >
            <Table className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showTable ? 'Chart view' : 'Data table'}</span>
          </button>
        </div>
      </div>

      <p className="sr-only">{summaryText}</p>

      {showTable ? (
        <div className="max-h-[300px] overflow-auto rounded-md border border-border">
          <table className="w-full text-left font-mono text-xs tabular-nums">
            <thead className="sticky top-0 bg-surface-2 text-muted">
              <tr>
                <th className="px-3 py-2">Time (UTC)</th>
                <th className="px-3 py-2">Open</th>
                <th className="px-3 py-2">High</th>
                <th className="px-3 py-2">Low</th>
                <th className="px-3 py-2">Close</th>
                <th className="px-3 py-2">Volume</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface text-text">
              {candles.map((c) => (
                <tr key={c.bucket}>
                  <td className="px-3 py-2">
                    {new Date(c.bucket * 1000).toISOString().slice(11, 16)}
                  </td>
                  <td className="px-3 py-2">{formatTinyPriceEth(c.open)}</td>
                  <td className="px-3 py-2">{formatTinyPriceEth(c.high)}</td>
                  <td className="px-3 py-2">{formatTinyPriceEth(c.low)}</td>
                  <td className="px-3 py-2">{formatTinyPriceEth(c.close)}</td>
                  <td className="px-3 py-2">{formatEth(c.volumeEth)} ETH</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : candles.length === 0 ? (
        <div
          aria-label={summaryText}
          className="flex h-[300px] w-full flex-col items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-4 text-center"
        >
          <p className="text-sm font-semibold text-text">Waiting for first trade</p>
          <p className="text-xs text-muted">
            Price candles appear automatically once trades are indexed on-chain.
          </p>
        </div>
      ) : (
        <div
          ref={containerRef}
          aria-label={summaryText}
          className="h-[300px] w-full rounded-md border border-border bg-surface"
        />
      )}
    </div>
  );
}
