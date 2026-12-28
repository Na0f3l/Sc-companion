<script setup lang="ts">
// Comparateur de distances (bouton règle de l'en-tête) : on tape une distance vue en jeu, elle se place dans une
// échelle de repères réels (Paris → Rome, Terre → Lune…). Rien n'est lu dans le jeu.
// Chargé seulement à la première ouverture, démonté à la fermeture (App.vue). Calculs et repères : src/distance.ts.
import { backdropClick } from '@/backdrop'
import { LANDMARKS, UNITS, formatGame, formatKm, nearest, parseDistance, ratioLabel, type Unit } from '@/distance'
import { computed, nextTick, onMounted, ref, watch } from 'vue'

const emit = defineEmits<{ close: [] }>()

const dlg = ref<HTMLDialogElement>()
onMounted(() => dlg.value?.showModal())
function onClick(e: MouseEvent): void {
  if (backdropClick(e, dlg.value)) dlg.value?.close()
}

const text = ref('')
const unit = ref<Unit>('km')
const parsed = computed(() => parseDistance(text.value, unit.value))
const km = computed(() => parsed.value?.km ?? null)
const near = computed(() => (km.value === null ? null : nearest(km.value)))

// choisir une unité remplace celle écrite dans le champ (« 5 Gm » puis km → « 5 »)
function pick(u: Unit): void {
  if (parsed.value?.typedUnit) text.value = text.value.trim().replace(/\s*[a-z]+$/i, '')
  unit.value = u
}

// l'échelle, avec la distance saisie glissée à sa place (name vide)
const rows = computed(() => {
  const list = LANDMARKS.map((l) => ({ ...l, you: false }))
  const v = km.value
  if (v === null) return list
  const at = list.findIndex((l) => l.km > v)
  list.splice(at < 0 ? list.length : at, 0, { name: 'Your distance', km: v, you: true })
  return list
})
const ladder = ref<HTMLElement>()
watch(km, async () => {
  await nextTick()
  ladder.value?.querySelector('.you')?.scrollIntoView({ block: 'center' })
})
</script>

<template>
  <dialog ref="dlg" class="box" aria-labelledby="dist-title" @click="onClick" @close="emit('close')">
    <div class="frame">
      <header>
        <h2 id="dist-title">Distance scale</h2>
        <button type="button" class="x" aria-label="Close" title="Close" @click="dlg?.close()">✕</button>
      </header>

      <div class="entry">
        <input
          v-model="text"
          type="text"
          autofocus
          placeholder="Enter a distance"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          aria-label="Distance to compare"
          :class="{ bad: text.trim() && !parsed }"
        />
        <div class="units" role="group" aria-label="Unit">
          <button v-for="(_, u) in UNITS" :key="u" type="button" :class="{ on: unit === u && !parsed?.typedUnit }" :aria-pressed="unit === u && !parsed?.typedUnit" @click="pick(u)">{{ u }}</button>
        </div>
      </div>

      <div class="answer" aria-live="polite">
        <template v-if="km !== null && near">
          <p class="same">{{ ratioLabel(km, near.km) }} <b>{{ near.name }}</b></p>
          <p class="sub">{{ formatKm(km) }}<template v-if="formatGame(km)"> · {{ formatGame(km) }}</template></p>
        </template>
        <p v-else-if="text.trim()" class="sub warn">Can't read that. Try 500, 3.5 Gm or 50 million km.</p>
        <p v-else class="sub">1 Mm = 1,000 km · 1 Gm = 1 million km</p>
      </div>

      <ol ref="ladder" class="ladder" tabindex="0" aria-label="Real distances, shortest first">
        <li v-for="r in rows" :key="r.name" :class="{ you: r.you, near: !r.you && r.name === near?.name }">
          <span>{{ r.name }}</span>
          <b>{{ formatKm(r.km) }}</b>
          <i>{{ formatGame(r.km) }}</i>
        </li>
      </ol>
      <p class="foot">Cities are measured in a straight line from Paris.</p>
    </div>
  </dialog>
</template>

<style scoped lang="scss">
button:focus-visible,
.ladder:focus-visible {
  outline: 2px solid var(--amber);
  outline-offset: -2px;
}

.box {
  zoom: var(--unzoom, 1); // vraie taille même quand la page est réduite (viewport.ts)
  width: min(500px, calc(100vw - 24px));
  height: min(680px, calc(100dvh - 24px));
  max-width: none;
  max-height: none;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text);

  &::backdrop {
    background: rgb(0 0 0 / 65%);
  }
}

.frame {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  padding: 12px 16px;
  border: 1px solid var(--cyan-dim);
  @include bevel-edges-bg(10px, var(--cyan-dim), var(--panel));
  @include bevel(10px);
}

header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

h2,
p {
  margin: 0;
}

h2 {
  @include label;
  color: var(--cyan);
}

.x {
  padding: 4px 8px;
  border: 0;
  background: none;
  color: var(--muted);
  cursor: pointer;

  &:hover {
    color: var(--cyan);
  }
}

.entry {
  display: flex;
  gap: 8px;
  height: 40px;
}

input {
  @include numeric;
  flex: 1;
  min-width: 0;
  padding: 0 12px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--text);
  font-size: 18px;

  &::placeholder {
    color: var(--muted);
    font: 500 14px var(--font-ui);
  }

  &:focus-visible {
    outline: none;
    border-color: var(--cyan);
  }

  &.bad {
    border-color: var(--amber);
  }
}

.units {
  display: flex;

  button {
    min-width: 40px;
    padding: 0 8px;
    border: 1px solid var(--line);
    background: none;
    color: var(--muted);
    font: 600 13px var(--font-num);
    cursor: pointer;

    & + button {
      border-left: 0;
    }

    &:hover {
      color: var(--cyan);
    }

    &.on {
      background: var(--cyan);
      color: var(--bg);
    }
  }
}

// hauteur réservée : l'échelle ne bouge pas quand la réponse apparaît
.answer {
  min-height: 50px;
}

.same {
  font: 500 19px/1.35 var(--font-ui);

  b {
    color: var(--cyan);
    font-weight: 600;
  }
}

.sub {
  @include numeric;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
}

.warn {
  color: var(--amber);
}

.ladder {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  border-block: 1px solid var(--line);
  list-style: none;
}

li {
  display: grid;
  grid-template-columns: 1fr auto 62px;
  gap: 10px;
  align-items: baseline;
  padding: 6px 8px;
  font: 500 13px var(--font-ui);

  b,
  i {
    @include numeric;
    font-style: normal;
    font-weight: 500;
    text-align: right;
    white-space: nowrap;
  }

  i {
    color: var(--muted);
    font-size: 12px;
  }

  &.near {
    color: var(--cyan);
  }

  &.you {
    background: var(--cyan);
    color: var(--bg);
    font-weight: 600;

    i {
      color: inherit;
    }
  }
}

.foot {
  color: var(--muted);
  font-size: 11px;
}

// téléphone en paysage : la fenêtre est très basse, on garde la place pour l'échelle
@media (max-height: 500px) {
  .frame {
    gap: 5px;
    padding-block: 6px;
  }

  .answer {
    min-height: 0;
  }

  .foot {
    display: none;
  }
}
</style>
