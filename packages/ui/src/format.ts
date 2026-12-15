function formatUnits18(val: bigint): string {
  const negative = val < 0n;
  const abs = negative ? -val : val;
  const base = 1_000_000_000_000_000_000n;
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(18, '0').replace(/0+$/, '');
  const out = frac ? `${whole}.${frac}` : whole.toString();
  return negative ? `-${out}` : out;
}

const SUBSCRIPT_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'] as const;

function toSubscript(n: number): string {
  return String(n)
    .split('')
    .map((ch) => SUBSCRIPT_DIGITS[Number(ch)] ?? ch)
    .join('');
}

/**
 * Formats ETH wei up to 4 significant digits (below 0.0001 shows `<0.0001`).
 * Always keeps a dot decimal in both EN and KO locales (Section 10 & 12.12).
 */
export function formatEth(wei: bigint | string): string {
  const val = typeof wei === 'string' ? BigInt(wei) : wei;
  if (val === 0n) return '0';
  const num = Number(formatUnits18(val));
  if (num > 0 && num < 0.0001) return '<0.0001';
  if (num >= 1000) return num.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return Number(num.toPrecision(4)).toString();
}

/**
 * Formats tiny ETH prices using subscript-zero notation (e.g. `0.0₈2417`, Section 10).
 */
export function formatTinyPriceEth(weiPerToken: bigint | string): string {
  const val = typeof weiPerToken === 'string' ? BigInt(weiPerToken) : weiPerToken;
  if (val <= 0n) return '0';
  const str = formatUnits18(val);
  const [intPart = '0', fracPart = ''] = str.split('.');
  if (intPart !== '0') {
    return `${intPart}.${fracPart.slice(0, 4)}`.replace(/\.?0+$/, '');
  }
  const match = fracPart.match(/^(0+)([1-9]\d*)/);
  if (!match) {
    return `0.${fracPart.slice(0, 4)}`.replace(/\.?0+$/, '') || '0';
  }
  const zeros = match[1]?.length ?? 0;
  const sig = (match[2] ?? '').slice(0, 4);
  if (zeros >= 4) {
    return `0.0${toSubscript(zeros)}${sig}`;
  }
  return `0.${'0'.repeat(zeros)}${sig}`;
}

/**
 * Converts wei (18 decimals) to a USD numeric value using the given ETH/USD spot price.
 */
export function ethWeiToUsd(
  wei: bigint | string,
  ethUsd: number | null | undefined,
): number | null {
  if (ethUsd == null || !Number.isFinite(ethUsd) || ethUsd <= 0) return null;
  const val = typeof wei === 'string' ? BigInt(wei) : wei;
  if (val === 0n) return 0;
  return Number(formatUnits18(val)) * ethUsd;
}

/**
 * Formats a USD numeric value cleanly (compact `$1.23M` / `$4.5K` or standard `$12.34`).
 */
export function formatUsd(
  usd: number | null | undefined,
  options?: { compact?: boolean },
): string | null {
  if (usd == null || !Number.isFinite(usd)) return null;
  const negative = usd < 0;
  const abs = Math.abs(usd);
  const sign = negative ? '-' : '';
  if (abs === 0) return '$0.00';

  if (options?.compact) {
    if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 10_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
    if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(2)}K`;
    if (abs >= 1) return `${sign}$${abs.toFixed(2)}`;
    if (abs >= 0.01) return `${sign}$${abs.toFixed(2)}`;
    return `${sign}<$0.01`;
  }

  if (abs >= 1000) {
    return `${sign}$${abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (abs >= 1) return `${sign}$${abs.toFixed(2)}`;
  if (abs >= 0.01) return `${sign}$${abs.toFixed(2)}`;
  if (abs >= 0.0001) return `${sign}$${Number(abs.toPrecision(3)).toString()}`;
  return `${sign}<$0.0001`;
}

/**
 * Formats an ETH wei amount directly as a USD string (`$12.50`, `$1.2K`, etc.).
 */
export function formatWeiAsUsd(
  wei: bigint | string,
  ethUsd: number | null | undefined,
  options?: { compact?: boolean },
): string | null {
  return formatUsd(ethWeiToUsd(wei, ethUsd), options);
}

/**
 * Formats a tiny per-token price in USD (using subscript-zero notation for >=4 leading zeros).
 */
export function formatTinyPriceUsd(
  weiPerToken: bigint | string,
  ethUsd: number | null | undefined,
): string | null {
  const usd = ethWeiToUsd(weiPerToken, ethUsd);
  if (usd == null) return null;
  if (usd <= 0) return '$0';
  if (usd >= 1) return `$${usd.toLocaleString('en-US', { maximumFractionDigits: 4 })}`;
  if (usd >= 0.01) return `$${usd.toFixed(4)}`.replace(/\.?0+$/, '');

  const fixed = usd.toFixed(18);
  const fracPart = fixed.split('.')[1] ?? '';
  const match = fracPart.match(/^(0+)([1-9]\d*)/);
  if (!match) return `$${usd.toPrecision(4)}`;
  const zeros = match[1]?.length ?? 0;
  const sig = (match[2] ?? '').slice(0, 4);
  if (zeros >= 4) {
    return `$0.0${toSubscript(zeros)}${sig}`;
  }
  return `$0.${'0'.repeat(zeros)}${sig}`;
}

/**
 * Formats 18-decimal token amounts compactly (K, M, B) per Section 10.
 */
export function formatTokenCompact(raw: bigint | string, locale: 'en' | 'ko' = 'en'): string {
  const val = typeof raw === 'string' ? BigInt(raw) : raw;
  const num = Number(formatUnits18(val));
  if (num === 0) return '0';
  return new Intl.NumberFormat(locale === 'ko' ? 'ko-KR' : 'en-US', {
    notation: 'compact',
    maximumFractionDigits: 2,
  }).format(num);
}

/**
 * Formats basis points (10000 = 100%) to percentage with 1-2 decimals.
 */
export function formatBpsPercent(bps: number, decimals = 1): string {
  return `${(bps / 100).toFixed(decimals)}%`;
}

/**
 * Shortens EVM address to `0x1234...abcd`.
 */
export function shortAddress(addr: string): string {
  if (addr.length < 10) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/**
 * Formats unix seconds timestamp as relative time in EN or KO via Intl.
 */
export function formatRelativeTime(
  unixSec: number,
  locale: 'en' | 'ko' = 'en',
  nowSec = Math.floor(Date.now() / 1000),
): string {
  const diff = unixSec - nowSec;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(locale === 'ko' ? 'ko-KR' : 'en-US', { numeric: 'auto' });
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}
