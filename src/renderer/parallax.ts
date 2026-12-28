/**
 * Lapisan latar (langit, gunung, bukit, depan) bergeser dengan kecepatan berbeda saat area mana pun digulir.
 * Yang diubah hanya `transform`, jadi pekerjaannya di kartu grafis dan tidak menggambar ulang isi layar.
 */
const REACH = 260;

/** Awalnya mengikuti guliran apa adanya, lalu melandai supaya pemandangan tidak habis di daftar yang panjang. */
export const eased = (scrollTop: number): number => REACH * (1 - Math.exp(-Math.max(0, scrollTop) / REACH));

export function startParallax(root: HTMLElement): () => void {
  const layers = [...root.querySelectorAll<HTMLElement>('[data-laju]')].map((el) => ({ el, speed: Number(el.dataset.laju) }));
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let target = 0; let now = 0; let frame = 0;

  const paint = () => { for (const { el, speed } of layers) el.style.transform = `translate3d(0, ${(-now * speed).toFixed(2)}px, 0)`; };
  const step = () => {
    const gap = target - now;
    // Sedikit diredam supaya pindah layar atau tab tidak membuat latar melompat.
    now = Math.abs(gap) < 0.3 ? target : now + gap * 0.35;
    paint();
    frame = now === target ? 0 : requestAnimationFrame(step);
  };
  const run = () => { if (!frame) frame = requestAnimationFrame(step); };
  const onScroll = (e: Event) => {
    if (still.matches || !(e.target instanceof HTMLElement) || e.target.dataset.gulir === undefined) return;
    target = eased(e.target.scrollTop);
    run();
  };
  const onMotion = () => { if (still.matches) { cancelAnimationFrame(frame); frame = 0; target = now = 0; paint(); } };

  // Peristiwa scroll tidak naik ke induk, jadi ditangkap di fase capture.
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
  still.addEventListener('change', onMotion);
  paint();
  return () => { document.removeEventListener('scroll', onScroll, { capture: true }); still.removeEventListener('change', onMotion); cancelAnimationFrame(frame); };
}
