// Panneau Command, mode Edit : rester appuyé sur une touche la décroche, puis on la glisse où on veut (rubrique ouverte ou
// essentiels). Les touches se balancent (arranging) et se glissent alors directement, jusqu'à Save ou Cancel.
// Léger : pendant le geste, rien n'est redessiné par Vue ni remis en page. Les places sont mesurées une fois, les touches
// sont décalées par `translate` ; le brouillon n'est modifié qu'au lâcher.
import { ref } from 'vue'
import { draft, tell } from './commands'
import { BASE_MAX, BASE_ZONE, PAGE_MAX, place, slotOf, zoneKeys } from './layout'

const HOLD_MS = 450
const SLIDE_PX = 10 // avant la fin de l'appui long : c'est un défilement ou un changement de page
const GRAB_PX = 5 // touches déjà mobiles : en dessous, c'est un simple appui
const MARGIN = 14 // tolérance autour d'une zone

type Point = { x: number; y: number }
interface Drag {
  id: number // pointeur
  veil: HTMLElement
  key: HTMLElement
  zoneEl: HTMLElement
  keys: HTMLElement[]
  a: string
  from: number
  start: Point
  centers: Point[]
  zoom: number
  target: { zoneEl: HTMLElement; at: number } | null
}

/** Touches mobiles : elles se balancent. */
export const arranging = ref(false)
/** Une touche est sous le doigt. */
export const lifted = ref(false)

let drag: Drag | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let dropped = false // le clic qui suit un glissement ne compte pas

// positions dans la page : justes même si elle défile (molette) pendant le geste
const at = (e: PointerEvent): Point => ({ x: e.clientX + window.scrollX, y: e.clientY + window.scrollY })
const centerOf = (el: Element): Point => {
  const r = el.getBoundingClientRect() // le centre ne bouge pas quand la touche se balance
  return { x: r.left + r.width / 2 + window.scrollX, y: r.top + r.height / 2 + window.scrollY }
}
const cellsOf = (zoneEl: Element, selector: string): HTMLElement[] => [...zoneEl.querySelectorAll<HTMLElement>(selector)]
function nearest(points: Point[], p: Point): number {
  let best = 0
  let min = Infinity
  points.forEach((c, i) => {
    const d = Math.hypot(c.x - p.x, c.y - p.y)
    if (d < min) [min, best] = [d, i]
  })
  return best
}

/** Doigt ou souris sur une touche (voile de CommandKey). */
export function grab(e: PointerEvent): void {
  if (drag || e.button !== 0 || !e.isPrimary) return
  dropped = false
  const veil = e.currentTarget as HTMLElement
  const key = veil.closest<HTMLElement>('.key')
  const zoneEl = veil.closest<HTMLElement>('[data-zone]')
  if (!draft.value || !key || !zoneEl) return
  const keys = cellsOf(zoneEl, '.key')
  const from = keys.indexOf(key)
  const a = zoneKeys(draft.value, zoneEl.dataset.zone!)[from]
  if (a === undefined) return
  drag = { id: e.pointerId, veil, key, zoneEl, keys, a, from, start: at(e), centers: [], zoom: 1, target: null }
  veil.addEventListener('pointermove', move)
  veil.addEventListener('pointerup', end)
  veil.addEventListener('pointercancel', cancelDrag)
  if (!arranging.value) timer = setTimeout(lift, HOLD_MS)
}

function lift(): void {
  const d = drag!
  navigator.vibrate?.(30)
  arranging.value = lifted.value = true
  d.centers = d.keys.map(centerOf)
  d.zoom = d.zoneEl.getBoundingClientRect().width / d.zoneEl.offsetWidth || 1
  d.target = { zoneEl: d.zoneEl, at: d.from }
  d.zoneEl.dataset.sorting = ''
  d.key.dataset.lifted = ''
  try {
    d.veil.setPointerCapture(d.id)
  } catch {
    cancelDrag() // doigt déjà relevé
  }
}

function move(e: PointerEvent): void {
  const d = drag
  if (!d || e.pointerId !== d.id) return
  const p = at(e)
  const dx = p.x - d.start.x
  const dy = p.y - d.start.y
  if (!lifted.value) {
    const far = Math.hypot(dx, dy)
    if (!arranging.value) return void (far > SLIDE_PX && cancelDrag())
    if (far < GRAB_PX) return
    lift()
    if (!drag) return
  }
  d.key.style.translate = `${dx / d.zoom}px ${dy / d.zoom}px`
  aim(d, targetAt(d, p))
}

/** Place visée ; null hors des zones : la touche reviendra où elle était. */
function targetAt(d: Drag, p: Point): Drag['target'] {
  for (const zoneEl of document.querySelectorAll<HTMLElement>('.command [data-zone]')) {
    const r = zoneEl.getBoundingClientRect()
    const x = p.x - window.scrollX
    const y = p.y - window.scrollY
    if (x < r.left - MARGIN || x > r.right + MARGIN || y < r.top - MARGIN || y > r.bottom + MARGIN) continue
    // autre zone : la case + compte, pour se poser à la fin
    return { zoneEl, at: nearest(zoneEl === d.zoneEl ? d.centers : cellsOf(zoneEl, '.key, .slot').map(centerOf), p) }
  }
  return null
}

function aim(d: Drag, target: Drag['target']): void {
  const old = d.target
  if (old?.zoneEl === target?.zoneEl && old?.at === target?.at) return
  d.target = target
  if (old?.zoneEl !== target?.zoneEl) {
    if (old) delete old.zoneEl.dataset.target
    if (target && target.zoneEl !== d.zoneEl) target.zoneEl.dataset.target = ''
  }
  // les autres touches s'écartent ; elles reprennent leur place si la touche sort de la zone
  const to = target?.zoneEl === d.zoneEl ? target.at : d.from
  d.keys.forEach((el, i) => {
    if (i === d.from) return
    const c = d.centers[slotOf(i, d.from, to)]!
    const own = d.centers[i]!
    el.style.translate = c === own ? '' : `${(c.x - own.x) / d.zoom}px ${(c.y - own.y) / d.zoom}px`
  })
}

function end(e: PointerEvent): void {
  if (e.pointerId !== drag?.id) return
  const { a, zoneEl, target } = drag
  dropped = lifted.value
  const moved = lifted.value && target
  cancelDrag()
  if (!moved || !draft.value) return
  const zone = target.zoneEl.dataset.zone!
  if (!place(draft.value, a, zone, target.at, zoneEl.dataset.zone)) tell(false, zone === BASE_ZONE ? `Essentials are full (${BASE_MAX})` : `This screen is full (${PAGE_MAX})`)
}

/** Fin du geste sans rien déplacer : la touche revient à sa place. */
export function cancelDrag(): void {
  clearTimeout(timer)
  const d = drag
  if (!d) return
  drag = null
  lifted.value = false
  d.veil.removeEventListener('pointermove', move)
  d.veil.removeEventListener('pointerup', end)
  d.veil.removeEventListener('pointercancel', cancelDrag)
  for (const el of d.keys) el.style.translate = ''
  delete d.key.dataset.lifted
  delete d.zoneEl.dataset.sorting
  if (d.target) delete d.target.zoneEl.dataset.target
}

/** Le navigateur ne doit pas faire défiler la page pendant qu'on glisse une touche. */
export function lockScroll(e: TouchEvent): void {
  if (lifted.value && e.cancelable) e.preventDefault()
}
/** Clic de fin de glissement, à ignorer (detail = 0 : clavier, toujours valable). */
export const isDropClick = (e: MouseEvent): boolean => dropped && e.detail > 0
