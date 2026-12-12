import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import type { DesignFloor, DesignProject, DesignRoom, WallSide } from '../types'
import { deriveWallSegments, getRoomColor } from '../design-model.mjs'

export type EditTool = 'select' | 'split' | 'door' | 'window' | 'pan'
export type Selection = { kind: 'room' | 'opening'; id: string } | null

type Props = {
  project: DesignProject
  floor: DesignFloor
  selected: Selection
  tool: EditTool
  zoom: number
  onSelect: (selection: Selection) => void
  onMoveRoom: (room: DesignRoom, x: number, z: number) => void
  onSplitRoom: (room: DesignRoom) => void
  onAddOpening: (kind: 'door' | 'window', side: WallSide, offset: number) => void
  onZoom: (zoom: number) => void
}

const originX = 88
const originY = 62

function snap(value: number) {
  return Math.round(value * 2) / 2
}

export default function FloorPlanEditor({
  project,
  floor,
  selected,
  tool,
  zoom,
  onSelect,
  onMoveRoom,
  onSplitRoom,
  onAddOpening,
  onZoom
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<{ room: DesignRoom; x: number; z: number; clientX: number; clientY: number } | null>(null)
  const panRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const building = project.building
  const scale = Math.min(430 / building.width, 290 / building.depth)
  const planWidth = building.width * scale
  const planDepth = building.depth * scale
  const svgWidth = originX + planWidth + 46
  const svgHeight = originY + planDepth + 52
  const walls = deriveWallSegments(floor, building)
  const pointFromEvent = (event: ReactPointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current
    const matrix = svg?.getScreenCTM()
    if (!svg || !matrix) return null
    const point = svg.createSVGPoint()
    point.x = event.clientX
    point.y = event.clientY
    const local = point.matrixTransform(matrix.inverse())
    return { x: (local.x - originX) / scale, z: (local.y - originY) / scale }
  }

  const startInteraction = (event: ReactPointerEvent<SVGSVGElement>) => {
    const target = event.target as SVGElement
    const openingId = target.closest('[data-opening-id]')?.getAttribute('data-opening-id')
    if (openingId && tool === 'select') {
      event.stopPropagation()
      onSelect({ kind: 'opening', id: openingId })
      return
    }

    const roomId = target.closest('[data-room-id]')?.getAttribute('data-room-id')
    const room = floor.rooms.find(item => item.id === roomId)
    if (room && tool === 'split') {
      event.stopPropagation()
      onSelect({ kind: 'room', id: room.id })
      onSplitRoom(room)
      return
    }
    if (room && tool === 'select') {
      event.stopPropagation()
      onSelect({ kind: 'room', id: room.id })
      const point = pointFromEvent(event)
      if (point) {
        dragRef.current = { room, x: point.x, z: point.z, clientX: event.clientX, clientY: event.clientY }
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      return
    }
    if (tool === 'door' || tool === 'window') {
      const point = pointFromEvent(event)
      if (!point) return
      const distances: Array<{ side: WallSide; distance: number; offset: number }> = [
        { side: 'north', distance: Math.abs(point.z), offset: point.x },
        { side: 'south', distance: Math.abs(building.depth - point.z), offset: point.x },
        { side: 'west', distance: Math.abs(point.x), offset: point.z },
        { side: 'east', distance: Math.abs(building.width - point.x), offset: point.z }
      ]
      const nearest = distances.sort((a, b) => a.distance - b.distance)[0]
      if (nearest.distance <= 1.4) {
        onAddOpening(tool, nearest.side, nearest.offset)
        onSelect(null)
      }
      return
    }
    if (tool === 'select') onSelect(null)
  }

  const moveInteraction = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (panRef.current && scrollRef.current) {
      const pan = panRef.current
      scrollRef.current.scrollLeft = pan.left - (event.clientX - pan.x)
      scrollRef.current.scrollTop = pan.top - (event.clientY - pan.y)
      return
    }
    if (!dragRef.current) return
  }

  const finishInteraction = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (panRef.current && scrollRef.current) {
      panRef.current = null
      return
    }
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) < 5) return
    const point = pointFromEvent(event)
    if (point) onMoveRoom(drag.room, snap(drag.room.x + point.x - drag.x), snap(drag.room.z + point.z - drag.z))
  }

  const addPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (tool !== 'pan' || !scrollRef.current) return
    panRef.current = {
      x: event.clientX,
      y: event.clientY,
      left: scrollRef.current.scrollLeft,
      top: scrollRef.current.scrollTop
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const openingsAt = (side: WallSide) => floor.openings.filter(opening => opening.side === side)
  const drawWall = (side: WallSide, start: number, end: number, coordinate: number) => {
    const apertures = openingsAt(side)
      .map(opening => ({
        opening,
        start: Math.max(start, opening.offset - opening.width / 2),
        end: Math.min(end, opening.offset + opening.width / 2)
      }))
      .filter(aperture => aperture.end > aperture.start)
      .sort((a, b) => a.start - b.start)
    const segments: Array<[number, number]> = []
    let cursor = start
    for (const aperture of apertures) {
      if (aperture.start > cursor) segments.push([cursor, aperture.start])
      cursor = Math.max(cursor, aperture.end)
    }
    if (cursor < end) segments.push([cursor, end])
    const horizontal = side === 'north' || side === 'south'
    return <g key={`boundary-${side}`}>
      {segments.map(([a, b]) => <line
        key={`${a}-${b}`}
        x1={originX + (horizontal ? a : coordinate) * scale}
        y1={originY + (horizontal ? coordinate : a) * scale}
        x2={originX + (horizontal ? b : coordinate) * scale}
        y2={originY + (horizontal ? coordinate : b) * scale}
        className="editor-exterior-wall"
        strokeWidth={Math.max(3, building.wallThickness * scale)}
      />)}
      {apertures.map(({ opening }) => {
        const x = originX + (horizontal ? opening.offset - opening.width / 2 : coordinate - building.wallThickness / 2) * scale
        const y = originY + (horizontal ? coordinate - building.wallThickness / 2 : opening.offset - opening.width / 2) * scale
        const width = horizontal ? opening.width * scale : building.wallThickness * scale
        const height = horizontal ? building.wallThickness * scale : opening.width * scale
        const selectedOpening = selected?.kind === 'opening' && selected.id === opening.id
        return <g
          key={opening.id}
          data-opening-id={opening.id}
          className={selectedOpening ? 'editor-opening selected' : 'editor-opening'}
          role="button"
          aria-label={`${opening.kind} on ${side} wall, ${opening.width.toFixed(1)} m wide`}
          tabIndex={0}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') onSelect({ kind: 'opening', id: opening.id })
          }}
        >
          <rect x={x} y={y} width={width} height={height} className={opening.kind === 'door' ? 'editor-door-gap' : 'editor-window-gap'} />
          {opening.kind === 'door'
            ? <path d={`M ${x} ${y} ${horizontal ? `l 0 ${opening.width * scale}` : `l ${opening.width * scale} 0`} a ${opening.width * scale} ${opening.width * scale} 0 0 1 ${horizontal ? opening.width * scale : -opening.width * scale} ${horizontal ? -opening.width * scale : opening.width * scale}`} className={selectedOpening ? 'door-swing selected' : 'door-swing'} />
            : <line x1={horizontal ? x : x + width / 2} y1={horizontal ? y + height / 2 : y} x2={horizontal ? x + width : x + width / 2} y2={horizontal ? y + height / 2 : y + height} className="editor-window-mark" />}
        </g>
      })}
    </g>
  }

  return <div
    ref={scrollRef}
    className={`plan-editor-scroll ${tool === 'pan' ? 'pan-active' : ''}`}
    onPointerDown={addPan}
    onPointerMove={event => {
      if (panRef.current && scrollRef.current) {
        scrollRef.current.scrollLeft = panRef.current.left - (event.clientX - panRef.current.x)
        scrollRef.current.scrollTop = panRef.current.top - (event.clientY - panRef.current.y)
      }
    }}
    onPointerUp={() => { panRef.current = null }}
    onWheel={event => {
      if (!event.ctrlKey) return
      event.preventDefault()
      onZoom(zoom + (event.deltaY < 0 ? 0.1 : -0.1))
    }}
  >
    <svg
      ref={svgRef}
      viewBox={`0 0 ${svgWidth} ${svgHeight}`}
      className="floorplan-editor"
      style={{ transform: `scale(${zoom})` }}
      role="img"
      aria-label={`Editable ${building.width} by ${building.depth} metre floor plan for ${floor.name} floor`}
      onPointerDown={startInteraction}
      onPointerMove={moveInteraction}
      onPointerUp={finishInteraction}
      onPointerCancel={() => { dragRef.current = null }}
    >
      <defs>
        <pattern id="editor-grid" width={scale} height={scale} patternUnits="userSpaceOnUse">
          <path d={`M ${scale} 0 L 0 0 0 ${scale}`} className="editor-grid-line" />
        </pattern>
      </defs>
      <text x={originX + planWidth / 2} y={originY - 24} textAnchor="middle" className="plan-dimension">{building.width} m</text>
      <line x1={originX} y1={originY - 12} x2={originX + planWidth} y2={originY - 12} className="plan-dimension-line" />
      <text x={originX - 27} y={originY + planDepth / 2} textAnchor="middle" className="plan-dimension" transform={`rotate(-90 ${originX - 27} ${originY + planDepth / 2})`}>{building.depth} m</text>
      <rect x={originX} y={originY} width={planWidth} height={planDepth} fill="url(#editor-grid)" className="editor-plot" />
      {floor.rooms.map(room => {
        const x = originX + room.x * scale
        const y = originY + room.z * scale
        const width = room.width * scale
        const height = room.depth * scale
        const selectedRoom = selected?.kind === 'room' && selected.id === room.id
        return <g key={room.id} data-room-id={room.id} className={selectedRoom ? 'editor-room selected' : 'editor-room'}>
          <rect x={x} y={y} width={width} height={height} rx="1" fill={getRoomColor(room.type)} />
          <text x={x + width / 2} y={y + Math.min(height / 2, 20)} textAnchor="middle" className="editor-room-name">
            <tspan x={x + width / 2}>{room.name}</tspan>
            <tspan x={x + width / 2} dy="13" className="editor-room-area">{(room.width * room.depth).toFixed(1)} m²</tspan>
          </text>
          {selectedRoom && <rect x={x + 3} y={y + 3} width={width - 6} height={height - 6} className="editor-room-selection" />}
        </g>
      })}
      {walls.filter(wall => !wall.exterior).map(wall => <line
        key={wall.id}
        x1={originX + (wall.axis === 'horizontal' ? wall.start : wall.coordinate) * scale}
        y1={originY + (wall.axis === 'horizontal' ? wall.coordinate : wall.start) * scale}
        x2={originX + (wall.axis === 'horizontal' ? wall.end : wall.coordinate) * scale}
        y2={originY + (wall.axis === 'horizontal' ? wall.coordinate : wall.end) * scale}
        className="editor-interior-wall"
        strokeWidth={Math.max(2, building.wallThickness * scale * 0.75)}
      />)}
      {drawWall('north', 0, building.width, 0)}
      {drawWall('south', 0, building.width, building.depth)}
      {drawWall('west', 0, building.depth, 0)}
      {drawWall('east', 0, building.depth, building.width)}
      <text x={originX + planWidth / 2} y={originY + planDepth + 28} textAnchor="middle" className="plan-disclaimer">
        Drag rooms · choose Door or Window, then click near an exterior wall · not a construction drawing
      </text>
    </svg>
  </div>
}
