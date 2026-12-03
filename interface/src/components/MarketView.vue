<script setup lang="ts">
// Market : où revendre un minerai et combien (UEX Corp). Choix du minerai (cibles en raccourci), raffiné ou brut,
// filtres, quantité → revenu estimé par terminal, du meilleur prix au moins bon. Au-delà des minerais de vaisseau :
// gemmes au sol / ROC, salvage et toute autre marchandise rachetée (catalogue goodsCatalog, ores.ts).
import { computed, onMounted, watch } from 'vue'
import { settings, type OreForm } from '@/settings'
import { aUEC, age, offers, revenue, singleStops, where, type CargoItem, type Filters, type Offer, type StopLine } from '@/market'
import { addToRoute, inRoute, removeGood } from '@/route'
import { FORM_LABEL, GROUP_LABEL, goodsCatalog, minable, type Good, type GoodGroup } from '@/ores'
import { loadMarket, market, marketError, marketState } from '@/uex'
import MarketFilters from './MarketFilters.vue'
import MarketSource from './MarketSource.vue'
import HotspotList from './HotspotList.vue'
import { materialOf } from '@/craft'

const f = settings.market
// catalogue : minerais, gemmes, salvage, puis les autres marchandises rachetées dans l'instantané
const catalog = computed(() => {
  const m = market.value
  return goodsCatalog(m?.commodities, m ? new Set(m.sell.map((x) => x[0])) : undefined)
})
const GOOD = computed(() => new Map(catalog.value.map((g) => [g.name, g])))
const uexId = (name: string, fm: OreForm): number | null => GOOD.value.get(name)?.uex[fm] ?? null
const groups = computed(() => {
  const by = new Map<GoodGroup, Good[]>()
  for (const g of catalog.value) by.set(g.group, [...(by.get(g.group) ?? []), g])
  return [...by].map(([key, list]) => ({ key, label: GROUP_LABEL[key], list: [...list].sort((a, b) => a.name.localeCompare(b.name)) }))
})
const rarityOf = (n: string) => GOOD.value.get(n)?.rarity ?? 'other'
// minerais à revendre (raccourcis), propres à Market : on ne prospecte pas forcément ce qu'on revend
// (nettoyés une fois les prix chargés : les « autres marchandises » viennent de l'instantané)
watch(market, (m) => {
  if (m) f.ores = f.ores.filter((n) => GOOD.value.has(n))
}, { immediate: true })
const targets = computed(() => f.ores)
const addOre = () => {
  if (!f.ores.includes(f.mineral)) f.ores.push(f.mineral)
}
const removeOre = (n: string) => (f.ores = f.ores.filter((x) => x !== n))
// minerai consulté : le dernier choisi, sinon la première cible, sinon le premier de la liste
if (!f.mineral) f.mineral = targets.value[0] ?? 'Quantainium'
watch(GOOD, (g) => {
  if (market.value && !g.has(f.mineral)) f.mineral = targets.value[0] ?? 'Quantainium'
}, { immediate: true })
const ore = computed(() => GOOD.value.get(f.mineral) ?? GOOD.value.get('Quantainium')!)
// une seule forme (gemmes, salvage, marchandises) : ni interrupteur raffiné / brut, ni « Best raw ore »
const twoForms = computed(() => ore.value.uex.refined !== null && ore.value.uex.raw !== null)
// sous-onglet Mine : seulement s'il y a des lieux de minage (vaisseau, sol / ROC)
const canMine = computed(() => minable(ore.value))
const mode = computed(() => (canMine.value ? f.mode : 'sell'))

// une forme absente chez UEX (Ice raffiné) : on bascule sur l'autre
const formOk = (form: OreForm) => uexId(f.mineral, form) !== null
const form = computed<OreForm>(() => (formOk(f.form) ? f.form : f.form === 'refined' ? 'raw' : 'refined'))

const filters = computed<Filters>(() => ({ system: f.system, minPrice: f.minPrice, maxAgeDays: f.maxAgeDays, liveOnly: f.liveOnly }))
// ancienneté jugée à la date de l'instantané (un vieil instantané ne vide pas la liste)
const at = computed(() => (market.value ? market.value.generated / 1000 : Date.now() / 1000))
const list = computed(() => (market.value ? offers(market.value, uexId(f.mineral, form.value), filters.value, at.value) : []))
// meilleur prix de chaque forme, mêmes filtres (comparaison brut / raffiné)
const best = computed(() => {
  const m = market.value
  if (!m) return null
  const one = (fm: OreForm) => offers(m, uexId(f.mineral, fm), filters.value, at.value)[0]?.price ?? null
  return { refined: one('refined'), raw: one('raw') }
})
const qty = computed(() => (Number.isFinite(f.scu) && f.scu > 0 ? f.scu : 0))
function setQty(raw: string): void {
  const n = Number(raw.replace(',', '.'))
  f.scu = Number.isFinite(n) && n > 0 ? Math.min(n, 1_000_000) : 0
}

