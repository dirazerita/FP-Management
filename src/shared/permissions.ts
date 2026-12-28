export interface PermissionSpec { name: string; required: boolean; use: string }

/** Izin yang dipakai aplikasi. Semua hanya dipakai untuk MEMBACA. */
export const PERMISSIONS: PermissionSpec[] = [
  { name: 'pages_show_list', required: true, use: 'Melihat daftar Fanpage di akun Anda.' },
  { name: 'pages_read_engagement', required: true, use: 'Membaca detail Fanpage, pengikut, dan postingan.' },
  { name: 'pages_manage_metadata', required: false, use: 'Membaca status aman, pelanggaran, dan pembatasan.' },
  { name: 'read_insights', required: false, use: 'Membaca statistik dan pendapatan.' },
  { name: 'pages_read_user_content', required: false, use: 'Membaca jumlah komentar dan ulasan.' },
  { name: 'business_management', required: false, use: 'Menemukan Fanpage yang dimiliki portofolio bisnis.' },
];
export const PERMISSION_NAMES = PERMISSIONS.map((p) => p.name);
