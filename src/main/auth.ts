import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { JsonObject } from '../shared/types';
import { explain, GRAPH_ORIGIN, GRAPH_VERSION, type Transport } from './graph';

export const LOGIN_PORT = 47615;
export const REDIRECT_URI = `http://localhost:${LOGIN_PORT}/callback`;

export function loginUrl(appId: string, scopes: string[], state: string, redirectUri: string): string {
  const u = new URL(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`);
  u.search = new URLSearchParams({
    client_id: appId, redirect_uri: redirectUri, state, response_type: 'code', scope: scopes.join(','),
    // Menanyakan lagi izin yang dulu ditolak.
    auth_type: 'rerequest',
  }).toString();
  return u.toString();
}

const page = (title: string, text: string) => `<!doctype html><html lang="id"><meta charset="utf-8"><title>${title}</title>
<body style="font:16px system-ui;max-width:34rem;margin:18vh auto;padding:0 1.5rem"><h1 style="font-size:1.4rem">${title}</h1><p>${text}</p></body></html>`;

function same(a: string, b: string): boolean {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export interface LoginAttempt { url: string; code: Promise<string>; redirectUri: string; cancel(): void }

/**
 * Login lewat browser bawaan pengguna. Kata sandi hanya diketik di facebook.com dan tidak pernah lewat aplikasi.
 * Facebook mengembalikan kode sekali pakai ke alamat lokal yang hanya bisa dijangkau dari komputer ini.
 */
export async function beginLogin(appId: string, scopes: string[], port = LOGIN_PORT, timeoutMs = 5 * 60_000): Promise<LoginAttempt> {
  const state = randomBytes(24).toString('hex');
  let settle!: { resolve(code: string): void; reject(e: Error): void };
  const code = new Promise<string>((resolve, reject) => { settle = { resolve, reject }; });
  code.catch(() => { /* ditangani pemanggil */ });

  const server: Server = createServer((req, res) => {
    const u = new URL(req.url ?? '/', 'http://localhost');
    const send = (status: number, title: string, text: string) => {
      res.writeHead(status, {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", connection: 'close',
      });
      res.end(page(title, text));
    };
    if (req.method !== 'GET' || u.pathname !== '/callback') return send(404, 'Tidak ditemukan', 'Alamat ini tidak dipakai.');
    if (!same(u.searchParams.get('state') ?? '', state)) return send(400, 'Permintaan ditolak', 'Permintaan ini tidak berasal dari aplikasi.');
    const got = u.searchParams.get('code');
    if (got) {
      send(200, 'Akun terhubung', 'Anda bisa menutup tab ini dan kembali ke FP Management.');
      settle.resolve(got);
    } else {
      send(200, 'Login dibatalkan', 'Tutup tab ini dan coba lagi dari FP Management.');
      settle.reject(new Error(u.searchParams.get('error') === 'access_denied'
        ? 'Login dibatalkan di Facebook.' : 'Facebook menolak login. Periksa App ID dan izin di aplikasi Meta Anda.'));
    }
    close();
  });
  const timer = setTimeout(() => { settle.reject(new Error('Waktu login habis (5 menit). Coba lagi.')); close(); }, timeoutMs);
  const close = () => { clearTimeout(timer); server.close(); };

  await new Promise<void>((resolve, reject) => {
    server.once('error', () => { clearTimeout(timer); reject(new Error(`Port ${port} sedang dipakai program lain. Tutup program itu atau pakai cara token.`)); });
    server.listen(port, 'localhost', resolve);
  });
  const redirectUri = `http://localhost:${(server.address() as AddressInfo).port}/callback`;
  return {
    url: loginUrl(appId, scopes, state, redirectUri), code, redirectUri,
    cancel: () => { settle.reject(new Error('Login dibatalkan.')); close(); },
  };
}

async function tokenCall(transport: Transport, params: Record<string, string>): Promise<{ token: string; expiresAt: string | null }> {
  const u = new URL(`${GRAPH_ORIGIN}/${GRAPH_VERSION}/oauth/access_token`);
  u.search = new URLSearchParams(params).toString();
  const res = await transport(u.toString(), {});
  let body: JsonObject;
  try { body = JSON.parse(res.body) as JsonObject; } catch { throw new Error('Jawaban Facebook tidak terbaca. Coba lagi.'); }
  if (body.error && typeof body.error === 'object') {
    const e = explain(body.error as JsonObject);
    throw new Error(e.info.kind === 'jaringan' ? e.message
      : 'Facebook menolak App ID, App Secret, atau tokennya. Periksa lagi ketiganya berasal dari aplikasi Meta yang sama.');
  }
  if (typeof body.access_token !== 'string') throw new Error('Facebook tidak mengirim token.');
  const secs = typeof body.expires_in === 'number' ? body.expires_in : null;
  return { token: body.access_token, expiresAt: secs ? new Date(Date.now() + secs * 1000).toISOString() : null };
}

export const exchangeCode = (t: Transport, appId: string, appSecret: string, code: string, redirectUri: string) =>
  tokenCall(t, { client_id: appId, client_secret: appSecret, redirect_uri: redirectUri, code });

/** Menukar token berumur beberapa jam menjadi sekitar 60 hari. */
export const extendToken = (t: Transport, appId: string, appSecret: string, token: string) =>
  tokenCall(t, { grant_type: 'fb_exchange_token', client_id: appId, client_secret: appSecret, fb_exchange_token: token });
