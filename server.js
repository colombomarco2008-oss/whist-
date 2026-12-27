'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const W = require('./public/engine.js');
const { Engine, deckInfo, maxN, POOL, BOTAV, BOTCOL, MAXP } = W;

const PUB = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon' };
const srv = http.createServer((req, res) => {
  let u = decodeURIComponent((req.url || '/').split('?')[0]);
  if (u === '/health') { res.writeHead(200); return res.end('ok'); }
  if (u === '/') u = '/index.html';
  const f = path.join(PUB, path.normalize(u));
  if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    res.end(d);
  });
});

const wss = new WebSocketServer({ server: srv, path: '/ws', maxPayload: 4096 });
const rooms = new Map();
const EMOJI_RE = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*|\p{Regional_Indicator}{2})$/u;
const isEmoji = e => typeof e === 'string' && e.length <= 16 && EMOJI_RE.test(e);
const send = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };

function mkCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let c;
  do { c = ''; for (let i = 0; i < 4; i++) c += a[Math.floor(Math.random() * a.length)]; } while (rooms.has(c));
  return c;
}
function clean(p) {
  p = p || {};
  const name = String(p.name || '').replace(/[<>&"'`\\]/g, '').trim().slice(0, 14) || 'Giocatore';
  const em = [...String(p.em || '').replace(/[\x00-\x7f]/g, '')].slice(0, 4).join('') || '😀';
  const color = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#2f7de1';
  return { name, em, color };
}
/* nomi unici: i giocatori hanno la precedenza, un bot con lo stesso nome viene rinominato */
function fixNames(room) {
  const used = new Set();
  room.pl.filter(p => !p.bot).forEach(p => {
    const base = p.baseName || (p.baseName = p.name); let n = base, k = 2;
    while (used.has(n.toLowerCase())) n = base + ' ' + k++;
    p.name = n; used.add(n.toLowerCase());
  });
  room.pl.filter(p => p.bot).forEach(p => {
    if (!p.name || used.has(p.name.toLowerCase())) p.name = POOL.find(x => !used.has(x.toLowerCase())) || ('Bot ' + (room.pl.indexOf(p) + 1));
    used.add(p.name.toLowerCase());
  });
}
function fixN(room) { while (room.opts.N > 5 && room.pl.length * room.opts.N + 1 > 52) room.opts.N--; }
const idxOf = ws => ws.room ? ws.room.pl.indexOf(ws.entry) : -1;
function lobby(room) {
  if (room.playing) return;
  const players = room.pl.map(p => ({ name: p.name, em: p.em, color: p.color, bot: !!p.bot, on: p.bot || !!p.ws }));
  const host = room.pl.indexOf(room.hostEntry), di = deckInfo(Math.max(room.pl.length, 3), room.opts.N);
  room.pl.forEach((p, i) => !p.bot && send(p.ws, { t: 'lobby', code: room.code, me: i, host, opts: room.opts, playing: false, players, deck: di ? di.text : '' }));
}
function join(ws, m, create) {
  let room;
  if (create) {
    room = { code: mkCode(), pl: [], hostEntry: null, opts: { N: 7, K: 2, T: 0, B: 2 }, eng: null, playing: false };
    rooms.set(room.code, room);
  } else {
    room = rooms.get(String(m.code || '').toUpperCase().trim());
    if (!room) return send(ws, { t: 'err', msg: 'Tavolo non trovato. Controlla il codice.' });
  }
  let entry = m.token ? room.pl.find(s => !s.bot && s.token === m.token) : null;
  if (entry) {
    if (entry.ws && entry.ws !== ws) { entry.ws.room = null; try { entry.ws.close(); } catch (e) {} }
    entry.ws = ws;
    if (room.playing && room.eng) room.eng.setAway(room.pl.indexOf(entry), false);
  } else {
    if (room.playing) return send(ws, { t: 'err', msg: 'La partita di questo tavolo e\u2019 gia\u2019 iniziata.' });
    if (room.pl.length >= MAXP) return send(ws, { t: 'err', msg: 'Il tavolo e\u2019 pieno (massimo ' + MAXP + ' giocatori).' });
    entry = Object.assign(clean(m), { bot: false, token: crypto.randomBytes(8).toString('hex'), ws });
    room.pl.push(entry);
    if (!room.hostEntry) room.hostEntry = entry;
    fixN(room); fixNames(room);
  }
  ws.room = room; ws.entry = entry;
  send(ws, { t: 'joined', code: room.code, seat: room.pl.indexOf(entry), token: entry.token });
  if (room.playing && room.eng) send(ws, { t: 'ev', e: room.eng.sync(room.pl.indexOf(entry)) });
  lobby(room);
}
function drop(ws, explicit) {
  const room = ws.room, entry = ws.entry; if (!room || !entry || entry.ws !== ws) return;
  entry.ws = null; ws.room = null;
  const i = room.pl.indexOf(entry);
  if (room.playing && room.eng) {
    if (explicit) { room.eng.setHuman(i, false); entry.bot = true; entry.left = true; } else room.eng.setAway(i, true);
  } else {
    room.pl.splice(i, 1);
    if (room.hostEntry === entry) room.hostEntry = room.pl.find(p => !p.bot && p.ws) || null;
    fixNames(room); lobby(room);
  }
  if (!room.pl.some(p => !p.bot && p.ws)) {
    setTimeout(() => {
      if (!room.pl.some(p => !p.bot && p.ws)) { if (room.eng) room.eng.stop(); rooms.delete(room.code); }
    }, 10 * 60 * 1000);
  }
}
function start(room) {
  if (room.pl.length < 3 || room.pl.length > MAXP) return;
  fixN(room);
  const seats = room.pl.map(p => ({ name: p.name, em: p.em, color: p.color, human: !p.bot }));
  const eng = new Engine({ N: room.opts.N, K: room.opts.K, timeLimit: room.opts.T, bot: room.opts.B, seats, speed: process.env.WHIST_SPEED ? +process.env.WHIST_SPEED : 1 }, (e, to) => {
    if (to == null) room.pl.forEach(p => !p.bot && send(p.ws, { t: 'ev', e }));
    else { const p = room.pl[to]; p && !p.bot && send(p.ws, { t: 'ev', e }); }
  });
  room.eng = eng; room.playing = true;
  room.pl.forEach((p, i) => { if (!p.bot && !p.ws) eng.setAway(i, true); });
  eng.run().then(() => {
    if (room.eng !== eng) return;
    room.playing = false; room.eng = null;
    room.pl = room.pl.filter(p => (p.bot && !p.left) || p.ws);
    if (!room.pl.includes(room.hostEntry)) room.hostEntry = room.pl.find(p => !p.bot) || null;
    fixN(room); lobby(room);
  }).catch(err => console.error('engine error', err));
}

wss.on('connection', ws => {
  ws.dead = false; ws.on('pong', () => { ws.dead = false; });
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'create') return join(ws, m, true);
    if (m.t === 'join') return join(ws, m, false);
    const room = ws.room; if (!room) return;
    if (m.t === 'react') {
      if (!isEmoji(m.e)) return;
      const now = Date.now(), en = ws.entry; en.rx = (en.rx || []).filter(x => now - x < 5000);
      if (en.rx.length >= 6) return; en.rx.push(now);
      const from = room.pl.indexOf(en);
      return void room.pl.forEach(p => !p.bot && send(p.ws, { t: 'react', from, e: m.e }));
    }
    const isHost = room.hostEntry === ws.entry;
    if (m.t === 'opts' && isHost && !room.playing) {
      if ([5, 6, 7].includes(m.N)) room.opts.N = m.N;
      if ([2, 3].includes(m.K)) room.opts.K = m.K;
      if ([0, 10, 15, 30, 60].includes(m.T)) room.opts.T = m.T;
      if ([1, 2, 3].includes(m.B)) room.opts.B = m.B;
      fixN(room); return lobby(room);
    }
    if (m.t === 'addbot' && isHost && !room.playing && room.pl.length < MAXP) {
      const i = room.pl.length;
      room.pl.push({ bot: true, name: '', em: BOTAV[i % BOTAV.length], color: BOTCOL[i % BOTCOL.length] });
      fixN(room); fixNames(room); return lobby(room);
    }
    if (m.t === 'rembot' && isHost && !room.playing) {
      const p = room.pl[m.i]; if (p && p.bot) { room.pl.splice(m.i, 1); fixNames(room); lobby(room); } return;
    }
    if (m.t === 'start' && isHost && !room.playing) return start(room);
    if (m.t === 'act' && room.eng) return void room.eng.act(room.pl.indexOf(ws.entry), m.v);
    if (m.t === 'ack' && room.eng) return room.eng.ackSeat(room.pl.indexOf(ws.entry));
    if (m.t === 'leave') return drop(ws, true);
  });
  ws.on('close', () => drop(ws, false));
  ws.on('error', () => {});
});
setInterval(() => wss.clients.forEach(ws => { if (ws.dead) return ws.terminate(); ws.dead = true; try { ws.ping(); } catch (e) {} }), 25000);

const PORT = process.env.PORT || 3000;
srv.listen(PORT, () => console.log('Whist online in ascolto sulla porta ' + PORT));
