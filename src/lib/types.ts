// Shared data model for Cue. Owned by the app thread; engines take plain inputs.

export type LineKind = 'speech' | 'direction'

export interface Character {
  id: string
  name: string
}

export interface Scene {
  id: string
  title: string
}

export interface Line {
  id: string
  kind: LineKind
  /** Set for speech lines. */
  characterId?: string
  /** Spoken text (speech) or the direction itself. Verse line breaks kept as \n. */
  text: string
  /** Inline stage directions pulled out of a speech, e.g. "aside". */
  inlineDirections?: string[]
  sceneId: string
  /** The actor's own notes on this line (blocking, intention, etc). */
  note?: string
}

export type SpeakerFormat = 'colon' | 'period' | 'ownline' | 'unknown'

export interface Script {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  characters: Character[]
  /** Ordered. Lines of a scene are contiguous and in scene order. */
  scenes: Scene[]
  lines: Line[]
  format: SpeakerFormat
  /** Where it came from, for writing notes back (e.g. a PDF path in the Mac app). */
  source?: { kind: 'paste' | 'txt' | 'pdf' | 'docx'; name?: string; path?: string }
}

export type Rating = 'got' | 'shaky' | 'missed'
