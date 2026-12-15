import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls, PerspectiveCamera } from '@react-three/drei'
import type { DesignFloor, DesignProject, EstimateHighlightTarget, WallOpening, WallSegment } from '../types'
import {
  canWalkMove,
  computeAreaSummary,
  computeRoof,
  computeRoomAreaBreakdown,
  computeWallPanels,
  getExteriorWallThickness,
  getFloorSpawn,
  getMaterialColor,
  getStageVisibility,
  hashModel,
  normalizeOpening,
  solveWallNetwork
} from '../design-model.mjs'
import { BoxGeometry, BufferGeometry, DoubleSide, Float32BufferAttribute, MeshStandardMaterial, Path, Shape, ShapeGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type Props = {
  project: DesignProject
  selectedFloorId: string
  floorMode: 'all' | 'selected'
  mode: 'orbit' | 'walk'
  highlightTarget?: EstimateHighlightTarget | null
  onToggleDoor?: (floorId: string, openingId: string) => void
  onChangeFloor?: (floorId: string) => void
  captureToken?: number
  onCapture?: (capture: { dataUrl: string; camera: { position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number } } }) => void
  viewRequest?: { position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number }; token: number } | null
  onViewApplied?: () => void
}

type Box = {
  position: [number, number, number]
  size: [number, number, number]
  color: string
  highlighted?: boolean
  roughness?: number
  rotation?: number
}

type PolyPlate = {
  points: [number, number][]
  holes: [number, number][][]
  y: number
  color: string
  highlighted?: boolean
  roughness?: number
}

type RoofFace = {
  vertices: Array<[number, number, number]>
  color: string
  highlighted?: boolean
}

type DoorLeaf = {
  id: string
  floorId: string
  position: [number, number, number]
  offset: [number, number, number]
  size: [number, number, number]
  rotation: number
  color: string
  highlighted: boolean
  isOpen: boolean
}

type SceneData = {
  boxes: Box[]
  doors: DoorLeaf[]
  plates: PolyPlate[]
  faces: RoofFace[]
  batches: number
}

function addPlate(plates: PolyPlate[], plate: PolyPlate) {
  if (plate.points.length < 3) return
  plates.push(plate)
}

function addBox(boxes: Box[], box: Box) {
  if (box.size.some(value => value <= 0.001)) return
  boxes.push(box)
}

function openingFrames(opening: WallOpening, wall: WallSegment, floor: DesignFloor, project: DesignProject, highlighted: boolean, boxes: Box[], doors: DoorLeaf[]) {
  const thickness = wall.thickness ?? getExteriorWallThickness(project.building)
  const horizontal = wall.axis === 'horizontal'
  const frameDepth = Math.min(thickness, Math.max(0.06, opening.frame ?? 0.05))
  const frameThickness = Math.min(0.08, opening.width * 0.08, opening.height * 0.08)
  const centerAlong = opening.positionAlongWall
  const centerY = floor.elevation + opening.sill + opening.height / 2
  const frameColor = opening.kind === 'window' ? '#e8e5dc' : '#6b533d'
  const make = (along: number, y: number, alongSize: number, ySize: number) => addBox(boxes, {
    position: horizontal ? [along, y, wall.coordinate] : [wall.coordinate, y, along],
    size: horizontal ? [alongSize, ySize, frameDepth] : [frameDepth, ySize, alongSize],
    color: frameColor,
    highlighted
  })
  make(centerAlong - opening.width / 2 + frameThickness / 2, centerY, frameThickness, opening.height)
  make(centerAlong + opening.width / 2 - frameThickness / 2, centerY, frameThickness, opening.height)
  make(centerAlong, floor.elevation + opening.sill + frameThickness / 2, opening.width, frameThickness)
  make(centerAlong, floor.elevation + opening.sill + opening.height - frameThickness / 2, opening.width, frameThickness)

  if (opening.kind === 'window') {
    addBox(boxes, {
      position: horizontal ? [centerAlong, centerY, wall.coordinate] : [wall.coordinate, centerY, centerAlong],
      size: horizontal
        ? [Math.max(0.05, opening.width - frameThickness * 2), Math.max(0.05, opening.height - frameThickness * 2), 0.03]
        : [0.03, Math.max(0.05, opening.height - frameThickness * 2), Math.max(0.05, opening.width - frameThickness * 2)],
      color: '#9ebdc1',
      highlighted,
      roughness: 0.25
    })
    return
  }

  const leafWidth = Math.max(0.4, opening.width - frameThickness * 2)
  const leafHeight = Math.max(1.2, opening.height - frameThickness)
  const leafThickness = opening.leaf ?? 0.045
  const flip = opening.swing === 'out' || opening.swing === 'right'
  const hingeAlong = centerAlong - leafWidth / 2
  const hingePos: [number, number, number] = horizontal
    ? [hingeAlong, floor.elevation + leafHeight / 2, wall.coordinate]
    : [wall.coordinate, floor.elevation + leafHeight / 2, hingeAlong]
  const offset: [number, number, number] = horizontal ? [leafWidth / 2, 0, 0] : [0, 0, leafWidth / 2]
  const size: [number, number, number] = horizontal
    ? [leafWidth, leafHeight, leafThickness]
    : [leafThickness, leafHeight, leafWidth]
  const rotation = opening.isOpen ? (flip ? -1 : 1) * Math.PI * 0.44 : 0
  doors.push({
    id: opening.id,
    floorId: floor.id,
    position: hingePos,
    offset,
    size,
    rotation,
    color: opening.isOpen ? '#6f543b' : '#896b4f',
    highlighted,
    isOpen: Boolean(opening.isOpen)
  })
}

