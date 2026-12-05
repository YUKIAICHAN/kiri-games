// ゲームA「霧の九間」のルール（ホストだけが実行する）。
import { getChar } from '../shared/characters.js';

export const MAX_HP = 3;
export const MAX_ITEMS = 3;
export const DEFAULT_MAX_TURN = 10;

export const CELL_NAMES = [
  '朽ちた礼拝堂', '古井戸', '墓所',
  '枯れ森', '血の祭壇', '骨の橋',
  '沈んだ書庫', '鴉の塔', '忘れられた門',
];

// kind: use = 自分に使う / trap = 今いるマスに仕掛ける
export const ITEMS = {
  potion: { name: '癒しの霊薬', icon: '🧪', kind: 'use', desc: '体力を1回復する' },
  candle: { name: '聖なる蝋燭', icon: '🕯️', kind: 'use', desc: 'このターン、怪物戦のあいこが勝ちになる' },
  dagger: { name: '銀の短剣', icon: '🗡️', kind: 'use', desc: 'このターン、怪物戦で負けても失点0' },
  smoke: { name: '煙玉', icon: '💨', kind: 'use', desc: 'このターン、すべての戦闘を避ける' },
  web: { name: '蜘蛛の糸', icon: '🕸️', kind: 'trap', desc: '今いるマスに仕掛ける。踏んだ者は次のターン動けない（怪物にも効く）' },
  spike: { name: '杭の罠', icon: '⛓️', kind: 'trap', desc: '今いるマスに仕掛ける。踏んだプレイヤーは1失点' },
};
const SPAWN_POOL = ['potion', 'candle', 'dagger', 'smoke', 'web', 'spike'];

export const HANDS = { rock: '✊', scissors: '✌️', paper: '✋' };
const HAND_KEYS = Object.keys(HANDS);
const BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };

const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const rc = i => [Math.floor(i / 3), i % 3];
export const dist = (a, b) => { const [r1, c1] = rc(a), [r2, c2] = rc(b); return Math.abs(r1 - r2) + Math.abs(c1 - c2); };
export function neighbors(i) {
  const [r, c] = rc(i), out = [];
  if (r > 0) out.push(i - 3);
  if (r < 2) out.push(i + 3);
  if (c > 0) out.push(i - 1);
  if (c < 2) out.push(i + 1);
  return out;
}
export const canMove = (from, to) => from === to || neighbors(from).includes(to);

function log(s, text) { s.log.push({ turn: s.turn, text }); if (s.log.length > 60) s.log.shift(); }
const pname = p => p.name;
const hasAbility = (p, a) => getChar(p.charId)?.ability === a;

// players: [{id, name, charId, bot}]
export function createGame(players, opts = {}) {
  const monsterCell = pick([0, 2, 6, 8]);
  const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter(i => i !== monsterCell && !neighbors(monsterCell).includes(i));
  const s = {
    phase: 'plan', turn: 1, maxTurn: opts.maxTurn || DEFAULT_MAX_TURN,
    players: players.map(p => ({
      id: p.id, name: p.name, charId: p.charId, bot: !!p.bot,
      hp: MAX_HP, cell: pick(free), items: [], alive: true, stuck: 0,
      effects: {}, knightUsed: false,
    })),
    monster: { cell: monsterCell, next: monsterCell, stuck: 0 },
    traps: [], ground: [], plans: {}, hands: {}, battles: [], lastEvents: [],
    log: [], winners: null,
  };
  for (const p of s.players) {
    if (hasAbility(p, 'witch')) p.items.push('spike');
    if (hasAbility(p, 'priest')) p.items.push('potion');
  }
  spawnItem(s); spawnItem(s);
  chooseMonsterNext(s);
  log(s, '霧の中で、何かが目を覚ました…');
  return s;
}

function spawnItem(s) {
  if (s.ground.length >= 3) return;
  const busy = new Set([s.monster.cell, ...s.ground.map(g => g.cell), ...s.players.filter(p => p.alive).map(p => p.cell)]);
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter(i => !busy.has(i));
  if (!cells.length) return;
  s.ground.push({ cell: pick(cells), type: pick(SPAWN_POOL) });
}

