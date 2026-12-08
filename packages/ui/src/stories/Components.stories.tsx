import {
  Badge,
  BondingProgress,
  Button,
  EmptyState,
  FloorPanel,
  HealthMeter,
  SeedBadge,
  Stat,
  TrustBadge,
  Wordmark,
} from '../index.js';

export const BrandAndPrimitives = () => (
  <div className="flex flex-col gap-6 bg-bg p-6 text-text">
    <Wordmark />
    <div className="flex flex-wrap gap-3">
      <Button variant="primary">Buy $TILE</Button>
      <Button variant="danger-trade">Sell $TILE</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="ghost">Ghost</Button>
      <Button variant="destructive">Hide token</Button>
    </div>
    <div className="flex flex-wrap gap-2">
      <Badge tone="neutral">Pre-bond</Badge>
      <Badge tone="success">Healthy</Badge>
      <Badge tone="warning">Watch</Badge>
      <Badge tone="danger">Wind-down</Badge>
      <TrustBadge grade="A" score={86} />
      <TrustBadge grade={null} score={null} />
      <SeedBadge tier="standard" />
      <SeedBadge tier="deep" />
    </div>
    <Stat label="Floor % of price" value="18.4%" />
    <BondingProgress ethReserveWei="3720000000000000000" progressBps={6200} />
    <HealthMeter state="Warning" daysToNext={8} />
    <FloorPanel
      graduated
      seedWei="500000000000000000"
      vaultEthWei="2900000000000000000"
      floorPriceWei="3625000000"
      floorRatioBps={1510}
      dailyCapLeftWei="290000000000000000"
    />
    <EmptyState message="No launches match your search yet." />
  </div>
);
