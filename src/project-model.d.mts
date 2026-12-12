import type { ConceptDraft, Estimate, HouseConfig, PlanLayout } from './types'

export const initialHouseConfig: Readonly<HouseConfig>
export function calculateEstimate(config: HouseConfig): Estimate
export function createPlanLayout(config: HouseConfig): PlanLayout
export function isValidConceptDraft(value: unknown): value is ConceptDraft