function buildScene(project: DesignProject, selectedFloorId: string, floorMode: 'all' | 'selected', highlightTarget: EstimateHighlightTarget | null): SceneData {
  const building = project.building
  const visibility = getStageVisibility(project.stage)
  const selectedIndex = Math.max(0, building.floors.findIndex(floor => floor.id === selectedFloorId))
  const displayedFloors = floorMode === 'selected'
    ? building.floors.filter((_, index) => index === selectedIndex)
    : building.floors
  const wallHeight = building.floorHeight
  const boxes: Box[] = []
  const doors: DoorLeaf[] = []
  const plates: PolyPlate[] = []
  const faces: RoofFace[] = []
  const arch = project.arch
  const wallColor = getMaterialColor(project.materials.exterior)
  const innerWallColor = getMaterialColor(project.materials.interior)
  const floorMaterial = getMaterialColor(project.materials.floor)

  addBox(boxes, {
    position: [building.width / 2, -0.19, building.depth / 2],
    size: [building.width + 0.6, 0.22, building.depth + 0.6],
    color: '#b9b6aa'
  })
  if (visibility.foundation) {
    addBox(boxes, {
      position: [building.width / 2, -0.045, building.depth / 2],
      size: [building.width + 0.25, 0.09, building.depth + 0.25],
      color: '#999b94',
      highlighted: highlightTarget === 'foundation'
    })
  }

  for (const floor of displayedFloors) {
    const network = solveWallNetwork(floor, building)
    const normalized = floor.openings.map(raw => normalizeOpening(raw, building))
    const openingsByWall = new Map<string, WallOpening[]>()
    for (const opening of normalized) {
      if (!openingsByWall.has(opening.hostWallId)) openingsByWall.set(opening.hostWallId, [])
      openingsByWall.get(opening.hostWallId)!.push(opening)
    }

    if (visibility.slabs) {
      addBox(boxes, {
        position: [building.width / 2, floor.elevation - 0.11, building.depth / 2],
        size: [building.width, 0.18, building.depth],
        color: floorMaterial,
        highlighted: highlightTarget === 'slabs'
      })
    }
    if (visibility.finishes) {
      const archRooms = (arch?.rooms ?? []).filter(room => room.floorId === floor.id)
      if (archRooms.length > 0) {
        for (const room of archRooms) {
          addPlate(plates, {
            points: room.boundary.map(point => [point.x, point.z]),
            holes: room.holes.map(hole => hole.map(point => [point.x, point.z])),
            y: floor.elevation - 0.012,
            color: getMaterialColor(room.floorFinish),
            highlighted: highlightTarget === 'rooms',
            roughness: 0.92
          })
        }
      } else {
        for (const room of floor.rooms) {
          const bd = computeRoomAreaBreakdown(room, floor, building)
          addBox(boxes, {
            position: [bd.internalX + bd.internalWidth / 2, floor.elevation - 0.012, bd.internalZ + bd.internalDepth / 2],
            size: [Math.max(0.05, bd.internalWidth), 0.04, Math.max(0.05, bd.internalDepth)],
            color: getMaterialColor(room.material),
            highlighted: highlightTarget === 'rooms',
            roughness: 0.92
          })
        }
      }
    }

    for (const wall of network.walls) {
      if (wall.exterior && !visibility.exteriorWalls) continue
      if (!wall.exterior && !visibility.partitions) continue
      const wallOpenings = visibility.openings ? (openingsByWall.get(wall.id) ?? []) : []
      const wallHighlighted = wall.exterior ? highlightTarget === 'exterior-walls' : highlightTarget === 'partitions'
      const color = wall.exterior ? wallColor : innerWallColor
      for (const panel of computeWallPanels(wall, wallOpenings, wallHeight)) {
        addBox(boxes, {
          position: wall.axis === 'horizontal'
            ? [(panel.start + panel.end) / 2, floor.elevation + (panel.lower + panel.upper) / 2, wall.coordinate]
            : [wall.coordinate, floor.elevation + (panel.lower + panel.upper) / 2, (panel.start + panel.end) / 2],
          size: wall.axis === 'horizontal'
            ? [panel.end - panel.start, panel.upper - panel.lower, wall.thickness ?? 0.1]
            : [wall.thickness ?? 0.1, panel.upper - panel.lower, panel.end - panel.start],
          color: panel.isLintel ? '#8d8f88' : color,
          highlighted: wallHighlighted
        })
      }
      if (visibility.openings) {
        for (const opening of wallOpenings) {
          openingFrames(
            opening,
            wall,
            floor,
            project,
            (opening.kind === 'door' && highlightTarget === 'doors') || (opening.kind === 'window' && highlightTarget === 'windows'),
            boxes,
            doors
          )
        }
      }
    }

    if (visibility.junctions) {
      for (const junction of network.junctions) {
        addBox(boxes, {
          position: [junction.x, floor.elevation + wallHeight / 2, junction.z],
          size: [junction.width, wallHeight, junction.depth],
          color: innerWallColor,
          highlighted: highlightTarget === 'partitions'
        })
      }
    }

    if (visibility.stairs) {
      for (const stair of building.stairs ?? []) {
        if (stair.fromFloorId !== floor.id) continue
        const steps = Math.max(8, Math.min(18, stair.risers))
        const rise = wallHeight / steps
        const run = stair.length / steps
        for (let index = 0; index < steps; index += 1) {
          addBox(boxes, {
            position: [stair.x + run * (index + 0.5), floor.elevation + rise * (index + 0.5), stair.z + stair.width / 2],
            size: [run, rise, stair.width],
            color: '#b7b3a8'
          })
        }
      }
    }

    if (visibility.finishes) {
      const floorRoomIds = new Set((arch?.rooms ?? []).filter(room => room.floorId === floor.id).map(room => room.id))
      for (const item of arch?.furniture ?? []) {
        if (!item.roomId || !floorRoomIds.has(item.roomId)) continue
        addBox(boxes, {
          position: [item.x, floor.elevation + item.height / 2, item.z],
          size: [item.width, item.height, item.depth],
          color: '#a08a68',
          roughness: 0.88,
          rotation: (item.rotation * Math.PI) / 180
        })
      }
      for (const item of arch?.fixtures ?? []) {
        if (!item.roomId || !floorRoomIds.has(item.roomId)) continue
        addBox(boxes, {
          position: [item.x, floor.elevation + item.height / 2, item.z],
          size: [item.width, Math.max(0.04, item.height), item.depth],
          color: '#dfe3e0',
          roughness: 0.4,
          rotation: (item.rotation * Math.PI) / 180
        })
      }
    }
  }

  // --- Structure (Part 2.3) -----------------------------------------------
  const structure = project.struct
  if (structure?.settings?.showStructure && visibility.slabs) {
    const typeColours: Record<string, string> = {
      column: '#9aa39a', beam: '#b3aea2', slab: '#cfccc3', footing: '#8f8a7c',
      wall: '#a3a89e', lintel: '#b8b2a4', dpc: '#6b6f66'
    }
    const statusColours: Record<string, string> = { PASS: '#7f9b78', WARN: '#c9a44f', FAIL: '#b5563f', 'NOT CHECKED': '#a5a5a0' }
    const materialColour = (id: string) => (id === 'C30/37' ? '#b0ada4' : id === 'C20/25' ? '#bdbbb2' : '#b7b4ab')
    const levelIndex = (elevation: number) => structure.levels.findIndex(level => Math.abs(level.elevation - elevation) < 0.01)
    const explode = (elevation: number) => {
      if (!structure.settings.exploded) return 0
      const index = Math.max(0, levelIndex(elevation))
      return index * structure.settings.exploded * 0.6
    }
    const cut = structure.settings.sectionCut
    const visibleAt = (z: number) => cut == null || z <= cut
    const colourFor = (kind: string, element: { status?: string; materialId?: string; concreteGrade?: string; elevation?: number; topElevation?: number }, base: string) => {
      const mode = structure.settings.colourMode
      if (mode === 'utilisation') return statusColours[element.status ?? 'NOT CHECKED'] ?? base
      if (mode === 'material') return materialColour(element.materialId ?? element.concreteGrade ?? 'C25/30')
      if (mode === 'floor') {
        const index = Math.max(0, levelIndex(element.elevation ?? element.topElevation ?? 0))
        return ['#c9c2b3', '#b9c2b2', '#c4b9b0', '#b3bcc4'][index % 4]
      }
      return typeColours[kind] ?? base
    }
    for (const column of structure.columns) {
      if (!visibleAt(column.z)) continue
      const base = structure.levels.find(level => level.id === column.baseLevelId)?.elevation ?? 0
      const top = structure.levels.find(level => level.id === column.topLevelId)?.elevation ?? 5.6
      addBox(boxes, {
        position: [column.x, (base + top) / 2, column.z],
        size: [column.width, Math.max(0.3, top - base), column.depth],
        color: colourFor('column', column, '#9aa39a'),
        roughness: 0.92
      })
    }
    for (const beam of structure.beams) {
      const mid = { x: (beam.points[0].x + beam.points[1].x) / 2, z: (beam.points[0].z + beam.points[1].z) / 2 }
      if (!visibleAt(mid.z)) continue
      addBox(boxes, {
        position: [mid.x, beam.elevation - beam.depth / 2 + explode(beam.elevation), mid.z],
        size: [beam.length, beam.depth, beam.width],
        color: colourFor('beam', beam, '#b3aea2'),
        rotation: -beam.rotation
      })
    }
    for (const slab of structure.slabs) {
      addPlate(plates, {
        points: slab.boundary.map(point => [point.x, point.z]),
        holes: slab.holes.map(hole => hole.map(point => [point.x, point.z])),
        y: slab.topElevation - slab.thickness - 0.01 + explode(slab.topElevation),
        color: colourFor('slab', slab, '#cfccc3'),
        roughness: 0.9
      })
    }
    if (structure.settings.showUnderground) {
      for (const footing of structure.footings) {
        const column = structure.columns.find(item => item.id === footing.columnId)
        if (!column) continue
        addBox(boxes, {
          position: [column.x, footing.topElevation - footing.thickness / 2, column.z],
          size: [footing.length, footing.thickness, footing.width],
          color: colourFor('footing', footing, '#8f8a7c')
        })
      }
    }
    for (const wall of structure.walls) {
      const mid = { x: (wall.start.x + wall.end.x) / 2, z: (wall.start.z + wall.end.z) / 2 }
      if (!visibleAt(mid.z)) continue
      addBox(boxes, {
        position: [mid.x, wall.height / 2, mid.z],
        size: [wall.length, wall.height, wall.thickness],
        color: colourFor('wall', wall, '#a3a89e'),
        rotation: -Math.atan2(wall.end.z - wall.start.z, wall.end.x - wall.start.x)
      })
    }
    for (const lintel of structure.lintels) {
      addBox(boxes, {
        position: [lintel.x, lintel.topLevel - lintel.depth / 2, lintel.z],
        size: [lintel.totalLength, lintel.depth, lintel.width],
        color: colourFor('lintel', lintel, '#b8b2a4'),
        rotation: -lintel.rotation
      })
    }
    for (const run of structure.dpc) {
      const mid = { x: (run.start.x + run.end.x) / 2, z: (run.start.z + run.end.z) / 2 }
      addBox(boxes, {
        position: [mid.x, run.elevation - run.thickness / 2, mid.z],
        size: [run.length, run.thickness, run.width],
        color: typeColours.dpc,
        rotation: -Math.atan2(run.end.z - run.start.z, run.end.x - run.start.x)
      })
    }
  }

  // --- MEP (Part 2.4) ------------------------------------------------------
  const mep = project.mep
  if (mep) {
    const systems = mep.settings.systems ?? {}
    const pipeColours: Record<string, string> = { cold: '#4f7da8', hot: '#b5563f', soil: '#5b5f56', waste: '#6e7268', vent: '#8a8f86', rain: '#6b86a0', gas: '#c9a44f' }
    const addPipe = (pipe: { system?: string; diameter: number; points: Array<{ x: number; y: number; z: number }> }) => {
      const colour = pipeColours[pipe.system ?? 'soil'] ?? '#5b5f56'
      const radius = Math.max(0.012, Math.min(0.08, pipe.diameter / 2000))
      for (let index = 0; index < pipe.points.length - 1; index += 1) {
        const a = pipe.points[index]
        const b = pipe.points[index + 1]
        const dx = b.x - a.x
        const dz = b.z - a.z
        const dy = b.y - a.y
        const length = Math.hypot(dx, dz)
        if (length < 0.01) {
          if (Math.abs(dy) < 0.01) continue
          addBox(boxes, { position: [a.x, (a.y + b.y) / 2, a.z], size: [radius * 2, Math.abs(dy), radius * 2], color: colour, roughness: 0.55 })
          continue
        }
        addBox(boxes, {
          position: [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2],
          size: [length, radius * 2, radius * 2],
          color: colour,
          rotation: -Math.atan2(dz, dx),
          roughness: 0.55
        })
      }
    }
    if (systems.plumbing !== false || systems.drainage !== false) for (const pipe of mep.plumbing.pipes) addPipe(pipe)
    if (systems.gas !== false) for (const pipe of mep.gas.pipes) addPipe(pipe)
    if (systems.electrical !== false) for (const device of mep.electrical.devices) {
      const size: [number, number, number] = device.type === 'ac' ? [0.5, 0.22, 0.15] : device.type === 'db' ? [0.4, 0.3, 0.12] : [0.1, 0.1, 0.1]
      addBox(boxes, { position: [device.x, device.elevation, device.z], size, color: '#d9c9a3', roughness: 0.6 })
    }
    if (systems.plumbing !== false) for (const tank of mep.plumbing.tanks) {
      addBox(boxes, { position: [tank.x, tank.elevation + tank.height / 2, tank.z], size: [tank.width, tank.height, tank.depth], color: '#cfd4d2', roughness: 0.5 })
    }
    if (systems.hvac !== false) for (const unit of mep.hvac.equipment) {
      addBox(boxes, { position: [unit.x, unit.elevation, unit.z], size: [0.9, 0.3, 0.25], color: '#dcdedb', roughness: 0.6 })
    }
    if (systems.shafts !== false) for (const shaft of mep.shafts) {
      addBox(boxes, { position: [shaft.x, 2.4, shaft.z], size: [shaft.width, 4.8, shaft.depth], color: '#b9c2ba', roughness: 0.9 })
    }
    const array = mep.solar.pvArrays[0]
    if (array && systems.solar !== false) addBox(boxes, { position: [array.x, array.elevation, array.z], size: [Math.sqrt(array.area), 0.06, Math.sqrt(array.area)], color: '#5b6f8a', roughness: 0.35 })
  }

  const roof = computeRoof(project)
  if (project.render?.settings?.showEntourage) {
    for (const item of project.render.entourage ?? []) {
      const colour = item.type === 'tree' || item.type === 'shrub' ? '#6f8a5f' : item.type === 'car' ? '#7d858c' : '#b79a7a'
      const size: [number, number, number] = item.type === 'car'
        ? [1.9, 1.2, 4.3]
        : item.type === 'person' ? [0.45, 1.7, 0.35] : [item.height * 0.35, item.height, item.height * 0.35]
      addBox(boxes, { position: [item.x, item.height / 2, item.z], size, color: colour, roughness: 0.9 })
    }
  }  const archRoof = arch?.roofs?.[0]
  if (visibility.roof && archRoof) {
    const roofColor = getMaterialColor(project.materials.roof)
    const flat = archRoof.type === 'flat' || archRoof.type === 'flat-slope'
    for (const plane of archRoof.planes) {
      if (flat) {
        addPlate(plates, {
          points: plane.points.map(point => [point.x, point.z]),
          holes: [],
          y: Math.min(...plane.points.map(point => point.y)),
          color: roofColor,
          highlighted: highlightTarget === 'roof',
          roughness: 0.7
        })
      } else {
        const [first, ...rest] = plane.points
        for (let index = 0; index < rest.length - 1; index += 1) {
          faces.push({
            vertices: [
              [first.x, first.y, first.z],
              [rest[index].x, rest[index].y, rest[index].z],
              [rest[index + 1].x, rest[index + 1].y, rest[index + 1].z]
            ],
            color: roofColor,
            highlighted: highlightTarget === 'roof'
          })
        }
      }
    }
    if (flat && archRoof.parapetHeight > 0) {
      const xs = archRoof.footprint.map(point => point.x)
      const zs = archRoof.footprint.map(point => point.z)
      const minX = Math.min(...xs)
      const maxX = Math.max(...xs)
      const minZ = Math.min(...zs)
      const maxZ = Math.max(...zs)
      const base = archRoof.eaveHeight + archRoof.thickness
      const parapet = archRoof.parapetHeight
      const t = archRoof.parapetThickness ?? 0.2
      const midX = (minX + maxX) / 2
      const midZ = (minZ + maxZ) / 2
      addBox(boxes, { position: [midX, base + parapet / 2, minZ + t / 2], size: [maxX - minX, parapet, t], color: wallColor, highlighted: highlightTarget === 'roof' })
      addBox(boxes, { position: [midX, base + parapet / 2, maxZ - t / 2], size: [maxX - minX, parapet, t], color: wallColor, highlighted: highlightTarget === 'roof' })
      addBox(boxes, { position: [minX + t / 2, base + parapet / 2, midZ], size: [t, parapet, maxZ - minZ], color: wallColor, highlighted: highlightTarget === 'roof' })
      addBox(boxes, { position: [maxX - t / 2, base + parapet / 2, midZ], size: [t, parapet, maxZ - minZ], color: wallColor, highlighted: highlightTarget === 'roof' })
    }
  } else if (visibility.roof && roof.visible) {
    const roofY = roof.elevation + roof.thickness / 2
    addBox(boxes, {
      position: [building.width / 2, roofY, building.depth / 2],
      size: [roof.width, roof.thickness, roof.depth],
      color: getMaterialColor(project.materials.roof),
      highlighted: highlightTarget === 'roof'
    })
  }

  const groups = new Set(boxes.map(box => `${box.color}|${box.highlighted ? 1 : 0}|${box.roughness ?? 0.82}`))
  return { boxes, doors, plates, faces, batches: groups.size + doors.length + plates.length + faces.length }
}