function chooseMonsterNext(s) {
  const m = s.monster;
  const alive = s.players.filter(p => p.alive);
  const nb = neighbors(m.cell);
  const best = alive.length ? Math.min(...alive.map(p => dist(m.cell, p.cell))) : 9;
  if (!alive.length || Math.random() < 0.25) m.next = pick(nb);
  else if (best === 0) m.next = m.cell;
  else {
    const target = pick(alive.filter(p => dist(m.cell, p.cell) === best));
    m.next = pick(nb.filter(n => dist(n, target.cell) < best));
  }
  // 足音は「本物」と「偽物」の2か所に聞こえる（どちらが本物かは分からない）
  const decoys = [m.cell, ...nb].filter(c => c !== m.next);
  const fake = pick(decoys);
  m.steps = Math.random() < 0.5 ? [m.next, fake] : [fake, m.next];
}

export const alivePlayers = s => s.players.filter(p => p.alive);
export const needPlan = s => alivePlayers(s).filter(p => !s.plans[p.id]);
export const needHand = s => {
  const ids = new Set(s.battles.flatMap(b => b.ids));
  return [...ids].filter(id => !s.hands[id]);
};

// plan: { move: cellIndex, use: itemIndex | null }
export function submitPlan(s, pid, plan) {
  const p = s.players.find(x => x.id === pid);
  if (!p || !p.alive || s.phase !== 'plan') return false;
  let move = Number(plan.move);
  if (!Number.isInteger(move) || !canMove(p.cell, move) || p.stuck > 0) move = p.cell;
  let use = plan.use;
  if (!(Number.isInteger(use) && use >= 0 && use < p.items.length)) use = null;
  s.plans[pid] = { move, use };
  return true;
}

export function botPlan(s, p) {
  const opts = [p.cell, ...neighbors(p.cell)];
  const m = s.monster;
  // CPUはときどき油断する
  const careful = Math.random() < 0.65;
  const safe = careful ? opts.filter(c => !(m.steps || []).includes(c) && c !== m.cell) : opts;
  const ground = safe.filter(c => s.ground.some(g => g.cell === c));
  const move = ground.length && Math.random() < 0.7 ? pick(ground) : pick(safe.length ? safe : opts);
  let use = null;
  const pot = p.items.indexOf('potion');
  if (pot >= 0 && p.hp < MAX_HP) use = pot;
  else if (p.items.length && Math.random() < 0.3) use = Math.floor(Math.random() * p.items.length);
  return { move, use };
}

export function submitHand(s, pid, hand) {
  if (s.phase !== 'janken' || !HANDS[hand]) return false;
  if (!s.battles.some(b => b.ids.includes(pid))) return false;
  s.hands[pid] = hand;
  return true;
}
export const randomHand = () => pick(HAND_KEYS);

