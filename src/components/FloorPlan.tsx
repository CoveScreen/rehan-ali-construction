import type { HouseConfig } from '../types'
import { createRoomLabels } from './floor-plan-rooms.mjs'
export default function FloorPlan({ config }: { config: HouseConfig }) {
  const w = config.width, d = config.depth
  const scale = Math.min(230 / w, 170 / d)
  const rw = w * scale, rh = d * scale
  const x = (300 - rw) / 2, y = (220 - rh) / 2
  const roomLabels = createRoomLabels(config.bedrooms)
  const rooms = roomLabels.length
  const cols = Math.ceil(Math.sqrt(rooms))
  const rows = Math.ceil(rooms / cols)
  const cellW = rw / cols, cellH = rh / rows
  return <svg viewBox="0 0 300 220" className="floorplan" role="img" aria-label={`Illustrative, not-to-scale layout with ${config.bedrooms} bedrooms, a living area, a kitchen, and a bathroom`}>
    <rect x={x} y={y} width={rw} height={rh} fill="#f6f5ef" stroke="#303d37" strokeWidth="5" />
    {Array.from({ length: rooms }, (_, i) => {
      const cx = i % cols, cy = Math.floor(i / cols)
      const label = roomLabels[i]
      return <g key={i}>
        <rect x={x + cx * cellW + 2} y={y + cy * cellH + 2} width={cellW - 4} height={cellH - 4} fill={i % 3 === 0 ? '#e6e9df' : '#eeece4'} stroke="#879187" strokeWidth="1.3" />
        <text x={x + cx * cellW + cellW / 2} y={y + cy * cellH + cellH / 2} textAnchor="middle" dominantBaseline="middle" fontSize="8" fill="#46544b">{label}</text>
      </g>
    })}
    <text x="150" y="210" textAnchor="middle" fontSize="8" fill="#778078">{config.width}m × {config.depth}m · illustrative, not to scale</text>
  </svg>
}