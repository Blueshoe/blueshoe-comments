<script setup lang="ts">
import type { CommunityComment } from '../types/comment'
import type { ReactionKind, ReactionToggleAction } from '../types/reaction'
import { computed, onMounted, ref, watch } from 'vue'
import { useCommentDraft } from '../composables/useCommentDraft'
import { useCommunityAuth } from '../composables/useCommunityAuth'
import { useCommunityComments } from '../composables/useCommunityComments'
import { useCommunityCommentSchema } from '../composables/useCommunityCommentSchema'
import { useCommunityConfig } from '../composables/useCommunityConfig'
import { useCommunityReactions } from '../composables/useCommunityReactions'
import { useCommunityI18n } from '../i18n'
import { normalizeReactionSummary, toggleReactionSummary } from '../types/reaction'
import AuthPicker from './auth/AuthPicker.vue'
import CommentList from './comments/CommentList.vue'
import MarkdownEditor from './editor/MarkdownEditor.vue'
import Avatar from './shared/Avatar.vue'
import CocModal from './shared/CocModal.vue'

const props = withDefaults(defineProps<{
  threadSlug: string
  comments?: CommunityComment[]
  lang?: string
  offline?: boolean
  /**
   * Register comments with nuxt-schema-org (default: true).
   * Set false when the host calls `useCommunityCommentSchema` itself.
   */
  structuredData?: boolean
  /** Absolute page URL for `#comment-{id}` anchors (defaults to current URL). */
  pageUrl?: string
}>(), {
  comments: () => [],
  offline: false,
  structuredData: true,
})

const emit = defineEmits<{
  'update:comments': [value: CommunityComment[]]
  'refresh': []
}>()

const { t, coc, locale } = useCommunityI18n(props.lang)
const { apiBase } = useCommunityConfig()
// Start both fetches before awaiting — sequential awaits would serialize the requests.
const [commentsApi, reactionsApi] = await Promise.all([
  useCommunityComments(() => props.threadSlug),
  useCommunityReactions(() => props.threadSlug),
])
const {
  data: fetchedComments,
  error: commentsError,
  status: commentsStatus,
  postComment,
  updateComment,
  deleteComment,
  refresh,
  ensureActiveReady: ensureCommentsActiveReady,
} = commentsApi
const {
  toggleReaction,
  ensureActiveReady: ensureReactionsActiveReady,
} = reactionsApi
const { currentUser, providers, fetchAuth, loginWith, requestMagicLink, logout } = useCommunityAuth()
const { loadDraft, saveDraft, clearDraft } = useCommentDraft(() => props.threadSlug)

// Prefer host props until comments asyncData resolves — default `[]` is truthy.
const localComments = computed(() => {
  if (commentsStatus.value === 'success' && fetchedComments.value)
    return fetchedComments.value
  return props.comments?.length
    ? props.comments
    : (fetchedComments.value || [])
})

const commentBody = ref('')
const guestName = ref('')
const altchaPayload = ref('')
const isSubmitting = ref(false)
const showAuthPicker = ref(false)
const authTarget = ref<'comment' | 'reply'>('comment')
const showCoc = ref(false)
const activeReplyId = ref<number | null>(null)
const replyBody = ref('')
const editingId = ref<number | null>(null)
const editingBody = ref('')
const isSavingEdit = ref(false)
const actionError = ref('')
const pendingDeleteId = ref<number | null>(null)
const isOffline = computed(() => props.offline || !!commentsError.value)

onMounted(() => {
  const draft = loadDraft()
  if (draft)
    commentBody.value = draft
  // Auth first, then refresh comments so `can_edit` matches the session.
  void fetchAuth().then(() => {
    if (currentUser.value)
      void refresh()
  })
})

watch(commentBody, (value) => {
  saveDraft(value)
})

const totalCount = computed(() =>
  localComments.value.reduce((sum, c) => sum + 1 + (c.replies?.length || 0), 0),
)

const countLabel = computed(() =>
  totalCount.value === 1
    ? t('commentCountSingular')
    : t('commentCountPlural', { n: totalCount.value }),
)

useCommunityCommentSchema(localComments, () => ({
  inject: props.structuredData,
  pageUrl: props.pageUrl,
}))

const challengeUrl = computed(() => `${apiBase.value}/api/captcha/challenge`)
const canPostAsGuest = computed(() => !!altchaPayload.value && !isSubmitting.value)
const composerName = computed(() => currentUser.value?.name || t('youAvatar'))

const editorLabels = {
  switchToPreviewLabel: t('switchToPreview'),
  switchToMarkdownLabel: t('switchToMarkdown'),
  formatToggleTitle: t('formatToggleTitle'),
  previewEmpty: t('previewEmpty'),
}

