<script setup lang="ts">
// Route : arrêts numérotés. Minage (un lieu, les minerais à y chercher), vente (un terminal, ce qu'on y vend) et
// simples destinations (un lieu du jeu, rien de prévu). Réordonnable par glisser-déposer
// (poignée ⋮⋮, souris comme doigt : événements pointer, pas le drag & drop HTML qui ne marche pas au toucher).
// Affichée dans l'encart compact (en bas à droite), ouvert depuis Market ; la version complète reste disponible.
import { computed, ref } from 'vue'
import { settings } from '@/settings'
import { isMine, isVisit, move, removeItem, routeRevenue, stopRevenue, type RouteStop } from '@/route'
import { aUEC } from '@/market'
import { ORE_BY_NAME } from '@/ores'

const props = defineProps<{ compact?: boolean }>()
const f = settings.market
const route = computed(() => f.route)
const rarity = (mineral: string) => ORE_BY_NAME.get(mineral)?.rarity ?? ORE_BY_NAME.get(mineral === 'Pressurized Ice' ? 'Ice' : '')?.rarity ?? 'other'

// ---- glisser-déposer avec aperçu ----
// La fiche saisie se soulève et suit le pointeur ; les autres glissent pour lui faire place dès qu'elle passe
// leur milieu. L'ordre n'est enregistré qu'au lâcher, une fois la fiche posée dans sa case (animation courte).
// Positions mesurées une fois à la saisie (les fiches peuvent avoir des hauteurs différentes).
const listEl = ref<HTMLElement>()
const drag = ref<{ from: number; to: number; startY: number; dy: number; rects: DOMRect[]; step: number } | null>(null)
const settling = ref(false) // fiche en train de se poser
const instant = ref(false) // transitions coupées le temps de remettre l'ordre réel
const dragging = computed(() => (drag.value ? f.route[drag.value.from]?.id ?? null : null))

function grab(e: PointerEvent, i: number): void {
  if (e.button !== 0 || settling.value || !listEl.value) return
  e.preventDefault()
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  const rects = ([...listEl.value.children] as HTMLElement[]).map((r) => r.getBoundingClientRect())
  const gap = rects.length > 1 ? rects[1]!.top - rects[0]!.bottom : 0
  drag.value = { from: i, to: i, startY: e.clientY, dy: 0, rects, step: rects[i]!.height + gap }
}

function moveDrag(e: PointerEvent): void {
  const d = drag.value
  if (!d || settling.value) return
  d.dy = e.clientY - d.startY
  const r = d.rects[d.from]!
  const center = r.top + r.height / 2 + d.dy
  // case visée : le dernier voisin dont le milieu a été dépassé, vers le bas ou vers le haut
  let to = d.from
  for (let k = d.from + 1; k < d.rects.length; k++) if (center > d.rects[k]!.top + d.rects[k]!.height / 2) to = k
  for (let k = d.from - 1; k >= 0; k--) if (center < d.rects[k]!.top + d.rects[k]!.height / 2) to = k
  d.to = to
}

// décalage de la fiche saisie une fois posée dans sa case visée
function slotOffset(d: NonNullable<typeof drag.value>): number {
  if (d.to === d.from) return 0
  return d.to > d.from ? d.rects[d.to]!.bottom - d.rects[d.from]!.bottom : d.rects[d.to]!.top - d.rects[d.from]!.top
}

function drop(): void {
  const d = drag.value
  if (!d || settling.value) return
  settling.value = true
  d.dy = slotOffset(d) // la fiche glisse dans sa case…
  window.setTimeout(() => {
    // … puis l'ordre réel est enregistré, sans animation (les fiches sont déjà visuellement à leur place)
    instant.value = true
    f.route = move(f.route, d.from, d.to)
    drag.value = null
    settling.value = false
    requestAnimationFrame(() => requestAnimationFrame(() => (instant.value = false)))
  }, 140)
}

/** Style d'une fiche pendant le glissement : la saisie suit le pointeur, les autres s'écartent. */
function rowStyle(k: number): Record<string, string> | undefined {
  const d = drag.value
  if (!d) return undefined
  if (k === d.from) return { transform: `translateY(${d.dy}px) scale(${settling.value ? 1 : 1.02})` }
  if (d.to > d.from && k > d.from && k <= d.to) return { transform: `translateY(${-d.step}px)` }
  if (d.to < d.from && k >= d.to && k < d.from) return { transform: `translateY(${d.step}px)` }
  return { transform: 'translateY(0)' }
}

/** Numéro affiché : la future position pendant le glissement. */
function pos(k: number): number {
  const d = drag.value
  if (!d) return k + 1
  if (k === d.from) return d.to + 1
  if (d.to > d.from && k > d.from && k <= d.to) return k
  if (d.to < d.from && k >= d.to && k < d.from) return k + 2
  return k + 1
}

