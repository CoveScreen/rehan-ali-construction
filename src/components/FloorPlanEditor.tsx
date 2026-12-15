import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type {
  ArchAnnotation, ArchFixture, ArchFurniture, ArchOpening, ArchStair, ArchWall, AreaUnit,
  DesignFloor, DesignProject, DesignRoom, LengthUnit, Point2, WallOpening, WallSegment
} from '../types'
import {
  formatArea,
  formatLength,
  getExteriorWallThickness,
  getPartitionThickness,
  getRoomColor,
  pointInPolygon,
  solveWallNetwork,
  wallAlongStart,
  wallAtPosition
} from '../design-model.mjs'

export type EditTool = 'select' | 'split' | 'door' | 'window' | 'pan' | 'wall' | 'room' | 'furniture' | 'fixture' | 'dimension' | 'erase'
export type Selection = { kind: 'room' | 'opening' | 'wall' | 'furniture' | 'fixture' | 'annotation' | 'column' | 'beam' | 'slab' | 'footing' | 'grid' | 'lintel' | 'shearwall' | 'retaining' | 'pilecap' | 'mep'; id: string } | null

type Props = {
  project: DesignProject
  floor: DesignFloor
  selected: Selection
  tool: EditTool
  zoom: number
  lengthUnit?: LengthUnit
  areaUnit?: AreaUnit
  onSelect: (selection: Selection) => void
  onMoveRoom: (room: DesignRoom, x: number, z: number) => void
  onSplitRoom: (room: DesignRoom) => void
  onAddOpening: (kind: 'door' | 'window', hostWallId: string, positionAlongWall: number) => void
  onMoveOpening?: (opening: WallOpening, positionAlongWall: number) => void
  onZoom: (zoom: number) => void
  onAddWall?: (points: Point2[]) => void
  onAddRoom?: (points: Point2[]) => void
  onAddFurniture?: (roomId: string, x: number, z: number) => void
  onAddFixture?: (roomId: string, x: number, z: number) => void
  onAddDimension?: (points: Point2[]) => void
  onDeleteSelection?: (selection: Selection) => void
  showMep?: boolean
  referenceLines?: Array<{ layer: string; x1: number; z1: number; x2: number; z2: number }>
}

const originX = 88
const originY = 62

function snap(value: number, grid = 0.1) {
  return Math.round(value / grid) * grid
}

