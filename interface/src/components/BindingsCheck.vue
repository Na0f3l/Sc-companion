<script setup lang="ts">
// Volet « Check » de la fenêtre Bindings : actions qui se gênent, touches perdues par l'export, MFD effacées.
// Tout se corrige ici ; rien n'est écrit dans le fichier du jeu : seul Export écrit, là où on le demande.
import { ref } from 'vue'
import { setDouble, type Bound } from '@/bindings'
import { removeAll, restoreMfd, type Issue } from '@/bindingsCheck'
import { change, conflicts, hidden, hide, layout, lost, mfdBackup, shared, slotName, unhideAll } from '@/bindingsStore'
import { PAGES } from '@/vkb'

defineProps<{ focused: string | null }>()
const emit = defineEmits<{ close: []; show: [page: string, key: string] }>()

const sharedOpen = ref(false)
const pageName = (key: string): string => PAGES.find((p) => p.key === key)?.label ?? ''
const pageOf = (b: Bound): string => PAGES.find((p) => p.maps.includes(b.map))?.key ?? 'other'
const PRESS = { press: '', long: ' · long press', double: ' · double tap' }

const remove = (...list: Bound[]): void => change(removeAll(layout.value!, list))
const double = (b: Bound): void => change(setDouble(layout.value!, b, true))
/** Le double appui règle le conflit s'il n'y en a pas déjà un sur cette touche. */
const canDouble = (i: Issue, b: Bound): boolean => i.press === 'press' && !b.axis
</script>

<template>
  <aside class="check" aria-label="Check">
    <header>
      <h3>Check</h3>
      <button type="button" class="x" aria-label="Close" @click="emit('close')">✕</button>
    </header>
    <div class="scroll">
      <p v-if="!conflicts.length && !lost.length && !mfdBackup" class="ok">No problem found.</p>

      <section v-if="conflicts.length">
        <h4>Likely conflicts <i>{{ conflicts.length }}</i></h4>
        <p>These actions fire together.</p>
        <article v-for="i in conflicts" :key="i.page + i.id" :class="{ on: focused === i.key }">
          <button type="button" class="where" @click="emit('show', i.page, i.key)"><b>{{ slotName(i.key) }}</b> {{ pageName(i.page) }}{{ PRESS[i.press] }}</button>
          <div v-for="b in i.actions" :key="b.map + b.action" class="act">
            <span>{{ b.label }}<small v-if="b.isDefault">Game default</small></span>
            <button v-if="canDouble(i, b)" type="button" :aria-label="`${b.label}: double tap`" @click="double(b)">Double tap</button>
            <button type="button" :aria-label="`Remove ${b.label}`" @click="remove(b)">Remove</button>
          </div>
          <button type="button" class="fine" @click="hide(i.id)">It's intended</button>
        </article>
      </section>

      <section v-if="lost.length">
        <h4>Removed in the game, but back in this file <i>{{ lost.length }}</i></h4>
        <p>You cleared these game defaults. The game's export left that out, so loading this file may bring them back.</p>
        <div v-for="b in lost" :key="b.map + b.action" class="act">
          <button type="button" class="where" @click="emit('show', pageOf(b), `${b.js}:${b.input}`)"><b>{{ slotName(`${b.js}:${b.input}`) }}</b> {{ b.label }}</button>
          <button type="button" :aria-label="`Remove ${b.label}`" @click="remove(b)">Remove</button>
        </div>
        <button type="button" class="main" @click="remove(...lost)">Remove all {{ lost.length }}</button>
      </section>

      <section v-if="mfdBackup">
        <h4>MFD bindings are gone</h4>
        <p>The game sometimes drops them when it loads a profile. {{ mfdBackup.name }} still has {{ mfdBackup.count }}.</p>
        <button type="button" class="main" @click="change(restoreMfd(layout!, mfdBackup.layout))">Restore {{ mfdBackup.count }} bindings</button>
      </section>

      <section v-if="shared.length">
        <button type="button" class="toggle" :aria-expanded="sharedOpen" @click="sharedOpen = !sharedOpen">Shared buttons, probably fine <i>{{ shared.length }}</i><span>{{ sharedOpen ? '−' : '+' }}</span></button>
        <template v-if="sharedOpen">
          <button v-for="i in shared" :key="i.page + i.id" type="button" class="where line" :class="{ on: focused === i.key }" @click="emit('show', i.page, i.key)">
            <b>{{ slotName(i.key) }}</b> {{ i.actions.map((b) => b.label).join(' + ') }}
          </button>
        </template>
      </section>
      <button v-if="hidden" type="button" class="fine unhide" @click="unhideAll">Show {{ hidden }} marked as intended</button>
    </div>
  </aside>
</template>

<style scoped lang="scss">
.check {
  flex: 0 0 370px;
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-left: 1px solid var(--bp);
  background: var(--panel);
  font: 500 13px/1.35 var(--font-ui);
}

header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 8px 6px 14px;
}

h3 {
  margin: 0;
  color: var(--bp-hi);
  font: 600 18px var(--font-ui);
}

.scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

section {
  padding: 10px 14px 14px;
  border-top: 1px solid var(--bp-dim);
}

h4,
.toggle {
  margin: 0;
  color: var(--bp-hi);
  font: 600 14px/1.35 var(--font-ui);
}

i {
  @include numeric;
  margin-left: 4px;
  color: var(--amber);
  font-size: 13px;
  font-style: normal;
}

p {
  margin: 2px 0 8px;
  color: var(--muted);
}

.ok {
  padding: 4px 14px 14px;
  color: var(--green);
}

article {
  margin: 0 -14px;
  padding: 8px 14px;
  border-top: 1px solid var(--off);

  &.on {
    background: var(--panel-2);
  }
}

button {
  border: 0;
  background: none;
  color: var(--bp);
  font: inherit;
  cursor: pointer;

  &:hover {
    color: var(--amber);
  }

  &:focus-visible {
    outline: 2px solid var(--amber);
    outline-offset: 1px;
  }
}

.where {
  flex: 1;
  padding: 0;
  color: var(--muted);
  text-align: left;

  b {
    @include numeric;
    margin-right: 4px;
    color: var(--bp-hi);
    font-weight: 600;
  }
}

.line {
  display: block;
  width: 100%;
  padding: 5px 0;
}

.act {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;

  > span {
    flex: 1;
  }

  > button:not(.where) {
    flex: none;
    padding: 4px 6px;
    font-size: 12px;
  }
}

small {
  display: block;
  color: var(--muted);
  font-size: 11px;
}

.fine {
  padding: 4px 0;
  color: var(--muted);
  font-size: 12px;
}

.unhide {
  padding: 10px 14px;
}

.main {
  margin-top: 6px;
  padding: 7px 12px;
  border: 1px solid var(--bp);
  background: var(--bp-fill);
  color: var(--bp-hi);
}

.toggle {
  display: flex;
  width: 100%;
  padding: 0;
  text-align: left;

  span {
    margin-left: auto;
  }
}

.x {
  width: 30px;
  height: 30px;
  padding: 0;
  color: var(--muted);
}

// écran étroit : par-dessus la planche
@media (max-width: 900px) {
  .check {
    position: absolute;
    z-index: 2;
    inset: 0 0 0 auto;
    width: min(370px, 100%);
  }
}
</style>