const toggleDone = (s: RouteStop) => (s.done = !s.done)
const doneLabel = (s: RouteStop) => (isMine(s) ? 'Mined' : isVisit(s) ? 'Reached' : 'Sold')
const todoLabel = (s: RouteStop) => (isMine(s) ? 'Mark as mined' : isVisit(s) ? 'Mark as reached' : 'Mark as sold')
const removeStop = (s: RouteStop) => (f.route = f.route.filter((x) => x.id !== s.id))
const remove = (s: RouteStop, k: number) => (f.route = removeItem(f.route, s.id, k))
const clearDone = () => (f.route = f.route.filter((s) => !s.done))
const pending = computed(() => routeRevenue(f.route, true))
const anyDone = computed(() => f.route.some((s) => s.done))
</script>

<template>
  <div class="route" :class="{ compact: props.compact }">
    <p v-if="!route.length" class="empty">
      <template v-if="props.compact">No route yet. Use <b>+ Route</b> in Market (Mine or Sell) to add where you'll go.</template>
      <template v-else>No route yet. Use <b>+ Route</b> in Market: Mine for where to mine, Sell for where to sell, or <b>Add destination</b> for any other place. Then drag the stops into the order you'll fly them.</template>
    </p>

    <ol v-else ref="listEl" class="stops" :class="{ sorting: !!drag, instant }">
      <li v-for="(s, i) in route" :key="s.id" :class="{ mine: isMine(s), visit: isVisit(s), done: s.done, dragging: dragging === s.id, settling: settling && dragging === s.id }" :style="rowStyle(i)">
        <button type="button" class="grip" title="Drag to reorder" aria-label="Drag to reorder" @pointerdown="grab($event, i)" @pointermove="moveDrag" @pointerup="drop" @pointercancel="drop">
          <svg viewBox="0 0 8 14" aria-hidden="true"><circle cx="2" cy="2" r="1" /><circle cx="6" cy="2" r="1" /><circle cx="2" cy="7" r="1" /><circle cx="6" cy="7" r="1" /><circle cx="2" cy="12" r="1" /><circle cx="6" cy="12" r="1" /></svg>
        </button>
        <span class="n">{{ pos(i) }}</span>
        <div class="body">
          <div class="dest">
            <b><i v-if="isMine(s)" class="kind">Mine</i><i v-else-if="isVisit(s)" class="kind">Go</i>{{ s.name }}</b>
            <small v-if="!props.compact || !s.done">{{ s.where }}</small>
          </div>
          <ul v-if="s.items.length" class="goods">
            <li v-for="(it, k) in s.items" :key="`${it.mineral}:${it.form}`" :class="`r-${rarity(it.mineral)}`">
              <span class="ore">{{ it.mineral }}<em v-if="it.form === 'raw'"> raw</em></span>
              <span v-if="!isMine(s)" class="num">
                <template v-if="it.scu > 0">{{ aUEC(it.scu) }} SCU × </template>{{ aUEC(it.price) }}<small v-if="!it.scu"> /SCU</small>
              </span>
              <button v-if="!props.compact" type="button" class="x" :aria-label="`Remove ${it.mineral}`" title="Remove" @click="remove(s, k)">
                <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
              </button>
            </li>
          </ul>
        </div>
        <span v-if="!props.compact && stopRevenue(s)" class="rev">{{ aUEC(stopRevenue(s)) }}</span>
        <button type="button" class="check" :class="{ on: s.done }" :aria-pressed="s.done" :title="s.done ? doneLabel(s) + ' · click to undo' : todoLabel(s)" @click="toggleDone(s)">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" /></svg>
        </button>
        <button type="button" class="x" :aria-label="`Remove ${s.name}`" title="Remove stop" @click="removeStop(s)">
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
        </button>
      </li>
    </ol>

    <footer v-if="route.length" class="sum">
      <span v-if="pending && !props.compact">Still to sell: <b>{{ aUEC(pending) }}</b> aUEC est.</span>
      <button v-if="anyDone" type="button" class="link" @click="clearDone">Clear done stops</button>
      <button type="button" class="link" @click="f.route = []">Clear route</button>
    </footer>
  </div>
</template>

<style scoped lang="scss">
@use './market-shared' as *;

.empty {
  margin: 0;
  padding: 16px 0;
  color: var(--muted);
  font: 500 13px/1.5 var(--font-ui);

  b {
    color: var(--cyan);
  }
}