export default function FloorPlanEditor({
  project,
  floor,
  selected,
  tool,
  zoom,
  lengthUnit = 'm',
  areaUnit = 'm2',
  onSelect,
  onMoveRoom,
  onSplitRoom,
  onAddOpening,
  onMoveOpening,
  onZoom,
  onAddWall,
  onAddRoom,
  onAddFurniture,
  onAddFixture,
  onAddDimension,
  onDeleteSelection,
  showMep = false,
  referenceLines = []
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<{ room: DesignRoom; x: number; z: number; clientX: number; clientY: number } | null>(null)
  const dragOpeningRef = useRef<{ opening: WallOpening; wall: WallSegment; clientX: number; clientY: number } | null>(null)
  const panRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [hoverWallTarget, setHoverWallTarget] = useState<{ wall: WallSegment; position: number; width: number } | null>(null)
  const [openingDragReadout, setOpeningDragReadout] = useState<{ id: string; position: number } | null>(null)
  const [draftPoints, setDraftPoints] = useState<Point2[]>([])
  const [cursor, setCursor] = useState<Point2 | null>(null)
  const building = project.building
  const arch = project.arch
  const draft = arch?.draft
  const visible = (layer: string) => draft?.visibleLayers?.[layer] !== false
  const tExt = getExteriorWallThickness(building)
  const tInt = getPartitionThickness(building)
  const scale = Math.min(430 / building.width, 290 / building.depth)
  const planWidth = building.width * scale
  const planDepth = building.depth * scale
  const svgWidth = originX + planWidth + 46
  const svgHeight = originY + planDepth + 52
  const network = solveWallNetwork(floor, building)
  const walls = network.walls
  const floorWalls = (arch?.walls ?? []).filter(wall => wall.floorId === floor.id)
  const floorRooms = (arch?.rooms ?? []).filter(room => room.floorId === floor.id)
  const floorOpenings = (arch?.openings ?? []).filter(opening => opening.floorId === floor.id)
  const stairs = (arch?.stairs ?? []).filter(stair => stair.floorId === floor.id)
  const furniture = (arch?.furniture ?? []).filter(item => item.roomId && floorRooms.some(room => room.id === item.roomId))
  const fixtures = (arch?.fixtures ?? []).filter(item => item.roomId && floorRooms.some(room => room.id === item.roomId))
  const annotations = (arch?.annotations ?? []).filter(item => item.floorId === floor.id)
  const gridSize = draft?.gridSize ?? 0.1

  const snapPoint = (point: Point2, previous: Point2 | null = null) => {
    let next = { x: snap(point.x, gridSize), z: snap(point.z, gridSize) }
    if (previous && draft?.ortho) {
      const dx = Math.abs(point.x - previous.x)
      const dz = Math.abs(point.z - previous.z)
      if (dx >= dz) next = { x: snap(point.x, gridSize), z: previous.z }
      else next = { x: previous.x, z: snap(point.z, gridSize) }
    } else if (previous && draft?.polar) {
      const angle = Math.atan2(point.z - previous.z, point.x - previous.x)
      const step = ((draft.polarAngle ?? 45) * Math.PI) / 180
      const snapped = Math.round(angle / step) * step
      const distance = Math.hypot(point.x - previous.x, point.z - previous.z)
      next = { x: previous.x + Math.cos(snapped) * distance, z: previous.z + Math.sin(snapped) * distance }
    }
    for (const wall of floorWalls) {
      for (const end of [wall.points[0], wall.points[wall.points.length - 1]]) {
        if (end && Math.hypot(end.x - point.x, end.z - point.z) < 0.25) next = { x: end.x, z: end.z }
      }
    }
    return { x: Math.round(next.x * 1000) / 1000, z: Math.round(next.z * 1000) / 1000 }
  }

  const finishDraft = () => {
    if (draftPoints.length < 2) { setDraftPoints([]); return }
    const points = draftPoints
    setDraftPoints([])
    if (tool === 'wall' && onAddWall) onAddWall(points)
    else if (tool === 'room' && points.length >= 3 && onAddRoom) onAddRoom(points)
    else if (tool === 'dimension' && onAddDimension) onAddDimension(points)
  }

  const roomAtPoint = (point: Point2) => floorRooms.find(room => pointInPolygon(point, room.boundary))

  const findNearestWall = (point: { x: number; z: number }, openingWidth: number) => {
    let best: { wall: WallSegment; position: number; distance: number } | null = null
    for (const wall of walls) {
      if (wall.end - wall.start < openingWidth) continue
      const along = wall.axis === 'horizontal' ? point.x : point.z
      const perp = wall.axis === 'horizontal' ? point.z : point.x
      if (along < wall.start - 0.6 || along > wall.end + 0.6) continue
      const clampedAlong = Math.max(wall.start + openingWidth / 2, Math.min(wall.end - openingWidth / 2, Math.round(along * 20) / 20))
      const distance = Math.hypot(perp - wall.coordinate, along - clampedAlong)
      if (!best || distance < best.distance) {
        best = { wall, position: clampedAlong, distance }
      }
    }
    return best && best.distance <= 1.2 ? best : null
  }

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
    const point = pointFromEvent(event)
    if (tool === 'wall' || tool === 'room' || tool === 'dimension') {
      if (!point) return
      if (event.detail >= 2) { finishDraft(); return }
      setDraftPoints(current => {
        const previous = current[current.length - 1] ?? null
        return [...current, snapPoint(point, previous)]
      })
      return
    }
    if ((tool === 'furniture' || tool === 'fixture') && point) {
      const room = roomAtPoint(point)
      if (room) {
        if (tool === 'furniture') onAddFurniture?.(room.id, point.x, point.z)
        else onAddFixture?.(room.id, point.x, point.z)
      }
      return
    }
    if (tool === 'erase') {
      const roomId = target.closest('[data-room-id]')?.getAttribute('data-room-id')
      const openingId = target.closest('[data-opening-id]')?.getAttribute('data-opening-id')
      const wallId = target.closest('[data-arch-wall-id]')?.getAttribute('data-arch-wall-id')
      if (roomId) onDeleteSelection?.({ kind: 'room', id: roomId })
      else if (openingId) onDeleteSelection?.({ kind: 'opening', id: openingId })
      else if (wallId) onDeleteSelection?.({ kind: 'wall', id: wallId })
      return
    }
    const wallId = target.closest('[data-arch-wall-id]')?.getAttribute('data-arch-wall-id')
    if (wallId && tool === 'select') {
      event.stopPropagation()
      onSelect({ kind: 'wall', id: wallId })
      return
    }
    const openingId = target.closest('[data-opening-id]')?.getAttribute('data-opening-id')
    if (openingId && tool === 'select') {
      event.stopPropagation()
      onSelect({ kind: 'opening', id: openingId })
      const opening = floor.openings.find(o => o.id === openingId)
      const wall = opening ? walls.find(w => w.id === opening.hostWallId) : undefined
      if (opening && wall && onMoveOpening) {
        dragOpeningRef.current = { opening, wall, clientX: event.clientX, clientY: event.clientY }
        event.currentTarget.setPointerCapture(event.pointerId)
      }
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
      const defaultWidth = tool === 'door' ? 0.9 : 1.3
      const hit = findNearestWall(point, defaultWidth)
      if (hit) {
        const host = floorWalls.find(wall => wall.id === hit.wall.id)
        const relative = host ? Math.max(0, hit.position - wallAlongStart(host)) : hit.position
        onAddOpening(tool, hit.wall.id, relative)
        setHoverWallTarget(null)
        onSelect(null)
      }
      return
    }
    if (tool === 'select') onSelect(null)
  }

  const moveInteraction = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (tool === 'wall' || tool === 'room' || tool === 'dimension') {
      const point = pointFromEvent(event)
      if (point) setCursor(snapPoint(point, draftPoints[draftPoints.length - 1] ?? null))
    }
    if (panRef.current && scrollRef.current) {
      const pan = panRef.current
      scrollRef.current.scrollLeft = pan.left - (event.clientX - pan.x)
      scrollRef.current.scrollTop = pan.top - (event.clientY - pan.y)
      return
    }
    if (dragOpeningRef.current) {
      const point = pointFromEvent(event)
      if (point) {
        const { opening, wall } = dragOpeningRef.current
        const along = wall.axis === 'horizontal' ? point.x : point.z
        const clamped = Math.max(wall.start + opening.width / 2, Math.min(wall.end - opening.width / 2, Math.round(along * 20) / 20))
        setOpeningDragReadout({ id: opening.id, position: clamped })
      }
      return
    }
    if ((tool === 'door' || tool === 'window') && !dragRef.current) {
      const point = pointFromEvent(event)
      if (!point) {
        setHoverWallTarget(null)
        return
      }
      const defaultWidth = tool === 'door' ? 0.9 : 1.3
      const hit = findNearestWall(point, defaultWidth)
      setHoverWallTarget(hit ? { wall: hit.wall, position: hit.position, width: defaultWidth } : null)
      return
    }
    if (!dragRef.current) return
  }

  const finishInteraction = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (panRef.current && scrollRef.current) {
      panRef.current = null
      return
    }
    if (dragOpeningRef.current) {
      const { opening, wall, clientX, clientY } = dragOpeningRef.current
      dragOpeningRef.current = null
      setOpeningDragReadout(null)
      if (Math.hypot(event.clientX - clientX, event.clientY - clientY) >= 4 && onMoveOpening) {
        const point = pointFromEvent(event)
        if (point) {
          const along = wall.axis === 'horizontal' ? point.x : point.z
          const clamped = Math.max(wall.start + opening.width / 2, Math.min(wall.end - opening.width / 2, Math.round(along * 20) / 20))
          onMoveOpening(opening, clamped)
        }
      }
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

  const drawArchWall = (wall: ArchWall) => {
    const selectedWall = selected?.kind === 'wall' && selected.id === wall.id
    const layer = wall.kind === 'exterior' ? 'A-WALL-EXT' : 'A-WALL-INT'
    if (!visible(layer)) return null
    const thickness = wall.thickness * scale
    return <g key={wall.id} data-arch-wall-id={wall.id} className={selectedWall ? 'editor-arch-wall selected' : 'editor-arch-wall'}>
      {wall.points.slice(0, -1).map((a, index) => {
        const b = wall.points[index + 1]
        const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
        const nx = (-(b.z - a.z) / length) * (wall.thickness / 2)
        const nz = ((b.x - a.x) / length) * (wall.thickness / 2)
        const corners = [
          { x: a.x + nx, z: a.z + nz }, { x: b.x + nx, z: b.z + nz },
          { x: b.x - nx, z: b.z - nz }, { x: a.x - nx, z: a.z - nz }
        ]
        const path = corners.map((point, cornerIndex) => `${cornerIndex === 0 ? 'M' : 'L'} ${originX + point.x * scale} ${originY + point.z * scale}`).join(' ') + ' Z'
        return <path
          key={index}
          d={path}
          className={wall.kind === 'exterior' ? 'editor-exterior-wall-fill' : 'editor-interior-wall-fill'}
          strokeWidth={Math.max(1, Math.min(3, thickness))}
        />
      })}
    </g>
  }

  const drawArchOpening = (opening: ArchOpening) => {
    const host = floorWalls.find(wall => wall.id === opening.hostWallId)
    if (!host || !visible(opening.kind === 'door' ? 'A-DOOR' : 'A-GLAZ')) return null
    const point = wallAtPosition(host, opening.positionAlongWall)
    const selectedOpening = selected?.kind === 'opening' && selected.id === opening.id
    const width = opening.width * scale
    const thickness = Math.max(3, host.thickness * scale)
    const rotation = (point.angle * 180) / Math.PI
    return <g
      key={opening.id}
      data-opening-id={opening.id}
      transform={`translate(${originX + point.x * scale} ${originY + point.z * scale}) rotate(${rotation})`}
      className={selectedOpening ? 'editor-arch-opening selected' : 'editor-arch-opening'}
    >
      <rect x={-width / 2} y={-thickness / 2} width={width} height={thickness} className={opening.kind === 'door' ? 'editor-door-gap' : 'editor-window-gap'} />
      {opening.kind === 'door'
        ? <path d={`M ${-width / 2} ${-thickness / 2} l 0 ${-width} A ${width} ${width} 0 0 1 ${width / 2} ${-thickness / 2}`} className="door-swing" />
        : <g className="editor-window-mark">
          <line x1={-width / 2} y1={0} x2={width / 2} y2={0} />
          <line x1={-width / 2} y1={-thickness / 4} x2={width / 2} y2={-thickness / 4} />
        </g>}
      <text x={0} y={-thickness / 2 - 4} textAnchor="middle" className="arch-opening-mark">{opening.mark}</text>
    </g>
  }

  const drawStair = (stair: ArchStair) => {
    if (!visible('A-STAIR')) return null
    const boundary = stair.opening.boundary
    const path = boundary.map((point, index) => `${index === 0 ? 'M' : 'L'} ${originX + point.x * scale} ${originY + point.z * scale}`).join(' ') + ' Z'
    const minZ = Math.min(...boundary.map(point => point.z))
    const maxZ = Math.max(...boundary.map(point => point.z))
    const minX = Math.min(...boundary.map(point => point.x))
    const maxX = Math.max(...boundary.map(point => point.x))
    return <g key={stair.id} className="editor-stair" data-stair-id={stair.id}>
      <path d={path} />
      {Array.from({ length: Math.min(stair.risers, 18) }, (_, index) => {
        const x = minX + 0.05 + (index / Math.min(stair.risers, 18)) * (maxX - minX - 0.1)
        return <line key={index} x1={originX + x * scale} y1={originY + (minZ + 0.05) * scale} x2={originX + x * scale} y2={originY + (maxZ - 0.05) * scale} />
      })}
      <text x={originX + ((minX + maxX) / 2) * scale} y={originY + ((minZ + maxZ) / 2) * scale} textAnchor="middle" className="editor-stair-label">
        Stair · schematic only
      </text>
    </g>
  }

  const drawBoxRoomItem = (item: ArchFurniture | ArchFixture, kind: 'furniture' | 'fixture') => {
    if (!visible(kind === 'furniture' ? 'A-FURN' : 'A-FIXT')) return null
    const selectedItem = selected?.kind === kind && selected.id === item.id
    const width = item.width * scale
    const depth = item.depth * scale
    return <g
      key={item.id}
      data-item-id={item.id}
      transform={`translate(${originX + item.x * scale} ${originY + item.z * scale}) rotate(${item.rotation})`}
      className={`editor-${kind}${selectedItem ? ' selected' : ''}`}
      onClick={event => { event.stopPropagation(); onSelect({ kind, id: item.id }) }}
    >
      <rect x={-width / 2} y={-depth / 2} width={width} height={depth} />
      <text x={0} y={depth / 2 + 6} textAnchor="middle" className="editor-item-label">{kind === 'fixture' ? item.type : item.type.split('-')[0]}</text>
    </g>
  }

  const drawAnnotation = (annotation: ArchAnnotation) => {
    if (!visible(annotation.layer)) return null
    if (annotation.kind === 'text' || annotation.kind === 'leader') {
      const point = annotation.points[0]
      if (!point) return null
      return <text key={annotation.id} x={originX + point.x * scale} y={originY + point.z * scale} className="editor-annotation-text">{annotation.text}</text>
    }
    if (annotation.points.length < 2) return null
    const [a, b] = annotation.points
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    return <g key={annotation.id} className="editor-dimension">
      <line x1={originX + a.x * scale} y1={originY + a.z * scale} x2={originX + b.x * scale} y2={originY + b.z * scale} />
      <text x={originX + ((a.x + b.x) / 2) * scale} y={originY + ((a.z + b.z) / 2) * scale - 4} textAnchor="middle">{formatLength(length, lengthUnit)}</text>
    </g>
  }

  // --- Structural overlay (Part 2.3) ---------------------------------------
  const struct = project.struct
  const structVisible = Boolean(struct?.settings?.showStructure)
  const floorIndex = project.building.floors.findIndex(item => item.id === floor.id)
  const slabForFloor = struct?.slabs.find(slab => slab.floorId === floor.id)
  const storeyTop = floor.elevation + project.building.floorHeight
  const visibleBeams = (struct?.beams ?? []).filter(beam =>
    beam.elevation > floor.elevation - 0.6 && beam.elevation <= storeyTop + 0.01
  )

  const selectStruct = (kind: Selection extends null ? never : NonNullable<Selection>['kind'], id: string) => (event: { stopPropagation: () => void }) => {
    event.stopPropagation()
    onSelect({ kind, id } as NonNullable<Selection>)
  }

  const drawStructGrid = () => {
    if (!struct || !structVisible || !struct.settings.showGrid) return null
    return <g className="editor-struct-grid">
      {struct.grids.map(line => {
        const a = line.direction === 'z' ? { x: line.offset, z: line.start } : { x: line.start, z: line.offset }
        const b = line.direction === 'z' ? { x: line.offset, z: line.end } : { x: line.end, z: line.offset }
        const selectedLine = selected?.kind === 'grid' && selected.id === line.id
        const bubble = (point: { x: number; z: number }) => <g key={`${line.id}-bubble-${point.x}-${point.z}`}>
          <circle cx={originX + point.x * scale} cy={originY + point.z * scale} r="8" />
          <text x={originX + point.x * scale} y={originY + point.z * scale + 2.5} textAnchor="middle">{line.label}</text>
        </g>
        return <g key={line.id} data-grid-id={line.id} className={selectedLine ? 'selected' : ''} onClick={selectStruct('grid', line.id)}>
          <line x1={originX + a.x * scale} y1={originY + a.z * scale} x2={originX + b.x * scale} y2={originY + b.z * scale} className="editor-grid-dash" />
          {line.bubbleStart && bubble(a)}
          {line.bubbleEnd && bubble(b)}
        </g>
      })}
    </g>
  }

  const drawStructSlab = () => {
    if (!struct || !structVisible || !slabForFloor) return null
    const path = slabForFloor.boundary.map((point, index) => `${index === 0 ? 'M' : 'L'} ${originX + point.x * scale} ${originY + point.z * scale}`).join(' ') + ' Z'
    const holes = slabForFloor.holes.map(hole => hole.map((point, index) => `${index === 0 ? 'M' : 'L'} ${originX + point.x * scale} ${originY + point.z * scale}`).join(' ') + ' Z').join(' ')
    return <g key={slabForFloor.id} data-slab-id={slabForFloor.id} className={selected?.kind === 'slab' && selected.id === slabForFloor.id ? 'editor-struct-slab selected' : 'editor-struct-slab'} onClick={selectStruct('slab', slabForFloor.id)}>
      <path d={`${path} ${holes}`} fillRule="evenodd" />
    </g>
  }

  const drawStructFooting = (footing: NonNullable<DesignProject['struct']>['footings'][number]) => {
    if (!structVisible || floorIndex !== 0) return null
    const column = struct?.columns.find(item => item.id === footing.columnId)
    if (!column) return null
    return <rect key={footing.id} data-footing-id={footing.id}
      x={originX + (column.x - footing.length / 2) * scale} y={originY + (column.z - footing.width / 2) * scale}
      width={footing.length * scale} height={footing.width * scale}
      className={selected?.kind === 'footing' && selected.id === footing.id ? 'editor-struct-footing selected' : 'editor-struct-footing'}
      onClick={selectStruct('footing', footing.id)} />
  }

  const drawStructBeam = (beam: NonNullable<DesignProject['struct']>['beams'][number]) => <g key={beam.id} data-beam-id={beam.id} onClick={selectStruct('beam', beam.id)}>
    <line x1={originX + beam.points[0].x * scale} y1={originY + beam.points[0].z * scale} x2={originX + beam.points[1].x * scale} y2={originY + beam.points[1].z * scale} className="editor-struct-beam-hit" />
    <line x1={originX + beam.points[0].x * scale} y1={originY + beam.points[0].z * scale} x2={originX + beam.points[1].x * scale} y2={originY + beam.points[1].z * scale} className={`editor-struct-beam ${beam.status === 'FAIL' ? 'fail' : beam.status === 'WARN' ? 'warn' : ''} ${selected?.kind === 'beam' && selected.id === beam.id ? 'selected' : ''}`} />
  </g>

  const drawStructColumn = (column: NonNullable<DesignProject['struct']>['columns'][number]) => {
    if (!structVisible) return null
    const width = column.width * scale
    const depth = column.depth * scale
    const selectedColumn = selected?.kind === 'column' && selected.id === column.id
    return <g key={column.id} data-column-id={column.id}
      className={`editor-struct-column ${column.status === 'FAIL' ? 'fail' : column.status === 'WARN' ? 'warn' : ''} ${selectedColumn ? 'selected' : ''}`}
      onClick={selectStruct('column', column.id)}>
      <rect x={originX + column.x * scale - width / 2} y={originY + column.z * scale - depth / 2} width={width} height={depth} />
      <text x={originX + column.x * scale + width / 2 + 2} y={originY + column.z * scale - depth / 2 - 1}>{column.mark}</text>
    </g>
  }

  const drawStructLintel = (lintel: NonNullable<DesignProject['struct']>['lintels'][number]) => {
    if (!structVisible) return null
    const half = (lintel.totalLength / 2) * scale
    const dx = Math.cos(lintel.rotation) * half
    const dz = Math.sin(lintel.rotation) * half
    return <line key={lintel.id} data-lintel-id={lintel.id}
      x1={originX + lintel.x * scale - dx} y1={originY + lintel.z * scale - dz}
      x2={originX + lintel.x * scale + dx} y2={originY + lintel.z * scale + dz}
      className={selected?.kind === 'lintel' && selected.id === lintel.id ? 'editor-struct-lintel selected' : 'editor-struct-lintel'}
      onClick={selectStruct('lintel', lintel.id)} />
  }

  const drawStructShearWall = (wall: NonNullable<DesignProject['struct']>['walls'][number]) => {
    if (!structVisible) return null
    const dx = wall.end.x - wall.start.x
    const dz = wall.end.z - wall.start.z
    const length = Math.hypot(dx, dz) || 1
    const nx = (-dz / length) * wall.thickness / 2
    const nz = (dx / length) * wall.thickness / 2
    const points = [
      { x: wall.start.x + nx, z: wall.start.z + nz }, { x: wall.end.x + nx, z: wall.end.z + nz },
      { x: wall.end.x - nx, z: wall.end.z - nz }, { x: wall.start.x - nx, z: wall.start.z - nz }
    ].map(point => `${originX + point.x * scale},${originY + point.z * scale}`).join(' ')
    return <polygon key={wall.id} data-shearwall-id={wall.id} points={points}
      className={selected?.kind === 'shearwall' && selected.id === wall.id ? 'editor-struct-wall selected' : 'editor-struct-wall'}
      onClick={selectStruct('shearwall', wall.id)} />
  }

  // --- MEP overlay (Part 2.4) ----------------------------------------------
  const mep = project.mep
  const mepVisible = showMep && Boolean(mep)
  const mepSelect = (id: string) => (event: { stopPropagation: () => void }) => {
    event.stopPropagation()
    onSelect({ kind: 'mep', id })
  }
  const mepSelected = (id: string) => selected?.kind === 'mep' && selected.id === id
  const mepDevices = mepVisible ? (mep?.electrical.devices ?? []).filter(device => device.floorId === floor.id) : []
  const mepHvac = mepVisible ? (mep?.hvac.equipment ?? []).filter(unit => unit.floorId === floor.id) : []
  const mepFire = mepVisible ? (mep?.fire.devices ?? []).filter(device => device.floorId === floor.id) : []
  const mepPipes = mepVisible && mep?.settings.showPipes !== false ? (mep?.plumbing.pipes ?? []) : []
  const mepGasPipes = mepVisible && mep?.settings.showPipes !== false ? (mep?.gas.pipes ?? []) : []
  const mepShafts = mepVisible && mep?.settings.showShafts !== false ? (mep?.shafts ?? []) : []

  const drawMepDevice = (device: NonNullable<DesignProject['mep']>['electrical']['devices'][number]) => {
    const x = originX + device.x * scale
    const y = originY + device.z * scale
    const body = (() => {
      if (device.type === 'light') return <><circle cx={x} cy={y} r={3.2} /><line x1={x - 3.2} y1={y} x2={x + 3.2} y2={y} /><line x1={x} y1={y - 3.2} x2={x} y2={y + 3.2} /></>
      if (device.type === 'fan' || device.type === 'exhaust') return <><circle cx={x} cy={y} r={3.4} /><path d={`M ${x - 3.4} ${y - 3.4} L ${x + 3.4} ${y + 3.4} M ${x - 3.4} ${y + 3.4} L ${x + 3.4} ${y - 3.4}`} /></>
      if (device.type === 'switch') return <><rect x={x - 2.6} y={y - 2.6} width={5.2} height={5.2} /><circle cx={x} cy={y} r={1} /></>
      if (device.type === 'ac') return <><rect x={x - 6} y={y - 2.6} width={12} height={5.2} /><text x={x} y={y + 1.6} textAnchor="middle">AC</text></>
      if (device.type === 'db' || device.type === 'meter') return <><rect x={x - 5} y={y - 3} width={10} height={6} /><text x={x} y={y + 1.8} textAnchor="middle">{device.type === 'db' ? 'DB' : 'M'}</text></>
      if (device.type.startsWith('socket')) return <><path d={`M ${x - 3} ${y} a 3 3 0 0 1 6 0`} /><line x1={x - 3} y1={y} x2={x + 3} y2={y} /></>
      return <circle cx={x} cy={y} r={2.4} />
    })()
    return <g key={device.id} data-mep-id={device.id} className={`editor-mep-device ${mepSelected(device.id) ? 'selected' : ''}`} onClick={mepSelect(device.id)}>
      {body}
    </g>
  }

  const drawMepPipe = (pipe: NonNullable<DesignProject['mep']>['plumbing']['pipes'][number]) => {
    const tone = pipe.system === 'cold' ? 'cold' : pipe.system === 'hot' ? 'hot' : pipe.system === 'gas' ? 'gas' : pipe.system === 'vent' ? 'vent' : pipe.system === 'refrigerant' ? 'refrigerant' : pipe.system === 'condensate' ? 'condensate' : 'drain'
    return <g key={pipe.id} data-mep-id={pipe.id} className={`editor-mep-pipe-group ${mepSelected(pipe.id) ? 'selected' : ''}`} onClick={mepSelect(pipe.id)}>
      {pipe.points.slice(0, -1).map((a, index) => {
        const b = pipe.points[index + 1]
        if (Math.abs(a.x - b.x) < 0.001 && Math.abs(a.z - b.z) < 0.001) return null
        return <line key={index}
          x1={originX + a.x * scale} y1={originY + a.z * scale}
          x2={originX + b.x * scale} y2={originY + b.z * scale}
          className={`editor-mep-pipe ${tone}`}
          strokeWidth={Math.max(0.8, Math.min(2.4, pipe.diameter / 50))} />
      })}
    </g>
  }

  const drawMepFixture = (fixture: NonNullable<DesignProject['mep']>['plumbing']['fixtures'][number]) => <g key={fixture.id} data-mep-id={fixture.id} className={`editor-mep-fixture ${mepSelected(fixture.id) ? 'selected' : ''}`} onClick={mepSelect(fixture.id)}>
    <circle cx={originX + fixture.x * scale} cy={originY + fixture.z * scale} r={3} />
  </g>

  const drawMepBox = (id: string, x: number, z: number, width: number, depth: number, label: string, kind: string, status?: string) => <g key={id} data-mep-id={id} className={`editor-mep-box ${kind} ${status === 'FAIL' ? 'fail' : ''} ${mepSelected(id) ? 'selected' : ''}`} onClick={mepSelect(id)}>
    <rect x={originX + x * scale - (width * scale) / 2} y={originY + z * scale - (depth * scale) / 2} width={Math.max(5, width * scale)} height={Math.max(5, depth * scale)} />
    <text x={originX + x * scale} y={originY + z * scale + 2} textAnchor="middle">{label}</text>
  </g>

  const drawMepShaft = (shaft: NonNullable<DesignProject['mep']>['shafts'][number]) => <g key={shaft.id} data-mep-id={shaft.id} className={`editor-mep-shaft ${mepSelected(shaft.id) ? 'selected' : ''}`} onClick={mepSelect(shaft.id)}>
    <rect x={originX + (shaft.x - shaft.width / 2) * scale} y={originY + (shaft.z - shaft.depth / 2) * scale} width={shaft.width * scale} height={shaft.depth * scale} />
    <line x1={originX + (shaft.x - shaft.width / 2) * scale} y1={originY + (shaft.z - shaft.depth / 2) * scale} x2={originX + (shaft.x + shaft.width / 2) * scale} y2={originY + (shaft.z + shaft.depth / 2) * scale} />
    <line x1={originX + (shaft.x - shaft.width / 2) * scale} y1={originY + (shaft.z + shaft.depth / 2) * scale} x2={originX + (shaft.x + shaft.width / 2) * scale} y2={originY + (shaft.z - shaft.depth / 2) * scale} />
  </g>

  const mepArray = mep?.solar.pvArrays?.[0]
  const isTopFloor = floorIndex === project.building.floors.length - 1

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
      role="group"
      tabIndex={0}
      aria-label={`Editable ${building.width} by ${building.depth} metre floor plan for ${floor.name} floor. Use arrow keys to nudge the selected room, Shift for 0.5 metre steps.`}
      onKeyDown={event => {
        if (event.key === 'Escape') { setDraftPoints([]); setCursor(null); return }
        if (event.key === 'Enter' && draftPoints.length >= 2) { event.preventDefault(); finishDraft(); return }
        const room = selected?.kind === 'room' ? floor.rooms.find(item => item.id === selected.id) : null
        if (!room) return
        const step = event.shiftKey ? 0.5 : 0.1
        const deltas: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]
        }
        const delta = deltas[event.key]
        if (!delta) return
        event.preventDefault()
        onMoveRoom(room, Math.round((room.x + delta[0]) * 100) / 100, Math.round((room.z + delta[1]) * 100) / 100)
      }}
      onPointerDown={startInteraction}
      onPointerMove={moveInteraction}
      onPointerUp={finishInteraction}
      onDoubleClick={event => { event.preventDefault(); finishDraft() }}
      onPointerCancel={() => { dragRef.current = null; dragOpeningRef.current = null; setOpeningDragReadout(null); setCursor(null) }}
      onPointerLeave={() => { setHoverWallTarget(null); setCursor(null) }}
    >
      <defs>
        <pattern id="editor-grid" width={scale} height={scale} patternUnits="userSpaceOnUse">
          <path d={`M ${scale} 0 L 0 0 0 ${scale}`} className="editor-grid-line" />
        </pattern>
      </defs>
      {visible('A-DIMS') && <>
        <text x={originX + planWidth / 2} y={originY - 24} textAnchor="middle" className="plan-dimension">{formatLength(building.width, lengthUnit)} (ext.)</text>
        <line x1={originX} y1={originY - 12} x2={originX + planWidth} y2={originY - 12} className="plan-dimension-line" />
        <text x={originX - 27} y={originY + planDepth / 2} textAnchor="middle" className="plan-dimension" transform={`rotate(-90 ${originX - 27} ${originY + planDepth / 2})`}>{formatLength(building.depth, lengthUnit)} (ext.)</text>
      </>}
      <rect x={originX} y={originY} width={planWidth} height={planDepth} fill="url(#editor-grid)" className="editor-plot" />
      {referenceLines.length > 0 && <g className="editor-reference" aria-hidden="true">
        {referenceLines.map((item, index) => <line key={index}
          x1={originX + item.x1 * scale} y1={originY + item.z1 * scale}
          x2={originX + item.x2 * scale} y2={originY + item.z2 * scale} />)}
      </g>}
      {visible('A-ROOM') && floorRooms.map(room => {
        const selectedRoom = selected?.kind === 'room' && selected.id === room.id
        const path = room.boundary.map((point, index) => `${index === 0 ? 'M' : 'L'} ${originX + point.x * scale} ${originY + point.z * scale}`).join(' ') + ' Z'
        const holes = room.holes.map(hole => hole.map((point, index) => `${index === 0 ? 'M' : 'L'} ${originX + point.x * scale} ${originY + point.z * scale}`).join(' ') + ' Z').join(' ')
        const xs = room.boundary.map(point => point.x)
        const zs = room.boundary.map(point => point.z)
        const minX = Math.min(...xs)
        const maxX = Math.max(...xs)
        const minZ = Math.min(...zs)
        const maxZ = Math.max(...zs)
        const label = { x: (minX + maxX) / 2, z: minZ + (maxZ - minZ) * 0.32 }
        return <g key={room.id} data-room-id={room.id} className={selectedRoom ? 'editor-room selected' : 'editor-room'}>
          <path d={`${path} ${holes}`} fillRule="evenodd" fill={getRoomColor(room.type)} />
          <text x={originX + label.x * scale} y={originY + label.z * scale} textAnchor="middle" className="editor-room-name">
            <tspan x={originX + label.x * scale}>{room.number ? `${room.number} ` : ''}{room.name}</tspan>
            <tspan x={originX + label.x * scale} dy="13" className="editor-room-area">{formatArea(room.netArea, areaUnit)} net</tspan>
          </text>
          {selectedRoom && <path d={path} className="editor-room-selection" />}
        </g>
      })}
      {stairs.map(drawStair)}
      {floorWalls.map(drawArchWall)}
      {floorOpenings.map(drawArchOpening)}
      {drawStructGrid()}
      {drawStructSlab()}
      {struct?.footings.map(drawStructFooting)}
      {visibleBeams.map(drawStructBeam)}
      {struct?.lintels.map(drawStructLintel)}
      {struct?.walls.map(drawStructShearWall)}
      {struct?.columns.map(drawStructColumn)}
      {mepVisible && <>
        {mepDevices.map(drawMepDevice)}
        {mepPipes.map(drawMepPipe)}
        {mepGasPipes.map(drawMepPipe)}
        {(mep?.plumbing.fixtures ?? []).filter(fixture => fixture.floorId === floor.id).map(drawMepFixture)}
        {(mep?.plumbing.tanks ?? []).map(tank => drawMepBox(tank.id, tank.x, tank.z, tank.width, tank.depth, tank.mark ?? 'TK', 'tank'))}
        {(mep?.plumbing.manholes ?? []).map(manhole => drawMepBox(manhole.id, manhole.x, manhole.z, manhole.size, manhole.size, manhole.mark, 'manhole'))}
        {mepHvac.map(unit => drawMepBox(unit.id, unit.x, unit.z, 0.9, 0.35, unit.mark ?? 'AC', 'hvac'))}
        {(mep?.hvac.diffusers ?? []).map(diffuser => drawMepBox(String(diffuser.id), Number(diffuser.x), Number(diffuser.z), 0.3, 0.15, '', 'diffuser'))}
        {mepFire.map(device => drawMepBox(device.id, device.x, device.z, 0.18, 0.18, device.mark ?? '', 'fire'))}
        {mepShafts.map(drawMepShaft)}
        {mep?.gas.cylinder && <g className="editor-mep-gas-cylinder">
          <circle cx={originX + Number(mep.gas.cylinder.x) * scale} cy={originY + Number(mep.gas.cylinder.z) * scale} r={4} />
          <text x={originX + Number(mep.gas.cylinder.x) * scale} y={originY + Number(mep.gas.cylinder.z) * scale - 6} textAnchor="middle">LPG</text>
        </g>}
        {isTopFloor && mepArray && <g className="editor-mep-solar" data-mep-id={mepArray.id} onClick={mepSelect(mepArray.id)}>
          {Array.from({ length: Math.min(mepArray.panels, 12) }).map((_, index) => {
            const cols = Math.max(1, Math.min(4, Math.round(Math.sqrt(mepArray.panels))))
            const px = mepArray.x + (index % cols) * 1.25 - (cols * 1.25) / 2
            const pz = mepArray.z + Math.floor(index / cols) * 2.4
            return <rect key={index} x={originX + px * scale} y={originY + pz * scale} width={1.13 * scale} height={2.28 * scale} />
          })}
          <text x={originX + mepArray.x * scale} y={originY + mepArray.z * scale - 8} textAnchor="middle">PV {mepArray.kwp} kWp</text>
        </g>}
      </>}
      {furniture.map(item => drawBoxRoomItem(item, 'furniture'))}
      {fixtures.map(item => drawBoxRoomItem(item, 'fixture'))}
      {annotations.map(drawAnnotation)}
      {hoverWallTarget && (tool === 'door' || tool === 'window') && (() => {
        const { wall, position, width } = hoverWallTarget
        const horizontal = wall.axis === 'horizontal'
        const t = wall.thickness ?? (wall.exterior ? tExt : tInt)
        const gx = originX + (horizontal ? position - width / 2 : wall.coordinate - t / 2) * scale
        const gy = originY + (horizontal ? wall.coordinate - t / 2 : position - width / 2) * scale
        const gw = horizontal ? width * scale : t * scale
        const gh = horizontal ? t * scale : width * scale
        return <g className="opening-hover-ghost" aria-hidden="true">
          <rect x={gx} y={gy} width={gw} height={gh} />
          <text x={gx + gw / 2} y={gy - 6} textAnchor="middle" className="opening-drag-readout">
            {tool === 'door' ? 'Door' : 'Window'} {formatLength(width, lengthUnit)} @ {formatLength(position, lengthUnit)}
          </text>
        </g>
      })()}
      {(tool === 'wall' || tool === 'room' || tool === 'dimension') && (draftPoints.length > 0 || cursor) && (() => {
        const points = cursor ? [...draftPoints, cursor] : draftPoints
        const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${originX + point.x * scale} ${originY + point.z * scale}`).join(' ')
        return <g className="editor-draft" aria-hidden="true">
          <path d={tool === 'room' && points.length > 2 ? `${path} Z` : path} />
          {points.map((point, index) => <circle key={index} cx={originX + point.x * scale} cy={originY + point.z * scale} r="3" />)}
          <text x={originX + (points[points.length - 1]?.x ?? 0) * scale + 8} y={originY + (points[points.length - 1]?.z ?? 0) * scale - 8} className="editor-draft-readout">
            {tool === 'wall' ? 'Wall' : tool === 'room' ? 'Room' : 'Dimension'} · double-click or Enter to finish
          </text>
        </g>
      })()}
      {openingDragReadout && (() => {
        const opening = floorOpenings.find(item => item.id === openingDragReadout.id)
        const host = opening ? floorWalls.find(wall => wall.id === opening.hostWallId) : null
        if (!opening || !host) return null
        const point = wallAtPosition(host, Math.max(0, openingDragReadout.position - wallAlongStart(host)))
        return <text x={originX + point.x * scale} y={originY + point.z * scale - 10} textAnchor="middle" className="opening-drag-readout">
          {opening.mark} · {formatLength(opening.width, lengthUnit)} @ {formatLength(openingDragReadout.position, lengthUnit)}
        </text>
      })()}
      <text x={originX + planWidth / 2} y={originY + planDepth + 28} textAnchor="middle" className="plan-disclaimer">
        {tool === 'wall' ? 'Click wall corners, then double-click or press Enter. Shift keeps right angles.' :
         tool === 'room' ? 'Click around the space, then double-click or press Enter to close the room.' :
         tool === 'dimension' ? 'Click the two points to dimension.' :
         tool === 'furniture' || tool === 'fixture' ? 'Click inside a room to place the selected item.' :
         tool === 'erase' ? 'Click a room, wall or opening to delete it.' :
         'Drag rooms or openings · choose a tool, then click the plan · not a construction drawing'}
      </text>
    </svg>
  </div>
}
