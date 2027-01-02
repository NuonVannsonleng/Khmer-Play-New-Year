import { BaseSim } from '../core/base';
import { type Rng, rng } from '../core/rng';
import { type Btn, type Cmd, type Handoff, type MatchConfig, STEP, type PlayerStats } from '../core/types';
import { DECREES, ECHO_SKILL, RULES as R, dealDecrees, echoSequence, exactMatches, passes } from './rules';

type Phase =
  'intro' | 'pick' | 'whisper' | 'step' | 'reveal' | 'decree' | 'perform' | 'vote' | 'tally' | 'show' | 'echo' | 'echoEnd';
export interface SdaechState {
  phase: Phase;
  pt: number;
  round: number;
  predictor: number;
  chooser: number;
  /** hidden until the reveal */ secret: number | null;
  stepped: number | null;
  match: boolean | null;
  king: number;
  performer: number;
  decree: number | null;
  offers: [number, number];
  swapped: boolean;
  votesIn: number;
  voters: number;
  voter: number;
  passed: boolean | null;
  yes: number;
  sequence: Btn[];
  showing: number;
  entered: Btn[];
  correct: boolean[];
  botGot: number;
}
/** Three friends stand forward in every round. The King only ever learns the name once it is locked. */
export class SdaechSim extends BaseSim<SdaechState> {
  private s!: SdaechState;
  private commit = -1;
  private votes: boolean[] = [];
  private bot!: Rng;
  private stats: PlayerStats[] = [];
  private deals: [number, number][] = [];
  private order: number[] = [];
  private r!: Rng;
  private botStep = 0;
  constructor(c: MatchConfig) {
    super(c);
    this.init();
  }
  snapshot() {
    return this.s;
  }
  get party() {
    return this.cfg.variant === 'challenges' && this.cfg.players.filter((p) => p.kind === 'human').length > 1;
  }
  get echo() {
    return this.cfg.variant === 'challenges' && !this.party;
  }
  protected init() {
    this.bot = rng(this.cfg.seed, 'bot');
    this.r = rng(this.cfg.seed, 'play');
    this.stats = this.cfg.players.map(() => ({ matches: 0, dodges: 0, performed: 0, exact: 0 }));
    this.votes = [];
    this.deals = dealDecrees(this.cfg.seed, this.cfg.players.length * R.cycles);
    this.s = {
      phase: 'intro',
      pt: 0,
      round: 0,
      predictor: 0,
      chooser: 1,
      secret: null,
      stepped: null,
      match: null,
      king: 0,
      performer: 1,
      decree: null,
      offers: [0, 1],
      swapped: false,
      votesIn: 0,
      voters: 0,
      voter: 0,
      passed: null,
      yes: 0,
      sequence: [],
      showing: -1,
      entered: [],
      correct: [],
      botGot: 0,
    };
    this.hud.roundUnit = this.party ? 'hud.turn' : 'hud.round';
    this.hud.rounds = this.party
      ? this.crowd
        ? Math.ceil(this.cfg.players.length / 2)
        : this.cfg.players.length * R.cycles
      : this.echo
        ? R.echoRounds
        : R.rounds;
    this.say(this.party ? 'sdaech.partyIntro' : this.echo ? 'sdaech.echoIntro' : 'sdaech.cue');
  }
  private go(p: Phase) {
    const s = this.s;
    s.phase = p;
    s.pt = 0;
    this.hud.choices = null;
    this.hud.enabled = false;
    this.hud.time = null;
    this.hud.scheme = 'none';
  }
  private ask(p: Phase, who: number, scheme: 'choose' | 'decree' | 'perform' | 'vote' | 'echo', choices: number[] | null) {
    this.go(p);
    this.hud.turn = who;
    this.hud.scheme = scheme;
    this.hud.choices = choices;
    this.hud.enabled = !this.isBot(who);
    this.botStep = 0.9 + this.bot() * 0.8;
  }
  /* ---- secret name ---- */
  private startRound() {
    const s = this.s;
    this.hud.round = s.round + 1;
    s.predictor = s.round % 2;
    s.chooser = 1 - s.predictor;
    s.secret = null;
    s.stepped = null;
    s.match = null;
    this.commit = -1;
    this.ask('pick', s.predictor, 'choose', [0, 1, 2]);
    this.say(this.isBot(s.predictor) ? 'sdaech.botPicks' : 'sdaech.pick');
  }
  private lockSecret(i: number) {
    if (this.commit >= 0) return;
    this.commit = i;
    this.emit('whisper', { p: this.s.predictor });
    if (this.pass(this.s.chooser, 'handoff.sdaech', true)) {
      this.hud.choices = null;
      this.hud.scheme = 'none';
      return;
    }
    this.go('whisper');
    this.say('sdaech.whisper');
  }
  private askStep() {
    const s = this.s;
    this.ask('step', s.chooser, 'choose', [0, 1, 2]);
    this.say(this.isBot(s.chooser) ? 'sdaech.botSteps' : 'sdaech.step');
  }
  private stepForward(i: number) {
    const s = this.s;
    if (s.stepped !== null) return;
    s.stepped = i;
    this.go('reveal');
    this.say('sdaech.calls');
    this.emit('stepped', { p: s.chooser, i });
  }
  private reveal() {
    const s = this.s;
    s.secret = this.commit;
    s.match = s.secret === s.stepped;
    const w = s.match ? s.predictor : s.chooser;
    this.stats[w][s.match ? 'matches' : 'dodges']++;
    const plain = this.cfg.variant === 'classic' && !s.match;
    this.award(`round${s.round}`, w, plain ? 0 : 1);
    this.toast(plain ? 'sdaech.c.miss' : s.match ? 'sdaech.match' : 'sdaech.noMatch', plain ? 'info' : 'great', { p: w });
    this.emit(s.match ? 'match' : 'nomatch', { p: w, i: s.secret });
    this.emit('roundEnd', { i: s.round });
  }
  /* ---- party challenges ---- */
  /** With more than six people each is king or performer once, and three of them judge. */
  private get crowd() {
    return this.cfg.players.length > 6;
  }
  private kingOf(round: number) {
    return (round * (this.crowd ? 2 : 1)) % this.cfg.players.length;
  }
  private startTurn() {
    const s = this.s,
      n = this.cfg.players.length;
    this.hud.round = s.round + 1;
    s.king = this.kingOf(s.round);
    s.performer = (s.king + 1) % n;
    s.decree = null;
    s.swapped = false;
    s.passed = null;
    s.yes = 0;
    s.votesIn = 0;
    s.voters = this.crowd ? 3 : n - 1;
    this.votes = [];
    s.offers = this.deals[s.round];
    this.ask('decree', s.king, 'decree', s.offers);
    this.say('sdaech.chooseDecree', { p: s.king });
  }
  private decreeChosen(i: number) {
    const s = this.s;
    s.decree = s.offers[i];
    this.ask('perform', s.performer, 'perform', null);
    this.hud.time = R.perform;
    this.say(DECREES[s.decree]);
    this.emit('decree', { p: s.performer });
  }
  private startVotes() {
    const s = this.s;
    this.stats[s.performer].performed++;
    this.order = this.cfg.players.map((_, i) => i).filter((i) => i !== s.performer);
    this.order.sort((a, b) => (a === s.king ? -1 : b === s.king ? 1 : a - b));
    if (this.crowd) this.order = [0, 4, 9].map((k) => this.order[k % this.order.length]);
    this.nextVote();
  }
  private nextVote() {
    const s = this.s,
      v = this.order[s.votesIn];
    if (v === undefined) {
      s.yes = this.votes.filter(Boolean).length;
      s.passed = passes(this.votes);
      this.go('tally');
      this.award(`turn${s.round}`, s.performer, s.passed ? 1 : 0);
      this.toast(s.passed ? 'sdaech.passed' : 'sdaech.notPassed', s.passed ? 'great' : 'info', {
        p: s.performer,
        y: s.yes,
        n: s.voters,
      });
      this.say(null);
      this.emit(s.passed ? 'match' : 'nomatch', { p: s.performer });
      this.emit('roundEnd', { i: s.round });
      return;
    }
    s.voter = v;
    if (!this.pass(v, 'handoff.vote', true)) this.ask('vote', v, 'vote', null);
  }
  /* ---- solo echo ---- */
  private startEcho() {
    const s = this.s;
    this.hud.round = s.round + 1;
    s.sequence = echoSequence(this.r, R.echoStart + s.round);
    s.entered = [];
    s.correct = [];
    s.showing = -1;
    s.botGot = 0;
    this.go('show');
    this.hud.turn = 0;
    this.say('sdaech.watch');
  }
  private echoDone() {
    const s = this.s,
      n = exactMatches(s.sequence, s.entered),
      full = n === s.sequence.length;
    this.stats[0].exact += n;
    this.award(`echo${s.round}`, 0, n + (full ? 2 : 0));
    const k = ECHO_SKILL[this.cfg.difficulty];
    s.botGot = s.sequence.filter(() => this.bot() < k).length;
    if (this.cfg.players[1]) {
      this.award(`echoBot${s.round}`, 1, s.botGot + (s.botGot === s.sequence.length ? 2 : 0));
      this.stats[1].exact += s.botGot;
    }
    this.go('echoEnd');
    this.toast(full ? 'sdaech.echoAll' : 'sdaech.echoSome', full ? 'great' : 'info', { n, t: s.sequence.length });
    this.say(null);
    this.emit(full ? 'match' : 'nomatch', { p: 0 });
    this.emit('roundEnd', { i: s.round });
  }

