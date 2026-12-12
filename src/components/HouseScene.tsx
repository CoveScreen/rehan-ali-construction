import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls, PerspectiveCamera, PointerLockControls } from '@react-three/drei'
import type { DesignFloor, DesignProject, WallOpening, WallSegment } from '../types'
import { deriveWallSegments, getMaterialColor, getStageVisibility } from '../design-model.mjs'
import { BoxGeometry, MeshStandardMaterial, Vector3 } from 'three'

type Props = {
  project: DesignProject
  selectedFloorId: string
  floorMode: 'all' | 'selected'
  mode: 'orbit' | 'walk'
}

function Solid({ position, size, color, roughness = 0.82 }: {
  position: [number, number, number]
  size: [number, number, number]
  color: string
  roughness?: number
}) {
  const geometry = useMemo(() => new BoxGeometry(...size), [size[0], size[1], size[2]])
  const material = useMemo(() => new MeshStandardMaterial({ color, roughness }), [color, roughness])
  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])
  return <mesh position={position} geometry={geometry} material={material} castShadow receiveShadow />
}

function WallPanel({ wall, floor, project, start, end, lower, upper, color }: {
  wall: WallSegment
  floor: DesignFloor
  project: DesignProject
  start: number
  end: number
  lower: number
  upper: number
  color: string
}) {
  const thickness = project.building.wallThickness
  const height = upper - lower
  if (end - start < 0.001 || height < 0.001) return null
  return <Solid
    position={wall.axis === 'horizontal'
      ? [(start + end) / 2, floor.elevation + (lower + upper) / 2, wall.coordinate]
      : [wall.coordinate, floor.elevation + (lower + upper) / 2, (start + end) / 2]}
    size={wall.axis === 'horizontal' ? [end - start, height, thickness] : [thickness, height, end - start]}
    color={color}
  />
}

function OpeningDetails({ opening, wall, floor, project }: {
  opening: WallOpening
  wall: WallSegment
  floor: DesignFloor
  project: DesignProject
}) {
  const centerAlong = opening.offset
  const centerY = floor.elevation + opening.sill + opening.height / 2
  const horizontal = wall.axis === 'horizontal'
  const color = opening.kind === 'window' ? '#9ebdc1' : '#896b4f'
  const panels: Array<{ position: [number, number, number]; size: [number, number, number]; color: string }> = []
  if (opening.kind === 'window') {
    const frame = Math.min(0.08, opening.width * 0.08, opening.height * 0.08)
    if (horizontal) {
      panels.push(
        { position: [centerAlong, centerY, wall.coordinate], size: [opening.width - frame * 2, opening.height - frame * 2, 0.035], color },
        { position: [centerAlong - opening.width / 2 + frame / 2, centerY, wall.coordinate], size: [frame, opening.height, 0.07], color: '#f0eee8' },
        { position: [centerAlong + opening.width / 2 - frame / 2, centerY, wall.coordinate], size: [frame, opening.height, 0.07], color: '#f0eee8' },
        { position: [centerAlong, floor.elevation + opening.sill + frame / 2, wall.coordinate], size: [opening.width, frame, 0.07], color: '#f0eee8' },
        { position: [centerAlong, floor.elevation + opening.sill + opening.height - frame / 2, wall.coordinate], size: [opening.width, frame, 0.07], color: '#f0eee8' }
      )
    } else {
      panels.push(
        { position: [wall.coordinate, centerY, centerAlong], size: [0.035, opening.height - frame * 2, opening.width - frame * 2], color },
        { position: [wall.coordinate, centerY, centerAlong - opening.width / 2 + frame / 2], size: [0.07, opening.height, frame], color: '#f0eee8' },
        { position: [wall.coordinate, centerY, centerAlong + opening.width / 2 - frame / 2], size: [0.07, opening.height, frame], color: '#f0eee8' },
        { position: [wall.coordinate, floor.elevation + opening.sill + frame / 2, centerAlong], size: [0.07, frame, opening.width], color: '#f0eee8' },
        { position: [wall.coordinate, floor.elevation + opening.sill + opening.height - frame / 2, centerAlong], size: [0.07, frame, opening.width], color: '#f0eee8' }
      )
    }
  } else {
    const doorThickness = 0.045
    panels.push({
      position: horizontal
        ? [centerAlong, floor.elevation + opening.height / 2, wall.coordinate + project.building.wallThickness * 0.15]
        : [wall.coordinate + project.building.wallThickness * 0.15, floor.elevation + opening.height / 2, centerAlong],
      size: horizontal ? [opening.width * 0.92, opening.height * 0.96, doorThickness] : [doorThickness, opening.height * 0.96, opening.width * 0.92],
      color
    })
  }
  return <group>{panels.map((panel, index) => <Solid key={`${opening.id}-${index}`} {...panel} />)}</group>
}

