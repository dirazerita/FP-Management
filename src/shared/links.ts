const HOSTS = ['facebook.com', 'meta.com', 'fb.com'];
/** Hanya alamat https milik Facebook/Meta yang boleh dibuka dari aplikasi. */
export function safeLink(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    return HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`)) ? u.toString() : null;
  } catch { return null; }
}
