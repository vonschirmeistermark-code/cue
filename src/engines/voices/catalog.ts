// The free Kokoro voices Cue uses, each tagged with simple attributes for auto-casting.
// Kokoro-82M is Apache-2.0 and runs locally; ids are Kokoro's own voice names.

export type Gender = 'female' | 'male'
export type Age = 'young' | 'adult' | 'old'
export type Tone = 'warm' | 'stern' | 'comic' | 'bright' | 'calm' | 'grand'
export type Accent = 'british' | 'american'

export interface NeuralVoice {
  id: string
  name: string
  gender: Gender
  age: Age
  tone: Tone
  accent: Accent
  /** Rough quality rank from Kokoro's own grades; higher is better. Used to break ties. */
  quality: number
}

export const NEURAL_VOICES: readonly NeuralVoice[] = [
  // British
  { id: 'bf_emma', name: 'Emma', gender: 'female', age: 'adult', tone: 'warm', accent: 'british', quality: 8 },
  { id: 'bf_isabella', name: 'Isabella', gender: 'female', age: 'adult', tone: 'grand', accent: 'british', quality: 7 },
  { id: 'bf_alice', name: 'Alice', gender: 'female', age: 'young', tone: 'bright', accent: 'british', quality: 5 },
  { id: 'bf_lily', name: 'Lily', gender: 'female', age: 'young', tone: 'calm', accent: 'british', quality: 5 },
  { id: 'bm_george', name: 'George', gender: 'male', age: 'old', tone: 'grand', accent: 'british', quality: 7 },
  { id: 'bm_fable', name: 'Fable', gender: 'male', age: 'adult', tone: 'warm', accent: 'british', quality: 7 },
  { id: 'bm_lewis', name: 'Lewis', gender: 'male', age: 'adult', tone: 'stern', accent: 'british', quality: 5 },
  { id: 'bm_daniel', name: 'Daniel', gender: 'male', age: 'young', tone: 'calm', accent: 'british', quality: 5 },
  // American
  { id: 'af_heart', name: 'Heart', gender: 'female', age: 'adult', tone: 'warm', accent: 'american', quality: 10 },
  { id: 'af_bella', name: 'Bella', gender: 'female', age: 'young', tone: 'bright', accent: 'american', quality: 9 },
  { id: 'af_nicole', name: 'Nicole', gender: 'female', age: 'adult', tone: 'calm', accent: 'american', quality: 7 },
  { id: 'af_sarah', name: 'Sarah', gender: 'female', age: 'adult', tone: 'stern', accent: 'american', quality: 6 },
  { id: 'af_kore', name: 'Kore', gender: 'female', age: 'old', tone: 'grand', accent: 'american', quality: 6 },
  { id: 'af_aoede', name: 'Aoede', gender: 'female', age: 'young', tone: 'comic', accent: 'american', quality: 6 },
  { id: 'am_michael', name: 'Michael', gender: 'male', age: 'adult', tone: 'warm', accent: 'american', quality: 6 },
  { id: 'am_fenrir', name: 'Fenrir', gender: 'male', age: 'adult', tone: 'stern', accent: 'american', quality: 6 },
  { id: 'am_puck', name: 'Puck', gender: 'male', age: 'young', tone: 'comic', accent: 'american', quality: 6 },
  { id: 'am_santa', name: 'Santa', gender: 'male', age: 'old', tone: 'comic', accent: 'american', quality: 3 },
  { id: 'am_onyx', name: 'Onyx', gender: 'male', age: 'old', tone: 'stern', accent: 'american', quality: 3 },
  { id: 'am_echo', name: 'Echo', gender: 'male', age: 'young', tone: 'bright', accent: 'american', quality: 3 },
]

export const NEURAL_PREFIX = 'kokoro:'
export const neuralVoiceById = (id: string) => NEURAL_VOICES.find((v) => v.id === id || NEURAL_PREFIX + v.id === id)

/** "Emma · British woman, warm" */
export function describeVoice(v: NeuralVoice): string {
  const who =
    v.age === 'young' ? (v.gender === 'female' ? 'young woman' : 'young man') : v.age === 'old' ? (v.gender === 'female' ? 'older woman' : 'older man') : v.gender === 'female' ? 'woman' : 'man'
  return `${v.name} · ${v.accent === 'british' ? 'British' : 'American'} ${who}, ${v.tone}`
}