function BuildingModel({ project, selectedFloorId, floorMode }: Pick<Props, 'project' | 'selectedFloorId' | 'floorMode'>) {
  const building = project.building
  const visibility = getStageVisibility(project.stage)
  const selectedIndex = Math.max(0, building.floors.findIndex(floor => floor.id === selectedFloorId))
  const displayedFloors = floorMode === 'selected'
    ? building.floors.filter((_, index) => index === selectedIndex)
    : building.floors
  const wallHeight = building.floorHeight
  return <group>
    <Solid
      position={[building.width / 2, -0.19, building.depth / 2]}
      size={[building.width + 0.6, 0.22, building.depth + 0.6]}
      color="#b9b6aa"
    />
    {visibility.foundation && <Solid
      position={[building.width / 2, -0.045, building.depth / 2]}
      size={[building.width + 0.25, 0.09, building.depth + 0.25]}
      color="#999b94"
    />}
    {displayedFloors.map(floor => {
      const walls = deriveWallSegments(floor, building)
      const openingsEnabled = visibility.openings
      const wallColor = getMaterialColor(project.materials.exterior)
      const innerWallColor = getMaterialColor(project.materials.interior)
      const floorMaterial = getMaterialColor(project.materials.floor)
      const openingsByWall = (wall: WallSegment) => wall.side
        ? floor.openings.filter(opening => opening.side === wall.side)
        : []
      const isShownAsRoof = selectedIndex === building.floors.length - 1
      return <group key={floor.id}>
        {visibility.slabs && <Solid
          position={[building.width / 2, floor.elevation - 0.11, building.depth / 2]}
          size={[building.width, 0.18, building.depth]}
          color={floorMaterial}
        />}
        {visibility.slabs && floor.rooms.map(room => <Solid
          key={`room-${room.id}`}
          position={[room.x + room.width / 2, floor.elevation - 0.012, room.z + room.depth / 2]}
          size={[room.width - 0.025, 0.04, room.depth - 0.025]}
          color={getMaterialColor(room.material)}
          roughness={0.92}
        />)}
        {visibility.exteriorWalls && walls.map(wall => {
          const wallOpenings = openingsEnabled ? openingsByWall(wall) : []
          const breakpoints = [wall.start, wall.end]
          for (const opening of wallOpenings) {
            breakpoints.push(
              Math.max(wall.start, opening.offset - opening.width / 2),
              Math.min(wall.end, opening.offset + opening.width / 2)
            )
          }
          const sorted = [...new Set(breakpoints)].sort((a, b) => a - b)
          const panels = sorted.slice(0, -1).flatMap((start, index) => {
            const end = sorted[index + 1]
            const center = (start + end) / 2
            const opening = wallOpenings.find(item => center > item.offset - item.width / 2 && center < item.offset + item.width / 2)
            if (!opening) return [{ start, end, lower: 0, upper: wallHeight }]
            return [
              { start, end, lower: 0, upper: opening.sill },
              { start, end, lower: opening.sill + opening.height, upper: wallHeight }
            ].filter(panel => panel.upper - panel.lower > 0.001)
          })
          return <group key={wall.id}>
            {panels.map((panel, index) => <WallPanel
              key={`${wall.id}-panel-${index}`}
              wall={wall}
              floor={floor}
              project={project}
              {...panel}
              color={wall.exterior ? wallColor : innerWallColor}
            />)}
            {wallOpenings.map(opening => <OpeningDetails key={opening.id} opening={opening} wall={wall} floor={floor} project={project} />)}
          </group>
        })}
        {visibility.roof && isShownAsRoof && <Solid
          position={[building.width / 2, building.floors.length * wallHeight + 0.12, building.depth / 2]}
          size={[building.width + 0.35, 0.24, building.depth + 0.35]}
          color={getMaterialColor(project.materials.roof)}
        />}
      </group>
    })}
  </group>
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

function WalkthroughMover({ project, floor, enabled }: { project: DesignProject; floor: DesignFloor; enabled: boolean }) {
  const { camera } = useThree()
  const keys = useRef(new Set<string>())
  const direction = useMemo(() => new Vector3(), [])
  const movement = useMemo(() => new Vector3(), [])
  const building = project.building
  const walls = useMemo(() => deriveWallSegments(floor, building).filter(wall => wall.exterior), [floor, building])

  useEffect(() => {
    if (!enabled) return
    camera.position.set(building.width / 2, floor.elevation + 1.65, building.depth / 2)
    camera.lookAt(building.width / 2, floor.elevation + 1.65, building.depth / 2 - 1)
  }, [building.depth, building.width, camera, enabled, floor.elevation])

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
    if (!enabled || keys.current.size === 0) return
    camera.getWorldDirection(direction)
    direction.y = 0
    direction.normalize()
    movement.set(0, 0, 0)
    const right = new Vector3().crossVectors(direction, camera.up).normalize()
    const speed = 3.2 * Math.min(delta, 0.05)
    const pressed = keys.current
    if (pressed.has('w') || pressed.has('arrowup')) movement.addScaledVector(direction, speed)
    if (pressed.has('s') || pressed.has('arrowdown')) movement.addScaledVector(direction, -speed)
    if (pressed.has('d') || pressed.has('arrowright')) movement.addScaledVector(right, speed)
    if (pressed.has('a') || pressed.has('arrowleft')) movement.addScaledVector(right, -speed)
    const nextX = camera.position.x + movement.x
    const nextZ = camera.position.z + movement.z
    const margin = 0.3
    const allowed = (axis: 'x' | 'z', coordinate: number, along: number) => {
      if (axis === 'x' && (coordinate < margin || coordinate > building.width - margin)) return false
      if (axis === 'z' && (coordinate < margin || coordinate > building.depth - margin)) return false
      for (const wall of walls) {
        const distance = Math.abs(coordinate - wall.coordinate)
        if (distance > project.building.wallThickness / 2 + margin || along < wall.start || along > wall.end) continue
        const opening = wall.side && floor.openings.find(item =>
          item.side === wall.side &&
          Math.abs(along - item.offset) < item.width / 2 - 0.15 &&
          camera.position.y >= floor.elevation + item.sill &&
          camera.position.y <= floor.elevation + item.sill + item.height
        )
        if (!opening) return false
      }
      return true
    }
    if (allowed('x', nextX, camera.position.z)) camera.position.x = nextX
    if (allowed('z', nextZ, camera.position.x)) camera.position.z = nextZ
    camera.position.y = floor.elevation + 1.65
  })

  return null
}

