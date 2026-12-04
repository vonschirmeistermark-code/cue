import type { Character, Line, Script } from './types'

const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

const touch = (s: Script, patch: Partial<Script>): Script => ({ ...s, ...patch, updatedAt: Date.now() })

export function lineCounts(s: Script): Map<string, number> {
  const m = new Map<string, number>()
  for (const l of s.lines) if (l.kind === 'speech' && l.characterId) m.set(l.characterId, (m.get(l.characterId) ?? 0) + 1)
  return m
}

export function sceneLines(s: Script, sceneId: string): Line[] {
  return s.lines.filter((l) => l.sceneId === sceneId)
}

export function characterName(s: Script, id?: string): string {
  return s.characters.find((c) => c.id === id)?.name ?? '?'
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]
    d[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j]
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return d[b.length]
}

/** Pairs of characters that are probably the same person: same name ignoring case, or an abbreviation. */
export function suggestMerges(s: Script): [Character, Character][] {
  const norm = (n: string) => n.toUpperCase().replace(/[^A-Z0-9À-Þ ]/g, '').trim()
  const out: [Character, Character][] = []
  const counts = lineCounts(s)
  const cs = [...s.characters].sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0))
  for (let i = 0; i < cs.length; i++)
    for (let j = i + 1; j < cs.length; j++) {
      const a = norm(cs[i].name)
      const b = norm(cs[j].name)
      if (!a || !b) continue
      const short = a.length < b.length ? a : b
      const long = a.length < b.length ? b : a
      const typo = short.length >= 4 && long.length - short.length <= 1 && editDistance(a, b) === 1
      const prefixed = long.endsWith(' ' + short) && long.split(' ').length === 2 && long.split(' ')[0].length <= 2
      if (a === b || typo || prefixed || (short.length >= 3 && long.startsWith(short) && !long.slice(short.length).startsWith(' ')))
        out.push([cs[i], cs[j]])
    }
  return out
}

export function mergeCharacters(s: Script, fromIds: string[], intoId: string): Script {
  const from = new Set(fromIds.filter((id) => id !== intoId))
  return touch(s, {
    characters: s.characters.filter((c) => !from.has(c.id)),
    lines: s.lines.map((l) => (l.characterId && from.has(l.characterId) ? { ...l, characterId: intoId } : l)),
  })
}

export function renameCharacter(s: Script, id: string, name: string): Script {
  return touch(s, { characters: s.characters.map((c) => (c.id === id ? { ...c, name } : c)) })
}

export function addCharacter(s: Script, name: string): { script: Script; id: string } {
  const id = uid('c')
  return { script: touch(s, { characters: [...s.characters, { id, name }] }), id }
}

/** Give a line to another character, or make it a stage direction (characterId = null). */
export function reassignLine(s: Script, lineId: string, characterId: string | null): Script {
  return touch(s, {
    lines: s.lines.map((l) => {
      if (l.id !== lineId) return l
      if (characterId === null) {
        const { characterId: _c, ...rest } = l
        void _c
        return { ...rest, kind: 'direction' as const }
      }
      return { ...l, kind: 'speech' as const, characterId }
    }),
  })
}

export function updateLine(s: Script, lineId: string, patch: Partial<Pick<Line, 'text' | 'note'>>): Script {
  return touch(s, { lines: s.lines.map((l) => (l.id === lineId ? { ...l, ...patch } : l)) })
}

/** Join a line onto the end of the previous line (fixes a speech that got split). */
export function joinWithPrevious(s: Script, lineId: string): Script {
  const i = s.lines.findIndex((l) => l.id === lineId)
  if (i <= 0) return s
  const prev = s.lines[i - 1]
  const cur = s.lines[i]
  const merged: Line = {
    ...prev,
    text: `${prev.text}\n${cur.text}`,
    inlineDirections: [...(prev.inlineDirections ?? []), ...(cur.inlineDirections ?? [])].filter(Boolean),
    note: [prev.note, cur.note].filter(Boolean).join('\n') || undefined,
  }
  if (!merged.inlineDirections?.length) delete merged.inlineDirections
  if (!merged.note) delete merged.note
  return touch(s, { lines: [...s.lines.slice(0, i - 1), merged, ...s.lines.slice(i + 1)] })
}

export function deleteLine(s: Script, lineId: string): Script {
  return touch(s, { lines: s.lines.filter((l) => l.id !== lineId) })
}

/** Start a new scene at this line; the line and everything after it in its scene move to the new scene. */
export function splitSceneAt(s: Script, lineId: string, title = 'New scene'): Script {
  const i = s.lines.findIndex((l) => l.id === lineId)
  if (i < 0) return s
  const sceneId = s.lines[i].sceneId
  if (i === 0 || s.lines[i - 1].sceneId !== sceneId) return s // already a scene start
  const id = uid('s')
  const si = s.scenes.findIndex((x) => x.id === sceneId)
  return touch(s, {
    scenes: [...s.scenes.slice(0, si + 1), { id, title }, ...s.scenes.slice(si + 1)],
    lines: s.lines.map((l, j) => (j >= i && l.sceneId === sceneId ? { ...l, sceneId: id } : l)),
  })
}

/** Remove a scene break: its lines join the scene before it. */
export function mergeSceneIntoPrevious(s: Script, sceneId: string): Script {
  const si = s.scenes.findIndex((x) => x.id === sceneId)
  if (si <= 0) return s
  const prevId = s.scenes[si - 1].id
  return touch(s, {
    scenes: s.scenes.filter((x) => x.id !== sceneId),
    lines: s.lines.map((l) => (l.sceneId === sceneId ? { ...l, sceneId: prevId } : l)),
  })
}

export function renameScene(s: Script, sceneId: string, title: string): Script {
  return touch(s, { scenes: s.scenes.map((x) => (x.id === sceneId ? { ...x, title } : x)) })
}
