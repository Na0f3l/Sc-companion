<script setup lang="ts">
// Fenêtre « Change sounds » (menu) : le son de chaque alerte, à écouter, remplacer par un fichier audio, découper, jouer
// à l'envers ou remettre d'origine. Gardés par le service (service/src/sounds.ts), donc communs au PC et au téléphone.
// Chargée seulement à la première ouverture, démontée à la fermeture (AppMenu.vue).
import { onMounted, reactive, ref, shallowRef } from 'vue'
import { ALERT_SOUNDS, type AlertSound } from '@/alertSounds'
import { backdropClick } from '@/backdrop'
import { customSounds, previewSound, type SoundKind } from '@/sound'
import { invertSound, openSource, resetSound, saveSource, setSound, type Source } from '@/soundEdit'
import { demo, has, link } from '@/telemetry'
import { MAX_SECONDS, type Range } from '@/wav'
import SoundEditor from './SoundEditor.vue'

const emit = defineEmits<{ close: [] }>()
const dlg = ref<HTMLDialogElement>()
onMounted(() => dlg.value?.showModal())
function onClick(e: MouseEvent): void {
  if (backdropClick(e, dlg.value)) dlg.value?.close()
}

const busy = reactive(new Set<AlertSound>())
const errors = reactive<Partial<Record<AlertSound, string>>>({})
async function act(key: AlertSound, job: () => Promise<void>): Promise<void> {
  busy.add(key)
  delete errors[key]
  try {
    await job()
  } catch (e) {
    errors[key] = e instanceof Error ? e.message : 'Something went wrong'
  }
  busy.delete(key)
}
function choose(key: AlertSound, e: Event): void {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // le même fichier peut être repris
  if (!file) return
  editing.value = null
  void act(key, async () => {
    const source = await setSound(key, file)
    if (source.samples.length / source.rate > MAX_SECONDS) editing.value = { key, source } // coupé d'office : montrer où
  })
}
// un seul éditeur ouvert à la fois : le son entier n'est en mémoire que pendant ce temps
const editing = shallowRef<{ key: AlertSound; source: Source } | null>(null)
function edit(key: AlertSound, kind: SoundKind): void {
  const open = editing.value?.key === key
  editing.value = null
  if (!open) void act(key, async () => void (editing.value = { key, source: await openSource(key, kind) }))
}
function save(range: Range, vol: number): void {
  const { key, source } = editing.value!
  void act(key, async () => {
    await saveSource(key, Object.assign(source, { range: { ...range }, vol }))
    editing.value = null
  })
}
function reset(key: AlertSound): Promise<void> {
  if (editing.value?.key === key) editing.value = null
  return act(key, () => resetSound(key))
}
function invert(key: AlertSound, e: Event): void {
  const box = e.target as HTMLInputElement
  void act(key, () => invertSound(key, box.checked)).then(() => errors[key] && (box.checked = !box.checked)) // refusé : la case revient
}
async function resetAll(): Promise<void> {
  for (const key of Object.keys(customSounds.value) as AlertSound[]) await reset(key)
}
const ready = (): boolean => !demo.value && has('cfg.sounds')
</script>

<template>
  <dialog ref="dlg" class="box" aria-labelledby="snd-title" @click="onClick" @close="emit('close')">
    <div class="frame">
      <header>
        <h2 id="snd-title">Change sounds</h2>
        <button type="button" class="x" aria-label="Close" @click="dlg?.close()">✕</button>
      </header>
      <p>Pick an audio file for any alert. Edit picks the part you want, {{ MAX_SECONDS }} seconds at most. Invert plays a sound backwards. Your sounds stay on your PC and are shared by all your screens.</p>
      <p v-if="!ready()" class="warn" role="status">
        {{ demo ? 'Exit the preview to change sounds.' : link !== 'online' ? 'Connecting to SC Companion on your PC…' : 'Restart SC Companion to update its service (icon next to the clock › Quit).' }}
      </p>

      <section v-for="g in ALERT_SOUNDS" :key="g.title">
        <h3>{{ g.title }}</h3>
        <ul>
          <li v-for="s in g.sounds" :key="s.key">
            <button type="button" class="play" :aria-label="`Play ${s.label}`" title="Play" @click="previewSound(s.key, s.kind)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg>
            </button>
            <span class="what">
              <span class="label" :class="s.level">{{ s.label }}</span>
              <small v-if="errors[s.key]" class="bad" role="alert">{{ errors[s.key] }}</small>
              <small v-else :class="{ mine: customSounds[s.key]?.name }">{{ busy.has(s.key) ? 'Working…' : (customSounds[s.key]?.name ?? 'Default') }}</small>
            </span>
            <span class="tools">
            <label class="inv" :class="{ off: !ready() || busy.has(s.key) }">
              <input type="checkbox" :checked="!!customSounds[s.key]?.invert" :disabled="!ready() || busy.has(s.key)" :aria-label="`Invert the sound of ${s.label}`" @change="invert(s.key, $event)" />Invert
            </label>
            <button v-if="customSounds[s.key]" type="button" class="btn" :disabled="!ready() || busy.has(s.key)" :aria-label="`Default sound for ${s.label}`" @click="reset(s.key)">Default</button>
            <button type="button" class="btn" :disabled="!ready() || busy.has(s.key)" :aria-expanded="editing?.key === s.key" :aria-label="`Edit the sound of ${s.label}`" @click="edit(s.key, s.kind)">Edit</button>
            <label class="btn" :class="{ off: !ready() || busy.has(s.key) }">
              Change<input type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac" :disabled="!ready() || busy.has(s.key)" :aria-label="`Change the sound of ${s.label}`" @change="choose(s.key, $event)" />
            </label>
            </span>
            <SoundEditor v-if="editing?.key === s.key" :source="editing.source" :invert="!!customSounds[s.key]?.invert" :busy="busy.has(s.key)" @save="save" @cancel="editing = null" />
          </li>
        </ul>
      </section>
      <button v-if="Object.keys(customSounds).length" type="button" class="btn all" :disabled="!ready() || busy.size > 0" @click="resetAll">All back to default</button>
    </div>
  </dialog>
