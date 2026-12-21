import { ImageResponse } from 'next/og'

export const alt = 'KRILLPOD — Krillion with your pod'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function OGImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '1200px',
          height: '630px',
          background: '#050a14',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'monospace',
          position: 'relative',
        }}
      >
        {/* subtle grid lines */}
        <div style={{
          position: 'absolute', inset: 0,
          backgroundImage: 'linear-gradient(#4de3ff08 1px, transparent 1px), linear-gradient(90deg, #4de3ff08 1px, transparent 1px)',
          backgroundSize: '60px 60px',
          display: 'flex',
        }} />

        {/* krill icon — single shrimp as inline SVG */}
        <svg
          viewBox="0 0 512 512"
          width="140"
          height="140"
          style={{ marginBottom: '28px' }}
        >
          <path fill="#4de3ff" d="M200.576,428.137c26.517,0,48.013-22.022,48.013-48.238h-56.014c-26.517,0-48.013,21.721-48.013,48.238c0,26.517,21.496,48.238,48.013,48.238h56.015C248.589,450.159,227.093,428.137,200.576,428.137z"/>
          <path fill="#4de3ff" d="M511.999,155.972h-8.002h-356.07c-76.584,0-141.563,62.674-140.036,139.243c1.473,73.858,61.802,132.83,136.009,132.83c-41.362,0-74.58-34.868-71.864-76.814c2.478-38.279,35.972-67.226,74.331-67.226h189.585c22.097,0,40.01-17.913,40.01-40.01h8.002"/>
          <path fill="#2ab8d4" d="M168.568,428.137c0-26.517,21.496-48.238,48.013-48.238h-24.006c-26.517,0-48.013,21.721-48.013,48.238c0,26.517,21.496,48.238,48.013,48.238h24.007C190.064,476.375,168.568,454.653,168.568,428.137z"/>
          <path fill="#2ab8d4" d="M74.08,373.725c-29.973-24.281-49.36-61.047-50.186-102.516c-0.461-23.105,5.219-44.898,15.361-64.133c-20.051,24.053-32.029,54.771-31.363,88.138C9.364,369.074,69.693,428.046,143.9,428.046C110.232,428.047,81.969,404.942,74.08,373.725z"/>
          <path fill="#2ab8d4" d="M71.973,356.392c-9.81-18.279-15.629-38.751-16.071-60.895c-1.527-76.57,63.452-138.962,140.036-138.962h-48.012c-76.584,0-141.563,62.393-140.036,138.962C9.364,369.356,69.693,428.186,143.9,428.186C104.253,428.187,72.181,395.989,71.973,356.392z"/>
          <rect fill="#2ab8d4" x="271.937" y="155.977" width="16.005" height="88.024"/>
          <rect fill="#2ab8d4" x="199.915" y="155.977" width="16.005" height="88.024"/>
          <rect fill="#3bc8e8" x="399.013" y="172.262" width="105.914" height="15.73"/>
          <rect fill="#3bc8e8" x="384.331" y="197.43" width="95.427" height="15.73"/>
        </svg>

        <div style={{ color: '#4de3ff', fontSize: '96px', letterSpacing: '0.15em', textShadow: '0 0 40px #4de3ff80', display: 'flex' }}>
          KRILLPOD
        </div>
        <div style={{ color: '#7d93b8', fontSize: '32px', letterSpacing: '0.3em', marginTop: '16px', textTransform: 'uppercase', display: 'flex' }}>
          KRILLION WITH YOUR POD
        </div>

        {/* bottom glow line */}
        <div style={{
          position: 'absolute', bottom: 0, left: 0, right: 0,
          height: '3px',
          background: 'linear-gradient(90deg, transparent, #4de3ff, #ff5d8f, transparent)',
          display: 'flex',
        }} />
      </div>
    ),
    { ...size }
  )
}
