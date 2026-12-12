export type HouseConfig = {
  width: number
  depth: number
  floors: number
  bedrooms: number
  style: 'Modern' | 'Contemporary' | 'Classic'
  exterior: string
  roof: string
  stage: number
  demoRate: number
}

export type ProjectIntent = 'New space' | 'Change existing space' | 'Still exploring'

export type PlanRoom = {
  label: string
  kind: 'bedroom' | 'hall' | 'bathroom' | 'flex' | 'living' | 'kitchen'
  x: number
  y: number
  width: number
  depth: number
}

export type PlanLayout = {
  width: number
  depth: number
  rooms: PlanRoom[]
}

export type Estimate = {
  footprintArea: number
  grossFloorArea: number
  rate: number
  total: number
}

export type ConceptDraft = {
  version: 1
  savedAt: string
  projectName: string
  intent: ProjectIntent
  brief: string
  config: HouseConfig
}

export type RoomType = 'bedroom' | 'living' | 'kitchen' | 'bathroom' | 'hall' | 'office' | 'storage' | 'other'
export type MaterialName = 'plaster' | 'brick' | 'timber' | 'concrete' | 'glass' | 'slate'
export type WallSide = 'north' | 'south' | 'east' | 'west'

export type DesignRoom = {
  id: string
  name: string
  type: RoomType
  x: number
  z: number
  width: number
  depth: number
  material: MaterialName
}

export type WallOpening = {
  id: string
  kind: 'door' | 'window'
  side: WallSide
  offset: number
  width: number
  height: number
  sill: number
}

export type DesignFloor = {
  id: string
  name: string
  elevation: number
  rooms: DesignRoom[]
  openings: WallOpening[]
}

export type DesignProject = {
  schemaVersion: 2
  id: string
  name: string
  updatedAt: string
  units: 'm'
  building: {
    width: number
    depth: number
    floorHeight: number
    wallThickness: number
    floors: DesignFloor[]
  }
  materials: {
    exterior: MaterialName
    interior: MaterialName
    roof: MaterialName
    floor: MaterialName
  }
  estimateRates: {
    shell: number
    openings: number
    finishes: number
    contingencyPercent: number
  }
  brief: {
    intent: string
    notes: string
  }
  stage: number
}

export type WallSegment = {
  id: string
  axis: 'horizontal' | 'vertical'
  coordinate: number
  start: number
  end: number
  exterior?: boolean
  side?: WallSide
}

export type EstimateLine = {
  id: string
  label: string
  quantity: number
  unit: 'm²' | 'items'
  rate: number
  total: number
}

export type ProjectEstimate = {
  lines: EstimateLine[]
  subtotal: number
  contingency: number
  total: number
  unit: 'unitless demo units'
}