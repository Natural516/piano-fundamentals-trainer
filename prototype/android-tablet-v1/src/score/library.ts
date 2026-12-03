import { registerPlugin } from '@capacitor/core'
import { parseMidi } from './midi'
import { parseMusicXml, safeMusicXml } from './musicxml'
import { buildClock, requireScore, type Score } from './model'

export interface Work {
  id: string
  filename: string
  format: string
  title: string
  composer: string
  seconds: number
  importedAt: number
  position?: number
  settings?: Record<string, unknown>
}

interface Candidate {
  token?: string
  filename: string
  format: string
  error?: string
}

const bridge = registerPlugin<{
  list(): Promise<{ items: Work[] }>
  pick(): Promise<{ items: Candidate[] }>
  read(args: { id?: string; token?: string }): Promise<{ data: string }>
  finish(args: { token: string; data?: Partial<Work> }): Promise<Work>
  update(args: { id: string; data: Partial<Work> }): Promise<Work>
  remove(args: { id: string }): Promise<void>
  exportOriginal(args: { id: string }): Promise<{ exported: boolean }>
}>('ScoreLibrary')

function decode(data: string, format: string): { score: Score; xml?: string } {
  const binary = atob(data)
  const bytes = Uint8Array.from(binary, value => value.charCodeAt(0))
  if (format === 'mid' || format === 'midi') return { score: parseMidi(bytes) }
  const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8'
  const xml = safeMusicXml(new TextDecoder(encoding, { fatal: true }).decode(bytes))
  return { score: parseMusicXml(xml), xml }
}

export const scoreLibrary = {
  async list() { return (await bridge.list()).items },
  async load(work: Work) { return decode((await bridge.read({ id: work.id })).data, work.format) },
  async import(progress: (done: number, total: number) => void) {
    const { items } = await bridge.pick()
    const results: Array<{ filename: string; work?: Work; error?: string }> = []
    for (const item of items) {
      const token = item.token
      if (!token) results.push({ filename: item.filename, error: item.error })
      else {
        try {
          const { score } = decode((await bridge.read({ token })).data, item.format)
          const seconds = buildClock(score).secondsAt(score.duration)
          requireScore(Number.isFinite(seconds) && seconds <= 24 * 3600, 'tooComplex')
          const work = await bridge.finish({ token, data: {
            title: score.title.trim() || item.filename.replace(/\.[^.]+$/, ''),
            composer: score.composer,
            seconds
          } })
          results.push({ filename: item.filename, work })
        } catch (error) {
          await bridge.finish({ token }).catch(() => undefined)
          results.push({ filename: item.filename, error: error instanceof Error && error.name === 'ScoreInputError'
            ? (error as import('./model').ScoreInputError).code
            : error instanceof Error ? error.message : 'storage' })
        }
      }
      progress(results.length, items.length)
    }
    return results
  },
  update(id: string, data: Partial<Work>) { return bridge.update({ id, data }) },
  remove(id: string) { return bridge.remove({ id }) },
  exportOriginal(id: string) { return bridge.exportOriginal({ id }) }
}
