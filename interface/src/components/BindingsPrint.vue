<script setup lang="ts">
// Feuilles à imprimer (Export en PDF ou PNG) : une par onglet, noir sur blanc, au format A4 paysage. Montées hors de
// l'écran le temps de l'export ; bindingsPrint.ts en fait des images.
import { nextTick, onMounted, ref } from 'vue'
import { bySlot } from '@/bindings'
import { SHEET_H, SHEET_W } from '@/bindingsPrint'
import { catalog, device, layout, printing, sheetName, sides } from '@/bindingsStore'
import { BASE_PAGE, PAGES, STICKS } from '@/vkb'
import BindingsKeyboard from './BindingsKeyboard.vue'
import BindingsStick from './BindingsStick.vue'

const MARGIN = 50
const none = new Set<string>()
const slots = (maps: string[]): ReturnType<typeof bySlot> => bySlot(catalog.value!, layout.value!, maps, device.value)
const base = slots(BASE_PAGE.maps)
const pages = PAGES.map((p) => ({ ...p, own: slots(p.maps), under: p.base ? base : null }))
const root = ref<HTMLElement>()

onMounted(async () => {
  await document.fonts.ready
  await nextTick()
  const el = root.value!
  // nom trop long pour sa case : écrit plus petit, sur papier rien ne se déplie
  const long = [...el.querySelectorAll<HTMLElement>('.acts > span, .line, .tag')]
    .map((e) => ({ e, ratio: e.clientWidth / e.scrollWidth, size: parseFloat(getComputedStyle(e).fontSize) }))
    .filter((x) => x.ratio < 1)
  for (const { e, ratio, size } of long) e.style.fontSize = `${size * ratio * 0.98}px`
  // dessin agrandi à la largeur de la feuille
  for (const main of el.querySelectorAll<HTMLElement>('main')) {
    const inner = main.firstElementChild as HTMLElement
    const scale = Math.min(main.clientWidth / inner.offsetWidth, main.clientHeight / inner.offsetHeight)
    inner.style.transform = `scale(${scale})`
    inner.style.left = `${(main.clientWidth - inner.offsetWidth * scale) / 2}px`
    inner.style.top = `${(main.clientHeight - inner.offsetHeight * scale) / 2}px`
  }
  printing.value?.done([...el.children] as HTMLElement[])
})
</script>

<template>
  <div ref="root" class="offscreen" inert aria-hidden="true">
    <div v-for="p in pages" :key="p.key" class="sheet" :style="{ width: `${SHEET_W}px`, height: `${SHEET_H}px`, padding: `${MARGIN}px` }">
      <div class="top"><b>{{ p.label }}</b><span>{{ sheetName }} · {{ device === 'js' ? 'Joysticks' : 'Keyboard & mouse' }}</span></div>
      <main>
        <div class="inner">
          <BindingsKeyboard v-if="device === 'km'" print :own="p.own" :base="p.under" :picked="null" :warn="none" />
          <template v-else>
            <BindingsStick v-for="s in STICKS" :key="s.side" print :stick="s" :js="sides[s.side]" :own="p.own" :base="p.under" :picked="null" :warn="none" />
          </template>
        </div>
      </main>
      <div class="legend">
        <span><b>(hold)</b> long press</span><span><b>×2</b> double tap</span><span v-if="device === 'js'"><i>Italic</i> game default</span>
        <span v-if="p.under"><em>Grey</em> flight binding, still active in this mode</span>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.offscreen {
  position: fixed;
  top: 0;
  left: -20000px;
}

.sheet {
  --bp: #000;
  --bp-hi: #000;
  --bp-mid: #000;
  --bp-mid2: #555;
  --bp-dim: #aaa;
  --bp-bg: #fff;
  --bp-fill: #fff;
  --bp-own: #fff;
  --bp-text: #000;
  --bp-line: #777;
  --bp-leader: #999;
  --bp-edge: #777;
  --bp-empty: #ccc;
  --amber: #000;
  --green: #000;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  background: #fff;
  color: #000;
  font: 500 26px/1.2 var(--font-ui);
}

.top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;

  b {
    font-size: 50px;
    font-weight: 600;
  }
}

main {
  position: relative;
  flex: 1;
  min-height: 0;
  margin: 20px 0;
}

.inner {
  position: absolute;
  display: flex;
  gap: 40px;
  transform-origin: 0 0;
}

.legend {
  display: flex;
  gap: 50px;

  em {
    color: #777;
    font-style: normal;
  }
}

.sheet :deep(.cell) {
  font-size: 19px;
  line-height: 22px;
}

.sheet :deep(.cell.dim .acts),
.sheet :deep(.line.dim) {
  opacity: 0.55;
}

.sheet :deep(.def) {
  opacity: 1;
}

.sheet :deep(.long)::after {
  content: ' (hold)';
  font-size: 0.8em;
}

.sheet :deep(.double)::after {
  content: ' ×2';
  font-size: 0.85em;
}
</style>
