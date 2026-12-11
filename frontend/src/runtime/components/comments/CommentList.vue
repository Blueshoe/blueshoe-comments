<script setup lang="ts">
import type { CommunityLocale, CommunityTranslateFn } from '../../i18n'
import type { CommunityComment } from '../../types/comment'
import type { ReactionKind } from '../../types/reaction'
import CommentItem from './CommentItem.vue'

defineProps<{
  comments: CommunityComment[]
  t: CommunityTranslateFn
  locale?: CommunityLocale
  activeReplyId?: number | null
  editingId?: number | null
  pendingDeleteId?: number | null
}>()

defineEmits<{
  reply: [comment: CommunityComment]
  edit: [comment: CommunityComment]
  delete: [comment: CommunityComment]
  reaction: [commentId: number, kind: ReactionKind]
}>()

defineSlots<{
  'edit-editor'?: (props: { comment: CommunityComment }) => unknown
  'reply-editor'?: (props: { comment: CommunityComment }) => unknown
}>()
</script>

<template>
  <div class="comment-list">
    <CommentItem
      v-for="comment in comments"
      :key="comment.id"
      :comment="comment"
      :t="t"
      :locale="locale"
      :allow-reply="true"
      :active-reply-id="activeReplyId"
      :editing-id="editingId"
      :pending-delete-id="pendingDeleteId"
      @reply="$emit('reply', $event)"
      @edit="$emit('edit', $event)"
      @delete="$emit('delete', $event)"
      @reaction="(id, kind) => $emit('reaction', id, kind)"
    >
      <template #reply-editor="{ comment: replyComment }">
        <slot name="reply-editor" :comment="replyComment" />
      </template>
      <template #edit-editor="{ comment: editComment }">
        <slot name="edit-editor" :comment="editComment" />
      </template>
    </CommentItem>
  </div>
</template>