function MergedBoxes({ boxes }: { boxes: Box[] }) {
  const groups = useMemo(() => {
    const map = new Map<string, Box[]>()
    for (const box of boxes) {
      const key = `${box.color}|${box.highlighted ? 1 : 0}|${box.roughness ?? 0.82}`
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(box)
    }
    const result: Array<{ key: string; geometry: BufferGeometry; color: string; highlighted: boolean; roughness: number }> = []
    for (const [key, items] of map) {
      const geometries = items.map(item => {
        const geometry = new BoxGeometry(item.size[0], item.size[1], item.size[2])
        if (item.rotation) geometry.rotateY(item.rotation)
        geometry.translate(item.position[0], item.position[1], item.position[2])
        return geometry
      })
      const merged = mergeGeometries(geometries, false)
      for (const geometry of geometries) geometry.dispose()
      if (merged) result.push({ key, geometry: merged, color: items[0].color, highlighted: Boolean(items[0].highlighted), roughness: items[0].roughness ?? 0.82 })
    }
    return result
  }, [boxes])

  useEffect(() => () => { for (const group of groups) group.geometry.dispose() }, [groups])
  return <>{groups.map(group => <mesh
    key={group.key}
    geometry={group.geometry}
    castShadow
    receiveShadow
  >
    <meshStandardMaterial
      color={group.highlighted ? '#d89b38' : group.color}
      roughness={group.roughness}
      emissive={group.highlighted ? '#8a5510' : '#000000'}
      emissiveIntensity={group.highlighted ? 0.35 : 0}
    />
  </mesh>)}</>
}

