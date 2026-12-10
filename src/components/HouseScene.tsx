import { useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, OrbitControls, PerspectiveCamera } from '@react-three/drei'
import type { HouseConfig } from '../types'

function WindowUnit({ position, scale = 1 }: { position: [number, number, number], scale?: number }) {
  return <group position={position} scale={scale}>
    <mesh><boxGeometry args={[1.05, 1.15, .09]} /><meshStandardMaterial color="#242b2b" /></mesh>
    <mesh position={[0, 0, .055]}><boxGeometry args={[.88, .98, .025]} /><meshPhysicalMaterial color="#9eb8bd" metalness={.45} roughness={.16} /></mesh>
    <mesh position={[0, 0, .075]}><boxGeometry args={[.035, 1, .02]} /><meshStandardMaterial color="#f0eee8" /></mesh>
    <mesh position={[0, 0, .075]}><boxGeometry args={[.9, .035, .02]} /><meshStandardMaterial color="#f0eee8" /></mesh>
  </group>
}

function House({ config }: { config: HouseConfig }) {
  const wallColor = config.exterior
  const floorHeight = 2.65
  const width = config.width / 2
  const depth = config.depth / 2
  const stage = config.stage
  const show = (n: number) => stage >= n
  const roofColor = config.roof
  const floorGroups = useMemo(() => Array.from({ length: config.floors }, (_, i) => i), [config.floors])
  return <group position={[0, -.02, 0]}>
    <mesh receiveShadow position={[0, -.16, 0]}><boxGeometry args={[config.width + 2, .25, config.depth + 2]} /><meshStandardMaterial color="#b9b6aa" /></mesh>
    {show(0) && <mesh receiveShadow position={[0, .02, 0]}><boxGeometry args={[config.width + .35, .18, config.depth + .35]} /><meshStandardMaterial color="#a5a69f" /></mesh>}
    {floorGroups.map((floor) => {
      const active = show(floor === 0 ? 1 : 2)
      if (!active) return null
      return <group key={floor} position={[0, floor * floorHeight, 0]}>
        <mesh castShadow receiveShadow position={[0, floorHeight / 2, 0]}>
          <boxGeometry args={[config.width, floorHeight, config.depth]} />
          <meshStandardMaterial color={wallColor} roughness={.82} />
        </mesh>
        <mesh position={[0, .16, 0]}><boxGeometry args={[config.width + .12, .16, config.depth + .12]} /><meshStandardMaterial color="#d7d2c7" /></mesh>
        <mesh position={[0, floorHeight - .16, 0]}><boxGeometry args={[config.width + .12, .16, config.depth + .12]} /><meshStandardMaterial color="#d7d2c7" /></mesh>
        <WindowUnit position={[-width * .47, floorHeight * .62, depth + .06]} scale={.92} />
        <WindowUnit position={[width * .35, floorHeight * .62, depth + .06]} scale={.92} />
        <WindowUnit position={[width + .06, floorHeight * .6, 0]} scale={.85} />
        <mesh position={[0, floorHeight * .5, depth + .075]}><boxGeometry args={[1.15, floorHeight * .82, .08]} /><meshStandardMaterial color="#263d3b" /></mesh>
        <mesh position={[0, floorHeight * .5, depth + .13]}><boxGeometry args={[.9, floorHeight * .72, .035]} /><meshPhysicalMaterial color="#93aeb1" roughness={.2} metalness={.35} /></mesh>
        <mesh position={[0, floorHeight * .5, depth + .16]}><boxGeometry args={[.035, floorHeight * .75, .025]} /><meshStandardMaterial color="#e9e6dd" /></mesh>
        {config.style !== 'Classic' && <mesh position={[0, floorHeight - .32, depth + .28]}><boxGeometry args={[config.width * .55, .12, .85]} /><meshStandardMaterial color="#303b37" /></mesh>}
      </group>
    })}
    {show(3) && <group position={[0, config.floors * floorHeight, 0]}>
      <mesh castShadow position={[0, .18, 0]}><boxGeometry args={[config.width + .35, .36, config.depth + .35]} /><meshStandardMaterial color={roofColor} /></mesh>
      {config.style === 'Classic' && <mesh position={[0, .65, 0]} rotation={[0, 0, 0]}><coneGeometry args={[Math.max(width, depth) * 1.05, 1.1, 4]} /><meshStandardMaterial color={roofColor} /></mesh>}
    </group>}
    {show(4) && <group>
      <mesh position={[0, .06, depth + .8]}><boxGeometry args={[config.width * .58, .12, 1.5]} /><meshStandardMaterial color="#b4b1a5" /></mesh>
      {Array.from({ length: 5 }, (_, i) => <mesh key={i} position={[-width * .45 + i * (config.width * .225), .12, depth + 1.45]}><boxGeometry args={[.035, .18, .035]} /><meshStandardMaterial color="#5c665e" /></mesh>)}
    </group>}
  </group>
}

export default function HouseScene({ config }: { config: HouseConfig }) {
  const cameraDistance = Math.max(14, Math.max(config.width, config.depth) * 1.15)
  return <div className="scene-wrap">
    <Canvas shadows dpr={[1, 1.5]}>
      <PerspectiveCamera makeDefault position={[cameraDistance * .8, cameraDistance * .6, cameraDistance]} fov={38} />
      <color attach="background" args={['#e9e8e2']} />
      <ambientLight intensity={1.2} />
      <directionalLight position={[7, 11, 6]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} />
      <House config={config} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.3, 0]} receiveShadow><planeGeometry args={[200, 200]} /><meshStandardMaterial color="#deded6" /></mesh>
      <ContactShadows position={[0, -.28, 0]} opacity={.32} scale={20} blur={2.8} far={5} />
      <OrbitControls makeDefault minDistance={6} maxDistance={cameraDistance * 1.8} maxPolarAngle={Math.PI / 2.05} target={[0, 2, 0]} />
    </Canvas>
    <div className="scene-hint"><span className="live-dot" /> Interactive 3D preview <span>Drag to orbit · Scroll to zoom</span></div>
  </div>
}