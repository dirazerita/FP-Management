const PATHS = {
  cari: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 4 4',
  perisai: 'M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Zm-3 9 2 2 4-4',
  koin: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm2.5 5.2C14 8.4 13 8 12 8c-1.400 0-2.500.8-2.500 2s1 1.700 2.500 2 2.500.8 2.500 2-1.100 2-2.500 2c-1 0-2-.4-2.500-1.200M12 6.500V8m0 8v1.500',
  kunci: 'M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm3 1 8-8m-3 3 3 3m-5 0 2 2',
  sambung: 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.700-5.700L12 7m2 3a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.700 5.700L12 17',
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="ikon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