function RoomPlates({ plates }: { plates: PolyPlate[] }) {
  const geometries = useMemo(() => plates.map(plate => {
    const shape = new Shape()
    plate.points.forEach(([x, z], index) => {
      if (index === 0) shape.moveTo(x, z)
      else shape.lineTo(x, z)
    })
    shape.closePath()
    for (const hole of plate.holes) {
      const path = new Path()
      hole.forEach(([x, z], index) => {
        if (index === 0) path.moveTo(x, z)
        else path.lineTo(x, z)
      })
      path.closePath()
      shape.holes.push(path)
    }
    const geometry = new ShapeGeometry(shape)
    geometry.rotateX(Math.PI / 2)
    geometry.translate(0, plate.y, 0)
    return { geometry, color: plate.color, highlighted: Boolean(plate.highlighted), roughness: plate.roughness ?? 0.9 }
  }), [plates])
  useEffect(() => () => { for (const item of geometries) item.geometry.dispose() }, [geometries])
  return <>{geometries.map((item, index) => <mesh key={index} geometry={item.geometry} receiveShadow>
    <meshStandardMaterial
      color={item.highlighted ? '#d89b38' : item.color}
      roughness={item.roughness}
      side={DoubleSide}
      emissive={item.highlighted ? '#8a5510' : '#000000'}
      emissiveIntensity={item.highlighted ? 0.35 : 0}
    />
  </mesh>)}</>
}

