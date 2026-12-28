import type { Api } from '../shared/types';
declare global { interface Window { fp: Api } }
export const fp = window.fp;

const dt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
const d = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' });
const valid = (x: string | number) => { const t = new Date(typeof x === 'string' ? x.replace(/([+-]\d\d)(\d\d)$/, '$1:$2') : x); return Number.isNaN(t.getTime()) ? null : t; };
export const dateTime = (x: string | number) => { const t = valid(x); return t ? dt.format(t) : '-'; };
export const dateOnly = (x: string | number) => { const t = valid(x); return t ? d.format(t) : '-'; };
export function ago(x: string): string {
  const t = valid(x);
  if (!t) return '-';
  const days = Math.floor((Date.now() - t.getTime()) / 86_400_000);
  if (days <= 0) return 'hari ini';
  if (days === 1) return 'kemarin';
  if (days < 60) return `${days} hari lalu`;
  return dateOnly(x);
}
const compact = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });
export const short = (n: number) => compact.format(n);
