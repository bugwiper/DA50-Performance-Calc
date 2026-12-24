// Shown once after an update: everything newer than the version installed before.
// Every release needs an entry here (checked by the tests), newest first.
export const changelog: { version: string; changes: string[] }[] = [
  { version: '0.5.0', changes: [
    'Landing with flaps LDG, T/O or UP, each with its vREF for your landing mass.',
    'Runway graphic: a third bar for the distance including your safety factor, and every bar is labelled.',
    'New “Go-around” card: rate of climb and gradient from the AFM, with the marked AFM pages.',
  ] },
  { version: '0.4.0', changes: [
    'New “Climb to cruise” card: time, fuel and ground distance to your flight level, from the AFM tables, with the marked AFM pages.',
    'New graph under the climb table: altitude over ground distance. Tap it to read any point.',
  ] },
  { version: '0.3.0', changes: [
    'This “What’s new” window appears after an update.',
    'The AFM pages can be opened without a result, then without highlighting.',
    'Climb speed buttons are now “Vy 79 · Flaps T/O” and “Vy 94 · Flaps UP” (was “Vclimb” or “Cruise 94”). The values are unchanged.',
  ] },
];

const parts = (v: string) => v.split('.').map(Number);
export const newer = (a: string, b: string) => {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};
export const changesSince = (seen: string, current: string) =>
  changelog.filter(e => newer(e.version, seen) && !newer(e.version, current));
