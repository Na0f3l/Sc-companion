// Fenêtre Bindings : fichier ouvert, modifications en cours, échanges avec le service (service/src/bindings.ts).
// Rien n'est écrit dans le dossier du jeu : Export demande où enregistrer. Les modifications sont gardées dans le
// navigateur : fermer la fenêtre ou recharger la page ne les perd pas.
import { computed, ref, shallowRef } from 'vue'
import { cleanName, detectSides, parseLayout, profileName, renameProfile, writeLayout, type Catalog, type Device, type Layout } from './bindings'
import { clearedIn, findIssues, lostRemovals, mfdOf, removeAll } from './bindingsCheck'
import { comboName } from './keyboard'
import { dataUrl } from './ships'
import { PAGES, STICKS } from './vkb'

const DRAFT = 'scc-bindings'
const MAX_UNDO = 40

export interface GameFile { name: string; mtime: number }
export const catalog = shallowRef<Catalog | null>(null)
export const files = shallowRef<GameFile[]>([]) // exports présents dans le dossier du jeu
let online = false // le service répond
export const layout = shallowRef<Layout | null>(null)
export const device = ref<Device>('js') // manches, ou clavier et souris
export const fileName = ref('')
export const exportName = ref('') // nom du profil dans le XML exporté
export const message = ref<{ text: string; bad?: boolean } | null>(null)
export const swapped = ref(false) // manches inversés par l'utilisateur
const saved = ref('') // contenu d'origine, pour savoir s'il y a des modifications
const undoStack = shallowRef<Layout[]>([])
const exported = ref<{ xml: string; at: number } | null>(null) // dernier export des modifications en cours

export const canUndo = computed(() => undoStack.value.length > 0)
export const dirty = computed(() => !!layout.value && writeLayout(layout.value) !== saved.value)
/** Modifications pas encore exportées. */
export const unsaved = computed(() => dirty.value && writeLayout(layout.value!) !== exported.value?.xml)
export const sides = computed(() => {
  const s = layout.value ? detectSides(layout.value) : { L: 2, R: 1 }
  return swapped.value ? { L: s.R, R: s.L } : s
})

/** « 2:button13 » → « Left 13 ↓ », « 0:lalt+g » → « Alt + G » */
export function slotName(key: string): string {
  const [js, input] = key.split(':') as [string, string]
  if (js === '0') return comboName(input)
  const side = STICKS.find((s) => sides.value[s.side] === Number(js))
  const slot = side?.columns.flat().flatMap((p) => p.control.slots).find((s) => s.input === input)
  return `${side ? (side.side === 'L' ? 'Left' : 'Right') : `js${js}`} ${slot ? `${slot.tag} ${slot.hint}`.trim() : input}`
}

// ---- Vérification (bindingsCheck.ts) ----
const OK = 'scc-bindings-ok'
function loadOk(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(OK) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}
const intended = ref(new Set(loadOk())) // doublons marqués comme voulus
function setIntended(next: Set<string>): void {
  intended.value = next
  try {
    localStorage.setItem(OK, JSON.stringify([...next]))
  } catch {
    /* retenu jusqu'à la fermeture de la page */
  }
}
export const hide = (id: string): void => setIntended(new Set(intended.value).add(id))
export const unhideAll = (): void => setIntended(new Set())

const CHECKED = PAGES.filter((p) => p.key !== 'other') // menus du jeu : les partages y sont normaux

const cleared = shallowRef<ReadonlySet<string>>(new Set()) // retirées dans la configuration active du jeu
// seulement pour un fichier de ce PC : celui d'un ami n'a rien à voir avec la configuration de ce jeu
const fromGame = computed(() => files.value.some((f) => f.name === fileName.value))
export const lost = computed(() => (layout.value && catalog.value && fromGame.value ? lostRemovals(catalog.value, layout.value, cleared.value, device.value) : []))
// sans les touches perdues, signalées à part : les retirer suffit, inutile de les compter aussi comme conflits
const issues = computed(() => (layout.value && catalog.value ? findIssues(catalog.value, removeAll(layout.value, lost.value), CHECKED, device.value) : []))
export const conflicts = computed(() => issues.value.filter((i) => i.level === 'conflict' && !intended.value.has(i.id)))
export const shared = computed(() => issues.value.filter((i) => i.level === 'shared'))
export const hidden = computed(() => issues.value.filter((i) => i.level === 'conflict' && intended.value.has(i.id)).length)

const otherMfd = shallowRef<{ name: string; layout: Layout; count: number } | null>(null)
export const mfdBackup = computed(() => (device.value === 'js' && layout.value && catalog.value && otherMfd.value && fromGame.value && !mfdOf(catalog.value, layout.value).length ? otherMfd.value : null))

