import { ReplicaClock } from './clock';
import type { Command, Packet, Replica } from '../../packages/protocol';
export async function api<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(
    '/api/' + url,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
  const data = await response.json();
  if (!response.ok) throw Error(data.error ?? 'Request failed');
  return data;
}
type Request = Extract<Command, { key: string }>;
type Reply = Extract<Packet, { type: 'ack' }>;
export class Connection {
  state?: Replica;
  country: number | null = null;
  speed = 1;
  revision = -1;
  online = false;
  zone = 'UTC';
  private socket?: WebSocket;
  private stopped = false;
  private clock = new ReplicaClock();
  private reconnect = 500;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private pending = new Map<
    string,
    { request: Request; resolve: (r: Reply) => void; reject: (e: Error) => void }
  >();
  onChange?: (p: Exclude<Packet, Reply>) => void;
  onStatus?: (s: string) => void;
  constructor(private world: string) {}
  get now() {
    return this.clock.read();
  }
  async connect() {
    this.stopped = false;
    const { ticket } = await api<{ ticket: string }>('ticket', {});
    if (this.stopped) return;
    const s = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/play',
    );
    this.socket = s;
    await new Promise<void>((resolve, reject) => {
      s.onopen = () => s.send(JSON.stringify({ type: 'hello', ticket, world: this.world }));
      s.onmessage = (e) => {
        const p: Packet = JSON.parse(e.data);
        if (p.type === 'ack') {
          const item = this.pending.get(p.key);
          if (!item) return;
          this.pending.delete(p.key);
          if (p.error) item.reject(Error(p.error));
          else item.resolve(p);
          return;
        }
        if (p.type === 'baseline') {
          if (p.world !== this.world) {
            this.stopped = true;
            s.close();
            reject(Error('World version changed. Reload the page.'));
            return;
          }
          this.state = p.state;
          this.country = p.country;
          this.speed = p.speed;
          this.zone = p.zone;
          this.online = true;
          this.reconnect = 500;
          for (const item of this.pending.values()) s.send(JSON.stringify(item.request));
          resolve();
          this.onStatus?.('Connected');
        } else {
          const r = this.state;
          if (!r || p.base !== this.revision) {
            s.send(JSON.stringify({ type: 'sync' }));
            return;
          }
          Object.assign(r.garrisons, p.garrisons);
          r.time = p.time;
          r.seats = p.seats;
          r.armies = r.armies.filter((a) => !p.remove.includes(a.id));
          r.armies.push(...p.add);
          for (const a of r.armies) {
            if (p.casualties[a.id]) {
              const lost = new Set(p.casualties[a.id]);
              a.troops = a.troops.filter((t) => !lost.has(t.id));
            }
            if (p.queues[a.id]) a.queue = p.queues[a.id];
          }
        }
        this.revision = p.revision;
        this.clock.sync(
          this.state!.time + Math.max(0, Math.min(1000, (p.epoch - p.anchorWall) * this.speed)),
          this.speed,
          p.type === 'baseline',
        );
        this.onChange?.(p);
      };
      s.onclose = (event) => {
        this.clock.freeze();
        this.online = false;
        reject(Error('Game connection interrupted'));
        if (event.code === 4401) {
          this.stopped = true;
          this.onStatus?.('Session ended. Sign in again.');
        }
        if (!this.stopped) this.retry();
      };
      s.onerror = () => s.close();
    });
  }
  private retry() {
    if (this.retryTimer || this.stopped) return;
    this.onStatus?.('Reconnecting');
    const delay = this.reconnect;
    this.reconnect = Math.min(10000, delay * 2);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      if (!this.stopped) this.connect().catch(() => this.retry());
    }, delay);
  }
  send(
    cmd:
      | Omit<Extract<Request, { type: 'claim' }>, 'key'>
      | Omit<Extract<Request, { type: 'order' }>, 'key'>,
  ): Promise<Reply> {
    if (!this.online) return Promise.reject(Error('Reconnect before giving an order'));
    const request = { ...cmd, key: crypto.randomUUID() };
    return new Promise((resolve, reject) => {
      this.pending.set(request.key, { request, resolve, reject });
      this.socket!.send(JSON.stringify(request));
    });
  }
  close() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this.socket?.close();
    for (const p of this.pending.values()) p.reject(Error('Signed out'));
    this.pending.clear();
  }
}