// « + Route » : ce terminal, ce minerai, ce prix et la quantité saisie ; « ✓ Route » recliqué : retiré de la route
function addStop(o: Offer): void {
  if (inRoute(f.route, o.terminalId, f.mineral, form.value)) {
    f.route = removeGood(f.route, o.terminalId, f.mineral, form.value)
    return
  }
  f.route = addToRoute(f.route, { terminalId: o.terminalId, name: o.terminal.name ?? o.terminal.full ?? '?', where: where(o.terminal), items: [{ mineral: f.mineral, form: form.value, price: o.price, scu: qty.value }] })
}
// ---- Un seul arrêt pour toutes les cibles : le terminal qui en rachète le plus, puis aux meilleurs prix ----
// (même forme pour toutes, raffinée ou brute selon l'interrupteur ; un minerai absent sous cette forme prend l'autre)
const formFor = (n: string): OreForm => (uexId(n, f.form) !== null ? f.form : f.form === 'refined' ? 'raw' : 'refined')
const oneStop = computed(() => {
  const m = market.value
  if (!m || targets.value.length < 2) return null
  const items: CargoItem[] = targets.value.map((n) => ({ key: `${n}:${formFor(n)}`, label: n, commodity: uexId(n, formFor(n)), scu: 1 }))
  const s = singleStops(m, items, filters.value, at.value)[0]
  return s && s.lines.length > 1 ? { stop: s, total: items.length } : null
})
const lineOf = (l: StopLine) => {
  const [mineral, fm] = l.item.key.split(':') as [string, OreForm]
  return { mineral, form: fm, price: l.offer.price, scu: 0 }
}
const oneStopOnRoute = computed(() => {
  const o = oneStop.value
  return !!o && o.stop.lines.every((l) => {
    const x = lineOf(l)
    return inRoute(f.route, o.stop.terminalId, x.mineral, x.form)
  })
})
function addOneStop(): void {
  const s = oneStop.value?.stop
  if (s && oneStopOnRoute.value) {
    // déjà sur la route : un second clic retire ces minerais de ce terminal
    f.route = s.lines.map(lineOf).reduce((r, x) => removeGood(r, s.terminalId, x.mineral, x.form), f.route)
    return
  }
  if (s) f.route = addToRoute(f.route, { terminalId: s.terminalId, name: s.terminal.name ?? s.terminal.full ?? '?', where: where(s.terminal), items: s.lines.map(lineOf) })
}

const OLD = 7 * 86_400 // au-delà, le prix est signalé comme ancien
const old = (updated: number | null) => updated === null || at.value - updated > OLD

onMounted(() => void loadMarket())
// onglets Mine / Sell (juste au-dessus des filtres, dans les deux modes) : où miner, ou où vendre ce minerai
const MODES = [
  { key: 'mine', label: 'Mine' },
  { key: 'sell', label: 'Sell' },
] as const
// (en mode Mine, les prix ne servent pas, mais ils restent chargés pour repasser sur Sell sans attente)
</script>

