import { expect, test } from '@playwright/test'

const projectName = (page: import('@playwright/test').Page) => page.getByLabel('Project name', { exact: true })

async function clickExteriorWall(page: import('@playwright/test').Page, wallId: string) {
  const point = await page.evaluate(id => {
    const group = document.querySelector(`[data-arch-wall-id="${id}"]`) ?? document.querySelector(`[data-wall-id="${id}"]`)
    if (!group) throw new Error(`Wall ${id} is not drawn on the plan`)
    const shape = group.querySelector('path, line, rect') ?? group
    group.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
    const rect = shape.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  }, wallId)
  await page.mouse.move(point.x, point.y)
  await page.mouse.click(point.x, point.y)
}

test('create: rename a project, add an empty storey and undo it', async ({ page }) => {
  await page.goto('/')
  await expect(projectName(page)).toHaveValue('My project concept')

  await projectName(page).fill('E2E House')
  await projectName(page).press('Enter')
  await expect(page.locator('.history-hint')).toContainText('rename the project to E2E House')

  await page.getByRole('button', { name: 'Add an empty floor' }).click()
  await expect(page.getByRole('button', { name: '3. Second' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText(/0 rooms \(net sum/)).toBeVisible()

  await page.getByLabel('Undo last project edit').click()
  await expect(page.locator('.history-hint')).toContainText('last: rename the project to E2E House')
  await expect(page.getByRole('button', { name: '3. Second' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '1. Ground' })).toHaveAttribute('aria-pressed', 'true')
  await expect(projectName(page)).toHaveValue('E2E House')
})

test('split: split a room on the plan and restore it with undo', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('[data-room-id]')).toHaveCount(4)

  await page.getByRole('button', { name: 'Split room' }).click()
  await page.locator('[data-room-id]').first().click()

  await expect(page.locator('[data-room-id]')).toHaveCount(5)
  await expect(page.getByText(/5 rooms \(net sum/)).toBeVisible()
  await expect(page.locator('.history-hint')).toContainText('split')

  await page.getByLabel('Undo last project edit').click()
  await expect(page.locator('[data-room-id]')).toHaveCount(4)
})

test('place door: place a door on an exterior wall of an empty storey', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add an empty floor' }).click()
  await expect(page.locator('[data-room-id]')).toHaveCount(0)
  // Wait for the autosave line to settle so the plan does not shift under the pointer.
  await expect(page.locator('.autosave-status')).toContainText('Saved locally')

  await page.getByRole('button', { name: 'Place door' }).click()
  await clickExteriorWall(page, 'exterior-north')

  await expect(page.locator('[data-opening-id]')).toHaveCount(1)
  await expect(page.getByText(/1 openings/)).toBeVisible()
  await expect(page.locator('.history-hint')).toContainText('place a door')
})

test('walkthrough: on-screen movement pad and floor controls work from the data model', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Walkthrough' }).click()

  const scene = page.locator('.scene-wrap')
  await expect(scene).toHaveAttribute('aria-label', /First-person walkthrough/)
  await expect(page.getByLabel('Walkthrough movement controls')).toBeVisible()
  await expect(page.locator('.walk-floor-controls')).toContainText('Ground · level 0.00 m')

  await page.getByRole('button', { name: 'Upstairs' }).click()
  await expect(page.locator('.walk-floor-controls')).toContainText('First · level 2.80 m')
  await expect(page.getByRole('button', { name: 'Walk forward' })).toBeVisible()
})

test('architecture: panel tabs, clean checks and export hooks are available', async ({ page }) => {
  await page.goto('/')
  const panel = page.locator('.architecture-panel')
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('tab', { name: 'Walls' })).toHaveAttribute('aria-selected', 'true')

  await panel.getByRole('tab', { name: 'Rooms' }).click()
  await expect(panel.getByText(/Spaces on/)).toBeVisible()

  await panel.getByRole('tab', { name: 'Checks' }).click()
  await expect(panel.locator('.arch-section-head strong', { hasText: 'Architectural checks' })).toBeVisible()
  await expect(panel.locator('.arch-issue')).toHaveCount(0)

  await panel.getByRole('tab', { name: 'Export' }).click()
  await expect(panel.getByRole('button', { name: 'DXF drawing' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'IFC hook' })).toBeVisible()
})

