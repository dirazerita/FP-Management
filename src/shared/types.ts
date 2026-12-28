/** Nilai mentah dari Graph API. */
export type Json = null | boolean | number | string | Json[] | { [k: string]: Json | undefined };
export type JsonObject = { [k: string]: Json | undefined };

/** Kenapa sebuah data tidak bisa ditampilkan. */
export interface Unavailable {
  kind: 'izin' | 'tidak-didukung' | 'batas' | 'jaringan' | 'sesi' | 'lain';
  /** Penjelasan untuk pengguna, dalam bahasa Indonesia. */
  message: string;
  /** Kode galat Facebook bila ada. */
  code?: number;
}

/** Hasil satu permintaan: berhasil atau gagal dengan alasannya. */
export type Result<T> = { ok: true; value: T; at: string } | { ok: false; error: Unavailable; at: string };

export interface PageStatusViolation { type?: string; description?: string; url?: string }
export interface PageStatusRestriction {
  feature?: string; status?: string; description?: string;
  applied_time?: number; expiration_time?: number; violation_type?: string[];
}
export interface PageStatusAction { action_type?: string; url?: string; violation_type?: string[] }
export interface PageStatusEvent {
  type?: string; status?: string; created_time?: number; updated_time?: number; violation_type?: string[];
}
export interface PageStatus {
  id?: string; timestamp?: number; status?: string;
  violations?: PageStatusViolation[];
  restrictions?: PageStatusRestriction[];
  recommended_actions?: PageStatusAction[];
  actions_events?: PageStatusEvent[];
}

export interface DailyPoint { date: string; value: number }
export interface Insights {
  /** Nilai harian per metrik (angka saja). */
  daily: Record<string, DailyPoint[]>;
  /** Total 28 hari terakhir per metrik. */
  last28: Record<string, number>;
  /** Satuan yang dikirim Facebook bersama nilai uang, bila ada. */
  money: Record<string, { value: number; unit: string | null; currency: string | null }>;
  /** Pengikut per negara dan kota. */
  audience: { country: [string, number][]; city: [string, number][] };
  /** Metrik yang ditolak atau tidak dikirim Facebook, dengan alasannya. */
  missing: Record<string, string>;
}

export interface PostItem {
  id: string; message: string; createdTime: string; link: string | null;
  type: string | null; reactions: number | null; comments: number | null; shares: number | null;
}
export interface VideoItem {
  id: string; title: string; createdTime: string; link: string | null;
  seconds: number | null; views: number | null; kind: 'video' | 'reel';
}

export type ManualState = 'aktif' | 'diundang' | 'belum' | 'masalah';
/** Hasil yang dicatat sendiri oleh pengguna setelah melihat layar resmi Facebook. */
export interface ManualNote { state: ManualState; note: string; at: string }

export interface PageRecord {
  id: string;
  name: string;
  category: string | null;
  tasks: string[];
  /** Dari mana Halaman ini ditemukan. */
  foundVia: 'akun' | 'izin' | 'bisnis';
  picture: string | null;
  /** Field node Halaman yang berhasil dibaca. */
  fields: JsonObject;
  /** Field yang ditolak: nama field → alasan. */
  fieldErrors: Record<string, Unavailable>;
  status: Result<PageStatus> | null;
  insights: Result<Insights> | null;
  posts: Result<PostItem[]> | null;
  videos: Result<VideoItem[]> | null;
  settings: Result<{ setting: string; value: string }[]> | null;
  roles: Result<{ name: string; role: string }[]> | null;
  /** Kapan terakhir kali selesai diperiksa. */
  checkedAt: string | null;
  /** Alasan bila Halaman tidak bisa dibaca sama sekali. */
  accessError: Unavailable | null;
}

export interface PermissionInfo { name: string; status: 'granted' | 'declined' | 'expired' | 'missing' }

export interface AccountInfo {
  id: string; name: string; demo: boolean;
  permissions: PermissionInfo[];
  /** ISO, atau null bila tidak diketahui / tidak kedaluwarsa. */
  tokenExpiresAt: string | null;
  /** true bila token tersimpan terenkripsi di komputer ini. */
  stored: boolean;
  /** Jumlah Halaman yang dicentang saat memberi izin; null bila Facebook tidak menyebutnya. */
  grantedPageCount: number | null;
}

export interface Progress { running: boolean; done: number; total: number; current: string | null; message: string | null }

export interface AppState {
  version: string;
  account: AccountInfo | null;
  pages: PageRecord[];
  notes: Record<string, ManualNote>;
  progress: Progress;
  /** Aplikasi Meta yang tersimpan (App ID saja, App Secret tidak pernah dikirim ke layar). */
  metaApp: { appId: string; hasSecret: boolean } | null;
  encryption: boolean;
  notice: string | null;
}

export type Reply<T = undefined> = { ok: true; value: T } | { ok: false; message: string };

export interface Api {
  getState(): Promise<AppState>;
  onState(cb: (s: AppState) => void): () => void;
  startLogin(input: { appId: string; appSecret: string; scopes: string[] }): Promise<Reply>;
  cancelLogin(): Promise<void>;
  useToken(input: { token: string; appId: string; appSecret: string }): Promise<Reply>;
  openDemo(): Promise<Reply>;
  disconnect(): Promise<void>;
  refresh(pageId?: string): Promise<Reply>;
  stop(): Promise<void>;
  saveNote(pageId: string, note: { state: ManualState; note: string } | null): Promise<void>;
  exportCsv(): Promise<Reply<string | null>>;
  openLink(url: string): Promise<Reply>;
}