<template>
  <div class="mk">
    <!-- choix du minerai et de sa forme -->
    <div class="pick">
      <div v-if="targets.length" class="chips" aria-label="Your ores">
        <span v-for="n in targets" :key="n" class="chip" :class="[`r-${rarityOf(n)}`, { on: n === f.mineral }]">
          <button type="button" :aria-pressed="n === f.mineral" @click="f.mineral = n">{{ n }}</button>
          <button type="button" class="rm" :aria-label="`Remove ${n}`" title="Remove from your list" @click="removeOre(n)">
            <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" /></svg>
          </button>
        </span>
      </div>
      <select v-model="f.mineral" aria-label="Ore or commodity">
        <optgroup v-for="g in groups" :key="g.key" :label="g.label">
          <option v-for="o in g.list" :key="o.name" :value="o.name">{{ o.name }}</option>
        </optgroup>
      </select>
      <button type="button" class="add-ore" :disabled="f.ores.includes(f.mineral)" :title="f.ores.includes(f.mineral) ? 'Already in your list' : `Keep ${f.mineral} in your list`" @click="addOre">+ Add</button>
      <div v-if="mode === 'sell' && twoForms" class="seg" role="group" aria-label="Form">
        <button v-for="fm in (['refined', 'raw'] as const)" :key="fm" type="button" :class="{ on: form === fm }" :aria-pressed="form === fm" :disabled="!formOk(fm)" :title="formOk(fm) ? '' : 'Not traded in this form on UEX'" @click="f.form = fm">
          {{ FORM_LABEL[fm] }}
        </button>
      </div>
      <label v-if="mode === 'sell'" class="qty">
        <span>Quantity</span>
        <span class="field"><input :value="f.scu || ''" type="text" inputmode="decimal" placeholder="0" aria-label="Quantity in SCU" @input="setQty(($event.target as HTMLInputElement).value)" /><b>SCU</b></span>
      </label>
    </div>

    <!-- Mine : lieux du jeu pour ce minerai, « + Route » en fait un arrêt de minage -->
    <template v-if="mode === 'mine'">
      <div class="head" :class="`r-${ore.rarity}`">
        <b class="name">{{ ore.name }}</b>
        <span class="sum"><span class="cur"><small>Signature</small>{{ ore.rs ? `RS ${ore.rs}` : 'Ground deposit' }}</span></span>
      </div>
      <div class="modes" role="tablist" aria-label="Mode"><button v-for="md in MODES" :key="md.key" type="button" role="tab" :class="{ on: mode === md.key }" :aria-selected="mode === md.key" :disabled="md.key === 'mine' && !canMine" :title="md.key === 'mine' && !canMine ? 'Not mined: no locations for it' : ''" @click="f.mode = md.key">{{ md.label }}</button></div>
      <HotspotList :material="materialOf(f.mineral)" :limit="10" />
      <p class="hint">Locations from the game data (Star Citizen Wiki). + Route adds a mining stop before your sell stops.</p>
    </template>

    <template v-else>
    <!-- résumé : le minerai, ses meilleurs prix raffiné / brut -->
    <div class="head" :class="`r-${ore.rarity}`">
      <b class="name">{{ ore.name }}</b>
      <span class="sum">
        <template v-if="twoForms">
          <span :class="{ cur: form === 'refined' }"><small>Best refined</small>{{ best?.refined != null ? aUEC(best.refined) : '—' }}</span>
          <span :class="{ cur: form === 'raw' }"><small>Best raw ore</small>{{ best?.raw != null ? aUEC(best.raw) : '—' }}</span>
        </template>
        <span v-else class="cur"><small>Best price</small>{{ best?.refined != null ? aUEC(best.refined) : '—' }}</span>
        <small class="unit">aUEC / SCU</small>
      </span>
    </div>
    <div class="modes" role="tablist" aria-label="Mode"><button v-for="md in MODES" :key="md.key" type="button" role="tab" :class="{ on: mode === md.key }" :aria-selected="mode === md.key" :disabled="md.key === 'mine' && !canMine" :title="md.key === 'mine' && !canMine ? 'Not mined: no locations for it' : ''" @click="f.mode = md.key">{{ md.label }}</button></div>

    <MarketFilters price />

    <!-- états -->
    <p v-if="!market && marketState === 'loading'" class="state">Loading prices…</p>
    <p v-else-if="!market" class="state warn">
      No market data{{ marketError ? `: ${marketError}` : '' }}. Signatures still work offline.
    </p>
    <template v-else>
      <!-- toutes les cibles en un seul arrêt (à partir de 2 cibles) -->
      <section v-if="oneStop" class="one" aria-label="One stop for all your ores">
        <div class="loc">
          <small>One stop for {{ oneStop.stop.lines.length === oneStop.total ? 'all your ores' : `${oneStop.stop.lines.length} of your ${oneStop.total} ores` }}</small>
          <b>{{ oneStop.stop.terminal.name }}</b>
          <small class="path">{{ where(oneStop.stop.terminal) }}</small>
        </div>
        <ul class="goods">
          <li v-for="l in oneStop.stop.lines" :key="l.item.key" :class="`r-${rarityOf(l.item.label)}`">
            <span>{{ l.item.label }}<em v-if="lineOf(l).form === 'raw'"> raw</em></span>{{ aUEC(l.offer.price) }}
          </li>
        </ul>
        <p v-if="oneStop.stop.missing.length" class="miss">Not bought here: {{ oneStop.stop.missing.map((x) => x.label).join(', ') }}</p>
        <button type="button" class="add" :class="{ on: oneStopOnRoute }" @click="addOneStop">{{ oneStopOnRoute ? '✓ Route' : '+ Route' }}</button>
      </section>

      <p v-if="form === 'raw'" class="hint">Raw ore is bought by refinery terminals. Their prices are rarely reported, so check how old they are. Refining yields and fees aren't included.</p>
      <p v-if="!list.length" class="state">No terminal buys {{ ore.name }}<template v-if="twoForms"> ({{ FORM_LABEL[form].toLowerCase() }})</template> with these filters.</p>

      <!-- offres : meilleur prix en premier -->
      <ol v-else class="offers">
        <li v-for="(o, i) in list" :key="o.terminalId" :class="{ routed: inRoute(f.route, o.terminalId, f.mineral, form) }">
          <span class="price">{{ aUEC(o.price) }}<small>/ SCU</small></span>
          <span class="loc">
            <b>{{ o.terminal.name }}</b>
            <small>{{ where(o.terminal) }}<template v-if="!o.terminal.live"> · not available in game (UEX)</template></small>
          </span>
          <span class="rev">
            <small>Est. revenue</small>
            {{ qty ? aUEC(revenue(qty, o.price)) : '—' }}
          </span>
          <span class="age" :class="{ old: old(o.updated) }"><small>Updated</small>{{ age(o.updated) }}</span>
          <button
            type="button"
            class="add"
            :class="{ on: inRoute(f.route, o.terminalId, f.mineral, form) }"
            :title="inRoute(f.route, o.terminalId, f.mineral, form) ? 'On your route · click to remove it' : `Add ${o.terminal.name} to your sell route`"
            @click="addStop(o)"
          >
            {{ inRoute(f.route, o.terminalId, f.mineral, form) ? '✓ Route' : '+ Route' }}
          </button>
        </li>
      </ol>
    </template>

    <MarketSource />
    </template>
  </div>
