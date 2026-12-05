// ゲームB「霧の廃都」のルール（ホストだけが動かす）
// 6×5マスのマップ。自分のいるマスしか見えない。怪物は1体。
// 残り2人まで生き残れば勝ち。3〜6人用。
import { getChar } from '../shared/characters.js';

export const COLS = 6, ROWS = 5, CELLS = COLS * ROWS;
export const MAX_HP = 20;
export const MIN_PLAYERS = 3;
export const DEFAULT_MAX_TURN = 25;
export const ROAR_CHANCE = 0.2;

// 怪物との戦闘：1〜5のダイス。プレイヤーが受けるダメージ
export const DMG_WIN = 6, DMG_DRAW = 8, DMG_LOSE = 12;
// （仮）プレイヤーのダイスが大きかったとき、怪物が受けるダメージ
export const ENEMY_DMG = 10;
// （仮）プレイヤー同士：いちばん大きい目の人以外が受けるダメージ。全員同じ目なら全員 PVP_TIE
export const PVP_DMG = 6, PVP_TIE = 3;

// （仮）精神力。雄叫びのダイスの目より小さいと、そのターンは休み
export const MENTAL = { c1: 3, c2: 3, c3: 3, c4: 3, c5: 3, c6: 3 };

// ゲームBでのキャラ能力の説明（決まったものだけ）
export const B_DESC = {
  c4: '「ダッシュ移動」の代わりに「バイク移動」（直線3マス）か「スノボ移動」（直線2マス・何にもぶつからず滑り抜ける）が使える。どちらも移動順は最後',
};

export const ENEMY_TYPES = {
  wanderer: { name: '霧の徘徊者', hp: 100, desc: '1ターンに1マス動く。ターン開始時に20%で雄叫びを上げ、大体の位置が分かる代わりに精神力ダイスで休む者が出る' },
};

// 移動の種類と順番（小さいほど先に動く）
export const MOVES = {
  stay: { name: '動かない', order: 0 },
  walk: { name: '通常移動', order: 1 },
  dash: { name: 'ダッシュ移動', order: 2 },
  snow: { name: 'スノボ移動', order: 3 },
  bike: { name: 'バイク移動', order: 3 },
};

const DIRS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
export const xy = c => [c % COLS, Math.floor(c / COLS)];
export const idx = (x, y) => (x < 0 || y < 0 || x >= COLS || y >= ROWS) ? -1 : y * COLS + x;
export const dist = (a, b) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return Math.max(Math.abs(ax - bx), Math.abs(ay - by)); };
export const neighbors = c => { const [x, y] = xy(c); return DIRS.map(([dx, dy]) => idx(x + dx, y + dy)).filter(i => i >= 0); };
export const roll = () => 1 + Math.floor(Math.random() * 5);
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export const alivePlayers = s => s.players.filter(p => p.alive);
const isRider = p => p.charId === 'c4';

// そのプレイヤーが選べる移動（path は通るマス、最後が行き先）
export function movesFor(s, p) {
  const list = [{ kind: 'stay', to: p.cell, path: [] }];
  if (p.resting) return list;
  const [x, y] = xy(p.cell);
  for (const [dx, dy] of DIRS) {
    const line = n => Array.from({ length: n }, (_, k) => idx(x + dx * (k + 1), y + dy * (k + 1)));
    const ok = path => path.every(i => i >= 0);
    const one = line(1); if (ok(one)) list.push({ kind: 'walk', to: one[0], path: one });
    const two = line(2), three = line(3);
    if (isRider(p)) {
      if (ok(two)) list.push({ kind: 'snow', to: two[1], path: two });
      if (ok(three)) list.push({ kind: 'bike', to: three[2], path: three });
    } else if (ok(two)) list.push({ kind: 'dash', to: two[1], path: two });
  }
  return list;
}

export function createGame(players, opts = {}) {
  const cells = shuffle([...Array(CELLS).keys()]);
  const s = {
    turn: 0, maxTurn: opts.maxTurn || DEFAULT_MAX_TURN, phase: 'plan', ended: false, winners: [],
    players: players.map((p, i) => ({
      id: p.id, name: p.name, charId: p.charId, bot: !!p.bot,
      hp: MAX_HP, alive: true, cell: cells[i], mental: MENTAL[p.charId] ?? 3,
      plan: null, resting: false, trail: [], diedTurn: null, results: [],
    })),
    enemy: null, roar: null, events: [], log: [], noise: 0,
  };
  // 怪物は全員から2マス以上離れた場所に出す
  const far = cells.slice(players.length).filter(c => s.players.every(p => dist(p.cell, c) >= 2));
  const type = opts.enemyType || 'wanderer';
  s.enemy = { type, name: ENEMY_TYPES[type].name, hp: ENEMY_TYPES[type].hp, maxHp: ENEMY_TYPES[type].hp, cell: far.length ? pick(far) : cells[players.length], alive: true };
  startTurn(s);
  return s;
}

