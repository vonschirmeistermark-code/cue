// Auto-casting: guess each character's gender, age and tone from the script, then give
// each one the best-fitting free voice, keeping voices distinct within a scene.
import { NEURAL_VOICES, type Accent, type Age, type Gender, type NeuralVoice, type Tone } from './catalog'

export interface CastCharacter {
  id: string
  name: string
}
export interface CastLine {
  kind: 'speech' | 'direction'
  characterId?: string
  text: string
  sceneId: string
}

export interface CharacterTraits {
  gender?: Gender
  age?: Age
  tone?: Tone
  /** Why we guessed what we did, for a tooltip. */
  reasons: string[]
}

const W = (s: string) => new Set(s.split(/\s+/))
const FEMALE_WORDS = W(
  'lady queen princess duchess countess mistress madam madame mrs miss ms dame nurse maid maiden woman girl wife widow mother mum mom sister daughter aunt grandmother granny gran nun abbess witch fairy goddess bride lass hostess actress waitress empress baroness',
)
const MALE_WORDS = W(
  'lord king prince duke earl count sir mr master man boy husband father dad son brother uncle grandfather grandad friar priest bishop cardinal monk soldier captain sergeant general emperor baron knight squire lad gentleman porter waiter butler footman watchman',
)
const OLD_WORDS = W('old elder elderly aged ancient grandmother grandfather granny gran grandad widow nurse friar abbess bishop cardinal father mother hermit')
const YOUNG_WORDS = W('young boy girl child kid lad lass page maid maiden youth son daughter student pupil baby little junior prince princess fairy sprite')
const COMIC_WORDS = W('fool clown jester porter gravedigger drunk servant bottom nurse puck mechanical sexton peasant rustic')
const STERN_WORDS = W('king captain general sergeant judge officer guard soldier ghost witch villain duke emperor headmaster headmistress')
const GRAND_WORDS = W('queen king emperor empress lord lady duke duchess prince princess god goddess oracle prologue chorus narrator')
const WARM_WORDS = W('mother father nurse friend friar sister brother aunt uncle')

// A short list of common first names in school productions. Unknown names fall back to spelling hints.
const FEMALE_NAMES = W(
  'juliet ophelia gertrude rosalind viola olivia hermia helena titania hippolyta portia beatrice hero cordelia goneril regan desdemona emilia bianca katherina kate miranda perdita hermione paulina imogen celia audrey phebe jessica nerissa cleopatra charmian iras lavinia tamora juno iris ceres mariana isabella marina thaisa elizabeth mary anne margaret alice jane emily sarah emma lucy grace ella sophie hannah chloe amy laura rachel annie dorothy wendy elphaba glinda eliza nancy cosette fantine eponine matilda sandy rizzo dolly maria belle ariel lily rose ruby',
)
const MALE_NAMES = W(
  'hamlet claudius polonius laertes horatio romeo mercutio benvolio tybalt capulet montague lysander demetrius oberon theseus egeus bottom quince flute snout snug starveling puck macbeth banquo duncan malcolm macduff lennox ross fleance othello iago cassio roderigo brabantio lear gloucester edgar edmund kent albany cornwall prospero ariel caliban ferdinand antonio sebastian gonzalo stephano trinculo shylock bassanio gratiano lorenzo benedick claudio leonato orsino malvolio toby andrew feste petruchio lucentio brutus cassius antony caesar octavius john james david michael peter paul tom thomas william jack harry george charles oliver jacob sam samuel ben daniel matthew joseph adam chris mark luke henry edward richard arthur fred frank willy biff happy scrooge fagin oliver javert valjean marius tevye danny kenickie',
)

