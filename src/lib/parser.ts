import type { Character, Line, Scene, SpeakerFormat } from './types'

export interface ParseResult {
  characters: Character[]
  scenes: Scene[]
  lines: Line[]
  format: SpeakerFormat
}

type Fmt = 'colon' | 'period' | 'ownline'

const NUM_WORDS = [
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth',
]
const ROMAN = /^[ivxlc]+$/i
const isNum = (s: string) => /^\d+[a-z]?$/i.test(s) || ROMAN.test(s) || NUM_WORDS.includes(s.toLowerCase())
const fmtNum = (s: string) =>
  /^\d/.test(s) ? s : ROMAN.test(s) ? s.toUpperCase() : s[0].toUpperCase() + s.slice(1).toLowerCase()

/** Words that look like names in mixed case but are usually just sentence starts. */
const NOT_NAMES = new Set(
  'no yes well oh o ay nay good what why so and but i ah alas come go here now then nor or yet the a an this that well note see beat pause silence blackout lights music scene act'.split(' '),
)

const NAME_WORD = /^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9'’\-.&]*$/
const TITLE_SMALL = new Set(['of', 'the', 'and', 'de', 'la', 'le', 'von', 'van', 'du', 'del'])

export function cleanName(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/[.:]+$/, '').trim()
}

function nameShape(s: string): boolean {
  if (!s || s.length > 32) return false
  const words = s.split(' ')
  if (words.length > 4) return false
  if (!words.every((w) => NAME_WORD.test(w))) return false
  if (words.length === 1 && ROMAN.test(s) && s.length > 1) return false // "II" etc.
  return true
}
const isAllCaps = (s: string) => /[A-ZÀ-Þ]/.test(s) && s === s.toUpperCase()
const isTitleCase = (s: string) =>
  s.split(' ').every((w) => /^[A-ZÀ-Þ0-9]/.test(w) || TITLE_SMALL.has(w)) && !NOT_NAMES.has(s.toLowerCase())

// ---------- headings ----------

interface Heading {
  act?: string
  scene?: string
  rest?: string
  label?: string
}

export function parseHeading(t: string): Heading | null {
  // A contents list ("Act Two, Scene Four (pp. 57-73)") is not a heading.
  if (/\(pp?\.\s*\d|\.{3,}\s*\d+$/i.test(t)) return null
  const solo = t.match(/^(?:the\s+)?(prologue|epilogue|induction|interlude)\.?$/i)
  if (solo) return { label: solo[1][0].toUpperCase() + solo[1].slice(1).toLowerCase() }
  const m = t.match(/^(act|scene)\s+([a-z0-9]+)\b\.?(.*)$/i)
  if (!m || !isNum(m[2])) return null
  const rest = m[3].replace(/^[\s.,:;\-–—]+/, '').trim()
  if (m[1].toLowerCase() === 'act') {
    const inner = rest ? parseHeading(rest) : null
    if (inner?.scene) return { act: fmtNum(m[2]), scene: inner.scene, rest: inner.rest }
    return { act: fmtNum(m[2]), rest: rest || undefined }
  }
  return { scene: fmtNum(m[2]), rest: rest || undefined }
}

// ---------- stage directions ----------

const DIRECTION_START = /^(enter|exit|exeunt|re-?enter|manet|flourish|alarums?|sennet|hautboys|they exit|lights (up|down|fade)|blackout|(a )?beat|(a )?(long )?pause|silence)\b(?![',’])/i
const DIRECTION_WHOLE = /^(the end|curtain|blackout|interval|intermission|fade (in|out)|end of (the )?(act|scene|play)\b.*)\.?$/i

export function isWholeDirection(t: string): boolean {
  return (
    /^\[[^\]]*\]\.?$/.test(t) ||
    /^\([^)]*\)\.?$/.test(t) ||
    /^_[^_]+_\.?$/.test(t) ||
    /^\*[^*]+\*\.?$/.test(t) ||
    DIRECTION_START.test(t) ||
    DIRECTION_WHOLE.test(t)
  )
}

/** Pull inline (…), […], _…_ and *…* out of spoken text. */
export function extractInline(t: string): { text: string; notes: string[] } {
  const notes: string[] = []
  let text = t.replace(/\s*[[(]([^\])]*)[\])]\s*/g, (_m, inner: string) => {
    const n = inner.trim().replace(/\.$/, '')
    if (n) notes.push(n)
    return ' '
  })
  text = text.replace(/(^|\s)[_*]([^_*]+)[_*](?=\s|$|[.,;:!?])/g, (_m, pre: string, inner: string) => {
    notes.push(inner.trim())
    return pre
  })
  return { text: text.replace(/[ \t]+/g, ' ').trim(), notes }
}

