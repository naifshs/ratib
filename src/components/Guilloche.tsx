/**
 * Banknote-style line work that shows the cycle: from one salary to the next,
 * days gone are faint and days left are bright.
 */
const W = 360, H = 64, STRANDS = 12

const strand = (i: number) => {
  const phase = (i / STRANDS) * Math.PI * 2
  let d = ''
  for (let x = 0; x <= W; x += 6) {
    const swell = 9 + 15 * Math.abs(Math.sin((x / W) * Math.PI * 3))
    const y = H / 2 + swell * Math.sin((x / W) * Math.PI * 6 + phase) * Math.cos(phase / 2)
    d += `${x ? 'L' : 'M'}${x} ${y.toFixed(1)}`
  }
  return d
}
const PATHS = Array.from({ length: STRANDS }, (_, i) => strand(i))

export default function Guilloche({ gone, rtl }: { gone: number; rtl: boolean }) {
  const x = Math.min(1, Math.max(0, gone)) * W
  const lines = (props: object) => <g fill="none" strokeWidth="0.9" {...props}>{PATHS.map((d, i) => <path key={i} d={d} />)}</g>
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={`block h-16 w-full ${rtl ? '-scale-x-100' : ''}`} aria-hidden>
      <clipPath id="days-left"><rect x={x} width={W - x} height={H} /></clipPath>
      {lines({ stroke: '#b9d3c8', opacity: 0.28 })}
      {lines({ stroke: '#f3cb8d', opacity: 0.85, clipPath: 'url(#days-left)' })}
      <line x1={x} x2={x} y1="4" y2={H - 4} stroke="#f2f7f1" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