export default function HouseScene({ project, selectedFloorId, floorMode, mode }: Props) {
  const distance = Math.max(project.building.width, project.building.depth, project.building.floors.length * project.building.floorHeight)
  const selectedFloor = project.building.floors.find(floor => floor.id === selectedFloorId) ?? project.building.floors[0]
  return <div className="scene-wrap">
    <Canvas shadows dpr={[1, 1.5]}>
      <PerspectiveCamera makeDefault position={[project.building.width * 1.2, distance * 0.7, project.building.depth * 1.4]} fov={42} />
      <CameraFrame project={project} selectedFloorId={selectedFloorId} floorMode={floorMode} />
      <color attach="background" args={['#e9e8e2']} />
      <ambientLight intensity={1.3} />
      <directionalLight position={[project.building.width, 18, project.building.depth]} intensity={1.8} castShadow shadow-mapSize={[1024, 1024]} />
      <BuildingModel project={project} selectedFloorId={selectedFloorId} floorMode={floorMode} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[project.building.width / 2, -0.32, project.building.depth / 2]} receiveShadow>
        <planeGeometry args={[120, 120]} />
        <meshStandardMaterial color="#deded6" />
      </mesh>
      <ContactShadows position={[project.building.width / 2, -0.29, project.building.depth / 2]} opacity={0.28} scale={Math.max(project.building.width, project.building.depth) * 2} blur={2.8} far={5} />
      {mode === 'walk'
        ? <><PointerLockControls /><WalkthroughMover project={project} floor={selectedFloor} enabled /></>
        : <OrbitControls makeDefault minDistance={4} maxDistance={distance * 2.4} maxPolarAngle={Math.PI / 2.05} target={[project.building.width / 2, distance * 0.35, project.building.depth / 2]} />}
    </Canvas>
    <div className="scene-hint"><span className="live-dot" /> {mode === 'walk' ? 'Walkthrough · click view, WASD/arrows · perimeter collision only' : '3D model · drag to orbit · scroll to zoom'}</div>
  </div>
}