</template>

<style scoped lang="scss">
@use './market-shared' as *;

.mk {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 100%;
  container-type: inline-size;
}

// onglets : posés sur un trait qui court sur toute la largeur ; l'onglet actif s'ouvre dessus (pas de trait sous lui)
.modes {
  display: flex;
  gap: 2px;
  margin-bottom: -4px; // collé à ce qu'il ouvre
  padding-left: 8px;
  border-bottom: 1px solid var(--cyan-dim);

  button {
    @include bevel-edges(6px, false);
    position: relative;
    bottom: -1px;
    height: 30px;
    padding: 0 22px;
    border: 1px solid var(--line);
    border-bottom: 0;
    clip-path: polygon(6px 0, 100% 0, 100% 100%, 0 100%, 0 6px);
    background: var(--panel);
    color: var(--muted);
    font: 600 11px var(--font-num);
    letter-spacing: 0.16em;
    text-transform: uppercase;
    cursor: pointer;

    &:hover:not(:disabled) {
      color: var(--text);
    }

    &:disabled {
      opacity: 0.35;
      cursor: default;
    }

    &.on {
      border-color: var(--cyan-dim);
      background: color-mix(in srgb, var(--cyan) 12%, var(--bg));
      color: var(--cyan);
      // efface le trait de base sous l'onglet actif
      box-shadow: 0 1px 0 color-mix(in srgb, var(--cyan) 12%, var(--bg));
    }
  }
}

.pick {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 8px 12px;
}

// minerais gardés en raccourci : nom (le choisir) + croix (le retirer)
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.chip {
  display: inline-flex;
  align-items: stretch;
  height: 26px;
  border: 1px solid var(--line);
  border-left: 2px solid var(--r);
  color: var(--text);

  button {
    padding: 0 4px 0 10px;
    border: 0;
    background: none;
    color: inherit;
    font: 600 11px var(--font-num);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    cursor: pointer;
  }

  .rm {
    display: grid;
    place-items: center;
    width: 20px;
    padding: 0;
    color: var(--muted);

    svg {
      width: 8px;
      height: 8px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.5;
      stroke-linecap: round;
    }

    &:hover {
      color: var(--red);
    }
  }

  &:hover {
    background: var(--off);
  }

  &.on {
    border-color: var(--r);
    background: color-mix(in srgb, var(--r) 15%, transparent);
    color: var(--r);
  }
}

.add-ore {
  height: 26px;
  padding: 0 10px;
  border: 1px dashed var(--line);
  background: none;
  color: var(--muted);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: var(--cyan-dim);
    color: var(--cyan);
  }

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
}

