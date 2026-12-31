<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconAdsClick from '~icons/material-symbols/ads-click-rounded'
import IconClose from '~icons/material-symbols/close-rounded'
import IconComment from '~icons/material-symbols/add-comment-outline-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import { ELEMENT_COMMENT_LIMITS } from '../../../../shared/element-comments.js'
import type { BrowserCommentSubject, BrowserElementComment, BrowserTabState, PanelDock } from '../../../../shared/types'
import UiButton from '../../ui/UiButton.vue'
import PanelDockPicker from '../panels/PanelDockPicker.vue'
import CommentStyleChanges from './CommentStyleChanges.vue'
import { commentSubjectName } from './comment-subject.js'
import type { ElementCommentsController } from './useElementComments'

const props = defineProps<{
  activeTab?: BrowserTabState
  controller: ElementCommentsController
}>()
const dock = defineModel<PanelDock>('dock', { required: true })
const { t } = useI18n({ useScope: 'global' })
const { panelOpen, picking, draft, replyingTo, replyDraft, busy, target, comments, waitsForAgent, togglePicker, send, discard, startReply,
  sendReply, remove } = props.controller
const commentField = useTemplateRef<HTMLTextAreaElement>('commentField')
const maxChars = ELEMENT_COMMENT_LIMITS.textChars

const subjectName = (subject: BrowserCommentSubject): string => commentSubjectName(subject, t)
const subjectTitle = (subject: BrowserCommentSubject): string => subject.element?.selector ?? subjectName(subject)
const status = (comment: BrowserElementComment): string => comment.resolved ? 'resolved' : waitsForAgent(comment) ? 'waiting' : 'answered'

watch([target, panelOpen], async ([subject, open]) => {
  if (!subject || !open) return
  await nextTick()
  commentField.value?.focus()
}, { immediate: true })

async function reply(id: string, event: Event): Promise<void> {
  const card = (event.currentTarget as HTMLElement).closest('article')
  startReply(id)
  await nextTick()
  card?.querySelector('textarea')?.focus()
}
</script>

<template>
  <section
    v-if="panelOpen"
    class="accessibility-panel debug-report-panel repro-panel element-comments-panel"
    data-shell-docked-panel
    role="dialog"
    aria-modal="false"
    aria-labelledby="element-comments-panel-title"
  >
    <header>
      <h2 id="element-comments-panel-title">{{ t('panels.elementComments') }}</h2>
      <div class="panel-header-actions">
        <PanelDockPicker v-model="dock" :label="t('panels.dockNamed', { panel: t('panels.elementComments') })" />
        <UiButton appearance="application" class="panel-close" type="button" :aria-label="t('elementComments.close')" @click="panelOpen = false">
          <IconClose aria-hidden="true" />
        </UiButton>
      </div>
    </header>
    <div v-if="!comments.length && !target" class="accessibility-audit-empty debug-report-empty">
      <IconComment aria-hidden="true" />
      <strong>{{ picking ? t('elementComments.picking') : t('elementComments.emptyTitle') }}</strong>
      <span>{{ t('elementComments.emptyDescription') }}</span>
    </div>
    <div v-else class="element-comments-list" :aria-label="t('elementComments.listAria')" role="group">
      <article v-for="comment in comments" :key="comment.id" :class="{ resolved: comment.resolved }">
        <header>
          <span class="element-comment-number">{{ comment.number }}</span>
          <strong :title="subjectTitle(comment)">{{ subjectName(comment) }}</strong>
          <span class="element-comment-status" :class="status(comment)">{{ t(`elementComments.${status(comment)}`) }}</span>
          <UiButton appearance="application" type="button" :aria-label="t('elementComments.remove')" :disabled="busy" @click="remove(comment.id)">
            <IconDelete aria-hidden="true" />
          </UiButton>
        </header>
        <CommentStyleChanges v-if="comment.styles" :styles="comment.styles" />
        <p v-for="(message, index) in comment.messages" :key="index" :class="message.from">
          <small>{{ message.from === 'person' ? t('elementComments.you') : t('elementComments.agent') }}</small>{{ message.text }}
        </p>
        <form v-if="replyingTo === comment.id" @submit.prevent="sendReply">
          <textarea
            v-model="replyDraft"
            rows="2"
            :maxlength="maxChars"
            :aria-label="t('elementComments.replyLabel')"
            @keydown.ctrl.enter.prevent="sendReply"
            @keydown.meta.enter.prevent="sendReply"
          />
          <div class="debug-report-actions">
            <UiButton appearance="application" type="button" @click="startReply(null)">{{ t('elementComments.cancel') }}</UiButton>
            <UiButton appearance="application" variant="primary" class="primary" type="submit" :disabled="busy || !replyDraft.trim()">
              {{ t('elementComments.sendReply') }}
            </UiButton>
          </div>
        </form>
        <UiButton v-else appearance="application" type="button" @click="reply(comment.id, $event)">{{ t('elementComments.reply') }}</UiButton>
      </article>
      <form v-if="target" class="element-comment-new" @submit.prevent="send">
        <strong :title="subjectTitle(target)">{{ subjectName(target) }}</strong>
        <CommentStyleChanges v-if="target.styles" :styles="target.styles" />
        <textarea
          ref="commentField"
          v-model="draft"
          rows="4"
          :maxlength="maxChars"
          :aria-label="t('elementComments.label')"
          :placeholder="t('elementComments.placeholder')"
          @keydown.ctrl.enter.prevent="send"
          @keydown.meta.enter.prevent="send"
        />
        <div class="debug-report-actions">
          <UiButton appearance="application" type="button" :disabled="busy" @click="discard">{{ t('elementComments.discard') }}</UiButton>
          <UiButton appearance="application" variant="primary" class="primary" type="submit" :disabled="busy || !draft.trim()">
            {{ t('elementComments.send') }}
          </UiButton>
        </div>
      </form>
    </div>
    <footer>
      <span role="status">
        {{ picking ? t('elementComments.picking') : t(activeTab?.mcpGroupId ? 'elementComments.arrival' : 'elementComments.noWorkspace') }}
      </span>
      <div class="debug-report-actions">
        <UiButton appearance="application" :variant="target ? 'secondary' : 'primary'" :class="{ primary: !target }" type="button" @click="togglePicker">
          <IconClose v-if="picking" aria-hidden="true" /><IconAdsClick v-else aria-hidden="true" />
          {{ picking ? t('elementComments.cancelPick') : t('elementComments.pick') }}
        </UiButton>
      </div>
    </footer>
  </section>
</template>
