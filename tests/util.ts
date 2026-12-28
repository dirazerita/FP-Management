import type { RawResponse, Transport } from '../src/main/graph';
import { emptyPage } from '../src/main/collector';
import type { Insights, PageRecord, PageStatus } from '../src/shared/types';

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}): RawResponse => ({ status, headers, body: JSON.stringify(body) });
export const err = (code: number, message = 'x') => json({ error: { code, message, type: 'OAuthException' } }, 400);
export function recorder(fn: (u: URL) => RawResponse) {
  const calls: { url: URL; headers: Record<string, string> }[] = [];
  const transport: Transport = async (raw, headers) => { const url = new URL(raw); calls.push({ url, headers }); return fn(url); };
  return { calls, transport };
}
const days = (n: number, value: (i: number) => number) => Array.from({ length: n }, (_, i) => ({ date: new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10), value: value(i) }));
export function insights(p: { follows?: number[]; engagement?: [number, number]; watchMs?: [number, number]; money?: Insights['money'] }): Insights {
  return {
    daily: {
      ...(p.follows ? { page_follows: days(p.follows.length, (i) => p.follows![i]!) } : {}),
      ...(p.engagement ? { page_post_engagements: days(p.engagement[0], () => p.engagement![1]) } : {}),
      ...(p.watchMs ? { page_video_view_time: days(p.watchMs[0], () => p.watchMs![1]) } : {}),
    },
    last28: {}, money: p.money ?? {}, audience: { country: [], city: [] }, missing: {},
  };
}
const at = '2026-12-28T00:00:00.000Z';
export function page(fields: PageRecord['fields'], status: PageStatus | null = { status: 'ok' }, ins: Insights | null = null): PageRecord {
  return { ...emptyPage('1', 'Uji', 'akun'), fields, checkedAt: at, status: status ? { ok: true, value: status, at } : null, insights: ins ? { ok: true, value: ins, at } : null };
}