.head {
  @include bevel(8px);
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 22px;
  padding: 10px 14px;
  border-left: 3px solid var(--r);
  background: repeating-linear-gradient(0deg, rgb(99 228 221 / 3%) 0 1px, transparent 1px 3px), color-mix(in srgb, var(--r) 6%, var(--bg));

  .name {
    color: var(--r);
    font: 700 22px var(--font-num);
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .sum {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 20px;
    margin-left: auto;

    > span {
      @include numeric;
      display: grid;
      color: var(--muted);
      font-size: 18px;
      font-weight: 600;

      &.cur {
        color: var(--text);
      }
    }

    small {
      @include label;
      font-size: 9px;
    }

    .unit {
      align-self: flex-end;
    }
  }
}

.hint {
  margin: 0;
  color: var(--muted);
  font: 500 11px var(--font-ui);
}

// ---- Offres ----
.offers {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: grid;
    grid-template-columns: 150px minmax(0, 1fr) 150px 70px auto;
    align-items: center;
    gap: 4px 14px;
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-left: 2px solid var(--line);
    background: rgb(0 0 0 / 20%);

    // sur la route de revente : toute la bande éclairée, liseré plein
    &.routed {
      border-color: color-mix(in srgb, var(--cyan) 55%, var(--line));
      border-left: 3px solid var(--cyan);
      background:
        linear-gradient(90deg, color-mix(in srgb, var(--cyan) 22%, transparent), color-mix(in srgb, var(--cyan) 9%, transparent) 60%),
        var(--bg);
      box-shadow: inset 0 0 18px color-mix(in srgb, var(--cyan) 10%, transparent);

      .loc b {
        color: var(--cyan);
      }
    }
  }

  small {
    display: block;
    @include label;
    font-size: 9px;
  }

  em {
    display: block;
    color: var(--muted);
    font: 500 10px var(--font-ui);
    font-style: normal;
  }
}

.price {
  @include numeric;
  color: var(--text);
  font-size: 22px;
  font-weight: 600;

  small {
    display: inline !important;
    margin-left: 4px;
  }
}

.loc {
  min-width: 0;

  b {
    display: block;
    overflow: hidden;
    color: var(--text);
    font: 600 13px var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    overflow: hidden;
    text-overflow: ellipsis;
    text-transform: none !important;
    letter-spacing: 0.02em !important;
    white-space: nowrap;
  }
}

.rev {
  @include numeric;
  color: var(--text);
  font-size: 17px;
  font-weight: 600;
}

.age {
  @include numeric;
  color: var(--text);
  font-size: 12px;

  &.old {
    color: var(--amber);
  }
}

// un seul arrêt pour toutes les cibles
.one {
  @include bevel(8px);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 20px;
  padding: 10px 14px;
  // mis en avant : cadre ambre (coins coupés tracés aussi), liseré épais, fond dégradé
  @include bevel-edges(8px);
  position: relative;
  border: 1px solid var(--amber);
  border-left: 4px solid var(--amber);
  background: linear-gradient(90deg, color-mix(in srgb, var(--amber) 16%, var(--bg)), color-mix(in srgb, var(--amber) 5%, var(--bg)) 70%);

  .loc small {
    display: block;
    @include label;
    color: var(--amber);
    font-size: 9px;

    &.path {
      color: var(--muted);
      text-transform: none;
      letter-spacing: 0.02em;
    }
  }

  .goods {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 0;
    padding: 0;
    list-style: none;

    li {
      @include numeric;
      padding-left: 6px;
      border-left: 2px solid var(--r);
      color: var(--text);
      font-size: 14px;
    }

    span {
      margin-right: 6px;
      color: var(--r);
      font: 700 10px var(--font-num);
      letter-spacing: 0.1em;
      text-transform: uppercase;
    }

    em {
      color: var(--muted);
      font-style: normal;
      text-transform: lowercase;
    }
  }

  .miss {
    flex-basis: 100%;
    margin: 0;
    color: var(--amber);
    font: 500 11px var(--font-ui);
  }

  .add {
    margin-left: auto;
  }
}

// ajouter ce terminal à la route de revente
.add {
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--line);
  background: none;
  color: var(--muted);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    border-color: var(--cyan-dim);
    color: var(--cyan);
  }

  &.on {
    border-color: var(--cyan-dim);
    color: var(--cyan);
  }
}

// étroit : prix + revenu, puis le lieu, puis l'âge et le bouton Route
@container (width < 760px) {
  .offers li {
    grid-template-columns: 1fr auto;

    .loc {
      grid-column: 1 / -1;
      grid-row: 2;
    }

    .age,
    .add {
      grid-row: 3;
    }

    .add {
      justify-self: end;
    }
  }

  .rev {
    text-align: right;
  }
}
</style>