const authPickerProps = computed(() => ({
  providers: providers.value,
  title: t('signInToPost'),
  guestLabel: t('continueAsGuest'),
  postAsGuestLabel: t('postAsGuest'),
  guestNameLabel: t('guestNameLabel'),
  guestNamePlaceholder: t('guestNamePlaceholder'),
  guestName: guestName.value,
  challengeUrl: challengeUrl.value,
  canPostAsGuest: canPostAsGuest.value,
  submitting: isSubmitting.value,
  emailPlaceholder: t('emailLinkPlaceholder'),
  sendMagicLinkLabel: t('sendMagicLinkBtn'),
  sendingMagicLinkLabel: t('sendingMagicLinkBtn'),
  magicLinkSentMessage: t('magicLinkSentMessage'),
  magicLinkSentInstructions: t('magicLinkSentInstructions'),
}))

const authPickerListeners = {
  'update:guestName': (value: string) => {
    guestName.value = value
  },
  'provider': loginWith,
  'verified': (payload: string) => {
    altchaPayload.value = payload
  },
  'resetCaptcha': () => {
    altchaPayload.value = ''
  },
  'postGuest': onPostGuest,
  'magicLink': onMagicLink,
  'close': () => {
    showAuthPicker.value = false
  },
}

function reportError(err: unknown, fallback: string) {
  console.error(err)
  actionError.value = err instanceof Error
    ? err.message
    : fallback
}

/** Mutations in `useCommunityComments` already refetched — only notify the host. */
function emitSynced() {
  emit('refresh')
  emit('update:comments', localComments.value)
}

async function syncFromServer() {
  try {
    await refresh()
    emitSynced()
  }
  catch (err) {
    console.error(err)
  }
}

function resetGuestAuth() {
  altchaPayload.value = ''
  guestName.value = ''
  showAuthPicker.value = false
}

function guestFields() {
  if (currentUser.value)
    return {}
  return {
    guest_name: guestName.value || undefined,
    altcha: altchaPayload.value || undefined,
  }
}

async function submitComment() {
  if (!commentBody.value.trim() || isSubmitting.value)
    return
  if (!currentUser.value && !altchaPayload.value) {
    showAuthPicker.value = true
    return
  }

  isSubmitting.value = true
  try {
    await postComment({
      body_markdown: commentBody.value,
      ...guestFields(),
    })
    commentBody.value = ''
    resetGuestAuth()
    clearDraft()
    emitSynced()
  }
  catch (err) {
    reportError(err, 'Failed to post comment')
  }
  finally {
    isSubmitting.value = false
  }
}

function toggleAuthPicker(target: 'comment' | 'reply') {
  if (showAuthPicker.value && authTarget.value === target) {
    showAuthPicker.value = false
    return
  }
  authTarget.value = target
  showAuthPicker.value = true
}

function requestSubmit() {
  if (!currentUser.value) {
    toggleAuthPicker('comment')
    return
  }
  void submitComment()
}

function requestReplySubmit(parentId: number) {
  if (!replyBody.value.trim() || isSubmitting.value)
    return
  if (!currentUser.value) {
    toggleAuthPicker('reply')
    return
  }
  void submitReply(parentId)
}

function onPostGuest() {
  if (authTarget.value === 'reply' && activeReplyId.value != null) {
    void submitReply(activeReplyId.value)
    return
  }
  void submitComment()
}

async function submitReply(parentId: number) {
  if (!replyBody.value.trim() || isSubmitting.value)
    return
  if (!currentUser.value && !altchaPayload.value) {
    authTarget.value = 'reply'
    showAuthPicker.value = true
    return
  }

  isSubmitting.value = true
  try {
    await postComment({
      parent_id: parentId,
      body_markdown: replyBody.value,
      ...guestFields(),
    })
    replyBody.value = ''
    activeReplyId.value = null
    resetGuestAuth()
    emitSynced()
  }
  catch (err) {
    reportError(err, 'Failed to post reply')
  }
  finally {
    isSubmitting.value = false
  }
}

function clearEditing() {
  editingId.value = null
  editingBody.value = ''
  isSavingEdit.value = false
}

function clearReply() {
  activeReplyId.value = null
  replyBody.value = ''
  showAuthPicker.value = false
}

function clearStaleEditors() {
  if (editingId.value != null && !findComment(editingId.value))
    clearEditing()
  if (activeReplyId.value != null && !findComment(activeReplyId.value))
    clearReply()
  if (pendingDeleteId.value != null && !findComment(pendingDeleteId.value))
    pendingDeleteId.value = null
}

async function onDelete(comment: CommunityComment) {
  if (pendingDeleteId.value !== comment.id) {
    pendingDeleteId.value = comment.id
    return
  }
  pendingDeleteId.value = null

  try {
    await deleteComment(comment.id)
    // Only clear after success — a failed delete must keep open editors intact.
    clearStaleEditors()
    emitSynced()
  }
  catch (err) {
    reportError(err, 'Failed to delete comment')
  }
}