.stops {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;

  > li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px 8px 4px;
    border: 1px solid var(--line);
    border-left: 2px solid var(--cyan-dim);
    position: relative;
    background: rgb(0 0 0 / 20%);
    // les autres fiches glissent en douceur pour faire place
    transition: transform 0.16s ease, box-shadow 0.16s ease;

    // fiche saisie : soulevée (ombre, légère mise à l'échelle), au-dessus des autres, colle au pointeur
    &.dragging {
      z-index: 2;
      border-color: var(--cyan);
      background: color-mix(in srgb, var(--cyan) 12%, var(--panel));
      box-shadow:
        0 10px 24px rgb(0 0 0 / 55%),
        0 0 0 1px color-mix(in srgb, var(--cyan) 40%, transparent);
      transition: box-shadow 0.16s ease;
      cursor: grabbing;
    }

    // au lâcher : elle se pose dans sa case
    &.settling {
      transition: transform 0.14s ease, box-shadow 0.14s ease;
      box-shadow: 0 2px 6px rgb(0 0 0 / 35%);
    }

    &.done {
      opacity: 0.45;

      .dest b {
        text-decoration: line-through;
      }
    }
  }

  // pendant un glissement : pas de sélection de texte, curseur « saisi » partout
  &.sorting {
    user-select: none;
    cursor: grabbing;
  }

  // remise dans l'ordre réel après le lâcher : aucune animation (tout est déjà en place)
  &.instant > li {
    transition: none !important;
  }
}

.grip {
  display: grid;
  flex: none;
  place-items: center;
  width: 20px;
  height: 34px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  cursor: grab;
  touch-action: none; // le doigt déplace l'arrêt au lieu de faire défiler

  svg {
    width: 8px;
    height: 14px;
    fill: currentColor;
  }

  &:hover {
    color: var(--cyan);
  }

  &:active {
    cursor: grabbing;
  }
}

.n {
  @include numeric;
  flex: none;
  width: 22px;
  color: var(--cyan);
  font-size: 18px;
  font-weight: 700;
  text-align: center;
}

.body {
  display: grid;
  flex: 1;
  gap: 4px;
  min-width: 0;
}

// arrêt de minage : liseré et étiquette ambre (les ventes restent cyan)
.stops > li.mine {
  border-left-color: var(--amber);
}

// simple destination : liseré et étiquette discrets
.stops > li.visit {
  border-left-color: var(--muted);

  .kind {
    border-color: var(--muted);
    color: var(--muted);
  }
}

.kind {
  margin-right: 6px;
  padding: 0 4px;
  border: 1px solid var(--amber);
  color: var(--amber);
  font: 600 8px var(--font-ui);
  font-style: normal;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  vertical-align: 2px;
}

.dest {
  min-width: 0;

  b {
    display: block;
    overflow: hidden;
    color: var(--text);
    font: 600 14px var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    display: block;
    overflow: hidden;
    color: var(--muted);
    font: 500 10px var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.goods {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    gap: 6px;
    padding-left: 6px;
    border-left: 2px solid var(--r);
  }

  .ore {
    color: var(--r);
    font: 700 11px var(--font-num);
    letter-spacing: 0.1em;
    text-transform: uppercase;

    em {
      color: var(--muted);
      font-style: normal;
      font-weight: 500;
      text-transform: lowercase;
    }
  }

  .num {
    @include numeric;
    color: var(--text);
    font-size: 12px;

    small {
      color: var(--muted);
      font-size: 9px;
    }
  }
}

.rev {
  @include numeric;
  flex: none;
  color: var(--text);
  font-size: 16px;
  font-weight: 600;
}

.check,
.x {
  display: grid;
  flex: none;
  place-items: center;
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  cursor: pointer;

  svg {
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  &:hover {
    color: var(--cyan);
  }
}

.check {
  width: 28px;
  height: 28px;
  border: 1px solid var(--line);

  svg {
    width: 14px;
    height: 14px;
    stroke-width: 1.6;
  }

  &.on {
    border-color: var(--green);
    color: var(--green);
  }
}

.x {
  width: 20px;
  height: 20px;

  svg {
    width: 9px;
    height: 9px;
    stroke-width: 1.4;
  }

  &:hover {
    color: var(--red);
  }
}

.sum {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 16px;
  margin-top: 8px;
  color: var(--muted);
  font: 500 12px var(--font-ui);

  b {
    @include numeric;
    color: var(--cyan);
    font-size: 16px;
  }
}

.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  cursor: pointer;

  &:hover {
    color: var(--cyan);
  }
}

// ---- version compacte (encart) : plus serrée ----
.compact {
  .sum {
    justify-content: flex-end;
    margin-top: 4px;
  }

  .empty {
    padding: 4px 0;
    font-size: 11px;
  }

  .stops > li {
    gap: 6px;
    padding: 4px 6px 4px 0;
  }

  .grip {
    height: 26px;
  }

  .n {
    width: 16px;
    font-size: 14px;
  }

  .dest b {
    font-size: 12px;
  }

  .check {
    width: 22px;
    height: 22px;

    svg {
      width: 11px;
      height: 11px;
    }
  }
}
</style>
