export interface Activity {
  id: string;
  title: string;
  priority: number;
  progress: number;
  expires: number;
}
export function current(queue: Activity[], now: number) {
  return queue.filter((a) => a.expires > now).sort((a, b) => b.priority - a.priority)[0];
}
export function register(queue: Activity[], item: Activity, now = Date.now()) {
  return [item, ...queue.filter((a) => a.id !== item.id && a.expires > now)];
}
