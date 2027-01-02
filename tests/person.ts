/**
 * A scripted person for the classic games. It only looks at what the screen shows, answers after a human delay,
 * and misses sometimes. It must stay self-contained: the browser tests send its source into the page.
 */
export interface Hands {
  hold: Record<string, boolean>;
  tap: string[];
}
export function person(m: any, s: any, h: any, mode: string, variant: string, t: number): Hands {
  const o: Hands = { hold: { left: false, right: false, up: false, down: false, alt: false, act: false }, tap: [] },
    delay = m.delay ?? 0.28,
    rnd = () => {
      m.r = ((m.r ?? 7) * 16807) % 2147483647;
      return m.r / 2147483647;
    },
    /** true once `cond` has been on show for the reaction time */
    seen = (key: string, cond: boolean, d = delay) => {
      m.at ??= {};
      if (!cond) {
        m.at[key] = null;
        return false;
      }
      m.at[key] ??= t + d * (0.8 + rnd() * 0.5);
      return t >= m.at[key];
    },
    every = (key: string, gap: number) => {
      m.ev ??= {};
      if (t < (m.ev[key] ?? 0)) return false;
      m.ev[key] = t + gap;
      return true;
    },
    toward = (d: number, w: number) => {
      if (d > w) o.hold.right = true;
      else if (d < -w) o.hold.left = true;
    };
  if (!h.enabled) return o;
  if (mode === 'chol-chhoung') {
    // the second side sees the court from the other end
    const mir = h.turn === 1 ? -1 : 1;
    if (h.scheme === 'catch') {
      if (seen('lob', s.phase === 'flight' && s.landZ !== null)) {
        if (m.lobNo !== s.throwNo) {
          m.lobNo = s.throwNo;
          m.off = (rnd() - 0.5) * 0.7;
        }
        toward(mir * (s.landZ + m.off - s.catchZ[s.catcher]), 0.1);
        const eta = (Math.abs(s.side * 3.21 - s.ball.x) - 0.02) / Math.max(1, Math.abs(s.ball.vx));
        if (eta < 0.13 + (m.jit ?? 0) && m.caught !== s.throwNo) {
          m.caught = s.throwNo;
          m.jit = (rnd() - 0.5) * 0.26;
          o.tap.push('act');
        }
      }
    } else if (h.scheme === 'throw') {
      const c = s.catcher,
        target = s.catchZ[c];
      toward(mir * (target - s.aim.z), 0.12);
      if (s.pt > 0.9 + rnd() && Math.abs(target - s.aim.z) < 0.25 && every('throw', 1)) o.tap.push('act');
    } else if (h.scheme === 'dodge' && seen('dodge', s.phase === 'flight' && s.landZ !== null, 0.4)) {
      const d = s.catchZ[s.catcher] - s.landZ;
      if (Math.abs(d) < 0.6) toward(d >= 0 ? 1 : -1, 0);
    }
  } else if (mode === 'bos-angkunh') {
    if (s.phase === 'aim') {
      const classic = s.felled !== undefined,
        up = s.targets.filter((q: any) => !q.down && (!classic || q.lane === s.side)),
        sides = up.filter((q: any) => !classic && Math.abs(q.x) > 0.2),
        q = (sides.length ? sides : up).sort((a: any, b: any) => Math.abs(b.x) - Math.abs(a.x))[0];
      if (q) {
        m.err = m.shot === s.shotId ? m.err : (rnd() - 0.5) * 0.11;
        m.shot = s.shotId;
        const want = Math.atan2(q.x + Math.sign(q.x) * 0.02, 1.85 - q.z) + m.err;
        if (!s.charging) {
          toward(want - s.yaw, 0.008);
          if (Math.abs(want - s.yaw) < 0.012 && s.pt > 0.5) o.hold.act = true;
        } else o.hold.act = s.power < 0.6 + m.err * 3;
      }
    } else if (s.phase === 'knock' && s.since > 0.5 && every('chous', 0.6)) o.tap.push('act');
  } else if (mode === 'teanh-proat') {
    const n = Math.floor(s.pulse + 0.06 + (m.jit ?? 0));
    if (s.phase === 'pull' && n !== m.beat) {
      m.beat = n;
      m.jit = (rnd() - 0.5) * 0.5;
      if (rnd() > 0.06) o.tap.push(h.turn === 1 && s.next2 ? s.next2 : s.next);
    }
  } else if (mode === 'leak-kanseng') {
    if (h.scheme === 'sprint') {
      if (every('foot', 0.21 + rnd() * 0.05)) o.tap.push(s.legs[h.turn].foot);
    } else if (h.scheme === 'check') {
      // only what a person could see: the walker's hand is empty, and they have just passed behind me
      const me = s.seat.indexOf(h.turn),
        gone = s.cloth && (s.a - s.cloth.a) * 3 > 1.9;
      if (seen('empty', !!gone, 0.5) && (s.cloth.seat === me ? true : rnd() < 0.3) && every('check', 2.5)) o.tap.push('act');
    } else if (h.scheme === 'drop') {
      if (s.beside >= 0 && s.walked > 3.2 && every('drop', 0.6)) o.tap.push('act');
    }
  } else if (mode === 'chab-kon-khlaeng') {
    const q = s.chain[3];
    let dx: number, dz: number;
    if (h.scheme === 'hunt') {
      // run wide round the hen on one side, then cut in
      const a = Math.atan2(s.hawk.x - s.hen.x, s.hawk.z - s.hen.z),
        b = Math.atan2(q.x - s.hen.x, q.z - s.hen.z),
        d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
      if (every('side', 2.4)) m.side = rnd() < 0.5 ? -1 : 1;
      const k = Math.abs(d) < 0.9 ? d : m.side * 1.0,
        r = Math.abs(d) < 0.9 ? 1.4 : 2.1;
      dx = s.hen.x + Math.sin(a + k) * r - s.hawk.x;
      dz = s.hen.z + Math.cos(a + k) * r - s.hawk.z;
      if (Math.abs(d) < 0.8 || Math.hypot(q.x - s.hawk.x, q.z - s.hawk.z) < 1.5) {
        dx = q.x - s.hawk.x;
        dz = q.z - s.hawk.z;
        if (every('dash', 0.6)) o.tap.push('act');
      }
    } else {
      dx = (s.hawk.x + q.x) / 2 - s.hen.x;
      dz = (s.hawk.z + q.z) / 2 - s.hen.z;
      if (seen('rush', s.hawkPhase === 'dash', 0.26) && every('block', 0.6)) o.tap.push('act');
    }
    if (Math.abs(dx) > 0.15) o.hold[dx > 0 ? 'right' : 'left'] = true;
    if (Math.abs(dz) > 0.15) o.hold[dz > 0 ? 'down' : 'up'] = true;
  } else if (mode === 'kouh-traloak') {
    if (variant === 'race') {
      const bal = h.meters[0]?.v ?? 1;
      if (every('step', (bal < 0.45 ? 0.5 : 0.33) + rnd() * 0.06)) o.tap.push(s.me.lastLane === 0 ? 'right' : 'left');
    } else {
      const n = s.chart.notes.find((x: any) => !s.judged.has(x.id));
      if (n && n.id !== m.note && s.time > n.t - 0.01 + (m.jit ?? 0)) {
        m.note = n.id;
        m.jit = (rnd() - 0.5) * 0.24;
        o.tap.push('act');
      }
    }
  } else if (mode === 'lort-antaek') {
    if (h.scheme === 'guard') {
      if (seen('leap', s.phase === 'crouch' || s.phase === 'air', 0.25)) o.tap.push('act');
    } else if (s.phase === 'roam') {
      const g = (Math.round((s.a / (Math.PI * 2)) * 8 - 0.5) + 16) % 8;
      const low = s.arms[g] < 0.5;
      if (m.gap === g && m.was && low) m.read = rnd() < (s.tired[g] > 0 ? 0.8 : 0.6);
      if (m.gap !== g) m.read = false;
      m.gap = g;
      m.was = !low;
      if (seen('tired', !!m.read && low, 0.22)) {
        m.read = false;
        o.tap.push('act');
      }
    }
  } else if (mode === 'kham-pekuok') {
    // wait for the fruit, answer a little early or late
    const f = s.fruit[h.turn],
      x = Math.sin(f.th) * 1.15;
    if (!f.chew && !f.bump && s.phase === 'eat' && every('look', 0.03)) {
      const soon = x + f.w * 1.15 * 0.05;
      if (x * soon <= 0.002 && Math.abs(f.w) > 0.2 && rnd() < 0.55) {
        m.late = t + rnd() * 0.05;
      }
    }
    if (m.late && t >= m.late) {
      m.late = 0;
      o.tap.push('act');
    }
  } else if (mode === 'ram-kaoey') {
    if (seen('stop', s.phase === 'grab', 0.3) && every('sit', 0.5)) o.tap.push('act');
  } else if (mode === 'boum-teuk') {
    const c = s.c[h.turn];
    if (c.st === 'sip') o.hold.act = c.cough <= 0 && c.mouth < 0.88 + (m.jit ?? 0);
    else if (c.st === 'pour') o.hold.act = true;
    else if (every('foot', 0.21 + rnd() * 0.05)) {
      m.jit = (rnd() - 0.5) * 0.12;
      o.tap.push(rnd() < 0.03 ? 'left' : c.legs.foot);
    }
  } else if (mode === 'pongrat') {
    if (h.scheme === 'tap') {
      const c = s.chases.find((x: any) => x.phase === 'walk' && s.couples[x.side[0].couple].who.includes(h.turn));
      if (c?.beside >= 0 && c.walked > 3.5 && every('tap', 0.6)) o.tap.push('act');
    } else if (h.scheme === 'swap') {
      if (seen('swap', true, 0.28) && every('swapped', 1)) o.tap.push('act');
    } else if (h.scheme === 'sprint') {
      seen('swap', false);
      if (every('foot', 0.21 + rnd() * 0.05)) o.tap.push(s.legs[h.turn].foot);
    }
  } else if (mode === 'lout-bav') {
    const r = s.r[h.turn];
    if (r.lean > 0.22) o.hold.left = true;
    else if (r.lean < -0.22) o.hold.right = true;
    if (r.air < 0 && r.ground > 0.1 + (m.jit ?? 0) && Math.abs(r.lean) < 0.6 && every('hop', 0.3)) {
      m.jit = rnd() * 0.16;
      o.tap.push('act');
    }
  } else if (mode === 'dandeum-sloek') {
    // the side I run for now
    const at = s.who.indexOf(h.turn),
      me = s.r[at],
      he = s.r[1 - at],
      side = at ? 1 : -1;
    let dx: number, dz: number;
    if (s.holder === at) {
      dx = side * 6 - me.x;
      dz = (me.z - he.z) * 1.5;
    } else if (s.holder >= 0) {
      dx = he.x + he.vx * 0.2 - me.x;
      dz = he.z + he.vz * 0.2 - me.z;
      if (Math.hypot(he.x - me.x, he.z - me.z) < 0.9 && every('reach', 0.75)) o.tap.push('act');
    } else {
      const mine = Math.hypot(me.x, me.z),
        his = Math.hypot(he.x, he.z),
        go = his - mine > 0.35 || s.pt > 5;
      dx = (go ? 0 : side * 1.0) - me.x;
      dz = -me.z;
      if (go && mine < 0.6 && every('grab', 0.3)) o.tap.push('act');
    }
    if (Math.abs(dx) > 0.12) o.hold[dx > 0 ? 'right' : 'left'] = true;
    if (Math.abs(dz) > 0.12) o.hold[dz > 0 ? 'down' : 'up'] = true;
  } else if (mode === 'veay-kaom') {
    // blindfolded: nothing to go on but the shouting
    if (m.calls !== s.calls || m.pl !== s.player) {
      m.calls = s.calls;
      m.pl = s.player;
      m.until = t + 0.3 + (s.call < 2 ? 0.18 + rnd() * 0.3 : 0.6);
      if (s.call === 4 && s.phase === 'walk') o.tap.push('act');
    }
    if (t < m.until && t > m.until - 0.75) {
      if (s.call === 0) o.hold.left = true;
      if (s.call === 1) o.hold.right = true;
      if (s.call === 2) o.hold.up = true;
      if (s.call === 3) o.hold.down = true;
    }
  }
  return o;
}
