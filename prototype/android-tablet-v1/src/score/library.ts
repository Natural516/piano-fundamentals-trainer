import type { Raster, Reading, Shelf, Stroke } from "./paper"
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
  openedAt?: number
  favorite?: boolean
  pages?: number
  reading?: Reading & { wide?:boolean }
  position?: number
  settings?: Record<string, unknown>
}

export function workTitle(work:Work) {
  return work.format==='pdf'&&work.title===work.filename.replace(/\.pdf$/i,'')?work.title.replace(/_+/g,' '):work.title
}

interface Candidate {
  token?: string
  existingId?: string
  filename: string
  format: string
  error?: string
}

const bridge = registerPlugin<{
  list(): Promise<{ items: Work[]; shelves?: Shelf[] }>
  organize(args: { shelves:Shelf[] }): Promise<void>
  setLibraryBrowsing(args:{enabled:boolean}):Promise<void>
  pdfPage(args:{id:string; page:number; size:'cover'|'page'|'detail'}):Promise<Raster>
  pdfInk(args:{id:string; page:number; strokes?:Stroke[]}):Promise<{strokes?:Stroke[]}>
  pick(): Promise<{ items: Candidate[] }>
  read(args: { id?: string; token?: string }): Promise<{ data: string }>
  finish(args: { token: string; data?: Partial<Work> }): Promise<Work>
  update(args: { id: string; data: Partial<Work> & {opened?:boolean} }): Promise<Work>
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
  async list() {
    const {items,shelves=[]}=await bridge.list()
    const ids=new Set(items.map(x=>x.id))
    return {items,shelves:shelves.map(s=>({...s,ids:s.ids.filter(id=>ids.has(id))}))}
  },
  organize(shelves:Shelf[]) {return bridge.organize({shelves})},
  setLibraryBrowsing(enabled:boolean) {return bridge.setLibraryBrowsing({enabled})},
  page(id:string,page:number,size:'cover'|'page'|'detail') {return bridge.pdfPage({id,page,size})},
  ink(id:string,page:number,strokes?:Stroke[]) {return bridge.pdfInk({id,page,strokes})},
  async load(work: Work) { return decode((await bridge.read({ id: work.id })).data, work.format) },
  async import(progress: (done: number, total: number) => void) {
    const { items } = await bridge.pick()
    const results: Array<{ filename: string; work?: Work; error?: string; existingId?: string }> = []
    for (const item of items) {
      const token = item.token
      if (!token) results.push({ filename: item.filename, error: item.error, existingId: item.existingId })
      else {
        try {
          const title = item.filename.replace(/\.[^.]+$/, '')
          let metadata: Partial<Work>
          if (item.format === 'pdf') {
            metadata = { title: title.replace(/_+/g,' ').trim() || item.filename }
          } else {
            const { score } = decode((await bridge.read({ token })).data, item.format)
            const seconds = buildClock(score).secondsAt(score.duration)
            requireScore(Number.isFinite(seconds) && seconds <= 24 * 3600, 'tooComplex')
            metadata = { title: score.title.trim() || title, composer: score.composer, seconds }
          }
          const work = await bridge.finish({ token, data: metadata })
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
  update(id: string, data: Partial<Work> & {opened?:boolean}) { return bridge.update({ id, data }) },
  remove(id: string) { return bridge.remove({ id }) },
  exportOriginal(id: string) { return bridge.exportOriginal({ id }) }
}