/** Lit ce que le fichier ouvert ne dit pas : configuration active du jeu, MFD des autres exports. */
async function compareWithGame(): Promise<void> {
  const name = fileName.value
  cleared.value = new Set()
  otherMfd.value = null
  if (!online || !fromGame.value) return
  const text = async (url: string): Promise<string> => {
    const res = await fetch(url).catch(() => null)
    return res?.ok ? res.text() : ''
  }
  const active = clearedIn(await text('/bindings/active'))
  if (fileName.value !== name) return
  cleared.value = active
  if (!layout.value || mfdOf(catalog.value!, layout.value).length) return
  for (const f of files.value.filter((x) => x.name !== name).slice(0, 5)) {
    try {
      const l = parseLayout(await text(`/bindings/${encodeURIComponent(f.name)}`))
      const count = mfdOf(catalog.value!, l).length
      if (fileName.value !== name) return
      if (count) return void (otherMfd.value = { name: profileName(l) || f.name, layout: l, count })
    } catch {
      /* fichier illisible : au suivant */
    }
  }
}

const fail = (e: unknown, text: string): void => void (message.value = { text: e instanceof Error && e.message ? e.message : text, bad: true })

function keepDraft(): void {
  try {
    if (layout.value && dirty.value) localStorage.setItem(DRAFT, JSON.stringify({ name: fileName.value, saved: saved.value, exported: exported.value, xml: writeLayout(layout.value) }))
    else localStorage.removeItem(DRAFT)
  } catch {
    /* stockage plein ou interdit : les modifications restent en mémoire */
  }
}

function open(name: string, xml: string): void {
  const l = parseLayout(xml) // refusé : le fichier déjà ouvert reste en place
  layout.value = l
  saved.value = writeLayout(l)
  fileName.value = name
  exportName.value = profileName(l)
  exported.value = null
  undoStack.value = []
  swapped.value = false
  message.value = null
  keepDraft()
  void compareWithGame()
}

async function refreshFiles(): Promise<void> {
  try {
    const res = await fetch('/bindings', { signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error()
    files.value = ((await res.json()) as { files: GameFile[] }).files
    online = true
  } catch {
    online = false
    files.value = [] // aperçu hébergé sans service, ou service pas encore à jour
  }
}

/** Travail exporté, puis fichier posé dans le dossier du jeu (ou nouvel export en jeu) : c'est lui qu'il faut ouvrir. */
const superseded = (e: { at: number } | null | undefined): boolean => !!e && (files.value[0]?.mtime ?? 0) >= e.at

/** À l'ouverture de la fenêtre : le travail en cours, sinon l'export le plus récent du jeu. */
export async function start(): Promise<void> {
  const list = refreshFiles()
  if (!catalog.value) {
    try {
      const res = await fetch(dataUrl('bindings.json'))
      if (!res.ok) throw new Error()
      catalog.value = (await res.json()) as Catalog
    } catch {
      message.value = { text: 'Could not load the list of game actions. Close this window and try again.', bad: true }
      return
    }
  }
  await list // liste des fichiers d'abord : la vérification s'en sert
  if (layout.value && dirty.value && (unsaved.value || !superseded(exported.value))) return void compareWithGame()
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT) ?? 'null') as { name: string; saved: string; xml: string; exported?: { xml: string; at: number } | null } | null
    if (d && !(d.exported?.xml === d.xml && superseded(d.exported))) {
      open(d.name, d.xml)
      saved.value = d.saved
      exported.value = d.exported ?? null
      keepDraft()
      if (unsaved.value) message.value = { text: 'Your unsaved changes are back.' }
      return
    }
  } catch {
    localStorage.removeItem(DRAFT)
  }
  const name = files.value.find((f) => f.name === fileName.value)?.name ?? files.value[0]?.name
  if (name) await openGameFile(name)
}

export async function openGameFile(name: string): Promise<void> {
  try {
    const res = await fetch(`/bindings/${encodeURIComponent(name)}`)
    if (!res.ok) throw new Error(`Could not read ${name}.`)
    open(name, await res.text())
  } catch (e) {
    fail(e, `Could not read ${name}.`)
  }
}

export async function importFile(file: File): Promise<void> {
  try {
    if (file.size > 1024 * 1024) throw new Error('This file is too large to be a bindings file.')
    const name = file.name.replace(/[^\p{L}\p{N}_ .()-]/gu, '_').replace(/^[^\p{L}\p{N}_]+/u, '')
    open(name, await file.text())
  } catch (e) {
    fail(e, 'Could not read this file.')
  }
}

export function change(next: Layout): void {
  if (!layout.value) return
  undoStack.value = [...undoStack.value.slice(-MAX_UNDO + 1), layout.value]
  layout.value = next
  message.value = null
  keepDraft()
}
export function undo(): void {
  const last = undoStack.value.at(-1)
  if (!last) return
  undoStack.value = undoStack.value.slice(0, -1)
  layout.value = last
  keepDraft()
}
export const revert = (): void => void (layout.value && dirty.value && change(parseLayout(saved.value)))

