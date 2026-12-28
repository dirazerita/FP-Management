import type { Json, JsonObject } from './types';

export type FieldType = 'text' | 'number' | 'bool' | 'date' | 'object';
export interface FieldSpec {
  key: string;
  label: string;
  group: string;
  type: FieldType;
  /** Permintaan yang dikirim bila berbeda dari nama field, misalnya memilih sub-field. */
  query?: string;
  note?: string;
}

const f = (group: string) => (key: string, label: string, type: FieldType = 'text', extra: Partial<FieldSpec> = {}): FieldSpec =>
  ({ key, label, group, type, ...extra });

const identitas = f('Identitas');
const jangkauan = f('Pengikut dan penilaian');
const status = f('Status dan verifikasi');
const uang = f('Iklan dan monetisasi');
const kontak = f('Kontak dan lokasi');
const profil = f('Profil usaha');
const koneksi = f('Akun yang terhubung');
const pesan = f('Pesan dan kotak masuk');

/**
 * Field node Page yang tercantum di referensi Graph API Meta.
 * Field yang ditolak Facebook untuk sebuah Halaman tidak menggagalkan yang lain (lihat main/graph.ts).
 */
export const PAGE_FIELDS: FieldSpec[] = [
  identitas('id', 'ID Fanpage'),
  identitas('name', 'Nama'),
  identitas('username', 'Nama pengguna'),
  identitas('link', 'Alamat Fanpage'),
  identitas('category', 'Kategori utama'),
  identitas('category_list', 'Semua kategori', 'object', { query: 'category_list{id,name}' }),
  identitas('about', 'Tentang'),
  identitas('description', 'Deskripsi'),
  identitas('bio', 'Bio'),
  identitas('general_info', 'Info umum'),
  identitas('name_with_location_descriptor', 'Nama dengan lokasi'),
  identitas('global_brand_page_name', 'Nama merek global'),
  identitas('cover', 'Foto sampul', 'object', { query: 'cover{id,source}' }),
  identitas('start_info', 'Tanggal mulai usaha', 'object'),
  identitas('birthday', 'Tanggal lahir'),

  jangkauan('followers_count', 'Pengikut', 'number'),
  jangkauan('fan_count', 'Suka', 'number', { note: 'Pada Fanpage versi baru, angka ini sama dengan jumlah pengikut.' }),
  jangkauan('new_like_count', 'Suka baru sejak login terakhir', 'number'),
  jangkauan('talking_about_count', 'Orang yang membicarakan', 'number'),
  jangkauan('were_here_count', 'Orang yang pernah ke sini', 'number'),
  jangkauan('checkins', 'Check-in', 'number'),
  jangkauan('overall_star_rating', 'Nilai bintang', 'number'),
  jangkauan('rating_count', 'Jumlah penilaian', 'number'),
  jangkauan('country_page_likes', 'Suka di negara ini', 'number'),

  status('is_published', 'Terbit untuk umum', 'bool'),
  status('verification_status', 'Verifikasi (centang)'),
  status('has_transitioned_to_new_page_experience', 'Sudah memakai Fanpage versi baru', 'bool'),
  status('is_permanently_closed', 'Tutup permanen', 'bool'),
  status('temporary_status', 'Status sementara usaha'),
  status('is_unclaimed', 'Belum diklaim', 'bool'),
  status('is_owned', 'Dimiliki', 'bool'),
  status('is_community_page', 'Halaman komunitas', 'bool'),
  status('is_chain', 'Bagian dari jaringan toko', 'bool'),
  status('can_post', 'Anda bisa memposting', 'bool'),
  status('merchant_review_status', 'Peninjauan kebijakan jualan'),

  uang('is_eligible_for_branded_content', 'Boleh memakai konten bermerek', 'bool'),
  uang('promotion_eligible', 'Boleh mempromosikan postingan', 'bool'),
  uang('promotion_ineligible_reason', 'Alasan tidak boleh promosi'),
  uang('offer_eligible', 'Boleh membuat penawaran', 'bool'),
  uang('supports_donate_button_in_live_video', 'Tombol donasi di siaran langsung', 'bool'),
  uang('leadgen_tos_accepted', 'Ketentuan formulir prospek disetujui', 'bool'),
  uang('copyright_whitelisted_ig_partners', 'Akun Instagram bebas pencocokan hak cipta', 'object'),

  kontak('phone', 'Telepon'),
  kontak('emails', 'Email', 'object'),
  kontak('website', 'Situs web'),
  kontak('single_line_address', 'Alamat'),
  kontak('location', 'Lokasi', 'object'),
  kontak('place_type', 'Jenis tempat'),
  kontak('hours', 'Jam buka', 'object'),
  kontak('is_always_open', 'Selalu buka', 'bool'),
  kontak('parking', 'Parkir', 'object'),
  kontak('public_transit', 'Angkutan umum'),
  kontak('privacy_info_url', 'Kebijakan privasi'),
  kontak('impressum', 'Impressum'),
  kontak('delivery_and_pickup_option_info', 'Pesan antar', 'object'),

  profil('founded', 'Didirikan'),
  profil('mission', 'Misi'),
  profil('company_overview', 'Profil perusahaan'),
  profil('products', 'Produk'),
  profil('awards', 'Penghargaan'),
  profil('general_manager', 'Manajer umum'),
  profil('price_range', 'Kisaran harga'),
  profil('payment_options', 'Cara bayar', 'object'),
  profil('restaurant_services', 'Layanan restoran', 'object'),
  profil('personal_info', 'Info pribadi'),
  profil('members', 'Anggota'),
  profil('genre', 'Genre'),
  profil('artists_we_like', 'Artis yang disukai'),
  profil('record_label', 'Label rekaman'),

  koneksi('business', 'Portofolio bisnis pemilik', 'object', { query: 'business{id,name}' }),
  koneksi('instagram_business_account', 'Akun Instagram profesional', 'object', { query: 'instagram_business_account{id}' }),
  koneksi('connected_instagram_account', 'Akun Instagram terhubung', 'object', { query: 'connected_instagram_account{id}' }),
  koneksi('has_whatsapp_number', 'Punya nomor WhatsApp', 'bool'),
  koneksi('has_whatsapp_business_number', 'Punya nomor WhatsApp Business', 'bool'),
  koneksi('whatsapp_number', 'Nomor WhatsApp'),
  koneksi('parent_page', 'Fanpage induk', 'object', { query: 'parent_page{id,name}' }),

  pesan('unread_message_count', 'Pesan belum dibaca', 'number'),
  pesan('unread_notif_count', 'Notifikasi belum dibaca', 'number'),
  pesan('unseen_message_count', 'Pesan belum dilihat', 'number'),
  pesan('messaging_feature_status', 'Status fitur pesan', 'object'),
  pesan('is_messenger_platform_bot', 'Memakai bot Messenger', 'bool'),
  pesan('is_messenger_bot_get_started_enabled', 'Tombol Mulai di Messenger', 'bool'),
];

