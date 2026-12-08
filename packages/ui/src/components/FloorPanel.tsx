import { Vault } from 'lucide-react';
import { formatBpsPercent, formatEth, formatTinyPriceEth } from '../format.js';
import { Button } from './Button.js';
import { Card } from './Card.js';
import { Stat } from './Stat.js';

export interface FloorPanelProps {
  graduated: boolean;
  seedWei: string;
  vaultEthWei: string;
  floorPriceWei: string;
  floorRatioBps: number;
  dailyCapLeftWei: string;
  title?: string;
  explainer?: string;
  onRedeemClick?: () => void;
  helpHref?: string;
}

export function FloorPanel({
  graduated,
  seedWei,
  vaultEthWei,
  floorPriceWei,
  floorRatioBps,
  dailyCapLeftWei,
  title = 'Reserve-backed exit value',
  explainer = "You can redeem tokens for a share of this token's vault ETH. It is limited by vault size and a daily cap. It is not a guarantee.",
  onRedeemClick,
  helpHref = '/docs#floor-vault',
}: FloorPanelProps) {
  const ratioPct = Math.min(100, Math.max(0, floorRatioBps / 100));

  return (
    <Card className="flex flex-col justify-between gap-4">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-highlight text-on-highlight">
              <Vault className="h-4 w-4" aria-hidden="true" />
            </span>
            <h3 className="font-display text-base font-extrabold text-text">{title}</h3>
          </div>
          <a href={helpHref} className="text-xs font-medium text-muted underline hover:text-text">
            How floor works
          </a>
        </div>

        {!graduated ? (
          <div className="rounded-md border border-highlight/40 bg-highlight/15 p-3.5 text-sm text-text">
            <p className="font-semibold text-text">Floor opens at graduation</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Seed locked in vault:{' '}
              <span className="font-mono font-semibold text-text">{formatEth(seedWei)} ETH</span>.
              40% of the graduation raise joins this vault automatically.
            </p>
          </div>
        ) : (
          <>
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="text-muted">Floor backing ratio</span>
                <span className="font-mono font-bold tabular-nums text-text">
                  {formatBpsPercent(floorRatioBps)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-pill bg-surface-2">
                <div
                  className="h-full rounded-pill bg-highlight"
                  style={{ width: `${ratioPct}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-md border border-border/60 bg-surface-2 p-2.5">
                <Stat label="Floor % of price" value={formatBpsPercent(floorRatioBps)} />
              </div>
              <div className="rounded-md border border-border/60 bg-surface-2 p-2.5">
                <Stat label="Vault depth" value={`${formatEth(vaultEthWei)} ETH`} />
              </div>
              <div className="rounded-md border border-border/60 bg-surface-2 p-2.5">
                <Stat label="Floor price" value={`${formatTinyPriceEth(floorPriceWei)} ETH`} />
              </div>
              <div className="rounded-md border border-border/60 bg-surface-2 p-2.5">
                <Stat label="Daily capacity left" value={`${formatEth(dailyCapLeftWei)} ETH`} />
              </div>
            </div>

            <p className="text-xs leading-relaxed text-muted">{explainer}</p>
          </>
        )}
      </div>

      {graduated && onRedeemClick ? (
        <Button variant="secondary" size="md" className="w-full" onClick={onRedeemClick}>
          Redeem from floor vault
        </Button>
      ) : null}
    </Card>
  );
}