</template>

<style scoped lang="scss">
.box {
  width: min(640px, calc(100vw / var(--zoom, 1) - 32px)); // page réduite sur téléphone (viewport.ts)
  max-width: none;
  max-height: calc(100vh - 32px);
  padding: 0;
  border: 0;
  background: none;
  color: var(--text);
  overflow: visible;

  &::backdrop {
    background: rgb(0 0 0 / 65%);
  }
}

.frame {
  max-height: calc(100vh - 32px);
  padding: 0 18px 18px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--cyan-dim);
  @include bevel-edges-bg(10px, var(--cyan-dim), var(--panel));
  @include bevel(10px);
}

header {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 0 -18px 4px;
  padding: 14px 18px 8px;
  background: var(--panel);
}

h2,
h3 {
  @include label;
  margin: 0;
  color: var(--cyan);
  font-size: 12px;
}

h3 {
  margin: 16px 0 4px;
  font-size: 10px;
}

p {
  margin: 0;
  color: var(--muted);
  font: 500 12px/1.5 var(--font-ui);
}

.warn {
  margin-top: 8px;
  color: var(--amber);
}

ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  display: flex;
  flex-wrap: wrap; // l'éditeur s'ouvre dessous ; sur téléphone, les boutons aussi
  align-items: center;
  gap: 8px;
  min-height: 44px;
  border-bottom: 1px solid var(--off);
}

.tools {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  padding: 4px 0;
}

.what {
  flex: 1 1 130px;
  display: grid;
  min-width: 0;
  font: 500 13px/1.35 var(--font-ui);
}

.label {
  &.critical {
    color: var(--red);
  }

  &.warning {
    color: var(--amber);
  }

  &.info {
    color: var(--green);
  }
}

small {
  overflow: hidden;
  color: var(--muted);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;

  &.mine {
    color: var(--cyan);
  }

  &.bad {
    color: var(--red);
    white-space: normal;
  }
}

.x,
.play {
  flex: none;
  padding: 2px 6px;
  border: 0;
  background: none;
  color: var(--muted);
  cursor: pointer;

  &:hover {
    color: var(--cyan);
  }
}

.play {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  color: var(--cyan);

  svg {
    width: 18px;
    fill: currentColor;
  }
}

.btn {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--cyan);
  font: 500 11px var(--font-ui);
  cursor: pointer;

  &:hover {
    border-color: var(--cyan-dim);
  }

  &[aria-expanded='true'] {
    border-color: var(--amber);
    color: var(--amber);
  }

  &.off,
  &:disabled {
    opacity: 0.4;
    cursor: default;
  }

  // le vrai champ de fichier reste dans la page, invisible, pour le clavier et les lecteurs d'écran
  input {
    position: absolute;
    inset: 0;
    opacity: 0;
    pointer-events: none;
  }
}

.inv {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
  min-height: 32px;
  color: var(--muted);
  font: 500 11px var(--font-ui);
  cursor: pointer;

  &:has(input:checked) {
    color: var(--cyan);
  }

  &.off {
    opacity: 0.4;
    cursor: default;
  }

  input {
    width: 15px;
    height: 15px;
    margin: 0;
    accent-color: var(--cyan);
    cursor: inherit;
  }
}

.all {
  margin-top: 14px;
}

button:focus-visible,
.btn:has(input:focus-visible) {
  outline: 2px solid var(--amber);
  outline-offset: 1px;
}
</style>