function onEdit(comment: CommunityComment) {
  clearReply()
  pendingDeleteId.value = null
  editingId.value = comment.id
  editingBody.value = comment.raw_markdown || ''
}

async function saveEdit() {
  if (editingId.value == null || !editingBody.value.trim() || isSavingEdit.value)
    return
  isSavingEdit.value = true
  try {
    await updateComment(editingId.value, editingBody.value)
    clearEditing()
    emitSynced()
  }
  catch (err) {
    reportError(err, 'Failed to save comment')
    isSavingEdit.value = false
  }
}

async function onMagicLink(email: string) {
  try {
    await requestMagicLink(email)
  }
  catch (err) {
    reportError(err, 'Failed to send login link')
  }
}

async function onLogout() {
  try {
    await logout()
  }
  catch (err) {
    reportError(err, 'Failed to sign out')
  }
}

function mapCommentTree(
  list: CommunityComment[],
  commentId: number,
  update: (comment: CommunityComment) => CommunityComment,
): CommunityComment[] {
  return list.map((comment) => {
    if (comment.id === commentId)
      return update(comment)
    if (!comment.replies?.length)
      return comment
    return {
      ...comment,
      replies: mapCommentTree(comment.replies, commentId, update),
    }
  })
}

function patchCommentReaction(commentId: number, kind: ReactionKind, action: ReactionToggleAction) {
  const list = fetchedComments.value
  if (!list?.length)
    return

  fetchedComments.value = mapCommentTree(list, commentId, comment => ({
    ...comment,
    reactions: toggleReactionSummary(comment.reactions, kind, action),
  }))
}

function restoreCommentReactions(
  commentId: number,
  reactions: CommunityComment['reactions'],
) {
  const list = fetchedComments.value
  if (!list?.length)
    return
  fetchedComments.value = mapCommentTree(list, commentId, comment => ({
    ...comment,
    reactions: normalizeReactionSummary(reactions),
  }))
}

function findComment(commentId: number): CommunityComment | undefined {
  for (const comment of localComments.value) {
    if (comment.id === commentId)
      return comment
    const reply = comment.replies?.find(r => r.id === commentId)
    if (reply)
      return reply
  }
  return undefined
}

async function onReaction(commentId: number, kind: ReactionKind) {
  // Resolve visitor + correct `active` before optimistic UI (avoids wrong +/-).
  await Promise.all([
    ensureCommentsActiveReady(),
    ensureReactionsActiveReady(),
  ])

  const snapshot = normalizeReactionSummary(findComment(commentId)?.reactions)
  const wasActive = snapshot.active.includes(kind)
  patchCommentReaction(commentId, kind, wasActive ? 'removed' : 'added')

  try {
    const res = await toggleReaction(kind, commentId)
    if (res?.action === 'added' || res?.action === 'removed') {
      restoreCommentReactions(commentId, snapshot)
      patchCommentReaction(commentId, kind, res.action)
    }
    await syncFromServer()
  }
  catch (err) {
    console.error(err)
    restoreCommentReactions(commentId, snapshot)
    await syncFromServer()
  }
}

function onReply(comment: CommunityComment) {
  clearEditing()
  pendingDeleteId.value = null
  if (activeReplyId.value === comment.id) {
    clearReply()
    return
  }
  activeReplyId.value = comment.id
  replyBody.value = ''
  showAuthPicker.value = false
}
</script>

