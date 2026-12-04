/** The browser's own date as `YYYY-MM-DD` — the screens' default for «today» (a component may read the clock; the model may not). The instant is a parameter for tests. */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
