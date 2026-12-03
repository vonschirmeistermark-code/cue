import { describe, it, expect } from 'vitest'
import { reviewLine, lineStatus, dueLines, weakLines, requeue, sceneProgress, practiceStats, dayKey, HISTORY_CAP, type ProgressMap } from './srs'

const T0 = new Date(2026, 11, 3, 18, 0).getTime()
const MIN = 60_000
const DAY = 86_400_000

describe('reviewLine', () => {
  it('grows intervals on got and is JSON-serialisable', () => {
    let p = reviewLine(undefined, 'got', T0, 'l1')
    expect(p).toMatchObject({ lineId: 'l1', intervalDays: 1, streak: 1, due: T0 + DAY })
    p = reviewLine(p, 'got', T0 + DAY)
    expect(p.intervalDays).toBe(3)
    p = reviewLine(p, 'got', T0 + 4 * DAY)
    expect(p.intervalDays).toBeGreaterThanOrEqual(8)
    expect(JSON.parse(JSON.stringify(p))).toEqual(p)
  })
  it('missed comes back sooner than shaky', () => {
    const base = reviewLine(reviewLine(undefined, 'got', T0, 'x'), 'got', T0 + DAY)
    const missed = reviewLine(base, 'missed', T0 + 2 * DAY)
    const shaky = reviewLine(base, 'shaky', T0 + 2 * DAY)
    expect(missed.due).toBeLessThan(shaky.due)
    expect(missed.due - (T0 + 2 * DAY)).toBe(MIN)
    expect(missed.intervalDays).toBe(0)
    expect(missed.lapses).toBe(1)
    expect(missed.ease).toBeLessThan(base.ease)
    expect(shaky.intervalDays).toBe(1)
  })
  it('does not mutate and caps history', () => {
    let p = reviewLine(undefined, 'got', T0, 'a')
    const snapshot = JSON.stringify(p)
    reviewLine(p, 'missed', T0 + 1)
    expect(JSON.stringify(p)).toBe(snapshot)
    for (let i = 0; i < HISTORY_CAP + 10; i++) p = reviewLine(p, 'shaky', T0 + i)
    expect(p.history.length).toBe(HISTORY_CAP)
    expect(p.ease).toBe(1.3)
  })
  it('status', () => {
    expect(lineStatus(undefined)).toBe('new')
    const g = reviewLine(undefined, 'got', T0, 'a')
    expect(lineStatus(g)).toBe('learning')
    expect(lineStatus(reviewLine(g, 'got', T0 + DAY))).toBe('solid')
    expect(lineStatus(reviewLine(g, 'shaky', T0))).toBe('weak')
  })
})

describe('queues', () => {
  const now = T0 + 2 * DAY
  const progress: ProgressMap = {
    a: reviewLine(undefined, 'got', T0, 'a'), // due T0+1d -> overdue
    b: reviewLine(undefined, 'missed', now - 5 * MIN, 'b'),
    c: reviewLine(reviewLine(undefined, 'got', now, 'c'), 'got', now), // not due
    d: reviewLine(undefined, 'shaky', now - 30 * MIN, 'd'),
    // e: new
  }
  const ids = ['a', 'b', 'c', 'd', 'e']
  it('orders due lines missed > shaky > overdue/new, skipping not-due', () => {
    expect(dueLines(ids, progress, now)).toEqual(['b', 'd', 'a', 'e'])
    expect(dueLines(ids, progress, now, { includeNew: false })).toEqual(['b', 'd', 'a'])
    expect(dueLines(ids, progress, now, { all: true })).toContain('c')
  })
  it('weak lines only', () => {
    expect(weakLines(ids, progress, now)).toEqual(['b', 'd'])
  })
  it('requeue', () => {
    expect(requeue(['x', '1', '2', '3', '4', '5', '6', '7'], 'missed')).toEqual(['1', '2', '3', 'x', '4', '5', '6', '7'])
    expect(requeue(['x', '1', '2'], 'shaky')).toEqual(['1', '2', 'x'])
    expect(requeue(['x', '1'], 'got')).toEqual(['1'])
    expect(requeue([], 'got')).toEqual([])
  })
  it('scene progress', () => {
    expect(sceneProgress(ids, progress)).toEqual({ total: 5, solid: 1, learning: 1, weak: 2, new: 1, solidPercent: 20 })
  })
})

describe('practiceStats', () => {
  it('counts today and the streak', () => {
    let p = reviewLine(undefined, 'got', T0 - 2 * DAY, 'a')
    p = reviewLine(p, 'got', T0 - DAY)
    p = reviewLine(p, 'shaky', T0)
    const q = reviewLine(undefined, 'missed', T0 + MIN, 'b')
    const s = practiceStats([p, q, undefined], T0 + 2 * MIN)
    expect(s).toMatchObject({ todayCount: 2, todayLines: 2, streakDays: 3, practisedToday: true, totalReviews: 4 })
  })
  it('keeps yesterday\'s streak alive until the day ends, and breaks on a gap', () => {
    const p = reviewLine(reviewLine(undefined, 'got', T0 - 3 * DAY, 'a'), 'got', T0 - DAY)
    expect(practiceStats([p], T0)).toMatchObject({ streakDays: 1, practisedToday: false, todayCount: 0 })
    expect(practiceStats([], T0).streakDays).toBe(0)
  })
  it('dayKey is local', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05')
  })
})