const tokens = (s: string) => s.toLowerCase().replace(/[^a-z' ]+/g, ' ').split(/\s+/).filter(Boolean)

export function guessFromName(name: string): CharacterTraits {
  const t: CharacterTraits = { reasons: [] }
  const words = tokens(name)
  for (const w of words) {
    if (!t.gender && (FEMALE_WORDS.has(w) || MALE_WORDS.has(w))) {
      t.gender = FEMALE_WORDS.has(w) ? 'female' : 'male'
      t.reasons.push(`"${w}" in name`)
    }
    if (!t.age && OLD_WORDS.has(w)) t.age = 'old'
    if (!t.age && YOUNG_WORDS.has(w)) t.age = 'young'
    if (!t.tone && COMIC_WORDS.has(w)) t.tone = 'comic'
    if (!t.tone && GRAND_WORDS.has(w)) t.tone = 'grand'
    if (!t.tone && STERN_WORDS.has(w)) t.tone = 'stern'
    if (!t.tone && WARM_WORDS.has(w)) t.tone = 'warm'
  }
  if (!t.gender) {
    for (const w of words) {
      if (FEMALE_NAMES.has(w) || MALE_NAMES.has(w)) {
        t.gender = FEMALE_NAMES.has(w) ? 'female' : 'male'
        t.reasons.push('name')
        break
      }
    }
  }
  if (!t.tone && words.some((w) => w === 'bottom' || w === 'puck')) t.tone = 'comic'
  return t
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Count he/him/his vs she/her near the character's name in stage directions and in how others describe them. */
function pronounVotes(name: string, lines: CastLine[]): { f: number; m: number; old: number; young: number } {
  const first = tokens(name).filter((w) => !FEMALE_WORDS.has(w) && !MALE_WORDS.has(w))[0] ?? tokens(name)[0]
  const votes = { f: 0, m: 0, old: 0, young: 0 }
  if (!first) return votes
  const nameRe = new RegExp(`\\b${escapeRe(first)}\\b`, 'i')
  for (const l of lines) {
    if (l.kind !== 'direction' || !nameRe.test(l.text)) continue
    // Look at the text after the name, up to the next capitalised name or the end.
    const after = l.text.slice(l.text.search(nameRe)).toLowerCase()
    const window = after.split(/[.;]/)[0] + ' ' + (after.split(/[.;]/)[1] ?? '')
    const ws = tokens(window)
    votes.f += ws.filter((w) => w === 'she' || w === 'her' || w === 'herself').length
    votes.m += ws.filter((w) => w === 'he' || w === 'him' || w === 'his' || w === 'himself').length
    votes.old += ws.filter((w) => w === 'old' || w === 'elderly' || w === 'aged' || w === 'hobbles').length
    votes.young += ws.filter((w) => w === 'young' || w === 'child' || w === 'skips' || w === 'giggles').length
  }
  return votes
}

/** Guess a character's traits from their name and the script's stage directions. */
export function guessTraits(character: CastCharacter, lines: CastLine[]): CharacterTraits {
  const t = guessFromName(character.name)
  const v = pronounVotes(character.name, lines)
  if (!t.gender && v.f + v.m > 0 && v.f !== v.m) {
    t.gender = v.f > v.m ? 'female' : 'male'
    t.reasons.push('stage directions')
  }
  if (!t.age && v.old + v.young > 0) t.age = v.old >= v.young ? 'old' : 'young'
  if (!t.tone) {
    // Lots of exclamations and short lines reads as comic/bright; long speeches as grand.
    const mine = lines.filter((l) => l.kind === 'speech' && l.characterId === character.id)
    if (mine.length) {
      const words = mine.reduce((n, l) => n + l.text.split(/\s+/).length, 0) / mine.length
      const bangs = mine.filter((l) => /!/.test(l.text)).length / mine.length
      if (words > 40) t.tone = 'grand'
      else if (bangs > 0.4) t.tone = 'bright'
    }
  }
  return t
}

export interface CastOptions {
  /** Characters the actor plays: not given a voice. */
  exclude?: string[]
  /** Manual picks (characterId -> voice id); kept as-is and never given to anyone else in their scenes. */
  overrides?: Record<string, string>
  /** Preferred accent. Default 'british'. */
  accent?: Accent
  voices?: readonly NeuralVoice[]
}

export function scoreVoice(v: NeuralVoice, t: CharacterTraits, accent: Accent): number {
  let s = v.quality * 0.3
  if (t.gender) s += v.gender === t.gender ? 10 : -20
  if (t.age) s += v.age === t.age ? 4 : v.age === 'adult' || t.age === 'adult' ? 1 : -2
  if (t.tone) s += v.tone === t.tone ? 3 : 0
  if (v.accent === accent) s += 2.5
  return s
}

export interface Casting {
  /** characterId -> voice id (Kokoro id, e.g. "bf_emma") */
  voices: Record<string, string>
  traits: Record<string, CharacterTraits>
}

/**
 * Give every (non-excluded) speaking character a voice. Characters with the most lines pick first.
 * A voice is reused only when every voice is already taken by someone sharing a scene with this character.
 */
export function castVoices(characters: CastCharacter[], lines: CastLine[], opts: CastOptions = {}): Casting {
  const pool = opts.voices ?? NEURAL_VOICES
  const accent = opts.accent ?? 'british'
  const exclude = new Set(opts.exclude ?? [])
  const overrides = opts.overrides ?? {}

  const lineCount = new Map<string, number>()
  const scenesOf = new Map<string, Set<string>>()
  for (const l of lines) {
    if (l.kind !== 'speech' || !l.characterId) continue
    lineCount.set(l.characterId, (lineCount.get(l.characterId) ?? 0) + 1)
    if (!scenesOf.has(l.characterId)) scenesOf.set(l.characterId, new Set())
    scenesOf.get(l.characterId)!.add(l.sceneId)
  }
  const shareScene = (a: string, b: string) => {
    const sa = scenesOf.get(a)
    const sb = scenesOf.get(b)
    if (!sa || !sb) return false
    for (const s of sa) if (sb.has(s)) return true
    return false
  }

  const traits: Record<string, CharacterTraits> = {}
  const voices: Record<string, string> = {}
  const users = new Map<string, string[]>() // voice id -> characters using it
  const take = (cid: string, vid: string) => {
    voices[cid] = vid
    users.set(vid, [...(users.get(vid) ?? []), cid])
  }

  const order = characters
    .filter((c) => !exclude.has(c.id))
    .sort((a, b) => (lineCount.get(b.id) ?? 0) - (lineCount.get(a.id) ?? 0) || a.name.localeCompare(b.name))

  for (const c of order) traits[c.id] = guessTraits(c, lines)
  for (const c of order) if (overrides[c.id]) take(c.id, overrides[c.id].replace(/^kokoro:/, ''))

  for (const c of order) {
    if (voices[c.id]) continue
    const t = traits[c.id]
    const ranked = [...pool].sort((a, b) => scoreVoice(b, t, accent) - scoreVoice(a, t, accent))
    const free = ranked.find((v) => !users.has(v.id))
    const noClash = ranked.find((v) => !(users.get(v.id) ?? []).some((o) => shareScene(o, c.id)))
    take(c.id, (free && (!noClash || scoreVoice(free, t, accent) >= scoreVoice(noClash, t, accent) - 6) ? free : noClash ?? free ?? ranked[0]).id)
  }
  return { voices, traits }
}

/** Other good voices for one character, best first, for the one-tap swap. */
export function alternativesFor(traits: CharacterTraits, opts: { accent?: Accent; voices?: readonly NeuralVoice[] } = {}): NeuralVoice[] {
  const accent = opts.accent ?? 'british'
  return [...(opts.voices ?? NEURAL_VOICES)].sort((a, b) => scoreVoice(b, traits, accent) - scoreVoice(a, traits, accent))
}
