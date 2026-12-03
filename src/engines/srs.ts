// Spaced repetition for script lines. Pure functions over plain JSON, so progress can live in IndexedDB.

export type Rating = 'got' | 'shaky' | 'missed'

export interface ReviewEvent {
  /** epoch ms */
  at: number
  rating: Rating
  /** Optional accuracy % from Type it / Say it. */
  accuracy?: number
}

export interface LineProgress {
  lineId: string
  /** Most recent last, capped at HISTORY_CAP entries. */
  history: ReviewEvent[]
  /** SM-2 style ease factor, 1.3..3. */
  ease: number
  /** Current interval in days (0 while learning). */
  intervalDays: number
  /** epoch ms when the line is next due. */
  due: number
  lastPractised: number
  /** Consecutive "got" ratings. */
  streak: number
  lapses: number
}

export type LineStatus = 'new' | 'weak' | 'learning' | 'solid'

export const HISTORY_CAP = 50
const MIN = 60_000
const DAY = 86_400_000

export interface SrsOptions {
  /** Delay before a missed line comes back (default 1 min, i.e. later in the same session). */
  missedDelayMs?: number
  /** Delay before a shaky line comes back (default 10 min). */
  shakyDelayMs?: number
  /** Consecutive "got"s before a line counts as solid (default 2). */
  solidAfter?: number
}

export function newProgress(lineId: string, now: number): LineProgress {
  return { lineId, history: [], ease: 2.5, intervalDays: 0, due: now, lastPractised: 0, streak: 0, lapses: 0 }
}

/** Apply one rating and return the new progress (input is not mutated). */
export function reviewLine(
  prev: LineProgress | undefined,
  rating: Rating,
  now: number,
  lineId?: string,
  opts: SrsOptions & { accuracy?: number } = {},
): LineProgress {
  const p = prev ?? newProgress(lineId ?? '', now)
  const event: ReviewEvent = { at: now, rating, ...(opts.accuracy != null ? { accuracy: opts.accuracy } : {}) }
  const history = [...p.history, event].slice(-HISTORY_CAP)
  let { ease, intervalDays, streak, lapses } = p
  let due: number

  if (rating === 'got') {
    streak += 1
    intervalDays = streak === 1 ? 1 : streak === 2 ? 3 : Math.round(Math.max(intervalDays, 1) * ease)
    ease = Math.min(3, ease + 0.1)
    due = now + intervalDays * DAY
  } else if (rating === 'shaky') {
    streak = 0
    ease = Math.max(1.3, ease - 0.15)
    intervalDays = Math.floor(intervalDays / 2)
    due = now + (opts.shakyDelayMs ?? 10 * MIN)
  } else {
    streak = 0
    lapses += 1
    ease = Math.max(1.3, ease - 0.2)
    intervalDays = 0
    due = now + (opts.missedDelayMs ?? 1 * MIN)
  }
  return { lineId: p.lineId || lineId || '', history, ease: round2(ease), intervalDays, due, lastPractised: now, streak, lapses }
}

const round2 = (x: number) => Math.round(x * 100) / 100

export function lineStatus(p: LineProgress | undefined, opts: SrsOptions = {}): LineStatus {
  if (!p || p.history.length === 0) return 'new'
  const last = p.history[p.history.length - 1].rating
  if (last !== 'got') return 'weak'
  return p.streak >= (opts.solidAfter ?? 2) ? 'solid' : 'learning'
}

export type ProgressMap = Record<string, LineProgress | undefined>

export interface DueOptions {
  /** Only lines whose latest rating is shaky/missed (Weak lines mode). Default false. */
  weakOnly?: boolean
  /** Include lines never practised. Default true (ignored when weakOnly). */
  includeNew?: boolean
  /** Ignore due dates and return every candidate, most urgent first. Default false. */
  all?: boolean
}

/** Urgency: higher = practise sooner. Missed beats shaky beats overdue-solid. */
function urgency(p: LineProgress | undefined, now: number): number {
  if (!p || p.history.length === 0) return 1
  const last = p.history[p.history.length - 1].rating
  const base = last === 'missed' ? 3 : last === 'shaky' ? 2 : 0
  const overdueDays = (now - p.due) / DAY
  return base + Math.min(1, Math.max(0, overdueDays)) + p.lapses * 0.05
}