export const FIELD_GROUPS = [...new Set(PAGE_FIELDS.map((x) => x.group))];

const VERIFICATION: Record<string, string> = {
  blue_verified: 'Terverifikasi (centang biru)',
  gray_verified: 'Terverifikasi (centang abu-abu)',
  not_verified: 'Tidak terverifikasi',
};

export const nf = new Intl.NumberFormat('id-ID');

function flat(v: Json | undefined): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'Ya' : 'Tidak';
  if (typeof v === 'number') return nf.format(v);
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map(flat).filter(Boolean).join(', ');
  if (typeof v.name === 'string') return typeof v.id === 'string' ? `${v.name} (ID ${v.id})` : v.name;
  if (typeof v.id === 'string' && Object.keys(v).length === 1) return `ID ${v.id}`;
  return Object.entries(v)
    .filter(([, x]) => x !== null && x !== undefined && x !== '')
    .map(([k, x]) => `${k.replace(/_/g, ' ')}: ${flat(x)}`)
    .join('; ');
}

/** Teks siap tampil, atau null bila Facebook tidak mengirim nilainya. */
export function formatField(spec: FieldSpec, fields: JsonObject): string | null {
  const v = fields[spec.key];
  if (v === undefined || v === null || v === '') return null;
  if (Array.isArray(v) && v.length === 0) return null;
  if (spec.key === 'verification_status' && typeof v === 'string') return VERIFICATION[v] ?? v;
  if (spec.key === 'id' || spec.key === 'phone' || spec.key === 'whatsapp_number') return String(v);
  if (spec.key === 'cover' && typeof v === 'object' && !Array.isArray(v)) return v.source ? 'Ada' : null;
  if (spec.key === 'overall_star_rating' && typeof v === 'number') return v === 0 ? null : v.toLocaleString('id-ID');
  return flat(v) || null;
}
