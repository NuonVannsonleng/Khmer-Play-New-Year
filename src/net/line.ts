import type { DataConnection, Peer as PeerType } from 'peerjs';
import type { Pipe } from './room';

/**
 * Phones talk straight to each other (WebRTC). The free PeerJS service only introduces them, and the two STUN
 * servers only tell a phone its own public address. Set NEXT_PUBLIC_RELAY to a JSON list of TURN servers to help
 * phones whose networks refuse direct connections.
 */
const relay = (): RTCIceServer[] => {
  try {
    const v: unknown = JSON.parse(process.env.NEXT_PUBLIC_RELAY || '[]');
    return Array.isArray(v) ? (v as RTCIceServer[]) : [];
  } catch {
    return [];
  }
};
const options = () => ({
  debug: 0,
  config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, ...relay()] },
});
/** Only fetched when someone goes online. */
const load = () => import('peerjs').then((m) => m.Peer);
const address = (code: string) => `khmerplay-ny-${code.toLowerCase()}`;
const pipe = (c: DataConnection): Pipe => ({
  send(m) {
    if (!c.open) return;
    try {
      void c.send(m);
    } catch {
      /* closing */
    }
  },
  close() {
    // leave a moment for the last words to go out
    setTimeout(() => c.close(), 250);
  },
});
/** nobody: no such room right now. blocked: found, but the networks will not connect directly. */
export type Trouble = 'nobody' | 'blocked' | 'offline';
export interface Line {
  close(): void;
  /** start over now, for example after the phone was asleep */ retry(): void;
}

export function hostLine(
  code: string,
  o: {
    open(): void;
    wire(p: Pipe): { receive(m: unknown): void; closed(): void };
    taken(): void;
    trouble(t: Trouble): void;
  },
): Line {
  let peer: PeerType | null = null,
    dead = false,
    timer = 0,
    hidden = 0;
  const later = (f: () => void, ms: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => !dead && f(), ms);
  };
  const start = async () => {
    try {
      const Peer = await load();
      if (dead) return;
      peer?.destroy();
      const p = (peer = new Peer(address(code), options()));
      p.on('open', () => p === peer && !dead && o.open());
      p.on('connection', (c) => {
        const w = o.wire(pipe(c));
        c.on('data', (m) => w.receive(m));
        c.on('close', () => w.closed());
        c.on('error', () => w.closed());
      });
      p.on('disconnected', () => {
        if (p !== peer || dead) return;
        o.trouble('offline');
        later(() => (p.destroyed ? void start() : p.reconnect()), 1500);
      });
      p.on('error', (e) => {
        if (p !== peer || dead) return;
        if (e.type === 'unavailable-id') o.taken();
        else if (p.destroyed) later(() => void start(), 3000);
      });
    } catch {
      o.trouble('offline');
      later(() => void start(), 3000);
    }
  };
  const retry = () => {
    if (dead || !peer) return;
    if (peer.destroyed) void start();
    else {
      // friends already here stay connected; only the introduction service is called again
      if (!peer.disconnected) peer.disconnect();
      else peer.reconnect();
    }
  };
  // a phone that was switched to another app may have lost the service without being told
  const seen = () => {
    if (document.hidden) hidden = performance.now();
    else if (hidden && performance.now() - hidden > 4000) retry();
  };
  document.addEventListener('visibilitychange', seen);
  window.addEventListener('online', retry);
  void start();
  return {
    retry,
    close() {
      dead = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('online', retry);
      const p = peer;
      peer = null;
      setTimeout(() => p?.destroy(), 400);
    },
  };
}

export function guestLine(
  code: string,
  o: { open(p: Pipe): void; receive(m: unknown): void; lost(): void; trouble(t: Trouble): void },
): Line {
  let peer: PeerType | null = null,
    conn: DataConnection | null = null,
    dead = false,
    up = false,
    timer = 0,
    round = 0;
  const later = (f: () => void, ms: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => !dead && f(), ms);
  };
  const again = (ms: number) => later(() => void start(), ms);
  const start = async () => {
    const n = ++round,
      mine = () => !dead && n === round;
    up = false;
    try {
      const Peer = await load();
      if (!mine()) return;
      peer?.destroy();
      const p = (peer = new Peer(options()));
      let asked = false;
      // no answer at all within this time means the two networks cannot see each other
      later(() => {
        o.trouble(asked ? 'blocked' : 'offline');
        again(500);
      }, 15000);
      p.on('open', () => {
        if (!mine()) return;
        const c = (conn = p.connect(address(code), { reliable: true, serialization: 'json' }));
        asked = true;
        c.on('open', () => {
          if (!mine()) return;
          clearTimeout(timer);
          up = true;
          o.open(pipe(c));
        });
        c.on('data', (m) => mine() && o.receive(m));
        c.on('close', () => {
          if (!mine() || !up) return;
          o.lost();
          again(300);
        });
      });
      p.on('error', (e) => {
        if (!mine() || up) return;
        o.trouble(e.type === 'peer-unavailable' ? 'nobody' : 'offline');
        again(2500);
      });
    } catch {
      if (!mine()) return;
      o.trouble('offline');
      again(3000);
    }
  };
  const retry = () => {
    if (dead) return;
    if (up) o.lost();
    conn?.close();
    void start();
  };
  window.addEventListener('online', retry);
  void start();
  return {
    retry,
    close() {
      dead = true;
      clearTimeout(timer);
      window.removeEventListener('online', retry);
      const p = peer;
      peer = null;
      setTimeout(() => p?.destroy(), 400);
    },
  };
}
