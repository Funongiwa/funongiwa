import { ImageResponse } from 'next/og';
import { DEMO_TOKENS, getTokenDetail } from '../../../../lib/api.js';
import { formatBpsPercent, formatEth } from '@funongiwa/ui';

export const runtime = 'nodejs';

/**
 * Dynamic 1200x630 share image matching Section 12.13 exactly:
 * Ink background (#0E1424), 12px Celadon top bar (#7ED6BE), wordmark top-left,
 * GRADUATED or LAUNCHED label in Sun (#FFD54A), headline, stat boxes on #1A2238,
 * and tile illustration bottom-right.
 */
export async function GET(_request: Request, context: { params: Promise<{ address: string }> }) {
  const { address } = await context.params;
  let token = DEMO_TOKENS[0]!;
  try {
    token = await getTokenDetail(address);
  } catch {
    const match = DEMO_TOKENS.find((t) => t.address.toLowerCase() === address.toLowerCase());
    if (match) token = match;
  }

  const isGraduated = token.phase === 'graduated';
  const badgeText = isGraduated ? 'GRADUATED' : 'LAUNCHED';
  const headline = isGraduated
    ? `$${token.symbol} just graduated`
    : `$${token.symbol} just launched`;

  return new ImageResponse(
    <div
      style={{
        width: '1200px',
        height: '630px',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#0E1424',
        color: '#F4F7F5',
        position: 'relative',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ width: '100%', height: '12px', backgroundColor: '#7ED6BE' }} />
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          padding: '48px 64px',
          flex: 1,
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', fontSize: '36px', letterSpacing: '-1px' }}>
            <span style={{ fontWeight: 800 }}>Fun</span>
            <span style={{ fontWeight: 400 }}>On</span>
            <span style={{ fontWeight: 800 }}>Giwa</span>
          </div>
          <div
            style={{
              backgroundColor: '#FFD54A',
              color: '#0E1424',
              padding: '8px 18px',
              borderRadius: '999px',
              fontSize: '20px',
              fontWeight: 800,
            }}
          >
            {badgeText}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ fontSize: '64px', fontWeight: 800, lineHeight: 1.1 }}>{headline}</div>
          <div style={{ fontSize: '24px', color: '#B9C2CF' }}>{token.name}</div>
        </div>

        <div style={{ display: 'flex', gap: '20px' }}>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: '#1A2238',
              padding: '20px 28px',
              borderRadius: '16px',
              minWidth: '220px',
            }}
          >
            <span style={{ fontSize: '16px', color: '#B9C2CF' }}>Raised / Vault</span>
            <span style={{ fontSize: '32px', fontWeight: 700, marginTop: '6px' }}>
              {formatEth(isGraduated ? token.vaultEth : token.ethReserve)} ETH
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: '#1A2238',
              padding: '20px 28px',
              borderRadius: '16px',
              minWidth: '220px',
            }}
          >
            <span style={{ fontSize: '16px', color: '#B9C2CF' }}>Trust Score</span>
            <span style={{ fontSize: '32px', fontWeight: 700, marginTop: '6px' }}>
              {token.trustGrade && token.trustScore !== null
                ? `${token.trustGrade} (${token.trustScore})`
                : 'Pre-bond'}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: '#1A2238',
              padding: '20px 28px',
              borderRadius: '16px',
              minWidth: '220px',
            }}
          >
            <span style={{ fontSize: '16px', color: '#B9C2CF' }}>Floor vs price</span>
            <span style={{ fontSize: '32px', fontWeight: 700, marginTop: '6px' }}>
              {formatBpsPercent(token.floorRatioBps)}
            </span>
          </div>
        </div>
      </div>
      <svg
        viewBox="0 0 112 120"
        width="178"
        height="192"
        style={{ position: 'absolute', right: '48px', bottom: '0px' }}
      >
        <path
          d="M66 114V28a20 20 0 0 1 40 0v86H66Z"
          fill="#FFD54A"
          stroke="#0E1424"
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        <path
          d="M36 114V56a20 20 0 0 1 40 0v58H36Z"
          fill="#FF6A55"
          stroke="#0E1424"
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        <path
          d="M6 114V82a20 20 0 0 1 40 0v32H6Z"
          fill="#7ED6BE"
          stroke="#0E1424"
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        <circle cx="79" cy="29" r="3" fill="#0E1424" />
        <circle cx="93" cy="29" r="3" fill="#0E1424" />
        <path
          d="M78 39q8 8.5 16 0"
          fill="none"
          stroke="#0E1424"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      </svg>
    </div>,
    { width: 1200, height: 630 },
  );
}
