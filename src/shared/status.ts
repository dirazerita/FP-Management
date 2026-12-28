import type { PageRecord, PageStatus, PageStatusRestriction } from './types';

export type SafetyLevel = 'aman' | 'waspada' | 'dibatasi' | 'ditangguhkan' | 'tidak-diketahui';
export interface Safety { level: SafetyLevel; label: string; summary: string }

const FEATURES: Record<string, string> = {
  page_publish: 'Fanpage diturunkan (tidak terbit) karena pelanggaran serius',
  page_read_only: 'Fanpage tidak bisa memposting atau diubah untuk sementara',
  page_messaging: 'Fanpage tidak bisa mengirim pesan lewat Messenger',
  page_messaging_api: 'Fanpage tidak bisa mengirim pesan lewat aplikasi pihak ketiga (Messenger API)',
};
const ACTIONS: Record<string, string> = {
  LEARN_MORE: 'Pelajari penjelasannya',
  FILE_APPEAL: 'Ajukan banding',
  SUPPORT_TICKET: 'Buat tiket bantuan',
  ID_VERIFICATION: 'Verifikasi identitas',
};
const EVENTS: Record<string, string> = { OPEN: 'Sudah diajukan', PENDING: 'Sedang ditinjau', CLOSED: 'Selesai' };

export const featureLabel = (x?: string) => (x ? FEATURES[x] ?? x : 'Pembatasan');
export const actionLabel = (x?: string) => (x ? ACTIONS[x] ?? x : 'Tindakan');
export const eventLabel = (x?: string) => (x ? EVENTS[x] ?? x : 'Tidak disebutkan');

/** Pembatasan dianggap aktif kecuali Facebook menandainya dicabut atau masa berlakunya sudah lewat. */
export function isActiveRestriction(r: PageStatusRestriction, now = Date.now()): boolean {
  if (r.status?.toUpperCase() === 'UNRESTRICTED') return false;
  if (r.expiration_time && r.expiration_time * 1000 < now) return false;
  return true;
}

export function safetyOf(page: Pick<PageRecord, 'status' | 'accessError'>, now = Date.now()): Safety {
  if (page.accessError) return { level: 'tidak-diketahui', label: 'Tidak bisa dibaca', summary: page.accessError.message };
  if (!page.status) return { level: 'tidak-diketahui', label: 'Belum dicek', summary: 'Status belum diambil dari Facebook.' };
  if (!page.status.ok) return { level: 'tidak-diketahui', label: 'Tidak diketahui', summary: page.status.error.message };
  return safetyOfStatus(page.status.value, now);
}

export function safetyOfStatus(s: PageStatus, now = Date.now()): Safety {
  const active = (s.restrictions ?? []).filter((r) => isActiveRestriction(r, now));
  const violations = s.violations ?? [];
  switch (s.status?.toLowerCase()) {
    case 'ok':
      // Contoh resmi Meta memperlihatkan status "ok" yang tetap membawa pelanggaran, jadi keduanya dicek.
      if (active.length || violations.length) {
        return {
          level: 'waspada', label: 'Perlu dicek',
          summary: `Facebook menulis status "ok", tetapi masih mencantumkan ${violations.length} pelanggaran dan ${active.length} pembatasan.`,
        };
      }
      return { level: 'aman', label: 'Aman', summary: 'Facebook tidak mencantumkan pelanggaran atau pembatasan aktif.' };
    case 'warning':
      return { level: 'waspada', label: 'Peringatan', summary: 'Belum dibatasi, tetapi Facebook memberi tanda bisa segera dibatasi.' };
    case 'restricted':
      return { level: 'dibatasi', label: 'Dibatasi', summary: 'Ada satu atau lebih pembatasan yang sedang berlaku.' };
    case 'suspended':
      return { level: 'ditangguhkan', label: 'Ditangguhkan', summary: 'Facebook menangguhkan Fanpage ini karena pelanggaran berat.' };
    default:
      return {
        level: 'tidak-diketahui', label: 'Tidak dikenal',
        summary: s.status ? `Facebook mengirim status "${s.status}" yang belum dikenal aplikasi.` : 'Facebook menjawab tanpa menyebut statusnya.',
      };
  }
}
