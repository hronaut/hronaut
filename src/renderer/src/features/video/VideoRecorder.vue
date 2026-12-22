<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ZodError } from 'zod'
import { formatNumber } from '../../../../shared/format.js'
import type { SupportedLocale } from '../../../../shared/types.js'
import UiButton from '../../ui/UiButton.vue'
import VideoAudioEditor from './VideoAudioEditor.vue'
import VideoMotionEditor from './VideoMotionEditor.vue'
import { VIDEO_ANNOTATION_KINDS, VIDEO_PLACEMENTS, VIDEO_RECORDING_NOTICES, VIDEO_SCHEMA_ERRORS, VIDEO_TEXT_PRESETS, videoAnnotationSchema, videoOptionsSchema, type BrowserVideoOptions, type BrowserVideoState, type ShellVideoOptions, type VideoAnnotation } from '../../../../shared/video.js'
import { friendlyUiError } from '../../composables/useAppToastController.js'

const props = defineProps<{ tabId: string }>()
const { t, locale } = useI18n({ useScope: 'global' })
// Seconds use the interface language's decimal separator: a set number of digits for a length, up to milliseconds for a time.
const seconds = (milliseconds: number, digits?: number): string => formatNumber(locale.value as SupportedLocale, milliseconds / 1000, digits === undefined ? { maximumFractionDigits: 3 } : { minimumFractionDigits: digits, maximumFractionDigits: digits })
const state = ref<BrowserVideoState | null>(null)
// browser_video keeps the English notice; a known one is named in the interface language, any other shows as it came.
const NOTICE_KEYS = new Map(Object.entries(VIDEO_RECORDING_NOTICES).map(([key, value]) => [value as string, key]))
const notice = computed(() => {
  const text = state.value?.notice ?? ''
  const key = NOTICE_KEYS.get(text)
  return key ? t(`video.notices.${key}`) : text
})
// An edit's refusal is a list of schema issues: name the first known one in the interface language, never the raw list.
const EDIT_ERROR_KEYS = new Map(Object.entries(VIDEO_SCHEMA_ERRORS).map(([key, value]) => [value as string, key]))
function actionError(cause: unknown): string {
  if (!(cause instanceof ZodError)) return friendlyUiError(cause, t('runtime.toast.actionFailed'))
  const key = EDIT_ERROR_KEYS.get(cause.issues[0]?.message ?? '')
  return t(key ? `video.errors.${key}` : 'video.errors.invalidEdit')
}
const busy = ref(false)
const pendingAction = ref<BrowserVideoOptions['action']>()
const error = ref('')
const previewUrl = ref('')
const kind = ref<VideoAnnotation['kind']>('text')
const caption = ref('')
const title = ref(''), step = ref<number | ''>('')
const preset = ref<NonNullable<VideoAnnotation['preset']>>('caption')
const placement = ref<NonNullable<VideoAnnotation['placement']>>('bottom-center')
const size = ref<NonNullable<VideoAnnotation['size']>>('medium')
const theme = ref<NonNullable<VideoAnnotation['theme']>>('dark')
const align = ref<NonNullable<VideoAnnotation['align']>>('left')
const animation = ref<NonNullable<VideoAnnotation['animation']>>('fade')
const color = ref('#7c3aed'), cardWidth = ref(56)
const textElement = computed(() => kind.value === 'text' || kind.value === 'callout')
const needsEnd = computed(() => ['callout', 'arrow', 'highlight', 'spotlight'].includes(kind.value))
const start = ref(0), end = ref(1), x = ref(10), y = ref(10), endX = ref(50), endY = ref(50)
const clipStart = ref(0), clipEnd = ref(1)
const stopped = computed(() => state.value?.status === 'stopped')
const rendering = computed(() => state.value?.status === 'rendering' || pendingAction.value === 'render' || pendingAction.value === 'export')
let revision = 0
let disposed = false
let poll: ReturnType<typeof setTimeout> | undefined
type PreviewSource = { recordingId: string; revision: number }
let previewSource: PreviewSource | undefined
function sourceOf(value: BrowserVideoState): PreviewSource | undefined {
  return value.recordingId && value.timing
    ? { recordingId: value.recordingId, revision: value.timing.revision }
    : undefined
}
function matchesPreview(source: PreviewSource | undefined, value: BrowserVideoState): boolean {
  return Boolean(source && value.previewReady && source.recordingId === value.recordingId
    && source.revision === value.timing?.revision)
}
function clearPreview(): void {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
  previewSource = undefined
}
function acceptState(value: BrowserVideoState): void {
  if (!matchesPreview(previewSource, value)) clearPreview()
  state.value = value
}
async function refresh(): Promise<void> {
  const expected = revision, tabId = props.tabId
  try {
    if (!busy.value) {
      const result = await window.hronaut.manageVideo({ tabId, action: 'get' })
      if (!disposed && expected === revision && tabId === props.tabId && !busy.value) {
        acceptState(result)
      }
    }
  } catch { /* Explicit operations report errors; polling never replaces an in-flight result. */ }
  finally { if (!disposed && expected === revision) poll = setTimeout(() => { void refresh() }, 1000) }
}
const recorder = ref<HTMLElement | null>(null)
/**
 * Every recorder control is disabled while Hronaut answers, and Start, Pause or Resume give way to the next step, so
 * Chromium moves the focus of the one you used to the document body. Give it back once that control is enabled again,
 * or else to the recorder itself, unless you moved it meanwhile, a newer action started or the recorder closed. Not to
 * the next step's button: a held Enter would pause or stop the recording at once. Not to a Remove button either
 * (`giveBack` false): it can stand for the next item once its own is gone, so a held Enter would remove that one too.
 */
