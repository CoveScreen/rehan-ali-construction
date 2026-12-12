import type { HouseConfig, PlanRoom } from '../types'
import { createPlanLayout } from '../project-model.mjs'

function RoomDetails({ room, x, y, width, depth }: {
  room: PlanRoom
  x: number
  y: number
  width: number
  depth: number
}) {
  if (room.kind === 'bedroom') {
    return <g aria-hidden="true">
      <rect x={x + width * 0.22} y={y + depth * 0.55} width={width * 0.56} height={depth * 0.24} rx="2" fill="#d2c8b7" />
      <rect x={x + width * 0.27} y={y + depth * 0.58} width={width * 0.2} height={depth * 0.07} rx="1" fill="#faf8f3" />
      <rect x={x + width * 0.51} y={y + depth * 0.58} width={width * 0.2} height={depth * 0.07} rx="1" fill="#faf8f3" />
    </g>
  }
  if (room.kind === 'living') {
    return <g aria-hidden="true">
      <rect x={x + width * 0.18} y={y + depth * 0.56} width={width * 0.64} height={depth * 0.2} rx="3" fill="#c8d0c4" />
      <line x1={x + width * 0.3} y1={y + depth * 0.56} x2={x + width * 0.3} y2={y + depth * 0.76} stroke="#8e9a8b" strokeWidth="1" />
      <line x1={x + width * 0.7} y1={y + depth * 0.56} x2={x + width * 0.7} y2={y + depth * 0.76} stroke="#8e9a8b" strokeWidth="1" />
    </g>
  }
  if (room.kind === 'kitchen') {
    return <g aria-hidden="true">
      <rect x={x + width * 0.14} y={y + depth * 0.68} width={width * 0.72} height={depth * 0.14} rx="1" fill="#d8d1c4" />
      <circle cx={x + width * 0.32} cy={y + depth * 0.75} r={Math.max(2, width * 0.025)} fill="none" stroke="#8c8d82" strokeWidth="1" />
      <circle cx={x + width * 0.43} cy={y + depth * 0.75} r={Math.max(2, width * 0.025)} fill="none" stroke="#8c8d82" strokeWidth="1" />
    </g>
  }
  if (room.kind === 'bathroom') {
    return <g aria-hidden="true">
      <rect x={x + width * 0.13} y={y + depth * 0.48} width={width * 0.32} height={depth * 0.32} rx="3" fill="#d7e1df" stroke="#a1b3ae" strokeWidth="1" />
      <circle cx={x + width * 0.7} cy={y + depth * 0.61} r={Math.min(width, depth) * 0.07} fill="none" stroke="#9aaba6" strokeWidth="1.2" />
    </g>
  }
  return null
}

export default function FloorPlan({ config }: { config: HouseConfig }) {
  const layout = createPlanLayout(config)
  const scale = Math.min(420 / layout.width, 270 / layout.depth)
  const planWidth = layout.width * scale
  const planDepth = layout.depth * scale
  const originX = 44
  const originY = 54
  const viewBoxWidth = originX + planWidth + 44
  const viewBoxHeight = originY + planDepth + 38

  return <svg
    viewBox={`0 0 ${viewBoxWidth} ${viewBoxHeight}`}
    className="floorplan"
    role="img"
    aria-label={`Schematic ${config.width} by ${config.depth} metre concept layout with ${config.bedrooms} bedrooms, living area, kitchen, and bathroom`}
  >
    <defs>
      <pattern id="floorplan-dots" width="12" height="12" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r=".7" fill="#c8c8bd" />
      </pattern>
    </defs>
    <text x={originX + planWidth / 2} y={originY - 23} textAnchor="middle" className="plan-dimension">{config.width} m</text>
    <line x1={originX} y1={originY - 13} x2={originX + planWidth} y2={originY - 13} className="plan-dimension-line" />
    <text x={originX - 25} y={originY + planDepth / 2} textAnchor="middle" className="plan-dimension" transform={`rotate(-90 ${originX - 25} ${originY + planDepth / 2})`}>{config.depth} m</text>
    <rect x={originX} y={originY} width={planWidth} height={planDepth} fill="url(#floorplan-dots)" />
    {layout.rooms.map(room => {
      const x = originX + room.x * scale
      const y = originY + room.y * scale
      const width = room.width * scale
      const depth = room.depth * scale
      const centerX = x + width / 2
      const centerY = y + depth * 0.34
      const roomArea = Math.round(room.width * room.depth * 10) / 10
      return <g key={room.label}>
        <rect x={x} y={y} width={width} height={depth} className={`plan-room plan-room-${room.kind}`} />
        <RoomDetails room={room} x={x} y={y} width={width} depth={depth} />
        <text x={centerX} y={centerY} textAnchor="middle" className="plan-room-label">
          <tspan x={centerX}>{room.label}</tspan>
          <tspan x={centerX} dy="12" className="plan-room-area">~{roomArea} m²</tspan>
        </text>
      </g>
    })}
    <rect x={originX} y={originY} width={planWidth} height={planDepth} className="plan-outline" />
    <text x={originX + planWidth / 2} y={originY + planDepth + 25} textAnchor="middle" className="plan-disclaimer">Indicative room arrangement · not a construction drawing</text>
  </svg>
}
