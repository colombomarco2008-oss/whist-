/* Whist a dichiarazione - motore di gioco (usato dal server e dal browser per la modalita' contro i bot) */
(function (root) {
'use strict';
const MAXP = 10;
const POOL = ['Anna', 'Marco', 'Giulia', 'Luca', 'Sara', 'Paolo', 'Elena', 'Matteo', 'Chiara', 'Davide', 'Marta', 'Nico', 'Irene', 'Fabio'];
const BOTAV = ['👩', '🧔', '👱‍♀️', '🧑', '👴', '👵', '👧', '👦', '🧒', '🧕', '👨‍🦰', '👩‍🦱'];
const BOTCOL = ['#e0705a', '#8e5bd4', '#e0a13a', '#3aa66f', '#d6537b', '#26a6b8', '#6b7280', '#b5651d', '#7a8f2e', '#c24e9b'];

/* mazzo: di base senza 2 e 3 (44 carte); si aggiungono 3 e 2 solo se servono */
function deckInfo(np, N) {
  const need = np * N + 1; let minRank;
  if (need <= 44) minRank = 4; else if (need <= 48) minRank = 3; else if (need <= 52) minRank = 2; else return null;
  const size = 4 * (15 - minRank);
  const ex = minRank === 4 ? 'tutti i 2 e i 3' : minRank === 3 ? 'tutti i 2' : null;
  return { minRank, size, text: ex ? 'Carte escluse: ' + ex + ' (' + size + ' carte in gioco)' : 'Nessuna carta esclusa (52 carte in gioco)' };
}
function maxN(np) { for (const n of [7, 6, 5]) if (np * n + 1 <= 52) return n; return 0; }
function mkSeq(N, np) { const a = []; for (let i = N; i >= 2; i--) a.push(i); for (let i = 0; i < np; i++) a.push(1); for (let i = 2; i <= N; i++) a.push(i); return a; }
function makeBots(count, avoid) {
  const used = new Set((avoid || []).map(x => String(x).toLowerCase())), out = [];
  for (let i = 0; i < count; i++) {
    let name = POOL.find(x => !used.has(x.toLowerCase())) || ('Bot ' + (i + 1));
    used.add(name.toLowerCase());
    out.push({ name, em: BOTAV[i % BOTAV.length], color: BOTCOL[i % BOTCOL.length] });
  }
  return out;
}
function legalOf(h, tr) { if (!tr.length) return h; const l = tr[0].c.s, f = h.filter(c => c.s === l); return f.length ? f : h; }
const pick = a => a[Math.floor(Math.random() * a.length)];

/* ---------- intelligenza dei bot (livello 1 facile, 2 normale, 3 esperto) ---------- */
function simpleEst(hand, trump) {
  let e = 0;
  hand.forEach(c => { e += c.s === trump ? (c.r >= 13 ? .85 : c.r >= 11 ? .6 : c.r >= 8 ? .35 : .15) : (c.r == 14 ? .7 : c.r == 13 ? .4 : c.r == 12 ? .15 : .03); });
  return e;
}
function fixBid(b, e, n, fb) {
  b = Math.max(0, Math.min(n, b));
  if (b !== fb) return b;
  const up = b + 1 <= n, dn = b - 1 >= 0;
  if (up && dn) return e > b ? b + 1 : b - 1;
  return up ? b + 1 : b - 1;
}
/* probabilita' che un avversario batta la carta c, dato cio' che non e' ancora stato visto */
function pBeat(c, unseen, trump, h) {
  const m = unseen.length; if (!m || h <= 0) return 0;
  const hs = unseen.filter(u => u.s === c.s && u.r > c.r).length;
  const pHigh = 1 - Math.pow(1 - Math.min(1, h / m), hs);
  let pRuff = 0;
  if (trump !== null && c.s !== trump) {
    const ss = unseen.filter(u => u.s === c.s).length, ts = unseen.filter(u => u.s === trump).length;
    pRuff = Math.pow(1 - Math.min(1, ss / m), h) * (1 - Math.pow(1 - Math.min(1, ts / m), h));
  }
  return 1 - (1 - pHigh) * (1 - pRuff);
}
function unseenOf(deck, hand, seen, tc) {
  const key = c => c.s * 20 + c.r, gone = new Set([...hand, ...seen, ...(tc ? [tc] : [])].map(key));
  return deck.filter(c => !gone.has(key(c)));
}
function botBid(ctx, level) {
  const { hand, trump, n, np, fb, deck, tc } = ctx;
  if (level <= 1) { const e = simpleEst(hand, trump); return fixBid(Math.round(e + (Math.random() * 2 - 1) * 1.3), e, n, fb); }
  if (level === 2) { const e = simpleEst(hand, trump); return fixBid(Math.round(e), e, n, fb); }
  const un = unseenOf(deck, hand, [], tc); let e = 0;
  hand.forEach(c => { e += Math.pow(1 - pBeat(c, un, trump, n), np - 1); });
  e *= 1.0;
  return fixBid(Math.round(e), e, n, fb);
}
function botPlay(ctx, level) {
  const { hand, trick, trump, won, bid, np, deck, seen, tc } = ctx;
  const L = legalOf(hand, trick), led = trick.length ? trick[0].c.s : null;
  const v = c => c.s === trump ? 100 + c.r : (led === null || c.s === led) ? c.r : 0;
  let cur = 0; trick.forEach(x => cur = Math.max(cur, v(x.c)));
  const S = [...L].sort((a, b) => v(a) - v(b)), need = won < bid;
  if (level <= 1 && Math.random() < .45) return pick(L);
  if (level <= 2) {
    if (need) return led === null ? S[S.length - 1] : (S.find(x => v(x) > cur) || S[0]);
    if (led === null) return S[0];
    const lo = S.filter(x => v(x) < cur); return lo.length ? lo[lo.length - 1] : S[0];
  }
  /* esperto: tiene il conto delle carte uscite */
  const un = unseenOf(deck, hand, seen, tc), h = hand.length - 1 > 0 ? hand.length - 1 : 1;
  if (led === null) {
    const w = c => Math.pow(1 - pBeat(c, un, trump, h), np - 1);
    const sc = S.map(c => ({ c, w: w(c) }));
    if (need) { sc.sort((a, b) => b.w - a.w || a.c.r - b.c.r); return sc[0].c; }
    sc.sort((a, b) => a.w - b.w || b.c.r - a.c.r); return sc[0].c;
  }
  const rem = np - 1 - trick.length;
  const win = S.filter(x => v(x) > cur);
  if (need) {
    if (!win.length) return S[0];
    const q = c => Math.pow(1 - pBeat(c, un, trump, h), rem);
    const sc = win.map(c => ({ c, q: q(c) })); sc.sort((a, b) => b.q - a.q || a.c.r - b.c.r);
    const best = sc[0].q; return sc.filter(x => x.q >= best - .05).sort((a, b) => a.c.r - b.c.r)[0].c;
  }
  const lo = S.filter(x => v(x) < cur); return lo.length ? lo[lo.length - 1] : S[0];
}

function Engine(cfg, emit) {
  const np = cfg.seats.length, sp = cfg.speed == null ? 1 : cfg.speed;
  const sleep = ms => new Promise(r => setTimeout(r, ms * sp));
  const di = deckInfo(np, cfg.N); if (!di) throw new Error('numero di giocatori/carte non valido');
  const deckAll = []; for (let s = 0; s < 4; s++) for (let k = di.minRank; k <= 14; k++) deckAll.push({ s, r: k });
  const limit = cfg.timeLimit || 0;
  const E = { np, seq: mkSeq(cfg.N, np), K: cfg.K, scores: new Array(np).fill(0), hist: [], round: 0, human: cfg.seats.map(s => !!s.human), away: new Array(np).fill(false), pend: null, stopped: false, phase: 'init', cur: -1, ackSet: new Set(), ackRes: null, last: null, forb: -1, seen: [], d0: 0 };
  const lvl = p => cfg.seats[p].level || cfg.bot || 2;
  const isH = p => E.human[p] && !E.away[p];

  function waitHuman(p, evt) {
    return new Promise(res => {
      let t = null;
      const fin = v => { if (t) clearTimeout(t); E.pend = null; res(v); };
      if (limit > 0) t = setTimeout(() => fin(null), limit * 1000 * Math.max(sp, .02) + 50);
      E.pend = { p, kind: evt.kind, evt, fin };
      emit(Object.assign({}, evt, { limit }), p);
    });
  }
  function act(p, v) {
    const pd = E.pend; if (!pd || pd.p !== p) return false;
    if (pd.kind === 'bid') { if (!Number.isInteger(v) || v < 0 || v > E.n || v === E.forb) return false; pd.fin(v); return true; }
    if (pd.kind === 'card') { const c = pd.evt.legal.find(x => v && x.s === v.s && x.r === v.r); if (!c) return false; pd.fin(c); return true; }
    return false;
  }
  function checkAck() { if (!E.ackRes) return; for (let p = 0; p < np; p++) if (isH(p) && !E.ackSet.has(p)) return; E.ackRes(); }
  function waitAck() {
    return new Promise(res => {
      E.ackSet = new Set();
      const t = setTimeout(done, 45000 * Math.max(Math.min(sp, 1), .02));
      function done() { clearTimeout(t); E.ackRes = null; res(); }
      E.ackRes = done; checkAck();
    });
  }
  function ackSeat(p) { E.ackSet.add(p); checkAck(); }
  function setAway(p, v) { E.away[p] = v; if (v && E.pend && E.pend.p === p) E.pend.fin(null); checkAck(); }
  function setHuman(p, v) { E.human[p] = v; if (!v && E.pend && E.pend.p === p) E.pend.fin(null); checkAck(); }
  function stop() { E.stopped = true; if (E.pend) E.pend.fin(null); if (E.ackRes) E.ackRes(); }

  function sync(p) {
    return { t: 'sync', seats: cfg.seats.map(s => ({ name: s.name, em: s.em, color: s.color })), total: E.seq.length, K: E.K, N: cfg.N,
      r: E.round, n: E.n, dealer: E.dealer, first: E.first, trump: E.trump, tc: E.tc, hand: E.hands ? E.hands[p] : [],
      cnt: E.hands ? E.hands.map(h => h.length) : new Array(np).fill(0), bids: E.bids, won: E.won, scores: E.scores, hist: E.hist,
      trick: E.trick, phase: E.phase, turn: E.cur, scoreEv: E.phase === 'score' ? E.last : null,
      ask: E.pend && E.pend.p === p ? Object.assign({}, E.pend.evt, { limit }) : null };
  }

  async function doRound() {
    const r = E.round, n = E.seq[r], d = (E.d0 + r) % np, last = r === E.seq.length - 1;
    const deck = deckAll.map(c => ({ s: c.s, r: c.r }));
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    E.n = n; E.dealer = d; E.hands = Array.from({ length: np }, (_, i) => deck.slice(i * n, i * n + n));
    E.tc = deck[np * n]; E.trump = (r === 0 || last) ? null : E.tc.s;
    E.bids = new Array(np).fill(null); E.won = new Array(np).fill(0); E.trick = []; E.seen = []; E.first = (d + 1) % np; E.phase = 'bid';
    for (let p = 0; p < np; p++) if (E.human[p]) emit({ t: 'round', r, total: E.seq.length, n, dealer: d, first: E.first, trump: E.trump, tc: E.tc, hand: E.hands[p] }, p);
    await sleep(1600); if (E.stopped) return;
    emit({ t: 'trump', tc: E.trump === null ? null : E.tc });
    await sleep(E.trump === null ? 1500 : 2900); if (E.stopped) return;
    let sum = 0;
    for (let k = 0; k < np; k++) {
      const p = (E.first + k) % np, fb = k === np - 1 ? n - sum : -1; E.forb = fb; E.cur = p;
      emit({ t: 'bidturn', p }); await sleep(1300); if (E.stopped) return;
      let b = null;
      if (isH(p)) b = await waitHuman(p, { t: 'ask', kind: 'bid', n, forb: fb });
      if (E.stopped) return;
      if (b === null) { emit({ t: 'think', p }); await sleep(1400 + Math.random() * 1200); b = botBid({ hand: E.hands[p], trump: E.trump, n, np, fb, deck: deckAll, tc: E.tc }, lvl(p)); }
      E.bids[p] = b; sum += b; emit({ t: 'bid', p, b }); await sleep(1500); emit({ t: 'bidclear', p });
      if (E.stopped) return;
    }
    E.phase = 'play'; emit({ t: 'play' }); await sleep(1300);
    let lead = E.first;
    for (let t = 0; t < n; t++) {
      E.trick = [];
      for (let k = 0; k < np; k++) {
        const p = (lead + k) % np; E.cur = p; emit({ t: 'turn', p });
        let c = null; const L = legalOf(E.hands[p], E.trick);
        if (isH(p)) c = await waitHuman(p, { t: 'ask', kind: 'card', legal: L, lead: E.trick.length ? E.trick[0].c.s : -1 });
        if (E.stopped) return;
        if (c === null) { await sleep(900); c = botPlay({ hand: E.hands[p], trick: E.trick, trump: E.trump, won: E.won[p], bid: E.bids[p], np, deck: deckAll, seen: E.seen, tc: E.tc }, lvl(p)); }
        const h = E.hands[p]; h.splice(h.findIndex(x => x.s === c.s && x.r === c.r), 1);
        E.trick.push({ p, c }); E.seen.push(c); emit({ t: 'card', p, c }); await sleep(500);
        if (E.stopped) return;
      }
      const led = E.trick[0].c.s; let w = 0, bv = -1;
      E.trick.forEach(x => { const v = x.c.s === E.trump ? 100 + x.c.r : x.c.s === led ? x.c.r : 0; if (v > bv) { bv = v; w = x.p; } });
      E.won[w]++; emit({ t: 'win', w }); await sleep(1500);
      emit({ t: 'clear' }); E.trick = []; await sleep(650); lead = w;
      if (E.stopped) return;
    }
    const K = E.K, d2 = E.bids.map((b, i) => b === E.won[i] ? 10 + K * b : -K * Math.abs(b - E.won[i])), old = [...E.scores];
    E.scores = E.scores.map((s, i) => s + d2[i]);
    E.hist.push({ n, b: [...E.bids], w: [...E.won], d: d2 });
    E.phase = 'score';
    E.last = { t: 'score', r, total: E.seq.length, n, d: d2, old, scores: [...E.scores], b: [...E.bids], w: [...E.won] };
    await sleep(500); emit(E.last);
    if (last) await sleep(900); else await waitAck();
  }

  async function run() {
    emit({ t: 'start', seats: cfg.seats.map(s => ({ name: s.name, em: s.em, color: s.color })), total: E.seq.length, K: E.K, N: cfg.N });
    E.d0 = Math.floor(Math.random() * np);
    emit({ t: 'pickdealer', d: E.d0 }); await sleep(5400); if (E.stopped) return;
    for (E.round = 0; E.round < E.seq.length; E.round++) { await doRound(); if (E.stopped) return; }
    E.phase = 'end'; emit({ t: 'end', scores: E.scores, hist: E.hist });
  }
  return { run, act, ackSeat, setAway, setHuman, stop, sync, state: E };
}

const W = { Engine, mkSeq, deckInfo, maxN, makeBots, botBid, botPlay, legalOf, POOL, BOTAV, BOTCOL, MAXP };
if (typeof module !== 'undefined' && module.exports) module.exports = W; else root.Whist = W;
})(typeof self !== 'undefined' ? self : this);