// ---------- speaker candidates ----------

interface Cand {
  fmt: Fmt
  name: string
  paren?: string
  rest: string
}

function candidates(t: string, prevBlank: boolean): Cand[] {
  const out: Cand[] = []
  const colon = t.match(/^([^:()[\]]{1,40}?)\s*(?:[([]([^)\]]*)[)\]])?\s*:\s*(.*)$/)
  if (colon) {
    const name = cleanName(colon[1])
    if (nameShape(name) && (isAllCaps(name) || isTitleCase(name)) && !/^\d/.test(name))
      out.push({ fmt: 'colon', name, paren: colon[2], rest: colon[3] })
  }
  const period = t.match(/^([A-Za-zÀ-ÿ][^.()[\]:]{0,39}?)\s*(?:[([]([^)\]]*)[)\]])?\s*\.\s+(\S.*)$/)
  if (period) {
    const name = cleanName(period[1])
    if (nameShape(name) && (isAllCaps(name) || isTitleCase(name)))
      out.push({ fmt: 'period', name, paren: period[2], rest: period[3] })
  }
  if (prevBlank) {
    const own = t.match(/^([^()[\]]{2,40}?)\s*(?:[([]([^)\]]*)[)\]])?\s*([.:])?$/)
    if (own) {
      const name = cleanName(own[1])
      if (nameShape(name) && name.replace(/[^A-Za-zÀ-ÿ]/g, '').length >= 2) {
        if (isAllCaps(name) || (own[3] && isTitleCase(name))) out.push({ fmt: 'ownline', name, paren: own[2], rest: '' })
      }
    }
  }
  return out
}

// ---------- main ----------

