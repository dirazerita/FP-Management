import { createHmac } from 'node:crypto';
import type { Json, JsonObject, Unavailable } from '../shared/types';

export const GRAPH_VERSION = 'v27.0';
export const GRAPH_ORIGIN = 'https://graph.facebook.com';

export interface RawResponse { status: number; headers: Record<string, string>; body: string }
/** Hanya GET: aplikasi ini tidak pernah mengubah apa pun di Facebook. */
export type Transport = (url: string, headers: Record<string, string>, signal?: AbortSignal) => Promise<RawResponse>;

export class GraphError extends Error {
  constructor(readonly info: Unavailable, readonly raw = '', readonly subcode?: number) {
    super(info.message);
  }
  /** Kesalahan yang membuat pemeriksaan seluruh akun harus berhenti. */
  get stopsAll(): boolean {
    return this.info.kind === 'sesi' || this.info.code === 368 || (this.info.kind === 'batas' && this.info.code !== 80001);
  }
}

const MAX_SPLITS = 24;
const APP_LIMITS = new Set([4, 17, 32, 613]);

export function explain(error: JsonObject): GraphError {
  const code = typeof error.code === 'number' ? error.code : undefined;
  const sub = typeof error.error_subcode === 'number' ? error.error_subcode : undefined;
  const raw = typeof error.message === 'string' ? error.message : '';
  const make = (kind: Unavailable['kind'], message: string) => new GraphError({ kind, message, code }, raw, sub);
  if (code === 190 || code === 102) return make('sesi', 'Sesi Facebook berakhir atau dicabut. Hubungkan akun lagi.');
  if (code !== undefined && APP_LIMITS.has(code)) return make('batas', 'Batas panggilan Facebook tercapai. Tunggu sekitar satu jam, lalu coba lagi.');
  if (code === 80001) return make('batas', 'Facebook membatasi jumlah panggilan untuk Fanpage ini. Coba lagi nanti.');
  if (code === 368) return make('lain', 'Facebook memblokir tindakan ini untuk sementara karena dianggap melanggar kebijakan.');
  if (code === 10 || code === 3 || (code !== undefined && code >= 200 && code < 300)) {
    return make('izin', 'Izin untuk data ini belum diberikan, atau peran Anda di Fanpage ini tidak cukup.');
  }
  if (code === 100 && /permission/i.test(raw)) return make('izin', 'Izin untuk data ini belum diberikan.');
  if (code === 100 || code === 12 || code === 3001 || code === 2500) return make('tidak-didukung', 'Facebook tidak menyediakan data ini untuk Fanpage ini.');
  if (code === 1 || code === 2) return make('jaringan', 'Facebook sedang bermasalah. Coba lagi nanti.');
  return make('lain', `Facebook menolak permintaan ini${code === undefined ? '' : ` (kode ${code})`}.`);
}

export function toUnavailable(e: unknown): Unavailable {
  if (e instanceof GraphError) return e.info;
  if (e instanceof Error && e.name === 'AbortError') return { kind: 'lain', message: 'Pemeriksaan dihentikan.' };
  return { kind: 'jaringan', message: 'Tidak bisa menghubungi Facebook. Periksa koneksi internet.' };
}

/** Persentase pemakaian tertinggi yang dilaporkan Facebook di header jawabannya. */
export function usagePercent(headers: Record<string, string>): number {
  let max = 0;
  const walk = (v: Json | undefined): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (typeof x === 'number' && ['call_count', 'total_time', 'total_cputime'].includes(k)) max = Math.max(max, x);
        else walk(x);
      }
    }
  };
  // Hanya batas tingkat aplikasi. Batas per-Fanpage dilaporkan lewat galat 80001 dan tidak menahan Fanpage lain.
  try { if (headers['x-app-usage']) walk(JSON.parse(headers['x-app-usage']) as Json); } catch { /* header rusak diabaikan */ }
  return max;
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const abort = () => { clearTimeout(t); reject(new DOMException('Dihentikan', 'AbortError')); };
  const t = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, ms);
  if (signal?.aborted) abort(); else signal?.addEventListener('abort', abort, { once: true });
});

export class GraphClient {
  /** Field dan metrik yang sudah pasti tidak ada di versi API ini, supaya tidak diminta lagi. */
  private readonly unknownNames = new Map<string, Unavailable>();
  usage = 0;
  calls = 0;

  constructor(private readonly transport: Transport, private readonly appSecret: string | null, private readonly pauseMs = 1500) {}