test('structure: panel tabs, blocking advisory and grid editing work', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Struct', exact: true }).click()
  const panel = page.locator('.structure-panel')
  await expect(panel).toBeVisible()
  await expect(panel.locator('.struct-banner')).toContainText('Preliminary only')

  await panel.getByRole('tab', { name: 'Foundation' }).click()
  const sbcField = panel.getByLabel('SBC (kPa)')
  await sbcField.fill('100')
  await sbcField.press('Enter')
  await expect(panel.locator('.arch-row').first()).toContainText('PASS')

  await panel.getByRole('tab', { name: 'Checks' }).click()
  await expect(panel.getByText(/checks/).first()).toBeVisible()

  await panel.getByRole('tab', { name: 'Export' }).click()
  await expect(panel.getByRole('button', { name: 'Structural DXF' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'IFC hook' })).toBeVisible()
})

test('mep: panel tabs, device editing and export hooks are available', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'MEP' }).click()
  const panel = page.locator('.mep-panel')
  await expect(panel).toBeVisible()
  await expect(panel.locator('.mep-banner')).toContainText('Preliminary MEP layout')

  await panel.getByRole('tab', { name: 'Electrical' }).click()
  await expect(panel.getByText(/Electrical points/).first()).toBeVisible()
  await panel.getByRole('tab', { name: 'Drainage' }).click()
  await expect(panel.getByText(/Drain pipes/).first()).toBeVisible()
  await panel.getByRole('tab', { name: 'Shafts' }).click()
  await expect(panel.getByText(/Coordination clashes/).first()).toBeVisible()

  await panel.getByRole('tab', { name: 'Export' }).click()
  await expect(panel.getByRole('button', { name: 'MEP DXF' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'IFC hook' })).toBeVisible()
})

test('project tools: QA, documentation, interoperability, 3D, collaboration and experience panels open', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'QA', exact: true }).click()
  await expect(page.locator('.qa-score')).toContainText('Quality score')
  await expect(page.locator('.qa-issue').first()).toBeVisible()

  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('tab', { name: 'Docs', exact: true }).click()
  await expect(page.locator('.doc-preview svg')).toBeVisible()
  await page.getByRole('tab', { name: 'Interop', exact: true }).click()
  await expect(page.getByText(/Compatibility matrix/).first()).toBeVisible()
  await page.getByRole('tab', { name: '3D', exact: true }).click()
  await expect(page.getByText(/Sun and sky/).first()).toBeVisible()
  await page.getByRole('tab', { name: 'Team', exact: true }).click()
  await expect(page.getByText(/Revisions/).first()).toBeVisible()
  await page.getByRole('tab', { name: 'UX', exact: true }).click()
  await expect(page.getByText(/Experience mode/).first()).toBeVisible()
})

test('export-import: export JSON, reset, then import the same project', async ({ page }, testInfo) => {
  await page.goto('/')
  await projectName(page).fill('Export Roundtrip')
  await projectName(page).press('Enter')
  await expect(projectName(page)).toHaveValue('Export Roundtrip')

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export JSON' }).click()
  const download = await downloadPromise
  const filePath = testInfo.outputPath('roundtrip.json')
  await download.saveAs(filePath)
  expect(download.suggestedFilename()).toBe('export-roundtrip-design.json')

  await page.getByRole('button', { name: 'New', exact: true }).click()
  await expect(projectName(page)).toHaveValue('My project concept')

  await page.getByLabel('Import a project JSON file').setInputFiles(filePath)
  await expect(projectName(page)).toHaveValue('Export Roundtrip')
  await expect(page.getByRole('region', { name: 'Import and upgrade notes' })).toContainText('Format version 7')
  await expect(page.locator('.workspace-feedback')).toContainText('Project imported from a JSON file.')
  await expect(page.locator('[data-room-id]')).toHaveCount(4)
})
