import { ImageResponse } from 'next/og';

export const runtime = 'edge';

const ALLOWED = [180, 192, 512];

export function GET(_request, { params }) {
  const requested = Number(params.size);
  const size = ALLOWED.includes(requested) ? requested : 192;
  const icon = Math.round(size * 0.5);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #ec4899 0%, #f43f5e 50%, #fb923c 100%)',
        }}
      >
        <svg
          width={icon}
          height={icon}
          viewBox="0 0 24 24"
          fill="none"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
        </svg>
      </div>
    ),
    { width: size, height: size }
  );
}
