import { nf } from './fields';
import { safetyOf } from './status';
import type { Insights, ManualNote, ManualState, PageRecord } from './types';

/**
 * Kelayakan monetisasi TIDAK tersedia lewat API resmi Facebook.
 * Berkas ini memisahkan tiga hal dan tidak pernah mencampurnya:
 *   1. fakta yang dikirim Facebook (pendapatan, konten bermerek, promosi),
 *   2. catatan yang ditulis pengguna setelah melihat layar resmi Facebook,
 *   3. perkiraan aplikasi dari syarat yang dipublikasikan Meta.
 */

export type CheckState = 'ya' | 'tidak' | 'tak-tahu';
export interface Source { name: string; url: string; readAt: string }
export interface Criterion {
  id: string; label: string; state: CheckState;
  /** Kondisi Fanpage saat ini. */
  actual: string;
  /** Apa yang kurang; null bila tidak ada atau tidak bisa dihitung. */
  gap: string | null;
  source: Source;
}
export type ProgramVerdict = 'kurang' | 'terukur-terpenuhi' | 'belum-cukup-data' | 'undangan';
export interface Program {
  id: 'stars' | 'subscriptions' | 'content';
  name: string; about: string; join: string;
  verdict: ProgramVerdict; criteria: Criterion[];
}
export type MonetLevel = 'aktif' | 'catatan-baik' | 'catatan-buruk' | 'terhalang' | 'kurang' | 'berpeluang' | 'tidak-diketahui';
export interface Monetization {
  level: MonetLevel; label: string;
  /** Asal kesimpulan di label. */
  basis: 'facebook' | 'catatan' | 'perkiraan' | 'tidak-ada';
  summary: string;
  shortages: string[];
  facts: { label: string; value: string; tone: 'baik' | 'buruk' | 'netral'; field: string }[];
  programs: Program[];
}

const READ = '28 Desember 2026';
export const SOURCES = {
  stars: { name: 'Meta for Creators: Stars', url: 'https://creators.facebook.com/tools/stars/', readAt: READ },
  subs: { name: 'Meta for Creators: Subscriptions', url: 'https://creators.facebook.com/tools/subscriptions/', readAt: READ },
  content: {
    name: 'Meta for Creators: Content Monetization',
    url: 'https://creators.facebook.com/tools/facebook-content-monetization', readAt: READ,
  },
} satisfies Record<string, Source>;

export const NOTE_LABEL: Record<ManualState, string> = {
  aktif: 'Sudah aktif', diundang: 'Memenuhi syarat', belum: 'Belum memenuhi', masalah: 'Ada masalah',
};

export const STARS_FOLLOWERS = 500;
export const SUBS_FOLLOWERS = 10_000;
export const SUBS_ENGAGEMENT = 50_000;
export const SUBS_MINUTES = 180_000;

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function lastDays(ins: Insights | null, metric: string, days: number): number[] {
  return (ins?.daily[metric] ?? []).slice(-days).map((p) => p.value);
}

/** Jumlah 60 hari. `complete` false bila Facebook mengirim lebih sedikit hari dari yang diperlukan. */
function sum60(ins: Insights | null, metric: string): { total: number; days: number; complete: boolean } | null {
  const v = lastDays(ins, metric, 60);
  if (!v.length) return null;
  return { total: v.reduce((a, b) => a + b, 0), days: v.length, complete: v.length >= 59 };
}