async function keepFocus(focused: HTMLElement | null, section: HTMLElement | null, expected: number, giveBack: boolean): Promise<void> {
  await nextTick()
  if (!focused || !section || disposed || expected !== revision || section !== recorder.value || !section.isConnected || !document.hasFocus()) return
  if (document.activeElement !== document.body && document.activeElement !== focused) return
  const target = giveBack && focused.isConnected && !focused.matches(':disabled') ? focused : section
  target.focus()
}
async function perform(action: BrowserVideoOptions['action'], operation: (tabId: string) => Promise<BrowserVideoState>): Promise<void> {
  if (busy.value && !(action === 'clear' && rendering.value)) return
  const section = recorder.value, active = document.activeElement
  const focused = active instanceof HTMLElement && section?.contains(active) ? active : null
  // List rows are keyed by position, and removing imported audio selects the next file, so after a removal the same
  // button names another item.
  const giveBack = action !== 'remove-audio' && !focused?.closest('li')
  const expected = ++revision, tabId = props.tabId
  if (poll) clearTimeout(poll)
  busy.value = true; pendingAction.value = action; error.value = ''
  try {
    const result = await operation(tabId)
    if (disposed || expected !== revision || tabId !== props.tabId) return
    acceptState(result)
    if (action === 'clear' || action === 'edit' || !result.previewReady) clearPreview()
    if ((action === 'render' || action === 'export') && result.previewReady) {
      const source = sourceOf(result)
      if (!source) return
      const data = await window.hronaut.videoPreview(tabId)
      if (disposed || expected !== revision || tabId !== props.tabId) return
      // The byte reply can arrive after another caller edits or replaces the recording.
      const current = await window.hronaut.manageVideo({ tabId, action: 'get' })
      if (disposed || expected !== revision || tabId !== props.tabId) return
      acceptState(current)
      if (!matchesPreview(source, current)) return
      clearPreview()
      previewUrl.value = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'video/webm' }))
      previewSource = source
    }
  } catch (cause) {
    if (!disposed && expected === revision) error.value = actionError(cause)
  } finally {
    if (!disposed && expected === revision) { busy.value = false; pendingAction.value = undefined; void refresh(); void keepFocus(focused, section, expected, giveBack) }
  }
}
async function manage(action: NonNullable<ShellVideoOptions['action']>, extra: Partial<ShellVideoOptions> = {}): Promise<void> {
  await perform(action, tabId => window.hronaut.manageVideo({ ...videoOptionsSchema.parse({ ...extra, tabId, action }), action }))
}
async function importAudio(provenance: string): Promise<void> {
  await perform('import-audio', tabId => window.hronaut.importVideoAudio(tabId, provenance))
}
async function addAnnotation(): Promise<void> {
  try {
    const annotation = videoAnnotationSchema.parse({
      kind: kind.value, startMs: start.value * 1000, endMs: end.value * 1000,
      ...(!textElement.value || placement.value === 'custom' ? { x: x.value / 100, y: y.value / 100 } : {}),
      ...(needsEnd.value ? { endX: endX.value / 100, endY: endY.value / 100 } : {}),
      ...(textElement.value ? { text: caption.value, preset: preset.value, placement: placement.value, width: cardWidth.value / 100, size: size.value, theme: theme.value, align: align.value } : {}),
      ...(kind.value === 'callout' ? { title: title.value || undefined, step: step.value === '' ? undefined : step.value } : {}),
      color: color.value, animation: animation.value
    })
    await manage('edit', { annotations: [...(state.value?.annotations ?? []), annotation] })
  } catch (cause) { error.value = actionError(cause) }
}
watch(kind, value => {
  if (value === 'callout') { placement.value = 'auto'; cardWidth.value = 30 }
  else if (value === 'text') { placement.value = 'bottom-center'; cardWidth.value = 56 }
})
watch(() => props.tabId, () => {
  revision += 1
  if (poll) clearTimeout(poll)
  state.value = null; busy.value = false; pendingAction.value = undefined; error.value = ''; clearPreview()
  void refresh()
}, { immediate: true })
onBeforeUnmount(() => { disposed = true; revision += 1; if (poll) clearTimeout(poll); clearPreview() })
</script>