  protected onReady(h: Handoff) {
    const s = this.s;
    if (s.phase === 'pick') {
      this.go('whisper');
      this.say('sdaech.whisper');
    } else if (s.phase === 'perform' || s.phase === 'vote') this.ask('vote', h.to, 'vote', null);
    else if (s.phase === 'tally') this.startTurn();
    else if (s.phase === 'intro') this.startTurn();
    if (s.phase === 'vote') this.say('sdaech.vote', { p: s.performer });
  }
  protected onInput(p: number, c: Cmd) {
    const s = this.s;
    if (!this.hud.enabled || p !== this.hud.turn || this.isBot(p)) return;
    if (s.phase === 'echo' && c.t === 'down' && c.k !== 'act' && c.k !== 'alt') {
      this.enter(c.k);
      return;
    }
    if (c.t !== 'choose') return;
    if (s.phase === 'pick' && c.i >= 0 && c.i < 3) this.lockSecret(c.i);
    else if (s.phase === 'step' && c.i >= 0 && c.i < 3) this.stepForward(c.i);
    else this.choose(c.i);
  }
  private choose(i: number) {
    const s = this.s,
      c = { i };
    if (s.phase === 'decree' && (c.i === 0 || c.i === 1)) this.decreeChosen(c.i);
    else if (s.phase === 'perform') {
      if (c.i === 0) this.startVotes();
      else if (c.i === 1 && !s.swapped) {
        s.swapped = true;
        s.decree = s.offers.find((d) => d !== s.decree) ?? s.decree;
        s.pt = 0;
        if (s.decree !== null) this.say(DECREES[s.decree]);
        this.emit('decree', { p: s.performer });
      } else if (c.i === 2) {
        this.go('tally');
        s.passed = false;
        this.award(`turn${s.round}`, s.performer, 0);
        this.toast('sdaech.skipped', 'info', { p: s.performer });
        this.say(null);
        this.emit('roundEnd', { i: s.round });
      }
    } else if (s.phase === 'vote' && (c.i === 0 || c.i === 1)) {
      this.votes.push(c.i === 1);
      s.votesIn++;
      this.emit('voted');
      this.nextVote();
    }
  }
  private enter(k: Btn) {
    const s = this.s;
    if (s.entered.length >= s.sequence.length) return;
    const ok = s.sequence[s.entered.length] === k;
    s.entered.push(k);
    s.correct.push(ok);
    this.emit('pose', { p: 0, i: ['up', 'left', 'right', 'down'].indexOf(k), flag: ok });
    if (s.entered.length === s.sequence.length) this.echoDone();
  }
  protected step() {
    const s = this.s;
    s.pt += STEP;
    const bot = this.isBot(this.hud.turn) && s.pt > this.botStep;
    if (s.phase === 'intro') {
      if (s.pt > 1.5) {
        if (this.party) {
          if (!this.pass(0, 'handoff.king', false)) this.startTurn();
        } else if (this.echo) this.startEcho();
        else this.startRound();
      }
    } else if (s.phase === 'pick') {
      if (bot) this.lockSecret(this.r.int(3));
    } else if (s.phase === 'whisper') {
      if (s.pt > R.whisper) this.askStep();
    } else if (s.phase === 'step') {
      if (bot) this.stepForward(this.bot.int(3));
    } else if (s.phase === 'reveal') {
      if (s.match === null && s.pt > 1.15) this.reveal();
      if (s.pt > R.reveal + 1.1) {
        s.round++;
        if (s.round >= R.rounds) this.end();
        else this.startRound();
      }
    } else if (bot && (s.phase === 'decree' || s.phase === 'vote')) this.choose(s.phase === 'vote' ? 1 : 0);
    else if (bot && s.phase === 'perform') this.choose(2);
    else if (s.phase === 'perform') {
      this.hud.time = Math.max(0, R.perform - s.pt);
      if (s.pt >= R.perform) this.startVotes();
    } else if (s.phase === 'tally') {
      if (s.pt > 2.6) {
        s.round++;
        if (s.round >= this.hud.rounds) return this.end();
        if (!this.pass(this.kingOf(s.round), 'handoff.king', false)) this.startTurn();
      }
    } else if (s.phase === 'show') {
      const beat = Math.max(0.5, 0.86 - s.round * 0.07),
        i = Math.floor((s.pt - 0.7) / beat);
      if (i !== s.showing && i >= 0) {
        s.showing = i;
        if (i < s.sequence.length) this.emit('pose', { p: 1, i: ['up', 'left', 'right', 'down'].indexOf(s.sequence[i]) });
      }
      if (i >= s.sequence.length) {
        this.ask('echo', 0, 'echo', null);
        s.showing = -1;
        this.hud.time = 12;
        this.say('sdaech.repeat');
      }
    } else if (s.phase === 'echo') {
      this.hud.time = Math.max(0, 12 - s.pt);
      if (this.isBot(0) && s.pt > 0.5 + s.entered.length * 0.6) this.enter(s.sequence[s.entered.length]);
      if (s.phase === 'echo' && s.pt > 12) this.echoDone();
    } else if (s.phase === 'echoEnd' && s.pt > 2.4) {
      s.round++;
      if (s.round >= R.echoRounds) this.end();
      else this.startEcho();
    }
  }
  private end() {
    const sc = this.hud.scores;
    this.finish({
      scores: sc,
      stats: this.stats,
      statKey: this.party
        ? 'sdaech.statParty'
        : this.echo
          ? 'sdaech.statEcho'
          : this.cfg.variant === 'classic'
            ? 'sdaech.c.stat'
            : 'sdaech.stat',
      unit: 'unit.points',
      record: [...sc],
      tip: this.party ? 'sdaech.tipParty' : this.echo ? 'sdaech.tipEcho' : 'sdaech.tip',
    });
  }
}