/**
 * Lines to drill now, in order. `lineIds` is the candidate set in script order (e.g. my lines in the chosen scenes).
 * Ties keep script order, so a run still feels like the scene.
 */
export function dueLines(lineIds: string[], progress: ProgressMap, now: number, opts: DueOptions = {}): string[] {
  const includeNew = opts.weakOnly ? false : (opts.includeNew ?? true)
  const picked = lineIds
    .map((id, idx) => ({ id, idx, p: progress[id] }))
    .filter(({ p }) => {
      const st = lineStatus(p)
      if (opts.weakOnly) return st === 'weak'
      if (st === 'new') return includeNew
      return opts.all || p!.due <= now
    })
  return picked
    .sort((a, b) => urgency(b.p, now) - urgency(a.p, now) || a.idx - b.idx)
    .map((x) => x.id)
}

/** Weak lines: latest rating shaky or missed, most urgent first. */
export function weakLines(lineIds: string[], progress: ProgressMap, now: number): string[] {
  return dueLines(lineIds, progress, now, { weakOnly: true })
}

/**
 * In-session requeue: after rating the current line, where should it reappear in the remaining queue?
 * Missed comes back after 3 other lines, shaky after 6, got is done. Returns a new queue (current line removed from front).
 */
export function requeue(queue: string[], rating: Rating, gaps = { missed: 3, shaky: 6 }): string[] {
  const [current, ...rest] = queue
  if (current === undefined || rating === 'got') return rest
  const pos = Math.min(rest.length, rating === 'missed' ? gaps.missed : gaps.shaky)
  return [...rest.slice(0, pos), current, ...rest.slice(pos)]
}

export interface SceneProgress {
  total: number
  solid: number
  learning: number
  weak: number
  new: number
  /** 0..100, share of lines that are solid. */
  solidPercent: number
}

export function sceneProgress(lineIds: string[], progress: ProgressMap, opts: SrsOptions = {}): SceneProgress {
  const out = { total: lineIds.length, solid: 0, learning: 0, weak: 0, new: 0, solidPercent: 0 }
  for (const id of lineIds) out[lineStatus(progress[id], opts)]++
  out.solidPercent = out.total ? Math.round((out.solid / out.total) * 100) : 0
  return out
}

export function sceneSolidPercent(lineIds: string[], progress: ProgressMap): number {
  return sceneProgress(lineIds, progress).solidPercent
}

/** Local calendar day key, e.g. "2026-12-03". */
export function dayKey(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export interface PracticeStats {
  /** Ratings given today (each reveal-and-mark counts once). */
  todayCount: number
  /** Distinct lines practised today. */
  todayLines: number
  /** Consecutive days with practice, ending today (or yesterday, if not yet practised today). */
  streakDays: number
  practisedToday: boolean
  totalReviews: number
}

/** Stats across one or more scripts' progress. Pass every LineProgress you have. */
export function practiceStats(all: Iterable<LineProgress | undefined>, now: number): PracticeStats {
  const today = dayKey(now)
  const days = new Set<string>()
  let todayCount = 0
  let todayLines = 0
  let totalReviews = 0
  for (const p of all) {
    if (!p) continue
    let touched = false
    for (const e of p.history) {
      const k = dayKey(e.at)
      days.add(k)
      totalReviews++
      if (k === today) {
        todayCount++
        touched = true
      }
    }
    if (p.lastPractised && dayKey(p.lastPractised) === today) touched = true
    if (touched) todayLines++
    if (p.lastPractised) days.add(dayKey(p.lastPractised))
  }
  const practisedToday = days.has(today)
  let streakDays = 0
  const cursor = new Date(now)
  if (!practisedToday) cursor.setDate(cursor.getDate() - 1)
  while (days.has(dayKey(cursor.getTime()))) {
    streakDays++
    cursor.setDate(cursor.getDate() - 1)
  }
  return { todayCount, todayLines, streakDays, practisedToday, totalReviews }
}
