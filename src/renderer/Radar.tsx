import { useEffect } from 'react';

/**
 * Radar hias di belakang isi layar. Hanya `transform` yang bergerak, sekitar 30 langkah per detik,
 * dan berhenti saat jendela tidak dipakai supaya laptop tidak bekerja sia-sia.
 */
export function Radar() {
  useEffect(() => {
    const set = () => document.documentElement.classList.toggle('istirahat', document.hidden || !document.hasFocus());
    set();
    const events = ['focus', 'blur'] as const;
    for (const e of events) window.addEventListener(e, set);
    document.addEventListener('visibilitychange', set);
    return () => { for (const e of events) window.removeEventListener(e, set); document.removeEventListener('visibilitychange', set); };
  }, []);
  return (
    <div className="radar" aria-hidden="true">
      <div className="sapuan" />
      <svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="99" /><circle cx="100" cy="100" r="70" /><circle cx="100" cy="100" r="35" /></svg>
    </div>
  );
}
