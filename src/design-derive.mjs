// One derivation pipeline for every model layer. Order matters: later layers
// read earlier ones (QA reads architecture/structure/MEP and the documentation).

import { deriveArch } from './design-arch.mjs'
import { deriveStructure } from './design-struct.mjs'
import { deriveMep } from './design-mep.mjs'
import { deriveDocs } from './design-docs.mjs'
import { deriveQa } from './design-qa.mjs'
import { deriveInterop } from './design-interop.mjs'
import { deriveRender } from './design-render.mjs'
import { deriveCollab } from './design-collab.mjs'
import { deriveUx } from './design-ux.mjs'

export function refreshDerivedProject(project) {
  project.arch = deriveArch(project)
  project.struct = deriveStructure(project)
  project.mep = deriveMep(project)
  project.docs = deriveDocs(project)
  project.qa = deriveQa(project)
  project.interop = deriveInterop(project)
  project.render = deriveRender(project)
  project.collab = deriveCollab(project)
  project.ux = deriveUx(project)
  return project
}
