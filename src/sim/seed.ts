// FNV-1a over the same ordered UTF-16 code units on every host.
export function fingerprint(value: unknown): string {
  const json = JSON.stringify(value)
  let hash = 2166136261
  for (let i = 0; i < json.length; i++) hash = Math.imul(hash ^ json.charCodeAt(i), 16777619)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function stream(seed: number, name: string) {
  return parseInt(fingerprint(['ironwood/1', seed, name]), 16) || 1
}

// xorshift32 v1. Cosmetic streams never share state with a run.
export function next(state: number) {
  state ^= state << 13
  state ^= state >>> 17
  return (state ^ (state << 5)) >>> 0
}
