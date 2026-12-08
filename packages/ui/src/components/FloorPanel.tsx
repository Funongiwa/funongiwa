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
  helpHref = '/help',
}: FloorPanelProps) {
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-sm bg-highlight text-on-highlight">
            <Vault className="h-4 w-4" aria-hidden="true" />
          </span>
          <h3 className="font-display text-base font-extrabold text-text">{title}</h3>
        </div>
        <a href={helpHref} className="text-xs font-medium text-muted underline hover:text-text">
          How floor works
        </a>
      </div>

      {!graduated ? (
        <div className="rounded-md border border-highlight/50 bg-highlight/20 p-3 text-sm text-text">
          <p className="font-medium text-text">Floor opens at graduation</p>
          <p className="mt-1 text-xs text-muted">
            Seed locked in vault:{' '}
            <span className="font-mono font-medium text-text">{formatEth(seedWei)} ETH</span>. 40%
            of the graduation raise joins this vault automatically.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Floor % of price" value={formatBpsPercent(floorRatioBps)} />
            <Stat label="Vault depth" value={`${formatEth(vaultEthWei)} ETH`} />
            <Stat label="Floor price" value={`${formatTinyPriceEth(floorPriceWei)} ETH`} />
            <Stat label="Daily capacity left" value={`${formatEth(dailyCapLeftWei)} ETH`} />
          </div>

          <p className="text-xs text-muted">{explainer}</p>

          {onRedeemClick ? (
            <Button variant="secondary" size="md" onClick={onRedeemClick}>
              Redeem from floor vault
            </Button>
          ) : null}
        </>
      )}
    </Card>
  );
}