function RoofFaces({ faces }: { faces: RoofFace[] }) {
  const groups = useMemo(() => {
    const map = new Map<string, RoofFace[]>()
    for (const face of faces) {
      const key = `${face.color}|${face.highlighted ? 1 : 0}`
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(face)
    }
    const result: Array<{ key: string; geometry: BufferGeometry; color: string; highlighted: boolean }> = []
    for (const [key, items] of map) {
      const positions: number[] = []
      for (const face of items) for (const vertex of face.vertices) positions.push(...vertex)
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
      geometry.computeVertexNormals()
      result.push({ key, geometry, color: items[0].color, highlighted: Boolean(items[0].highlighted) })
    }
    return result
  }, [faces])
  useEffect(() => () => { for (const group of groups) group.geometry.dispose() }, [groups])
  return <>{groups.map(group => <mesh key={group.key} geometry={group.geometry} castShadow receiveShadow>
    <meshStandardMaterial
      color={group.highlighted ? '#d89b38' : group.color}
      roughness={0.7}
      side={DoubleSide}
      emissive={group.highlighted ? '#8a5510' : '#000000'}
      emissiveIntensity={group.highlighted ? 0.35 : 0}
    />
  </mesh>)}</>
}

function DoorLeaves({ doors, onToggleDoor }: { doors: DoorLeaf[]; onToggleDoor?: (floorId: string, openingId: string) => void }) {
  const materials = useMemo(() => new Map<string, MeshStandardMaterial>(), [])
  useEffect(() => () => { for (const material of materials.values()) material.dispose() }, [materials])
  return <>{doors.map(door => {
    const key = door.highlighted ? 'highlight' : door.color
    if (!materials.has(key)) {
      materials.set(key, new MeshStandardMaterial({
        color: door.highlighted ? '#d89b38' : door.color,
        roughness: 0.72,
        emissive: door.highlighted ? '#8a5510' : '#000000',
        emissiveIntensity: door.highlighted ? 0.35 : 0
      }))
    }
    return <group
      key={door.id}
      position={door.position}
      rotation={[0, door.rotation, 0]}
      onClick={event => {
        if (!onToggleDoor) return
        event.stopPropagation()
        onToggleDoor(door.floorId, door.id)
      }}
    >
      <mesh position={door.offset} material={materials.get(key)} castShadow receiveShadow>
        <boxGeometry args={door.size} />
      </mesh>
    </group>
  })}</>
}