function log(s, text) { s.log.push({ turn: s.turn, text }); if (s.log.length > 60) s.log.shift(); }

export function startTurn(s) {
  s.turn++;
  s.phase = 'plan';
  s.events = [];
  s.noise = 0;
  s.roar = null;
  for (const p of s.players) { p.plan = null; p.resting = false; p.results = []; }
  if (s.enemy.alive && Math.random() < ROAR_CHANCE) {
    const [ex, ey] = xy(s.enemy.cell);
    const x0 = Math.min(COLS - 3, Math.max(0, ex - Math.floor(Math.random() * 3)));
    const y0 = Math.min(ROWS - 3, Math.max(0, ey - Math.floor(Math.random() * 3)));
    const region = [];
    for (let y = y0; y < y0 + 3; y++) for (let x = x0; x < x0 + 3; x++) region.push(idx(x, y));
    const die = roll();
    const resting = [];
    for (const p of alivePlayers(s)) if (p.mental < die) { p.resting = true; p.plan = { kind: 'stay', to: p.cell, path: [] }; resting.push(p.id); }
    s.roar = { region, die, resting };
    log(s, `${s.enemy.name}が雄叫びを上げた！ 精神力ダイス ${die}` + (resting.length ? `：${resting.map(id => nameOf(s, id)).join('・')}は動けない` : ''));
  }
}

const nameOf = (s, id) => s.players.find(p => p.id === id)?.name || '?';

export function needPlan(s) {
  if (s.phase !== 'plan') return [];
  return alivePlayers(s).filter(p => !p.plan).map(p => p.id);
}

export function submitPlan(s, pid, msg) {
  const p = s.players.find(x => x.id === pid);
  if (!p || !p.alive || s.phase !== 'plan' || p.resting) return false;
  const to = Number(msg?.to);
  const m = movesFor(s, p).find(m => m.kind === msg?.kind && m.to === to);
  if (!m) return false;
  p.plan = m;
  return true;
}

// CPU：雄叫びの範囲にいたら遠ざかる。それ以外は気ままに歩く
export function botPlan(s, p) {
  const moves = movesFor(s, p);
  if (s.roar) {
    const [cx, cy] = xy(s.roar.region[4]);
    const center = idx(cx, cy);
    const best = moves.slice().sort((a, b) => dist(b.to, center) - dist(a.to, center) || Math.random() - 0.5)[0];
    if (Math.random() < 0.8) return { kind: best.kind, to: best.to };
  }
  const r = Math.random();
  const pool = r < 0.2 ? moves.filter(m => m.kind === 'stay') : r < 0.75 ? moves.filter(m => m.kind === 'walk') : moves.filter(m => m.kind !== 'stay' && m.kind !== 'walk');
  const m = pick(pool.length ? pool : moves);
  return { kind: m.kind, to: m.to };
}