  async get(path: string, params: Record<string, string>, token: string, signal?: AbortSignal): Promise<JsonObject> {
    // Mendekati batas: pelankan, dan berhenti sebelum Facebook yang menghentikan.
    if (this.usage >= 95) throw new GraphError({ kind: 'batas', code: 4, message: 'Pemakaian API sudah 95% dari batas Facebook, jadi pemeriksaan dihentikan. Coba lagi sekitar satu jam lagi.' });
    if (this.usage >= 75) await sleep(this.pauseMs, signal);

    const url = new URL(`${GRAPH_ORIGIN}/${GRAPH_VERSION}/${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    if (this.appSecret) url.searchParams.set('appsecret_proof', createHmac('sha256', this.appSecret).update(token).digest('hex'));

    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted();
      this.calls++;
      let res: RawResponse;
      try {
        // Token dikirim di header. Pengecualiannya hanya debug_token dan penukaran token, yang oleh Meta memang diminta lewat parameter.
        res = await this.transport(url.toString(), { Authorization: `Bearer ${token}` }, signal);
      } catch (e) {
        if (signal?.aborted || attempt >= 1) throw e;
        await sleep(800, signal);
        continue;
      }
      this.usage = usagePercent(res.headers);
      let body: Json;
      try { body = JSON.parse(res.body) as Json; } catch {
        throw new GraphError({ kind: 'jaringan', message: 'Jawaban Facebook tidak terbaca. Coba lagi nanti.' });
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new GraphError({ kind: 'lain', message: 'Jawaban Facebook tidak dikenal.' });
      if (body.error && typeof body.error === 'object' && !Array.isArray(body.error)) {
        const err = explain(body.error);
        if ((err.info.code === 1 || err.info.code === 2) && attempt < 1) { await sleep(800, signal); continue; }
        throw err;
      }
      if (res.status >= 400) throw new GraphError({ kind: 'jaringan', message: `Facebook menjawab dengan kode ${res.status}.` });
      return body;
    }
  }

  /** Mengambil semua halaman sebuah daftar. Memakai kursor, bukan tautan `next` yang berisi token. */
  async list(path: string, params: Record<string, string>, token: string, max: number, signal?: AbortSignal): Promise<JsonObject[]> {
    const out: JsonObject[] = [];
    let after: string | null = null;
    do {
      const body: JsonObject = await this.get(path, after ? { ...params, after } : params, token, signal);
      const data = Array.isArray(body.data) ? body.data : [];
      for (const x of data) if (x && typeof x === 'object' && !Array.isArray(x)) out.push(x);
      const paging = body.paging as { cursors?: { after?: string }; next?: string } | undefined;
      after = paging?.next && paging.cursors?.after && data.length ? paging.cursors.after : null;
    } while (after && out.length < max);
    return out.slice(0, max);
  }

  /**
   * Meminta banyak nama (field atau metrik) sekaligus. Kalau satu ditolak, Facebook menggagalkan semuanya,
   * jadi nama yang bermasalah dipisahkan lalu sisanya diminta lagi.
   */
  async resilient<T>(
    scope: string, names: string[], request: (names: string[]) => Promise<T>, merge: (part: T, names: string[]) => void,
  ): Promise<Record<string, Unavailable>> {
    const errors: Record<string, Unavailable> = {};
    let failures = 0;
    const ask = async (list: string[]): Promise<void> => {
      if (!list.length) return;
      try {
        merge(await request(list), list);
      } catch (e) {
        if (!(e instanceof GraphError) || e.stopsAll || !['izin', 'tidak-didukung'].includes(e.info.kind)) throw e;
        failures++;
        const named = /nonexisting field \(([\w]+)\)/i.exec(e.raw)?.[1];
        if (named && list.includes(named)) {
          errors[named] = e.info;
          this.unknownNames.set(`${scope}:${named}`, e.info);
          await ask(list.filter((n) => n !== named));
          return;
        }
        // Kalau hampir semuanya ditolak, jangan menghabiskan jatah panggilan untuk memilahnya satu per satu.
        if (list.length === 1 || failures > MAX_SPLITS) { for (const n of list) errors[n] = e.info; return; }
        const mid = Math.ceil(list.length / 2);
        await ask(list.slice(0, mid));
        await ask(list.slice(mid));
      }
    };
    const wanted = names.filter((n) => {
      const known = this.unknownNames.get(`${scope}:${n}`);
      if (known) errors[n] = known;
      return !known;
    });
    await ask(wanted);
    return errors;
  }
}