function CameraFrame({ project, selectedFloorId, floorMode }: Pick<Props, 'project' | 'selectedFloorId' | 'floorMode'>) {
  const { camera } = useThree()
  const floorIndex = Math.max(0, project.building.floors.findIndex(floor => floor.id === selectedFloorId))
  const centerY = floorMode === 'all'
    ? project.building.floors.length * project.building.floorHeight / 2
    : floorIndex * project.building.floorHeight + project.building.floorHeight / 2
  useEffect(() => {
    camera.position.set(
      project.building.width * 1.2,
      centerY + Math.max(project.building.width, project.building.depth) * 0.72,
      project.building.depth * 1.4
    )
    camera.lookAt(project.building.width / 2, centerY, project.building.depth / 2)
  }, [camera, centerY, project.building.depth, project.building.width])
  return null
}

type WalkInput = {
  forward: number
  back: number
  left: number
  right: number
  lookX: number
  lookY: number
}

function WalkthroughMover({ project, floor, enabled, input }: { project: DesignProject; floor: DesignFloor; enabled: boolean; input: MutableRefObject<WalkInput> }) {
  const { camera } = useThree()
  const keys = useRef(new Set<string>())

  useEffect(() => {
    if (!enabled) return
    const spawn = getFloorSpawn(project, floor)
    camera.position.set(spawn.x, spawn.eyeY, spawn.z)
    camera.rotation.set(0, 0, 0)
    camera.lookAt(spawn.x, spawn.eyeY, spawn.z - 1)
  }, [camera, enabled, floor, project])

  useEffect(() => {
    if (!enabled) return
    const down = (event: KeyboardEvent) => {
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(event.key.toLowerCase())) {
        event.preventDefault()
        keys.current.add(event.key.toLowerCase())
      }
    }
    const up = (event: KeyboardEvent) => keys.current.delete(event.key.toLowerCase())
    const clear = () => keys.current.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => {
      keys.current.clear()
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
    }
  }, [enabled])

  useFrame((_state, delta) => {
    if (!enabled) return
    camera.rotation.y -= input.current.lookX * 0.0022
    camera.rotation.x = Math.max(-1.1, Math.min(1.1, camera.rotation.x - input.current.lookY * 0.0018))
    input.current.lookX = 0
    input.current.lookY = 0

    const forward = (keys.current.has('w') || keys.current.has('arrowup') ? 1 : 0) + input.current.forward
    const back = (keys.current.has('s') || keys.current.has('arrowdown') ? 1 : 0) + input.current.back
    const left = (keys.current.has('a') || keys.current.has('arrowleft') ? 1 : 0) + input.current.left
    const right = (keys.current.has('d') || keys.current.has('arrowright') ? 1 : 0) + input.current.right
    if (forward === back && left === right) return
    const speed = 3.0 * Math.min(delta, 0.05)
    const yaw = camera.rotation.y
    const dirX = -Math.sin(yaw)
    const dirZ = -Math.cos(yaw)
    const rightX = Math.cos(yaw)
    const rightZ = -Math.sin(yaw)
    const movement = {
      x: dirX * (forward - back) * speed + rightX * (right - left) * speed,
      z: dirZ * (forward - back) * speed + rightZ * (right - left) * speed
    }
    const result = canWalkMove(project, floor, camera.position.x, camera.position.z, camera.position.x + movement.x, camera.position.z + movement.z, camera.position.y, 0.3)
    camera.position.x = result.x
    camera.position.z = result.z
    camera.position.y = floor.elevation + 1.65
  })

  return null
}