export function parseScript(input: string): ParseResult {
  const rawLines = input.replace(/\r\n?/g, '\n').replace(/ /g, ' ').split('\n')
  const raw = rawLines.map((l) => l.trim())
  // Indented lines (hanging-indent layouts, OCR output) are wrapped speech or stage directions, never a new speaker's line start.
  const indented = rawLines.map((l) => /^(\t| {2,})\S/.test(l))

  // Pass 1: count candidate speaker names per format.
  const counts = new Map<string, number>() // `${fmt}|${name}`
  const fmtTotals: Record<Fmt, number> = { colon: 0, period: 0, ownline: 0 }
  raw.forEach((t, i) => {
    if (!t || parseHeading(t) || isWholeDirection(t)) return
    const prevBlank = i === 0 || raw[i - 1] === '' || !!parseHeading(raw[i - 1]) || isWholeDirection(raw[i - 1])
    for (const c of candidates(t, prevBlank)) {
      const k = `${c.fmt}|${c.name}`
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }
  })
  // A format's score counts names that occur at least twice (real speakers repeat).
  for (const [k, n] of counts) {
    const fmt = k.split('|')[0] as Fmt
    if (n >= 2) fmtTotals[fmt] += n
  }
  const ranked = (Object.keys(fmtTotals) as Fmt[]).sort((a, b) => fmtTotals[b] - fmtTotals[a])
  const dominant: Fmt | null = fmtTotals[ranked[0]] > 0 ? ranked[0] : null
  const allNames = new Set([...counts.keys()].filter((k) => k.startsWith(`${dominant}|`)).map((k) => k.split('|')[1].toUpperCase()))

  const accept = (c: Cand): boolean => {
    const n = counts.get(`${c.fmt}|${c.name}`) ?? 0
    if (c.fmt === dominant) {
      // A one-off shouted line ("MINE. IT IS MINE.") isn't a new character.
      if (c.fmt === 'period' && n === 1 && (c.name.split(' ').length >= 3 || (isAllCaps(c.rest) && /[A-Z]{2}/.test(c.rest)))) return false
      return isAllCaps(c.name) || n >= 2 || c.fmt !== 'period'
    }
    // Non-dominant formats: only all-caps names that are also known speakers.
    return isAllCaps(c.name) && (allNames.has(c.name.toUpperCase()) || dominant === null || n >= 2)
  }
  const order: Fmt[] = dominant ? [dominant, ...ranked.filter((f) => f !== dominant)] : ranked
  // All-caps names that clearly speak, longest first, for the layout rules below.
  const knownCaps = [...counts.entries()]
    .filter(([k, n]) => k.startsWith(`${dominant}|`) && n >= 2 && isAllCaps(k.split('|')[1]))
    .map(([k]) => k.split('|')[1])
    .sort((a, b) => b.length - a.length)
  const inlineFmt = dominant === 'colon' || dominant === 'period'
  const leadingName = (t: string) => knownCaps.find((n) => t.startsWith(n + ' ') && t.length > n.length + 1)
  const lens = raw.filter(Boolean).map((t) => t.length).sort((a, b) => a - b)
  const fullLen = lens[Math.floor(lens.length * 0.9)] ?? 60
  const isShort = (t: string) => t.length < fullLen * 0.78
  const TERMINAL = /[.!?…:;—–-]["'”’)\]]*$/

  // Pass 2: build lines.
  const characters: Character[] = []
  const charByName = new Map<string, string>()
  const scenes: (Scene & { actOnly?: boolean; act?: string })[] = []
  const lines: Line[] = []
  let lineSeq = 0
  let sceneSeq = 0
  let currentAct: string | undefined
  let hadHeading = false

  const charId = (name: string) => {
    let id = charByName.get(name)
    if (!id) {
      id = `c${characters.length + 1}`
      charByName.set(name, id)
      characters.push({ id, name })
    }
    return id
  }
  const newScene = (title: string, extra: { actOnly?: boolean } = {}) => {
    const s = { id: `s${++sceneSeq}`, title, ...extra }
    scenes.push(s)
    return s
  }
  const currentScene = () => scenes[scenes.length - 1] ?? newScene('Opening')

  let speaker: string | null = null // character id while a speech is open
  let buf: string[] = []
  let notes: string[] = []
  let awaitingText = false
  let loose: string[] = [] // unattributed text, becomes a direction
  let bracket: string[] | null = null // multi-line bracketed direction
  let dir: string[] | null = null // unbracketed stage direction spanning lines (e.g. indented italics)

  const push = (l: Omit<Line, 'id' | 'sceneId'>) => {
    lines.push({ id: `l${++lineSeq}`, sceneId: currentScene().id, ...l })
  }
  const flushLoose = () => {
    if (loose.length) push({ kind: 'direction', text: loose.join('\n') })
    loose = []
  }
  const flushSpeech = () => {
    if (speaker) {
      const text = buf.join('\n').trim()
      if (text) push({ kind: 'speech', characterId: speaker, text, ...(notes.length ? { inlineDirections: notes } : {}) })
      else if (notes.length) {
        const who = characters.find((c) => c.id === speaker)?.name
        push({ kind: 'direction', text: `${who}: ${notes.join('; ')}` })
      }
    }
    buf = []
    notes = []
  }
  const flushDir = () => {
    if (dir?.length) push({ kind: 'direction', text: dir.join(' ') })
    dir = null
  }
  const flushAll = () => {
    flushDir()
    flushSpeech()
    flushLoose()
  }

  raw.forEach((t, i) => {
    if (bracket) {
      bracket.push(t)
      if (/[\])]\.?$/.test(t)) {
        push({ kind: 'direction', text: bracket.join(' ').replace(/^[[(]|[\])]\.?$/g, '').trim() })
        bracket = null
      }
      return
    }
    if (!t) {
      if (awaitingText) return
      flushAll()
      speaker = null
      return
    }
    const heading = parseHeading(t)
    if (heading) {
      flushAll()
      speaker = null
      awaitingText = false
      hadHeading = true
      if (heading.label) {
        newScene(heading.label)
        return
      }
      if (heading.act && !heading.scene) {
        currentAct = heading.act
        newScene(`Act ${heading.act}${heading.rest ? ` — ${heading.rest.replace(/\.$/, '')}` : ''}`, { actOnly: true })
        return
      }
      if (heading.act) currentAct = heading.act
      const title = `${currentAct ? `Act ${currentAct}, ` : ''}Scene ${heading.scene}${heading.rest ? ` — ${heading.rest.replace(/\.$/, '')}` : ''}`
      const cur = scenes[scenes.length - 1]
      if (cur?.actOnly && !lines.some((l) => l.sceneId === cur.id)) {
        cur.title = title
        cur.actOnly = false
      } else newScene(title)
      return
    }
    if (/^[[(]/.test(t) && !/[\])]/.test(t) && raw.slice(i + 1, i + 7).some((x) => /[\])]/.test(x))) {
      // Direction spanning several lines.
      flushSpeech()
      flushLoose()
      bracket = [t]
      return
    }
    if (isWholeDirection(t)) {
      if (awaitingText && /^[[(]/.test(t)) {
        // "(scornfully)" right under a name: a parenthetical for the speech.
        notes.push(t.replace(/^[[(]|[\])]\.?$/g, '').trim())
        return
      }
      flushSpeech()
      flushLoose()
      push({ kind: 'direction', text: t.replace(/^[[(_*]|[\])_*]\.?$/g, '').trim() })
      awaitingText = false
      return // speaker kept: following verse resumes the same speech
    }
    const prevBlank = i === 0 || raw[i - 1] === '' || !!parseHeading(raw[i - 1]) || isWholeDirection(raw[i - 1])
    const cands = candidates(t, prevBlank).filter(accept)
    const c = order.map((f) => cands.find((x) => x.fmt === f)).find(Boolean)
    // An own-line name must be followed by something to say.
    const ownOk = c?.fmt !== 'ownline' || raw.slice(i + 1).some((x) => x !== '')
    if (c && ownOk && !(awaitingText && c.fmt === 'ownline')) {
      flushAll()
      speaker = charId(c.name)
      if (c.paren) notes.push(c.paren.trim())
      const rest = c.rest.trim()
      awaitingText = !rest
      if (rest) {
        const ex = extractInline(rest)
        notes.push(...ex.notes)
        if (ex.text) buf.push(ex.text)
      }
      return
    }
    awaitingText = false
    if (inlineFmt && !c) {
      const name = leadingName(t)
      const after = name ? t.slice(name.length + 1) : ''
      const prev = raw[i - 1] ?? ''
      const prevEnds = !prev || TERMINAL.test(prev) || !!parseHeading(prev)
      // "DANI I'm not dressing it." is a speaker line whose full stop OCR dropped.
      if (name && !indented[i] && !dir && /^[A-Z]/.test(after) && !/^[A-Z]{2,}\b/.test(after) && prevEnds) {
        flushAll()
        speaker = charId(name)
        const ex = extractInline(after)
        notes.push(...ex.notes)
        if (ex.text) buf.push(ex.text)
        return
      }
      if (dir) {
        // Keep going while the direction is indented or mid-sentence.
        if (indented[i] || !TERMINAL.test(dir[dir.length - 1])) {
          dir.push(t)
          return
        }
        flushDir()
      }
      // "HELEN looks to LUKE." A name then a lowercase verb is a stage direction.
      const nameLed = !!name && /^[a-z]/.test(after) && prevEnds
      // An indented line that starts a new sentence after a finished line is a direction in hanging-indent layouts.
      // A short previous line means this one didn't wrap; verse (short first line) keeps its indented lines.
      const verse = buf.length >= 2 && isShort(buf[0])
      const indentLed = indented[i] && /^[A-Z"“'‘(]/.test(t) && prevEnds && isShort(prev) && !verse && (buf.length > 0 || loose.length > 0)
      if (nameLed || indentLed) {
        flushSpeech()
        flushLoose()
        dir = [t]
        return
      }
    }
    if (speaker) {
      const ex = extractInline(t)
      notes.push(...ex.notes)
      if (ex.text) buf.push(ex.text)
    } else loose.push(t)
  })
  if (bracket) push({ kind: 'direction', text: (bracket as string[]).join(' ') })
  flushAll()

  // Drop empty scenes, name the lone scene if there were no headings.
  // Preamble with no speeches (title, cast notes) joins the first real scene.
  if (scenes.length > 1 && !lines.some((l) => l.sceneId === scenes[0].id && l.kind === 'speech')) {
    for (const l of lines) if (l.sceneId === scenes[0].id) l.sceneId = scenes[1].id
  }
  const used = new Set(lines.map((l) => l.sceneId))
  let outScenes = scenes.filter((s) => used.has(s.id)).map(({ id, title }) => ({ id, title }))
  if (!hadHeading && outScenes.length === 1) outScenes[0].title = 'Whole script'
  if (outScenes.length === 0) outScenes = [{ id: 's1', title: 'Whole script' }]

  return { characters, scenes: outScenes, lines, format: dominant ?? 'unknown' }
}