export function assess(page: PageRecord, note: ManualNote | undefined, now = Date.now()): Monetization {
  const ins = page.insights?.ok ? page.insights.value : null;
  const followers = num(page.fields.followers_count);
  const published = typeof page.fields.is_published === 'boolean' ? page.fields.is_published : null;
  const safety = safetyOf(page, now);

  const common = (source: Source): Criterion[] => [
    {
      id: 'terbit', label: 'Fanpage terbit untuk umum', source,
      state: published === null ? 'tak-tahu' : published ? 'ya' : 'tidak',
      actual: published === null ? 'Facebook tidak mengirim datanya' : published ? 'Terbit' : 'Tidak terbit',
      gap: published === false ? 'Fanpage belum terbit untuk umum.' : null,
    },
    {
      id: 'pelanggaran', label: 'Mematuhi Standar Komunitas', source,
      state: safety.level === 'aman' ? 'ya' : safety.level === 'tidak-diketahui' ? 'tak-tahu' : 'tidak',
      actual: `Status dari Facebook: ${safety.label}`,
      gap: safety.level === 'aman' || safety.level === 'tidak-diketahui'
        ? null : `Selesaikan dulu masalah di tab Status aman (${safety.label.toLowerCase()}).`,
    },
    {
      id: 'kebijakan-mitra', label: 'Lolos Kebijakan Monetisasi Mitra', source, state: 'tak-tahu',
      actual: 'Hanya terlihat di Facebook, tidak ada di API', gap: null,
    },
  ];

  // Stars: 500 pengikut selama 30 hari berturut-turut.
  const follow30 = lastDays(ins, 'page_follows', 30);
  const min30 = follow30.length ? Math.min(...follow30) : null;
  let starState: CheckState = 'tak-tahu';
  let starActual = 'Jumlah pengikut tidak dikirim Facebook';
  let starGap: string | null = null;
  if (followers !== null && followers < STARS_FOLLOWERS) {
    starState = 'tidak';
    starActual = `${nf.format(followers)} pengikut`;
    starGap = `Kurang ${nf.format(STARS_FOLLOWERS - followers)} pengikut untuk Stars, lalu bertahan 30 hari berturut-turut.`;
  } else if (followers !== null && min30 !== null && follow30.length >= 29) {
    starState = min30 >= STARS_FOLLOWERS ? 'ya' : 'tidak';
    starActual = `${nf.format(followers)} pengikut, terendah ${nf.format(min30)} dalam 30 hari`;
    if (starState === 'tidak') {
      starGap = `Pengikut sudah ${nf.format(followers)}, tetapi belum bertahan di atas ${STARS_FOLLOWERS} selama 30 hari berturut-turut untuk Stars.`;
    }
  } else if (followers !== null) {
    starActual = `${nf.format(followers)} pengikut hari ini, riwayat 30 hari tidak lengkap`;
  }

  // Subscriptions: 10.000 pengikut ATAU 250 penonton kembali (yang kedua tidak ada di API).
  const subsFollow: Criterion = {
    id: 'pengikut-langganan', label: '10.000 pengikut, atau 250 penonton kembali', source: SOURCES.subs,
    state: followers !== null && followers >= SUBS_FOLLOWERS ? 'ya' : 'tak-tahu',
    actual: followers === null
      ? 'Jumlah pengikut tidak dikirim Facebook'
      : `${nf.format(followers)} pengikut; jumlah penonton kembali tidak ada di API`,
    gap: followers !== null && followers < SUBS_FOLLOWERS
      ? `Kurang ${nf.format(SUBS_FOLLOWERS - followers)} pengikut untuk Langganan, kecuali sudah punya 250 penonton kembali.` : null,
  };

  const eng = sum60(ins, 'page_post_engagements');
  const watch = sum60(ins, 'page_video_view_time');
  const minutes = watch ? Math.floor(watch.total / 60_000) : null;
  const engOk = eng ? eng.total >= SUBS_ENGAGEMENT : null;
  const minOk = minutes !== null ? minutes >= SUBS_MINUTES : null;
  const measured = Boolean(eng?.complete && watch?.complete);
  const parts: string[] = [];
  if (eng) parts.push(`${nf.format(eng.total)} interaksi (${eng.days} hari)`);
  if (minutes !== null && watch) parts.push(`${nf.format(minutes)} menit ditonton (${watch.days} hari)`);
  const activity: Criterion = {
    id: 'aktivitas', label: '50.000 interaksi atau 180.000 menit ditonton dalam 60 hari', source: SOURCES.subs,
    state: engOk || minOk ? 'ya' : measured ? 'tidak' : 'tak-tahu',
    actual: parts.length ? parts.join(', ') : 'Statistik tidak dikirim Facebook',
    gap: !engOk && !minOk && measured && eng && minutes !== null
      ? `Kurang ${nf.format(SUBS_ENGAGEMENT - eng.total)} interaksi, atau ${nf.format(SUBS_MINUTES - minutes)} menit ditonton, dalam 60 hari untuk Langganan.`
      : null,
  };

  const starsCriteria: Criterion[] = [
    { id: 'pengikut-stars', label: '500 pengikut selama 30 hari berturut-turut', state: starState, actual: starActual, gap: starGap, source: SOURCES.stars },
    ...common(SOURCES.stars),
    { id: 'negara-stars', label: 'Tinggal di negara yang didukung Stars', state: 'tak-tahu', actual: 'Cek daftar negara di halaman Meta', gap: null, source: SOURCES.stars },
  ];
  const programs: Program[] = [
    {
      id: 'stars', name: 'Stars', about: 'Penonton mengirim Stars, Meta membayar 1 sen dolar per Star.',
      join: 'Diaktifkan sendiri setelah syarat terpenuhi dan ketentuannya disetujui.',
      criteria: starsCriteria, verdict: verdictOf(starsCriteria),
    },
    (() => {
      const criteria = [subsFollow, activity, ...common(SOURCES.subs)];
      return {
        id: 'subscriptions' as const, name: 'Langganan (Subscriptions)', about: 'Penggemar membayar tiap bulan. Indonesia ada di daftar negara yang didukung.',
        join: 'Ajukan setelah syarat terpenuhi, lalu Facebook meninjau Fanpage.', criteria, verdict: verdictOf(criteria),
      };
    })(),
    {
      id: 'content', name: 'Monetisasi Konten (Content Monetization)',
      about: 'Bayaran dari Reels, foto, teks, dan Story. Program ini menggantikan iklan in-stream, iklan di Reels, dan bonus performa.',
      join: 'Hanya lewat undangan. Minat bisa didaftarkan di tab Monetisasi pada Dasbor Profesional.',
      verdict: 'undangan',
      criteria: [
        {
          id: 'undangan', label: 'Diundang oleh Meta', state: 'tak-tahu', source: SOURCES.content, gap: null,
          actual: 'Meta tidak memublikasikan angka syaratnya, dan undangan tidak terlihat di API',
        },
        ...common(SOURCES.content),
      ],
    },
  ];

  const facts: Monetization['facts'] = [];
  const earned = Object.entries(ins?.money ?? {});
  for (const [metric, m] of earned) {
    const name = metric === 'content_monetization_earnings' ? 'Pendapatan Monetisasi Konten, 28 hari' : 'Perkiraan pendapatan semua alat, 28 hari';
    facts.push({
      label: name, field: metric, tone: m.value > 0 ? 'baik' : 'netral',
      value: m.value > 0
        ? `${nf.format(m.value)}${m.currency ? ` ${m.currency}` : ''} (${m.unit ? `satuan mentah: ${m.unit}` : 'satuan tidak disebut Facebook'})`
        : '0. Bisa berarti belum terdaftar, bisa juga belum menghasilkan.',
    });
  }
  const branded = page.fields.is_eligible_for_branded_content;
  if (typeof branded === 'boolean') {
    facts.push({ label: 'Konten bermerek', field: 'is_eligible_for_branded_content', value: branded ? 'Boleh' : 'Tidak boleh', tone: branded ? 'baik' : 'buruk' });
  }
  const promo = page.fields.promotion_eligible;
  if (typeof promo === 'boolean') {
    const reason = page.fields.promotion_ineligible_reason;
    facts.push({
      label: 'Promosi postingan (iklan)', field: 'promotion_eligible', tone: promo ? 'baik' : 'buruk',
      value: promo ? 'Boleh' : typeof reason === 'string' && reason ? `Tidak boleh. Alasan dari Facebook: ${reason}` : 'Tidak boleh, tanpa alasan dari Facebook',
    });
  }

  const shortages = [...new Set(programs.flatMap((p) => p.criteria.map((c) => c.gap)).filter((g): g is string => Boolean(g)))];
  if (branded === false) shortages.push('Facebook belum mengizinkan konten bermerek di Fanpage ini.');

  const rest = { shortages, facts, programs };
  if (note) {
    const good = note.state === 'aktif' || note.state === 'diundang';
    return {
      ...rest, level: good ? 'catatan-baik' : 'catatan-buruk', basis: 'catatan', label: NOTE_LABEL[note.state],
      summary: 'Ini catatan Anda sendiri setelah melihat layar Facebook.',
    };
  }
  if (page.accessError || !page.checkedAt) {
    return { ...rest, level: 'tidak-diketahui', basis: 'tidak-ada', label: 'Belum dicek', summary: page.accessError?.message ?? 'Data belum diambil.' };
  }
  if (earned.some(([, m]) => m.value > 0)) {
    return { ...rest, level: 'aktif', basis: 'facebook', label: 'Ada pendapatan', summary: 'Facebook mencatat pendapatan monetisasi dalam 28 hari terakhir.' };
  }
  const base = 'Facebook tidak menyediakan jawaban kelayakan lewat API. ';
  if (published === false || safety.level === 'dibatasi' || safety.level === 'ditangguhkan') {
    return { ...rest, level: 'terhalang', basis: 'perkiraan', label: 'Terhalang', summary: base + 'Fanpage sedang tidak terbit atau dibatasi, jadi syarat umum tidak terpenuhi.' };
  }
  const stars = programs[0]!;
  if (stars.verdict === 'kurang') {
    return { ...rest, level: 'kurang', basis: 'perkiraan', label: 'Belum memenuhi', summary: base + 'Syarat program paling ringan (Stars) belum terpenuhi.' };
  }
  if (stars.verdict === 'terukur-terpenuhi') {
    return { ...rest, level: 'berpeluang', basis: 'perkiraan', label: 'Berpeluang', summary: base + 'Syarat Stars yang bisa diukur sudah terpenuhi; sisanya harus dilihat di Facebook.' };
  }
  return { ...rest, level: 'tidak-diketahui', basis: 'tidak-ada', label: 'Belum cukup data', summary: base + 'Data yang dikirim belum cukup untuk membuat perkiraan.' };
}

/** Syarat yang memang tidak bisa diukur (kebijakan mitra, negara) tidak menahan "terukur terpenuhi". */
const UNMEASURABLE = new Set(['kebijakan-mitra', 'negara-stars']);
function verdictOf(criteria: Criterion[]): ProgramVerdict {
  if (criteria.some((c) => c.state === 'tidak')) return 'kurang';
  return criteria.every((c) => c.state === 'ya' || UNMEASURABLE.has(c.id)) ? 'terukur-terpenuhi' : 'belum-cukup-data';
}
