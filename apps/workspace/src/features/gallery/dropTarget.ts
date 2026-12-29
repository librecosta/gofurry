import { zoneAt } from './dragGeometry'
import { root, type FolderTree, type Zone } from './folders/order'

export type Target = { element: HTMLElement; id?: string; zone: Zone }
export function dropTarget(
  under: Element | null,
  y: number,
  previous: Target | undefined,
  tree: FolderTree,
  custom: boolean,
): Target | undefined {
  if (!under) return
  const rail = under.closest<HTMLElement>('[data-folder-rail]')
  if (rail) return { element: rail, zone: 'inside' }
  if (under.closest('button,input,textarea,form,[role=menu],[role=checkbox],[role=dialog]')) return
  let element = under.closest<HTMLElement>('[data-tree-id],[data-directory],a[data-breadcrumb-id]')
  if (!element) {
    // Only the clear space below the embedded tree belongs to the virtual root.
    const nav = under.closest<HTMLElement>('[data-sidebar-scroll]')
    const branch = nav?.querySelector<HTMLElement>('[role=tree]')
    if (!branch || branch.getBoundingClientRect().bottom > y) return
    const roots = tree.children.get(root)
    const last = roots?.[roots.length - 1]
    if (custom && last) {
      const tail = branch.querySelector<HTMLElement>('[data-tree-id="' + CSS.escape(last.id) + '"]')
      if (tail) return { element: tail, id: last.id, zone: 'after' }
    }
    element = branch.querySelector<HTMLElement>('[data-tree-id="root"]')
    if (!element) return
  }
  if (
    element.dataset.treeId &&
    previous?.element.dataset.treeId &&
    element !== previous.element &&
    previous.element.isConnected
  ) {
    const old = previous.element.getBoundingClientRect()
    if (y >= old.top - 2 && y <= old.bottom + 2) return previous
  }
  const id = element.dataset.treeId ?? element.dataset.directory ?? element.dataset.breadcrumbId
  if (!custom || !element.dataset.treeId || id === root) return { element, id, zone: 'inside' }
  const rect = element.getBoundingClientRect()
  return {
    element,
    id,
    zone: zoneAt(y - rect.top, rect.height, previous?.element === element ? previous.zone : undefined),
  }
}

export function markTarget(target: Target, state: 'same' | 'invalid' | 'valid') {
  const { element, zone } = target
  if (state === 'valid' && zone !== 'inside') {
    // The branch includes expanded descendants. Its lower edge is the next
    // sibling's position even when the hovered row has an open subtree.
    const branch = element.parentElement!
    branch.dataset.insert = zone
    return () => {
      delete branch.dataset.insert
    }
  }
  element.dataset.drop = state
  return () => {
    delete element.dataset.drop
  }
}