// 移動フェーズの解決。戦闘があれば phase='janken'、なければ戦闘後処理へ。
export function resolvePlans(s) {
  const ev = [];
  const alive = alivePlayers(s);
  for (const p of alive) {
    if (!s.plans[p.id]) s.plans[p.id] = { move: p.cell, use: null };
    p.effects = {};
  }
  // アイテム使用（罠は移動前のマスに置く）
  for (const p of alive) {
    const { use } = s.plans[p.id];
    if (use === null || use === undefined || !p.items[use]) continue;
    const type = p.items.splice(use, 1)[0];
    const it = ITEMS[type];
    if (type === 'potion') { p.hp = Math.min(MAX_HP, p.hp + 1); ev.push(`${pname(p)} は${it.name}を飲んだ（体力+1）`); }
    else if (it.kind === 'trap') { s.traps.push({ cell: p.cell, type, owner: p.id }); }
    else { p.effects[type] = true; ev.push(`${pname(p)} は${it.name}を使った`); }
  }
  // 同時移動
  const from = {};
  for (const p of alive) {
    from[p.id] = p.cell;
    if (p.stuck > 0) { p.stuck--; ev.push(`${pname(p)} は蜘蛛の糸に絡まって動けない`); continue; }
    p.cell = s.plans[p.id].move;
  }
  const m = s.monster, mFrom = m.cell;
  if (m.stuck > 0) { m.stuck--; ev.push('怪物は蜘蛛の糸に絡まって動けない'); }
  else m.cell = m.next;
  // 怪物とすれ違ったら捕まる
  for (const p of alive) {
    if (m.cell !== mFrom && from[p.id] === m.cell && p.cell === mFrom) {
      p.cell = m.cell; ev.push(`${pname(p)} は怪物とすれ違いざまに捕まった！`);
    }
  }
  // 罠
  for (const p of alive) {
    if (p.cell === from[p.id]) continue;
    const t = s.traps.find(t => t.cell === p.cell && t.owner !== p.id);
    if (!t) continue;
    if (hasAbility(p, 'scout')) { ev.push(`${pname(p)} は罠に気づいてよけた`); continue; }
    s.traps.splice(s.traps.indexOf(t), 1);
    if (t.type === 'web') { p.stuck = 1; ev.push(`${pname(p)} は蜘蛛の糸にかかった！ 次のターン動けない`); }
    if (t.type === 'spike') { p.hp--; ev.push(`${pname(p)} は杭の罠を踏んだ！（1失点）`); }
  }
  if (m.cell !== mFrom) {
    const t = s.traps.find(t => t.cell === m.cell && t.type === 'web');
    if (t) { s.traps.splice(s.traps.indexOf(t), 1); m.stuck = 1; ev.push('怪物が蜘蛛の糸にかかった！ 次のターン動けない'); }
  }
  killDead(s, ev);
  // 戦闘の組み合わせ
  s.battles = [];
  const fighters = alivePlayers(s).filter(p => !p.effects.smoke);
  for (const p of alivePlayers(s)) {
    if (p.effects.smoke && (p.cell === m.cell || alivePlayers(s).some(q => q !== p && q.cell === p.cell))) {
      ev.push(`${pname(p)} は煙に紛れて戦闘を避けた`);
    }
  }
  for (let c = 0; c < 9; c++) {
    const here = fighters.filter(p => p.cell === c);
    if (c === m.cell && here.length) {
      const monsterHand = randomHand();
      const hints = {};
      for (const p of here) if (hasAbility(p, 'seer')) hints[p.id] = pick(HAND_KEYS.filter(h => h !== monsterHand));
      s.battles.push({ kind: 'monster', cell: c, ids: here.map(p => p.id), monsterHand, hints });
    } else if (here.length >= 2) {
      s.battles.push({ kind: 'pvp', cell: c, ids: here.map(p => p.id) });
    }
  }
  s.lastEvents = ev;
  ev.forEach(e => log(s, e));
  s.hands = {};
  s.phase = s.battles.length ? 'janken' : 'result';
  if (!s.battles.length) afterBattles(s);
}

function killDead(s, ev) {
  for (const p of s.players) {
    if (p.alive && p.hp <= 0) { p.hp = 0; p.alive = false; p.items = []; ev.push(`${pname(p)} は力尽きた…`); }
  }
}

function giveItem(s, to, type) {
  if (to.items.length < MAX_ITEMS) { to.items.push(type); return true; }
  return false;
}

function steal(s, thief, victims, ev) {
  const withItems = victims.filter(v => v.items.length);
  if (!withItems.length) return;
  const v = pick(withItems);
  const idx = Math.floor(Math.random() * v.items.length);
  const type = v.items.splice(idx, 1)[0];
  if (giveItem(s, thief, type)) ev.push(`${pname(thief)} は ${pname(v)} から${ITEMS[type].name}を奪った`);
  else ev.push(`${pname(thief)} は ${pname(v)} の${ITEMS[type].name}を叩き落とした`);
}

// じゃんけんの解決
export function resolveHands(s) {
  const ev = [];
  const byId = id => s.players.find(p => p.id === id);
  const results = [];
  for (const b of s.battles) {
    const ps = b.ids.map(byId);
    for (const p of ps) if (!s.hands[p.id]) s.hands[p.id] = randomHand();
    if (b.kind === 'monster') {
      const mh = b.monsterHand;
      const res = { kind: 'monster', cell: b.cell, monsterHand: mh, rows: [] };
      for (const p of ps) {
        const h = s.hands[p.id];
        let r = h === mh ? 'draw' : BEATS[h] === mh ? 'win' : 'lose';
        if (r === 'draw' && p.effects.candle) r = 'win';
        let dmg = { win: 0, draw: 1, lose: 2 }[r];
        let note = '';
        if (r === 'lose' && p.effects.dagger) { dmg = 0; note = '銀の短剣で防いだ'; }
        else if (r === 'lose' && hasAbility(p, 'knight') && !p.knightUsed) { dmg = 1; p.knightUsed = true; note = '騎士の盾で軽減'; }
        p.hp -= dmg;
        res.rows.push({ id: p.id, hand: h, result: r, dmg, note });
        const word = { win: '勝ち', draw: 'あいこ', lose: '負け' }[r];
        ev.push(`${pname(p)} ${HANDS[h]} vs 怪物 ${HANDS[mh]} → ${word}（${dmg}失点）${note ? '・' + note : ''}`);
      }
      results.push(res);
    } else {
      const hs = [...new Set(ps.map(p => s.hands[p.id]))];
      const res = { kind: 'pvp', cell: b.cell, rows: [] };
      if (hs.length === 2) {
        const win = BEATS[hs[0]] === hs[1] ? hs[0] : hs[1];
        const winners = ps.filter(p => s.hands[p.id] === win);
        const losers = ps.filter(p => s.hands[p.id] !== win);
        for (const p of losers) p.hp -= 1;
        for (const p of ps) res.rows.push({ id: p.id, hand: s.hands[p.id], result: winners.includes(p) ? 'win' : 'lose', dmg: winners.includes(p) ? 0 : 1 });
        ev.push(`${CELL_NAMES[b.cell]}で対決：${winners.map(pname).join('・')} の勝ち！ ${losers.map(pname).join('・')} は1失点`);
        for (const w of winners) steal(s, w, losers, ev);
      } else {
        for (const p of ps) res.rows.push({ id: p.id, hand: s.hands[p.id], result: 'draw', dmg: 0 });
        ev.push(`${CELL_NAMES[b.cell]}で対決：あいこ`);
        for (const p of ps) if (hasAbility(p, 'thief')) steal(s, p, ps.filter(q => q !== p), ev);
      }
      results.push(res);
    }
  }
  s.lastResults = results;
  killDead(s, ev);
  s.lastEvents = [...s.lastEvents, ...ev];
  ev.forEach(e => log(s, e));
  s.phase = 'result';
  afterBattles(s);
}