interface PickerWindow {
  showSaveFilePicker?: (o: { id: string; suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>
  showDirectoryPicker?: (o: { id: string; mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>
}
const pickers = window as PickerWindow
type Write = (data: Blob) => Promise<void>

async function writeTo(handle: FileSystemFileHandle, data: Blob): Promise<void> {
  const out = await handle.createWritable()
  await out.write(data)
  await out.close()
}
function download(name: string, data: Blob): void {
  const url = URL.createObjectURL(data)
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Demande où enregistrer. Navigateur sans cette fenêtre (Firefox, téléphone) : téléchargement normal. */
async function askFile(name: string, description: string, type: string, ext: string): Promise<{ name: string; write: Write }> {
  if (!pickers.showSaveFilePicker) return { name, write: async (data) => download(name, data) }
  // id : le navigateur rouvre le dernier dossier choisi ici
  const handle = await pickers.showSaveFilePicker({ id: 'scc-bindings', suggestedName: name, types: [{ description, accept: { [type]: [ext] } }] })
  return { name: handle.name, write: (data) => writeTo(handle, data) }
}

/** Export annulé dans la fenêtre du navigateur : rien à dire. */
function exportFailed(e: unknown): void {
  if ((e as Error).name === 'AbortError') return
  console.error('Export failed:', e)
  fail(null, 'Could not export there. Try another folder.')
}

/** Fichier proposé pour ce nom de profil : celui d'origine si le nom n'a pas changé, sinon nommé comme le jeu le ferait. */
export const fileFor = (name: string): string =>
  layout.value && cleanName(name) === cleanName(profileName(layout.value)) ? fileName.value : `layout_${cleanName(name).replace(/\s+/g, '_')}_exported.xml`

export async function exportXml(name: string): Promise<void> {
  if (!layout.value || !cleanName(name)) return
  const xml = writeLayout(layout.value)
  const named = writeLayout(renameProfile(layout.value, name))
  const mfd = layout.value.maps.has('vehicle_mfd')
  const at = Date.now() - 2000 // marge : la date d'un fichier peut être arrondie
  try {
    const file = await askFile(fileFor(name), 'Star Citizen bindings', 'application/xml', '.xml')
    await file.write(new Blob([named], { type: 'application/xml' }))
    exportName.value = cleanName(name)
    exported.value = { xml, at }
    keepDraft()
    message.value = { text: `Exported as ${file.name}, profile name: ${exportName.value}. To use it, put it in the game's user\\client\\0\\controls\\mappings folder, then load it from Options › Keybindings › Control Profiles.${mfd ? ' Then check your MFD bindings: the game sometimes drops them when it loads a profile.' : ''}` }
  } catch (e) {
    exportFailed(e)
  }
}

// ---- Feuilles à imprimer : l'appareil affiché, une feuille par onglet ----
/** Export en cours : BindingsPrint est monté le temps de dessiner les feuilles, puis rend la main ici. */
export const printing = shallowRef<{ done: (sheets: HTMLElement[]) => void } | null>(null)
export const sheetName = computed(() => exportName.value || fileName.value.replace(/^layout_|_exported|\.xml$/g, ''))

async function withSheets(job: (sheets: HTMLElement[]) => Promise<void>): Promise<void> {
  try {
    await job(await new Promise<HTMLElement[]>((done) => (printing.value = { done })))
  } finally {
    printing.value = null
  }
}
const baseName = (): string => `${sheetName.value.replace(/[^\p{L}\p{N}_ .()-]/gu, '_')} ${device.value === 'js' ? 'joysticks' : 'keyboard'}`

export async function exportPdf(): Promise<void> {
  try {
    const file = await askFile(`${baseName()}.pdf`, 'PDF document', 'application/pdf', '.pdf')
    await withSheets(async (sheets) => {
      const { sheetsToPdf } = await import('./bindingsPrint')
      await file.write(await sheetsToPdf(sheets))
    })
    message.value = { text: `Exported as ${file.name}: ${PAGES.length} pages, A4 landscape.` }
  } catch (e) {
    exportFailed(e)
  }
}

export async function exportPng(): Promise<void> {
  try {
    const dir = await pickers.showDirectoryPicker?.({ id: 'scc-bindings-png', mode: 'readwrite' })
    const base = baseName()
    await withSheets(async (sheets) => {
      const { sheetToPng } = await import('./bindingsPrint')
      for (const [i, sheet] of sheets.entries()) {
        const name = `${base} ${i + 1} ${PAGES[i]!.label}.png`
        const png = await sheetToPng(sheet)
        if (dir) await writeTo(await dir.getFileHandle(name, { create: true }), png)
        else download(name, png)
      }
    })
    message.value = { text: `${PAGES.length} images exported${dir ? ` to ${dir.name}` : ''}.` }
  } catch (e) {
    exportFailed(e)
  }
}
