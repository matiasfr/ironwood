// One score for Web Audio and the offline PCM fallback. Durations in
// seconds, frequencies in Hz. Keep the three mixer buses independent.
export type Channel = 'controls' | 'train' | 'whistle'
export type Note = [delay: number, span: number, from: number, to: number, gain: number, noise?: boolean]
const clip = (channel: Channel, ...notes: Note[]) => ({ channel, notes })
const clang = (at: number, force: number): Note[] => [
  [at, .105, 1500, 400, force * .7, true], [at, .14, 164, 70, force * .4],
  [at, .085, 820, 630, force * .18], [at, .08, 4000, 1800, force * .36, true],
]
const whistle = (hz: number): Note[] => [[.26, 1.26, hz * .94, hz, .095], [.287, 1.1, hz * 1.94, hz * 2, .028]]

export const score = {
  lever: clip('controls', ...clang(0, .7), ...clang(.105, 1), [.1, .41, 1380, 1330, .07]),
  track: clip('controls', ...clang(0, .57), ...clang(.047, .27)),
  switch: clip('controls', ...clang(0, .33)),
  whistle: clip('whistle', ...whistle(513), ...whistle(654), ...whistle(768), [.26, .7, 1510, 1800, .06, true]),
  bell: clip('whistle', [.07, 1.1, 840, 840, .13], [.07, .86, 1260, 1260, .06]),
  release: clip('train', [.13, .71, 2100, 750, .26, true]),
  brake: clip('train', [0, .72, 3100, 1400, .27, true]),
  timber: clip('train', [0, .17, 256, 96, .27], [.006, .086, 980, 310, .32, true],
    [.07, .13, 344, 196, .115], [.085, .09, 820, 265, .15, true]),
  wheels: clip('train', [0, .095, 168, 70, .16], [.014, .065, 1800, 460, .18, true], [.097, .089, 305, 85, .12]),
  chuff: clip('train', [0, .33, 760, 209, .35, true], [0, .215, 1790, 1200, .11, true]),
}
export type SoundName = keyof typeof score
