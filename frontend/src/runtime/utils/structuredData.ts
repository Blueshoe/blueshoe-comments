import type { CommunityComment } from '../types/comment'

/** Input shape for `defineComment()` from nuxt-schema-org / @unhead/schema-org */
export interface CommentSchemaNode {
  '@id'?: string
  'url'?: string
  'text': string
  'author': { name: string }
  'datePublished': string
  'dateModified'?: string
  'upvoteCount'?: number
  'commentCount'?: number
  'comment'?: CommentSchemaNode[]
}

export interface BuildCommentSchemaOptions {
  /** Absolute page URL (no hash). Used for `#comment-{id}` anchors. */
  pageUrl?: string
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: '\'',
}

const ENTITY_RE = /&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi

function fromCodePoint(code: number, fallback: string): string {
  return Number.isInteger(code) && code > 0 && code <= 0x10FFFF
    ? String.fromCodePoint(code)
    : fallback
}

/** Single pass so `&amp;lt;` stays `&lt;` instead of being decoded twice. */
function decodeEntities(text: string): string {
  return text.replace(ENTITY_RE, (match, dec?: string, hex?: string, name?: string) => {
    if (dec)
      return fromCodePoint(Number.parseInt(dec, 10), match)
    if (hex)
      return fromCodePoint(Number.parseInt(hex, 16), match)
    return NAMED_ENTITIES[name!.toLowerCase()] ?? match
  })
}

/** Strip tags for schema.org `text` (plain string, not HTML). */
export function htmlToPlainText(html: string): string {
  if (!html)
    return ''
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<\/(?:div|li)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function isPublicComment(comment: CommunityComment): boolean {
  const status = comment.status
  return !status || status === 'approved'
}

function reactionUpvotes(comment: CommunityComment): number {
  const counts = comment.reactions?.counts
  if (!counts)
    return 0
  return Object.values(counts).reduce((sum, n) => sum + (n || 0), 0)
}

function commentAnchorUrl(pageUrl: string | undefined, id: number): string | undefined {
  if (!pageUrl)
    return undefined
  return `${pageUrl.replace(/#.*$/, '')}#comment-${id}`
}

function toSchemaNode(
  comment: CommunityComment,
  options: BuildCommentSchemaOptions,
): CommentSchemaNode | null {
  if (!isPublicComment(comment))
    return null

  const text = htmlToPlainText(comment.body_html)
  if (!text)
    return null

  const url = commentAnchorUrl(options.pageUrl, comment.id)
  const publicReplies = (comment.replies || [])
    .map(reply => toSchemaNode(reply, options))
    .filter((c): c is CommentSchemaNode => c != null)

  const node: CommentSchemaNode = {
    text,
    author: { name: comment.author_name || 'Anonymous' },
    datePublished: comment.created_at,
  }

  if (url) {
    node['@id'] = url
    node.url = url
  }
  if (comment.edited_at)
    node.dateModified = comment.edited_at

  const upvotes = reactionUpvotes(comment)
  if (upvotes > 0)
    node.upvoteCount = upvotes

  if (publicReplies.length) {
    node.comment = publicReplies
    node.commentCount = publicReplies.length
  }

  return node
}

export function countPublicComments(comments: CommunityComment[]): number {
  let total = 0
  for (const comment of comments) {
    if (!isPublicComment(comment))
      continue
    total += 1
    if (comment.replies?.length)
      total += countPublicComments(comment.replies)
  }
  return total
}

/**
 * Map approved comments to `defineComment()` inputs.
 * Top-level only in the array; replies nest under each node's `comment`.
 * `about` is left unset — nuxt-schema-org links Comments to the page Article/WebPage.
 */
export function mapCommentsToSchemaNodes(
  comments: CommunityComment[],
  options: BuildCommentSchemaOptions = {},
): CommentSchemaNode[] {
  return (comments || [])
    .map(c => toSchemaNode(c, options))
    .filter((c): c is CommentSchemaNode => c != null)
}
