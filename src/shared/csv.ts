import { FIELD_GROUPS, formatField, PAGE_FIELDS } from './fields';
import { assess } from './monetization';
import { safetyOf } from './status';
import type { ManualNote, PageRecord } from './types';

/** Mencegah isi Fanpage dijalankan sebagai rumus saat berkas dibuka di Excel. */
export function cell(v: string): string {
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${s.replace(/"/g, '""')}"`;
}
const BASIS = { facebook: 'Data Facebook', catatan: 'Catatan sendiri', perkiraan: 'Perkiraan aplikasi', 'tidak-ada': 'Tidak ada data' };

export function toCsv(pages: PageRecord[], notes: Record<string, ManualNote>, demo: boolean): string {
  const specs = FIELD_GROUPS.flatMap((g) => PAGE_FIELDS.filter((f) => f.group === g));
  const head = [
    ...(demo ? ['Peringatan'] : []), 'Status aman', 'Penjelasan status', 'Monetisasi', 'Asal kesimpulan monetisasi', 'Kekurangan', 'Peran Anda',
    ...specs.map((s) => s.label), 'Postingan terakhir', 'Tayangan 28 hari', 'Penonton 28 hari', 'Interaksi 28 hari', 'Diperiksa pada',
  ];
  const rows = pages.map((p) => {
    const s = safetyOf(p); const m = assess(p, notes[p.id]);
    const ins = p.insights?.ok ? p.insights.value.last28 : {};
    const n = (k: string) => (ins[k] === undefined ? '' : String(ins[k]));
    return [
      ...(demo ? ['DATA CONTOH'] : []), s.label, s.summary, m.label, BASIS[m.basis], m.shortages.join(' | '), p.tasks.join(', '),
      ...specs.map((f) => { const v = p.fields[f.key]; return typeof v === 'number' ? String(v) : formatField(f, p.fields) ?? ''; }),
      p.posts?.ok ? p.posts.value[0]?.createdTime ?? '' : '', n('page_media_view'), n('page_total_media_view_unique'), n('page_post_engagements'), p.checkedAt ?? '',
    ].map((x) => cell(x)).join(',');
  });
  // BOM supaya Excel membaca huruf dengan benar.
  return `\uFEFF${[head.map(cell).join(','), ...rows].join('\r\n')}\r\n`;
}
