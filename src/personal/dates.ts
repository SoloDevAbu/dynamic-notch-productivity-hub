export function shift(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}
export function range(d: Date, view: string, monday: boolean) {
  const month = view === "Month";
  const anchor = month ? new Date(d.getFullYear(), d.getMonth(), 1) : shift(d, 0);
  const step = month ? 42 : view === "Week" ? 7 : view === "Upcoming" ? 30 : 1;
  const start =
    month || step === 7 ? shift(anchor, -((anchor.getDay() + 7 - Number(monday)) % 7)) : anchor;
  return {
    from: +start,
    to: +shift(start, step),
    days: Array.from({ length: step }, (_, i) => shift(start, i)),
  };
}