function afterBattles(s) {
  const ev = [];
  // 拾う
  for (const g of [...s.ground]) {
    const here = alivePlayers(s).filter(p => p.cell === g.cell && p.items.length < MAX_ITEMS);
    if (!here.length) continue;
    const p = pick(here);
    p.items.push(g.type);
    s.ground.splice(s.ground.indexOf(g), 1);
    ev.push(`${pname(p)} は${ITEMS[g.type].name}を拾った`);
  }
  if (s.turn % 2 === 0) spawnItem(s);
  ev.forEach(e => log(s, e));
  s.lastEvents = [...s.lastEvents, ...ev];
  // 終了判定
  const alive = alivePlayers(s);
  if (alive.length <= 1 || s.turn >= s.maxTurn) {
    if (!alive.length) s.winners = [];
    else {
      const top = Math.max(...alive.map(p => p.hp));
      s.winners = alive.filter(p => p.hp === top).map(p => p.id);
    }
    s.ended = true;
    log(s, s.winners.length ? `生き残ったのは ${s.winners.map(id => s.players.find(p => p.id === id).name).join('・')}` : '誰も生き残らなかった。怪物の勝ち…');
  } else {
    chooseMonsterNext(s);
  }
}

// result 表示のあと呼ぶ
export function nextTurn(s) {
  if (s.ended) { s.phase = 'end'; return; }
  s.turn++;
  s.phase = 'plan';
  s.plans = {};
  s.hands = {};
  s.battles = [];
  s.lastEvents = [];
  s.lastResults = [];
}

// 各プレイヤーに見せる情報（他人の罠・持ち物の中身・選択内容は隠す）
export function viewFor(s, pid) {
  const me = s.players.find(p => p.id === pid);
  return {
    phase: s.phase, turn: s.turn, maxTurn: s.maxTurn, ended: !!s.ended,
    players: s.players.map(p => ({
      id: p.id, name: p.name, charId: p.charId, bot: p.bot, hp: p.hp, cell: p.cell,
      alive: p.alive, stuck: p.stuck,
      itemCount: p.items.length,
      items: p.id === pid ? p.items : null,
      planned: !!s.plans[p.id],
      handed: !!s.hands[p.id],
    })),
    monster: { cell: s.monster.cell, steps: (s.phase === 'plan' || s.phase === 'result') && !s.ended ? (s.monster.steps || []) : [], stuck: s.monster.stuck },
    traps: s.traps.filter(t => t.owner === pid).map(t => ({ cell: t.cell, type: t.type })),
    ground: s.ground,
    myPlan: s.plans[pid] || null,
    myHand: s.hands[pid] || null,
    battles: s.battles.map(b => ({ kind: b.kind, cell: b.cell, ids: b.ids, hint: b.hints?.[pid] || null })),
    results: s.phase === 'result' || s.phase === 'end' ? (s.lastResults || []) : [],
    events: s.lastEvents,
    log: s.log.slice(-14),
    winners: s.winners,
    me: me ? { id: me.id } : null,
  };
}