<template>
  <!-- Offline UI lives in CommunityReactions (single subtle alert). -->
  <section v-if="!isOffline" class="community-root" data-community-theme>
    <div class="comments-widget">
      <div class="comments-section">
        <div class="widget-header">
          <h3>{{ t('discussionTitle') }}</h3>
          <p class="widget-subtitle">
            {{ t('discussionSubtitle') }}
          </p>
          <p v-if="actionError" class="widget-subtitle" role="alert">
            {{ actionError }}
            <button type="button" class="logout-btn" @click="actionError = ''">
              ×
            </button>
          </p>
        </div>

        <div v-if="currentUser" class="composer-session">
          <div class="composer-session-identity">
            <Avatar :name="currentUser.name" size="sm" />
            <div class="composer-session-copy">
              <strong>{{ currentUser.name }}</strong>
              <span v-if="currentUser.is_team">{{ t('teamBadge') }}</span>
            </div>
          </div>
          <button type="button" class="logout-link" @click="onLogout">
            <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true" fill="currentColor">
              <path
                d="M3 3.5A1.5 1.5 0 014.5 2h6A1.5 1.5 0 0112 3.5V6a.75.75 0 01-1.5 0V3.5a.5.5 0 00-.5-.5h-6a.5.5 0 00-.5.5v13a.5.5 0 00.5.5h6a.5.5 0 00.5-.5V14a.75.75 0 011.5 0v2.5A1.5 1.5 0 0110.5 18h-6A1.5 1.5 0 013 16.5v-13z"
              />
              <path
                d="M13.22 6.22a.75.75 0 011.06 0l3 3a.75.75 0 010 1.06l-3 3a.75.75 0 11-1.06-1.06l1.72-1.72H8.75a.75.75 0 010-1.5h6.19l-1.72-1.72a.75.75 0 010-1.06z"
              />
            </svg>
            {{ t('logoutBtn') }}
          </button>
        </div>

        <div class="composer-slot">
          <div class="editor-box">
            <MarkdownEditor
              v-model="commentBody"
              :placeholder="t('placeholder')"
              v-bind="editorLabels"
              :submit-label="t('submitBtn')"
              :submitting-label="t('submittingBtn')"
              :submitting="isSubmitting"
              @submit="requestSubmit"
            >
              <template #leading>
                <Avatar :name="composerName" size="md" />
              </template>
              <template #footer-left>
                <button type="button" class="coc-link" @click="showCoc = true">
                  {{ t('cocLink') }}
                </button>
              </template>
              <template #submit-wrap>
                <div class="editor-submit">
                  <div class="submit-wrap">
                    <button
                      type="button"
                      class="pill-btn pill-btn-primary"
                      :disabled="isSubmitting || !commentBody.trim()"
                      @click="requestSubmit"
                    >
                      {{ isSubmitting ? t('submittingBtn') : t('submitBtn') }}
                    </button>
                    <AuthPicker
                      v-if="showAuthPicker && authTarget === 'comment' && !currentUser"
                      v-bind="authPickerProps"
                      v-on="authPickerListeners"
                    />
                  </div>
                </div>
              </template>
            </MarkdownEditor>
          </div>
        </div>

        <hr class="composer-divider">

        <p v-if="totalCount === 0" class="widget-subtitle comments-empty">
          {{ t('commentCountEmpty') }}
        </p>
        <div v-else class="comments-meta">
          <span class="comments-count">{{ countLabel }}</span>
        </div>

        <CommentList
          :comments="localComments"
          :t="t"
          :locale="locale"
          :active-reply-id="activeReplyId"
          :editing-id="editingId"
          :pending-delete-id="pendingDeleteId"
          @reply="onReply"
          @edit="onEdit"
          @delete="onDelete"
          @reaction="onReaction"
        >
          <template #reply-editor="{ comment }">
            <h6>{{ t('replyingTo') }} <strong>{{ comment.author_name }}</strong></h6>
            <MarkdownEditor
              v-model="replyBody"
              :placeholder="t('replyPlaceholder')"
              v-bind="editorLabels"
              :submit-label="t('postReplyBtn')"
              :submitting-label="t('submittingBtn')"
              :submitting="isSubmitting"
              @submit="requestReplySubmit(comment.id)"
            >
              <template #submit-wrap>
                <div class="reply-actions">
                  <button
                    type="button"
                    class="cancel-btn"
                    @click="activeReplyId = null; showAuthPicker = false"
                  >
                    {{ t('cancelBtn') }}
                  </button>
                  <div class="submit-wrap">
                    <button
                      type="button"
                      class="submit-btn"
                      :disabled="isSubmitting || !replyBody.trim()"
                      @click="requestReplySubmit(comment.id)"
                    >
                      {{ isSubmitting ? t('submittingBtn') : t('postReplyBtn') }}
                    </button>
                    <AuthPicker
                      v-if="showAuthPicker && authTarget === 'reply' && !currentUser"
                      v-bind="authPickerProps"
                      v-on="authPickerListeners"
                    />
                  </div>
                </div>
              </template>
            </MarkdownEditor>
          </template>
          <template #edit-editor>
            <MarkdownEditor
              v-model="editingBody"
              :placeholder="t('placeholder')"
              v-bind="editorLabels"
              :submit-label="t('saveRevisionBtn')"
              :submitting-label="t('savingRevisionBtn')"
              :submitting="isSavingEdit"
              @submit="saveEdit"
            >
              <template #submit-wrap>
                <div class="revision-actions">
                  <button
                    type="button"
                    class="cancel-btn"
                    :disabled="isSavingEdit"
                    @click="clearEditing"
                  >
                    {{ t('cancelRevisionBtn') }}
                  </button>
                  <button
                    type="button"
                    class="submit-btn"
                    :disabled="isSavingEdit || !editingBody.trim()"
                    @click="saveEdit"
                  >
                    {{ isSavingEdit ? t('savingRevisionBtn') : t('saveRevisionBtn') }}
                  </button>
                </div>
              </template>
            </MarkdownEditor>
          </template>
        </CommentList>
      </div>
    </div>

    <CocModal v-if="showCoc" :content="coc()" @close="showCoc = false" />
  </section>
</template>