// 全員の移動 → 怪物の移動 → 戦闘
export function resolvePlans(s) {
  if (s.phase !== 'plan') return;
  const alive = alivePlayers(s);
  for (const p of alive) if (!p.plan) p.plan = { kind: 'stay', to: p.cell, path: [] };

  // 移動：順番の早いグループから。先に動き終えた人や怪物がいるマスに入ると、そこで止まる（スノボは止まらない）
  const settled = new Set();
  const orders = [...new Set(alive.map(p => MOVES[p.plan.kind].order))].sort((a, b) => a - b);
  for (const ord of orders) {
    const group = alive.filter(p => MOVES[p.plan.kind].order === ord);
    const occupied = new Set([...settled].map(p => p.cell));
    if (s.enemy.alive) occupied.add(s.enemy.cell);
    for (const p of group) {
      const from = p.cell;
      let to = p.plan.to;
      if (p.plan.kind !== 'snow') {
        for (const c of p.plan.path) if (occupied.has(c)) { to = c; break; }
      }
      p.cell = to;
      if (to !== from) { p.trail.push(from); if (p.trail.length > 4) p.trail.shift(); }
      if (to !== p.plan.to) p.results.push({ kind: 'bump', cell: to });
    }
    for (const p of group) settled.add(p);
  }

  // 怪物：誰かと同じマスにいれば動かない。そうでなければ 7割で一番近い人へ、3割で気まぐれに1マス
  const e = s.enemy;
  if (e.alive && !alive.some(p => p.cell === e.cell)) {
    const opts = neighbors(e.cell);
    let next;
    if (Math.random() < 0.7) {
      const target = alive.slice().sort((a, b) => dist(a.cell, e.cell) - dist(b.cell, e.cell) || Math.random() - 0.5)[0];
      next = opts.slice().sort((a, b) => dist(a, target.cell) - dist(b, target.cell) || Math.random() - 0.5)[0];
    } else next = pick(opts);
    e.cell = next;
  }

  // 戦闘
  const byCell = new Map();
  for (const p of alive) { if (!byCell.has(p.cell)) byCell.set(p.cell, []); byCell.get(p.cell).push(p); }
  for (const [cell, ps] of byCell) {
    if (e.alive && e.cell === cell) {
      for (const p of ps) {
        if (!e.alive) break;
        const pd = roll(), ed = roll();
        const dmg = pd > ed ? DMG_WIN : pd === ed ? DMG_DRAW : DMG_LOSE;
        const edmg = pd > ed ? ENEMY_DMG : 0;
        p.hp -= dmg; e.hp -= edmg;
        p.results.push({ kind: 'enemy', cell, mine: pd, theirs: ed, dmg, edmg });
        s.noise++;
        log(s, `${p.name}が${e.name}と戦った（${pd} 対 ${ed}）`);
        if (e.hp <= 0) { e.hp = 0; e.alive = false; s.events.push(`${e.name}が倒された！`); log(s, `${p.name}が${e.name}を倒した！`); }
      }
    } else if (ps.length >= 2) {
      const rolls = ps.map(p => ({ p, d: roll() }));
      const top = Math.max(...rolls.map(r => r.d));
      const allTie = rolls.every(r => r.d === top);
      const rows = rolls.map(r => ({ id: r.p.id, d: r.d, dmg: allTie ? PVP_TIE : r.d === top ? 0 : PVP_DMG }));
      for (const r of rolls) {
        const row = rows.find(x => x.id === r.p.id);
        r.p.hp -= row.dmg;
        r.p.results.push({ kind: 'pvp', cell, rows });
      }
      s.noise++;
      log(s, `${ps.map(p => p.name).join('・')}がぶつかり合った`);
    }
  }

  // 脱落
  for (const p of alive) if (p.hp <= 0) {
    p.hp = 0; p.alive = false; p.diedTurn = s.turn;
    s.events.push(`${p.name}が霧の中に倒れた…`);
    log(s, `${p.name}が脱落`);
  }
  if (s.noise) s.events.unshift(`霧の向こうで戦いの音が${s.noise}回した`);

  const left = alivePlayers(s);
  if (left.length <= 2) {
    s.winners = left.map(p => p.id);
    // 同じターンに一気に減ったときは、そのターンに倒れた人も勝ちに含める
    if (left.length < 2) s.winners.push(...s.players.filter(p => p.diedTurn === s.turn).map(p => p.id));
    s.ended = true;
  } else if (s.turn >= s.maxTurn) {
    // 時間切れ：体力の多い順に2人（同点は全員）
    const sorted = left.slice().sort((a, b) => b.hp - a.hp);
    const line = sorted[1].hp;
    s.winners = sorted.filter(p => p.hp >= line).map(p => p.id);
    s.ended = true;
  }
  s.phase = 'result';
}

export function nextTurn(s) {
  if (s.ended) { s.phase = 'end'; return; }
  startTurn(s);
}

// そのプレイヤーに見えるものだけを渡す
export function viewFor(s, pid) {
  const me = s.players.find(p => p.id === pid);
  const showAll = s.phase === 'end';
  const myCell = me ? me.cell : -1;
  const meAlive = me && me.alive;
  return {
    turn: s.turn, maxTurn: s.maxTurn, phase: s.phase, ended: s.ended, winners: s.winners,
    cols: COLS, rows: ROWS,
    players: s.players.map(p => ({
      id: p.id, name: p.name, charId: p.charId, hp: p.hp, alive: p.alive,
      planned: !!p.plan, resting: p.resting,
      cell: showAll || p.id === pid || (meAlive && p.alive && p.cell === myCell) ? p.cell : null,
    })),
    me: me ? {
      cell: me.cell, hp: me.hp, mental: me.mental, resting: me.resting, alive: me.alive, trail: me.trail.slice(),
      plan: me.plan ? { kind: me.plan.kind, to: me.plan.to } : null,
      moves: s.phase === 'plan' && me.alive ? movesFor(s, me).map(m => ({ kind: m.kind, to: m.to })) : [],
      results: me.results,
    } : null,
    enemy: {
      name: s.enemy.name, hp: s.enemy.hp, maxHp: s.enemy.maxHp, alive: s.enemy.alive,
      cell: showAll || (meAlive && s.enemy.cell === myCell) ? s.enemy.cell : null,
    },
    roar: s.roar ? { region: s.roar.region, die: s.roar.die, resting: s.roar.resting } : null,
    events: s.phase === 'plan' ? [] : s.events,
    log: s.log.slice(-30),
  };
}