type ControlsHandle = {
  target: { set: (x: number, y: number, z: number) => void }
  update: () => void
} | null

function SceneBridge({ controlsRef, captureToken, onCapture, viewRequest, onViewApplied }: {
  controlsRef: MutableRefObject<ControlsHandle>
  captureToken?: number
  onCapture?: Props['onCapture']
  viewRequest?: Props['viewRequest']
  onViewApplied?: () => void
}) {
  const { camera, gl } = useThree()
  useEffect(() => {
    if (!viewRequest) return
    camera.position.set(viewRequest.position.x, viewRequest.position.y, viewRequest.position.z)
    controlsRef.current?.target.set(viewRequest.target.x, viewRequest.target.y, viewRequest.target.z)
    controlsRef.current?.update()
    onViewApplied?.()
  }, [camera, controlsRef, onViewApplied, viewRequest])
  useEffect(() => {
    if (!captureToken) return
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        try {
          const dataUrl = gl.domElement.toDataURL('image/png')
          const target = controlsRef.current?.target
          const targetValues = target ? (target as unknown as { x: number; y: number; z: number }) : null
          onCapture?.({
            dataUrl,
            camera: {
              position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
              target: targetValues ? { x: targetValues.x, y: targetValues.y, z: targetValues.z } : { x: camera.position.x, y: 0, z: camera.position.z }
            }
          })
        } catch {
          /* the capture is optional; a failed canvas read must not break the scene */
        }
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [camera, captureToken, gl, onCapture, controlsRef])
  return null
}

export default function HouseScene({ project, selectedFloorId, floorMode, mode, highlightTarget = null, onToggleDoor, onChangeFloor, captureToken, onCapture, viewRequest, onViewApplied }: Props) {
  const distance = Math.max(project.building.width, project.building.depth, project.building.floors.length * project.building.floorHeight)
  const selectedFloor = project.building.floors.find(floor => floor.id === selectedFloorId) ?? project.building.floors[0]
  const selectedIndex = Math.max(0, project.building.floors.findIndex(floor => floor.id === selectedFloor.id))
  const modelHash = useMemo(() => hashModel(project), [project])
  const scene = useMemo(() => buildScene(project, selectedFloorId, floorMode, highlightTarget), [modelHash, selectedFloorId, floorMode, highlightTarget])
  const filteredScene = useMemo(() => {
    const sections = (project.render?.sections ?? []).filter(section => section.enabled)
    if (sections.length === 0) return scene
    const keepPoint = (x: number, y: number, z: number) => sections.every(section => section.flipped
      ? (section.axis === 'x' ? x >= section.position : section.axis === 'y' ? y >= section.position : z >= section.position)
      : (section.axis === 'x' ? x <= section.position : section.axis === 'y' ? y <= section.position : z <= section.position))
    return {
      ...scene,
      boxes: scene.boxes.filter(box => keepPoint(box.position[0], box.position[1], box.position[2])),
      plates: scene.plates.filter(plate => plate.points.every(([x, z]) => keepPoint(x, plate.y, z))),
      faces: scene.faces.filter(face => face.vertices.every(vertex => keepPoint(vertex[0], vertex[1], vertex[2])))
    }
  }, [scene, project.render?.sections])
  const sun = project.render?.sun
  const sunPosition: [number, number, number] = sun?.vector
    ? [project.building.width / 2 + sun.vector.x, sun.vector.y, project.building.depth / 2 + sun.vector.z]
    : [project.building.width, 18, project.building.depth]
  const sunIntensity = sun?.altitude != null ? Math.max(0.5, Math.min(2.4, 1.1 + Number(sun.altitude) / 40)) : 1.8
  const area = useMemo(() => computeAreaSummary(project), [modelHash])
  const [walking, setWalking] = useState(false)
  const controlsRef = useRef<ControlsHandle>(null)
  const input = useRef<WalkInput>({ forward: 0, back: 0, left: 0, right: 0, lookX: 0, lookY: 0 })
  const drag = useRef<{ x: number; y: number } | null>(null)
  const setInput = (key: keyof WalkInput, value: number) => { input.current[key] = value }
  const stairUp = selectedIndex < project.building.floors.length - 1
  const stairDown = selectedIndex > 0

  return <div
    className="scene-wrap"
    role="application"
    aria-label={`3D preview of ${project.name}. ${mode === 'walk' ? 'First-person walkthrough.' : 'Orbit view.'} ${scene.batches} batched draw groups.`}
    onPointerDown={event => {
      if (mode !== 'walk') return
      // Controls inside the scene keep their own pointer handling; capturing the
      // pointer here would swallow their click events.
      if (event.target instanceof Element && event.target.closest('.walk-pad, .walk-floor-controls')) return
      drag.current = { x: event.clientX, y: event.clientY }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event => {
      if (!drag.current || mode !== 'walk') return
      input.current.lookX += event.clientX - drag.current.x
      input.current.lookY += event.clientY - drag.current.y
      drag.current = { x: event.clientX, y: event.clientY }
    }}
    onPointerUp={() => { drag.current = null }}
    onPointerCancel={() => { drag.current = null }}
  >
    <Canvas shadows dpr={[1, 1.5]} gl={{ preserveDrawingBuffer: true }} aria-label="Interactive three-dimensional building model">
      <PerspectiveCamera makeDefault position={[project.building.width * 1.2, distance * 0.7, project.building.depth * 1.4]} fov={42} />
      <CameraFrame project={project} selectedFloorId={selectedFloorId} floorMode={floorMode} />
      <SceneBridge controlsRef={controlsRef} captureToken={captureToken} onCapture={onCapture} viewRequest={viewRequest} onViewApplied={onViewApplied} />
      <color attach="background" args={['#e9e8e2']} />
      <ambientLight intensity={1.3} />
      <directionalLight position={sunPosition} intensity={sunIntensity} castShadow={project.render?.settings?.shadows !== false} shadow-mapSize={[1024, 1024]} />
      <MergedBoxes boxes={filteredScene.boxes} />
      <RoomPlates plates={filteredScene.plates} />
      <RoofFaces faces={filteredScene.faces} />
      <DoorLeaves doors={scene.doors} onToggleDoor={onToggleDoor} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[project.building.width / 2, -0.32, project.building.depth / 2]} receiveShadow>
        <planeGeometry args={[120, 120]} />
        <meshStandardMaterial color="#deded6" />
      </mesh>
      <ContactShadows position={[project.building.width / 2, -0.29, project.building.depth / 2]} opacity={0.28} scale={Math.max(project.building.width, project.building.depth) * 2} blur={2.8} far={5} />
      {mode === 'walk'
        ? <WalkthroughMover project={project} floor={selectedFloor} enabled input={input} />
        : <OrbitControls ref={controlsRef as never} makeDefault minDistance={4} maxDistance={distance * 2.4} maxPolarAngle={Math.PI / 2.05} target={[project.building.width / 2, distance * 0.35, project.building.depth / 2]} />}
    </Canvas>
    <div className="scene-hint"><span className="live-dot" /> {mode === 'walk' ? 'Walkthrough · drag to look · walls and open doors are respected' : '3D model · drag to orbit · scroll to zoom'} · {scene.batches} draw groups · net {area.netInternalArea.toFixed(1)} m²</div>
    {mode === 'walk' && <>
      <div className="walk-pad" role="group" aria-label="Walkthrough movement controls">
        <button type="button" aria-label="Walk forward" onPointerDown={() => setInput('forward', 1)} onPointerUp={() => setInput('forward', 0)} onPointerLeave={() => setInput('forward', 0)}>▲</button>
        <div>
          <button type="button" aria-label="Strafe left" onPointerDown={() => setInput('left', 1)} onPointerUp={() => setInput('left', 0)} onPointerLeave={() => setInput('left', 0)}>◀</button>
          <button type="button" aria-label="Walk backward" onPointerDown={() => setInput('back', 1)} onPointerUp={() => setInput('back', 0)} onPointerLeave={() => setInput('back', 0)}>▼</button>
          <button type="button" aria-label="Strafe right" onPointerDown={() => setInput('right', 1)} onPointerUp={() => setInput('right', 0)} onPointerLeave={() => setInput('right', 0)}>▶</button>
        </div>
      </div>
      <div className="walk-floor-controls" role="group" aria-label="Change walkthrough floor">
        <button type="button" disabled={!stairDown} onClick={() => onChangeFloor?.(project.building.floors[selectedIndex - 1].id)}>Downstairs</button>
        <span>{selectedFloor.name} · level {selectedFloor.elevation.toFixed(2)} m</span>
        <button type="button" disabled={!stairUp} onClick={() => onChangeFloor?.(project.building.floors[selectedIndex + 1].id)}>Upstairs</button>
      </div>
      <p className="sr-only" role="status">{walking ? 'Walking' : 'Walkthrough ready. Use the movement buttons, arrow keys, W A S D, or drag to look.'}</p>
    </>}
    <button type="button" className="sr-only" onClick={() => setWalking(value => !value)}>Toggle walkthrough status message</button>
  </div>
}
