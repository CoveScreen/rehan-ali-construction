import type { DesignProject, EstimateLine, ProjectEstimate, WallSegment } from './types'

export const DESIGN_SCHEMA_VERSION: number
export const STORAGE_KEY: string
export function createDefaultProject(name?: string): DesignProject
export function cloneProject(project: DesignProject, name?: string): DesignProject
export function resizeBuilding(project: DesignProject, width: number, depth: number): DesignProject
export function setFloorCount(project: DesignProject, count: number): DesignProject
export function setFloorHeight(project: DesignProject, height: number): DesignProject
export function splitRoom(project: DesignProject, floorId: string, roomId: string): DesignProject
export function updateRoom(project: DesignProject, floorId: string, roomId: string, changes: Record<string, unknown>): DesignProject
export function removeRoom(project: DesignProject, floorId: string, roomId: string): DesignProject
export function moveRoom(project: DesignProject, floorId: string, roomId: string, x: number, z: number): DesignProject
export function addOpening(project: DesignProject, floorId: string, kind: 'door' | 'window', side: string, offset: number): DesignProject
export function updateOpening(project: DesignProject, floorId: string, openingId: string, changes: Record<string, unknown>): DesignProject
export function removeItem(project: DesignProject, floorId: string, selected: { kind: 'room' | 'opening'; id: string } | null): DesignProject
export function setBedrooms(project: DesignProject, count: number): DesignProject
export function deriveWallSegments(floor: DesignProject['building']['floors'][number], building: DesignProject['building']): WallSegment[]
export function estimateProject(project: DesignProject): ProjectEstimate
export function getStageVisibility(stage: number): Record<'foundation' | 'slabs' | 'partitions' | 'exteriorWalls' | 'roof' | 'openings' | 'finishes', boolean>
export function validateProject(project: unknown): string[]
export function isValidProjectDocument(project: unknown): project is DesignProject
export function getMaterialColor(name: string): string
export function getRoomColor(type: string): string
export function saveProjectLibrary(projects: DesignProject[]): void
export function loadProjectLibrary(storage?: Storage): DesignProject[]
export function touch(project: DesignProject): DesignProject