<template>
  <section ref="recorder" class="video-recorder" tabindex="-1" :aria-label="t('video.title')" :aria-busy="busy">
    <p>{{ t('video.privacy') }}</p>
    <p v-if="state" role="status">{{ t(`video.status.${state.status}`) }} · {{ seconds(state.durationMs, 1) }} {{ t('video.seconds') }}</p>
    <p v-if="notice">{{ notice }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="video-actions">
      <UiButton variant="primary" v-if="!state || state.status === 'idle'" :disabled="busy" @click="manage('start')">{{ t('video.start') }}</UiButton>
      <UiButton v-if="state?.status === 'recording'" :disabled="busy" @click="manage('pause')">{{ t('video.pause') }}</UiButton>
      <UiButton v-if="state?.status === 'paused'" :disabled="busy" @click="manage('resume')">{{ t('video.resume') }}</UiButton>
      <UiButton v-if="state?.status === 'recording' || state?.status === 'paused'" :disabled="busy" @click="manage('stop')">{{ t('video.stop') }}</UiButton>
      <template v-if="stopped">
        <UiButton :disabled="busy || !state?.frameCount" @click="manage('render')">{{ t('video.preview') }}</UiButton>
        <UiButton variant="primary" :disabled="busy || !state?.frameCount" @click="manage('export')">{{ t('video.export') }}</UiButton>
      </template>
      <UiButton v-if="state && state.status !== 'idle'" :disabled="busy && !rendering" @click="manage('clear')">{{ rendering ? t('video.cancelRender') : t('video.clear') }}</UiButton>
    </div>
    <p v-if="state?.exported">{{ t('video.saved') }} <code>{{ state.exported.path }}</code></p>
    <video v-if="previewUrl" :src="previewUrl" controls playsinline :aria-label="t('video.preview')" />
    <template v-if="stopped">
      <p class="video-help">{{ t('video.workflow') }}</p>
      <fieldset :disabled="busy">
        <legend>{{ t('video.clips') }}</legend>
        <p>{{ t('video.clipsHelp') }}</p>
        <div class="video-fields">
          <label>{{ t('video.from') }}<input v-model.number="clipStart" type="number" min="0" step="0.1" /></label>
          <label>{{ t('video.to') }}<input v-model.number="clipEnd" type="number" min="0" step="0.1" /></label>
        </div>
        <UiButton @click="manage('edit', { clips: [...(state?.clips ?? []), { startMs: clipStart * 1000, endMs: clipEnd * 1000 }] })">{{ t('video.addClip') }}</UiButton>
        <UiButton v-if="state?.clips.length" @click="manage('edit', { clips: [{ startMs: 0, endMs: state.durationMs }] })">{{ t('video.wholeRecording') }}</UiButton>
        <ol><li v-for="(clip, index) in state?.clips" :key="index">{{ seconds(clip.startMs) }} · {{ seconds(clip.endMs) }} {{ t('video.seconds') }}<UiButton v-if="state && state.clips.length > 1" @click="manage('edit', { clips: state.clips.filter((_, i) => i !== index) })">{{ t('video.remove') }}</UiButton></li></ol>
      </fieldset>
      <details class="video-section">
        <summary>{{ t('video.annotation') }}</summary>
        <fieldset :disabled="busy">
          <label>{{ t('video.kind') }}<select v-model="kind"><option v-for="option in VIDEO_ANNOTATION_KINDS" :key="option" :value="option">{{ t(`video.kinds.${option}`) }}</option></select></label>
          <label v-if="textElement">{{ t('video.caption') }}<textarea v-model="caption" maxlength="240" rows="2" /></label>
          <template v-if="kind === 'callout'">
            <label>{{ t('video.cardTitle') }}<input v-model="title" maxlength="80" /></label>
            <label>{{ t('video.step') }}<input v-model.number="step" type="number" min="1" max="99" /></label>
          </template>
          <div v-if="textElement" class="video-fields">
            <label>{{ t('video.preset') }}<select v-model="preset"><option v-for="option in VIDEO_TEXT_PRESETS" :key="option" :value="option">{{ t(`video.presets.${option}`) }}</option></select></label>
            <label>{{ t('video.placement') }}<select v-model="placement"><option v-for="option in VIDEO_PLACEMENTS" :key="option" :value="option">{{ t(`video.placements.${option}`) }}</option></select></label>
            <label>{{ t('video.size') }}<select v-model="size"><option v-for="option in (['small', 'medium', 'large'] as const)" :key="option" :value="option">{{ t(`video.sizes.${option}`) }}</option></select></label>
            <label>{{ t('video.theme') }}<select v-model="theme"><option value="dark">{{ t('video.themes.dark') }}</option><option value="light">{{ t('video.themes.light') }}</option></select></label>
            <label>{{ t('video.width') }}<input v-model.number="cardWidth" type="number" min="15" max="90" /></label>
            <label>{{ t('video.align') }}<select v-model="align"><option value="left">{{ t('video.alignments.left') }}</option><option value="center">{{ t('video.alignments.center') }}</option><option value="right">{{ t('video.alignments.right') }}</option></select></label>
          </div>
          <div class="video-fields">
            <label>{{ t('video.from') }}<input v-model.number="start" type="number" min="0" step="0.1" /></label>
            <label>{{ t('video.to') }}<input v-model.number="end" type="number" min="0" step="0.1" /></label>
            <template v-if="!textElement || placement === 'custom'">
              <label>{{ t('video.x') }}<input v-model.number="x" type="number" min="0" max="100" /></label>
              <label>{{ t('video.y') }}<input v-model.number="y" type="number" min="0" max="100" /></label>
            </template>
            <template v-if="needsEnd">
              <label>{{ t('video.endX') }}<input v-model.number="endX" type="number" min="0" max="100" /></label>
              <label>{{ t('video.endY') }}<input v-model.number="endY" type="number" min="0" max="100" /></label>
            </template>
            <label>{{ t('video.color') }}<input v-model="color" type="color" /></label>
            <label>{{ t('video.animation') }}<select v-model="animation"><option v-for="option in (['none', 'fade', 'draw'] as const)" :key="option" :value="option">{{ t(`video.animations.${option}`) }}</option></select></label>
          </div>
          <p v-if="textElement" class="video-help">{{ t('video.positionHelp') }}</p>
          <UiButton @click="addAnnotation">{{ t('video.addAnnotation') }}</UiButton>
        </fieldset>
      </details>
      <ol v-if="state?.annotations.length">
        <li v-for="(annotation, index) in state.annotations" :key="index">
          <span>{{ t(`video.kinds.${annotation.kind}`) }} · {{ seconds(annotation.startMs) }} · {{ seconds(annotation.endMs) }} · {{ annotation.text }}</span>
          <UiButton :disabled="busy" :aria-label="t('video.removeAnnotation', { index: index + 1 })" @click="manage('edit', { annotations: state.annotations.filter((_, i) => i !== index) })">{{ t('video.remove') }}</UiButton>
        </li>
      </ol>
      <VideoAudioEditor v-if="state" :key="`audio-${tabId}-${state.recordingId ?? ''}`" :state="state" :busy="busy" @edit="manage('edit', $event)" @import="importAudio" @remove-asset="manage('remove-audio', { assetId: $event })" />
      <VideoMotionEditor v-if="state" :key="`motion-${tabId}-${state.recordingId ?? ''}`" :state="state" :busy="busy" @edit="manage('edit', $event)" />
    </template>
    <small>{{ t('video.limits') }}</small>
  </section>
</template>

<style>
.video-recorder { grid-column: 1 / -1; display: grid; gap: 12px; min-width: 0; }
.video-recorder p { margin: 0; }
.video-recorder fieldset { display: grid; gap: 10px; min-width: 0; border: 1px solid var(--border-soft); border-radius: var(--corner-2); padding: 10px; }
.video-recorder label { display: grid; gap: 4px; min-width: 0; }
.video-recorder input:not([type="checkbox"], [type="radio"]), .video-recorder select, .video-recorder textarea { width: 100%; min-width: 0; box-sizing: border-box; padding: 6px; color: inherit; background-color: var(--surface); border: 1px solid var(--border-soft); border-radius: 4px; }
.video-recorder select { padding-right: 28px; }
.video-recorder textarea { resize: vertical; font: inherit; }
.video-recorder input[type="color"] { height: 32px; padding: 3px; }
.video-recorder .video-help { color: var(--text-muted); font-size: var(--type-small-size); line-height: 1.5; }
.video-recorder .video-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.video-recorder .video-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.video-recorder .video-check { display: flex; align-items: center; gap: 8px; }
.video-recorder .video-section { border: 1px solid var(--border-soft); border-radius: var(--corner-2); padding: 10px; }
.video-recorder .video-section summary { cursor: pointer; font-weight: var(--weight-strong); }
.video-recorder .video-section summary span { color: var(--text-muted); font-weight: var(--weight-regular); }
.video-recorder .video-section[open] summary { margin-bottom: 12px; }
.video-recorder .video-section fieldset + fieldset { margin-top: 12px; }
.video-recorder .video-items { padding-left: 20px; margin: 0; }
.video-recorder .video-items li { overflow-wrap: anywhere; }
.video-recorder video { width: 100%; border-radius: var(--corner-2); }
.video-recorder code { overflow-wrap: anywhere; }
.video-recorder li { margin-bottom: 6px; }
</style>
