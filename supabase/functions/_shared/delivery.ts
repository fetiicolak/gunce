// Ulaşmayan bildirimleri yeniden gönderme kuralları (dış etkisiz; dispatch kullanır).

import { addDays, zonedParts, zonedToUtc } from './schedule.ts'

export const RETRY_EVERY_MS = 10 * 60_000
export const KEEP_TRYING_MS = 24 * 3_600_000

/** Bildirim ne zamana kadar denenir: 24 saat; "Yarın" diyenler o günün sonuna kadar (ertesi gün yanlış olur). */
export function expiryFor(now: number, tz: string, onlyToday = false): number {
  const max = now + KEEP_TRYING_MS
  return onlyToday ? Math.min(max, zonedToUtc(addDays(zonedParts(now, tz).date, 1), '00:00', tz)) : max
}

/** Push servisinin çevrimdışı cihaz için saklama süresi (saniye). */
export const ttlFor = (now: number, expiresAt: number) => Math.max(60, Math.floor((expiresAt - now) / 1000))

/** Ertesi güne sarkan bildirimde "Bugün" yanıltmasın diye asıl gün ve saati başa ekler. */
export function lateBody(body: string, createdAt: number, now: number, tz: string): string {
  const then = zonedParts(createdAt, tz)
  if (then.date === zonedParts(now, tz).date) return body
  const day = new Intl.DateTimeFormat('tr-TR', { timeZone: tz, day: 'numeric', month: 'long' }).format(new Date(createdAt))
  return `Kaçırılan bildirim (${day} ${then.time})\n${body}`
}

export interface RefRow {
  id: string
  deleted_at?: string | null
  completed_at?: string | null
  paid_on?: string | null
}

/** Hâlâ geçerli mi? Bulunamayan kayıt (henüz oluşmamış aylık harcama kopyası) geçerli sayılır. */
export function stillRelevant(refs: string[], rows: Map<string, RefRow>): boolean {
  return !refs.length || refs.some((id) => {
    const r = rows.get(id)
    return !r || !(r.deleted_at || r.completed_at || r.paid_on)
  })
}
