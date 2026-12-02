export type ReactionKind = 'like' | 'love' | 'rocket' | 'celebrate' | 'insightful'

export interface ReactionSummary {
  counts: Partial<Record<ReactionKind, number>>
  active: ReactionKind[]
}

/** Teaser/ToC — no visitor-specific active state */
export interface ReactionTeaser {
  comment_count: number
  reactions: Partial<Record<ReactionKind, number>>
}

export type ReactionBatch = Record<string, ReactionTeaser>

export const REACTION_KINDS: { kind: ReactionKind, emoji: string }[] = [
  { kind: 'like', emoji: '👍' },
  { kind: 'love', emoji: '❤️' },
  { kind: 'rocket', emoji: '🚀' },
  { kind: 'celebrate', emoji: '🎉' },
  { kind: 'insightful', emoji: '💡' },
]

/** Stable pill order — never iterate `counts` object keys (API/insertion order jumps on hydrate). */
export function visibleReactionKinds(
  counts: Partial<Record<ReactionKind, number>> | null | undefined,
): typeof REACTION_KINDS {
  return REACTION_KINDS.filter(({ kind }) => (counts?.[kind] || 0) > 0)
}

/** Rebuild counts in REACTION_KINDS order so Object.keys / JSON stay stable across SSR ↔ client. */
export function normalizeReactionCounts(
  counts: Partial<Record<ReactionKind, number>> | null | undefined,
): Partial<Record<ReactionKind, number>> {
  const out: Partial<Record<ReactionKind, number>> = {}
  for (const { kind } of REACTION_KINDS) {
    const n = counts?.[kind]
    if (n && n > 0)
      out[kind] = n
  }
  return out
}

export function normalizeReactionSummary(
  summary: ReactionSummary | null | undefined,
): ReactionSummary {
  return {
    counts: normalizeReactionCounts(summary?.counts),
    active: REACTION_KINDS
      .map(({ kind }) => kind)
      .filter(kind => summary?.active?.includes(kind)),
  }
}

export type ReactionToggleAction = 'added' | 'removed'

/** Apply one add/remove locally (optimistic UI / reconciling with the API result). */
export function toggleReactionSummary(
  summary: ReactionSummary | null | undefined,
  kind: ReactionKind,
  action: ReactionToggleAction,
): ReactionSummary {
  const counts = { ...summary?.counts }
  let active = [
    ...(summary?.active || []),
  ]
  if (action === 'added') {
    counts[kind] = (counts[kind] || 0) + 1
    if (!active.includes(kind))
      active.push(kind)
  }
  else {
    counts[kind] = Math.max(0, (counts[kind] || 1) - 1)
    if (counts[kind] === 0)
      delete counts[kind]
    active = active.filter(k => k !== kind)
  }
  return normalizeReactionSummary({ counts, active })
}
