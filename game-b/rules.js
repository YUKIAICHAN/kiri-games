// ゲームB「霧の廃都」のルール（ホストだけが動かす）
// 6×5マスのマップ。自分のいるマスしか見えない。怪物は1体。
// 残り2人まで生き残れば勝ち。3〜6人用。
//
// 1ターンの流れ：
//   ターン開始（怪我・躁鬱・聞き耳・雄叫び）
//   → 移動を選ぶ（plan）→ 移動（動かない→通常→ダッシュ→バイクの順）
//   → 行動を選ぶ（act：戦う／アイテム／防御／アイテム探し）→ 行動
//   → 怪物のターン → 結果（result）

export const COLS = 6, ROWS = 5, CELLS = COLS * ROWS;
export const MAX_HP = 20;
export const MIN_PLAYERS = 3;
export const DEFAULT_MAX_TURN = 25;
export const ROAR_CHANCE = 0.2;
export const MAX_ITEMS = 5;

// 怪物との戦闘：1〜5のダイス。プレイヤーが受けるダメージ
export const DMG_WIN = 6, DMG_DRAW = 8, DMG_LOSE = 12;
// （仮）プレイヤーの目が大きいとき、怪物が受けるダメージ ＝ 力 × これ
export const MONSTER_DMG_PER_POW = 5;
// （仮）防御したときのダメージ倍率、アイテム探しの成功率
export const DEFEND_RATE = 0.5;
export const SEARCH_CHANCE = 0.5;
// バイク・スノボ
export const BIKE_DMG = 3, SNOW_DMG = 5, SNOW_CHANCE = 0.2;

// ステータス（固有スキルの増減を反映した値）
export const STATS = {
  c1: { pow: 1, mind: 3, dash: 1 },
  c2: { pow: 2, mind: 1, dash: 2 },
  c3: { pow: 2, mind: 2, dash: 2 },
  c4: { pow: 1, mind: 2, dash: 5 },
  c5: { pow: 3, mind: 1, dash: 2 },
  c6: { pow: 2, mind: 4, dash: 2 },
};

// 固有スキル（説明用）
export const SKILLS = {
  c1: [['喫煙者', 'ダッシュ移動回数-1'], ['非力', '力-1'], ['無敵の人', '精神力+1'],
    ['躁鬱ジャンケン', 'ターン開始時30%で発動。白なら「躁」で二回行動（2回目は勝手にアイテムを使う）、黒なら「鬱」で動けない']],
  c2: [['精神薄弱', '精神力-1'], ['ADHD', 'ターン開始時50%で、周囲8マスに怪物がいるか聞き取れる。ただし30%で間違っている']],
  c3: [['てんねん', '30%で攻撃・魔法・アイテムの影響を受けない'], ['反射衣', '防御すると魔法を反射する（魔法はまだありません）'],
    ['ドキドキじゃんけん', '攻撃の代わりにじゃんけんを仕掛けられる。勝てば相手のアイテムを奪う、あいこなら交換、負けなら何もなし']],
  c4: [['学士', '魔法のダメージ+1、アイテムの効果+1'], ['非力', '力-1'],
    ['二輪疾走', 'ダッシュ移動回数+3。ダッシュがバイク移動になり、まっすぐ進めなくなるまで走る。途中や止まったマスの人に3ダメージ。20%でスノボになり、壁に激突して自分も途中の相手も5ダメージ']],
  c5: [['剛力', '力+1、受けるダメージ-1、アイテム探しで2個拾える'], ['ガラスハート', '精神力-1'],
    ['突然の全力', '攻撃のとき30%で、体力の半分を使ってダメージを2倍にする']],
  c6: [['護マインド', '精神力+2'], ['怪我', '毎ターン30%で怪我をする（4ダメージ）'], ['邪悪', '魔法のダメージ+2（魔法はまだありません）']],
};

export const ITEMS = {
  cracker: { name: '爆竹', icon: '🧨', desc: '今いるマスに仕掛ける。怪物は3ターンの間、何よりも先に爆竹へ向かう' },
  potion: { name: '癒しの霊薬', icon: '🧪', desc: '体力が5回復する' },
};
const ITEM_TYPES = Object.keys(ITEMS);

export const ENEMY_TYPES = {
  wanderer: { name: '霧の徘徊者', hp: 100 },
};

// 移動の種類と順番（小さいほど先に動く）
export const MOVES = {
  stay: { name: '動かない', order: 0 },
  walk: { name: '通常移動', order: 1 },
  dash: { name: 'ダッシュ移動', order: 2 },
  bike: { name: 'バイク移動', order: 3 },
};
export const HANDS = { rock: '✊', scissors: '✌️', paper: '✋' };
const BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };

const DIRS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
export const xy = c => [c % COLS, Math.floor(c / COLS)];
export const idx = (x, y) => (x < 0 || y < 0 || x >= COLS || y >= ROWS) ? -1 : y * COLS + x;
export const dist = (a, b) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return Math.max(Math.abs(ax - bx), Math.abs(ay - by)); };
export const neighbors = c => { const [x, y] = xy(c); return DIRS.map(([dx, dy]) => idx(x + dx, y + dy)).filter(i => i >= 0); };
export const roll = () => 1 + Math.floor(Math.random() * 5);
const chance = p => Math.random() < p;
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export const alivePlayers = s => s.players.filter(p => p.alive);
const has = (p, cid) => p.charId === cid;
const say = (p, text, tone = 'info') => p.results.push({ text, tone });
const nameOf = (s, id) => s.players.find(p => p.id === id)?.name || '?';
function log(s, text) { s.log.push({ turn: s.turn, text }); if (s.log.length > 80) s.log.shift(); }

// ---------------------------------------------------------
// 移動の候補（path は通るマス、最後が行き先）
// ---------------------------------------------------------
export function movesFor(s, p) {
  const list = [{ kind: 'stay', to: p.cell, path: [] }];
  if (p.resting) return list;
  const [x, y] = xy(p.cell);
  for (const [dx, dy] of DIRS) {
    const line = [];
    for (let k = 1; ; k++) { const c = idx(x + dx * k, y + dy * k); if (c < 0) break; line.push(c); }
    if (line.length >= 1) list.push({ kind: 'walk', to: line[0], path: line.slice(0, 1) });
    if (p.dashLeft <= 0) continue;
    if (has(p, 'c4')) { if (line.length >= 2) list.push({ kind: 'bike', to: line[line.length - 1], path: line }); }
    else if (line.length >= 2) list.push({ kind: 'dash', to: line[1], path: line.slice(0, 2) });
  }
  return list;
}

// ---------------------------------------------------------
// ゲーム作成
// ---------------------------------------------------------
export function createGame(players, opts = {}) {
  const cells = shuffle([...Array(CELLS).keys()]);
  const s = {
    turn: 0, maxTurn: opts.maxTurn || DEFAULT_MAX_TURN, phase: 'plan', ended: false, winners: [],
    players: players.map((p, i) => {
      const st = STATS[p.charId] || { pow: 2, mind: 2, dash: 2 };
      return {
        id: p.id, name: p.name, charId: p.charId, bot: !!p.bot,
        hp: MAX_HP, alive: true, cell: cells[i], pow: st.pow, mind: st.mind, dashLeft: st.dash, items: [],
        plan: null, act: null, resting: false, mania: false, defend: false, sense: null,
        trail: [], diedTurn: null, results: [],
      };
    }),
    enemy: null, crackers: [], roar: null, events: [], log: [], noise: 0,
  };
  const far = cells.slice(players.length).filter(c => s.players.every(p => dist(p.cell, c) >= 2));
  const type = opts.enemyType || 'wanderer';
  s.enemy = { type, name: ENEMY_TYPES[type].name, hp: ENEMY_TYPES[type].hp, maxHp: ENEMY_TYPES[type].hp, cell: far.length ? pick(far) : cells[players.length], alive: true };
  startTurn(s);
  return s;
}

// ---------------------------------------------------------
// ダメージ
// kind: attack（近接）/ monster / bike / injury / self
// ---------------------------------------------------------
function hurt(s, target, amount, kind) {
  if (!target.alive || amount <= 0) return 0;
  if (has(target, 'c3') && ['attack', 'monster', 'bike'].includes(kind) && chance(0.3)) {
    say(target, '「てんねん」で何事もなかった！', 'good');
    return 0;
  }
  if (target.defend && (kind === 'attack' || kind === 'monster')) amount = Math.floor(amount * DEFEND_RATE);
  if (has(target, 'c5') && kind !== 'self') amount -= 1;
  amount = Math.max(0, amount);
  target.hp -= amount;
  return amount;
}
function hurtEnemy(s, amount) {
  const e = s.enemy;
  if (!e.alive || amount <= 0) return 0;
  e.hp -= amount;
  if (e.hp <= 0) { e.hp = 0; e.alive = false; s.events.push(`${e.name}が倒された！`); log(s, `${e.name}が倒された`); }
  return amount;
}
// 林弥生「突然の全力」：ダメージを与えるとき30%で、体力の半分を使って2倍
function fullPower(s, p, dmg) {
  if (!has(p, 'c5') || dmg <= 0 || p.hp < 2 || !chance(0.3)) return dmg;
  const cost = Math.floor(p.hp / 2);
  p.hp -= cost;
  say(p, `「突然の全力」！ 体力を${cost}使ってダメージ2倍`, 'info');
  return dmg * 2;
}
function checkDeaths(s) {
  for (const p of s.players) if (p.alive && p.hp <= 0) {
    p.hp = 0; p.alive = false; p.diedTurn = s.turn;
    say(p, 'あなたは倒れた…', 'bad');
    s.events.push(`${p.name}が霧の中に倒れた…`);
    log(s, `${p.name}が脱落`);
  }
}
// 残り2人以下なら終わり
function checkEnd(s, timeUp) {
  const left = alivePlayers(s);
  if (left.length <= 2) {
    s.winners = left.map(p => p.id);
    if (left.length < 2) s.winners.push(...s.players.filter(p => p.diedTurn === s.turn).map(p => p.id));
    s.ended = true;
  } else if (timeUp) {
    const sorted = left.slice().sort((a, b) => b.hp - a.hp);
    const line = sorted[1].hp;
    s.winners = sorted.filter(p => p.hp >= line).map(p => p.id);
    s.ended = true;
  }
  return s.ended;
}

// ---------------------------------------------------------
// ターン開始
// ---------------------------------------------------------
export function startTurn(s) {
  s.turn++;
  s.phase = 'plan';
  s.events = [];
  s.noise = 0;
  s.roar = null;
  for (const p of s.players) {
    p.plan = null; p.act = null; p.resting = false; p.mania = false; p.defend = false; p.sense = null; p.results = [];
  }
  for (const p of alivePlayers(s)) {
    if (has(p, 'c6') && chance(0.3)) { const d = hurt(s, p, 4, 'injury'); say(p, `「怪我」をした… ${d}ダメージ`, 'bad'); }
    if (has(p, 'c1') && chance(0.3)) {
      if (chance(0.5)) { p.mania = true; say(p, '躁鬱ジャンケン：白！「躁」で二回行動（2回目は勝手にアイテムを使う）', 'good'); }
      else { p.resting = true; say(p, '躁鬱ジャンケン：黒…「鬱」でこのターンは動けない', 'bad'); }
    }
    if (has(p, 'c2') && s.enemy.alive && chance(0.5)) {
      const real = dist(p.cell, s.enemy.cell) <= 1;
      const near = chance(0.3) ? !real : real;
      p.sense = near;
      say(p, near ? '「ADHD」：周囲8マスに怪物の気配がする…（間違いかもしれない）' : '「ADHD」：周囲8マスに怪物の気配はない（間違いかもしれない）', near ? 'bad' : 'info');
    }
  }
  checkDeaths(s);
  if (checkEnd(s, false)) { s.phase = 'end'; return; }
  if (s.enemy.alive && chance(ROAR_CHANCE)) {
    const [ex, ey] = xy(s.enemy.cell);
    const x0 = Math.min(COLS - 3, Math.max(0, ex - Math.floor(Math.random() * 3)));
    const y0 = Math.min(ROWS - 3, Math.max(0, ey - Math.floor(Math.random() * 3)));
    const region = [];
    for (let y = y0; y < y0 + 3; y++) for (let x = x0; x < x0 + 3; x++) region.push(idx(x, y));
    const die = roll();
    const resting = [];
    for (const p of alivePlayers(s)) if (p.mind < die) {
      if (!p.resting) say(p, `雄叫びに足がすくんだ（精神力${p.mind} ＜ ダイス${die}）。このターンは動けない`, 'bad');
      p.resting = true; resting.push(p.id);
    }
    s.roar = { region, die, resting };
    log(s, `${s.enemy.name}が雄叫びを上げた！ 精神力ダイス ${die}` + (resting.length ? `：${resting.map(id => nameOf(s, id)).join('・')}は動けない` : ''));
  }
  for (const p of alivePlayers(s)) if (p.resting) { p.plan = { kind: 'stay', to: p.cell, path: [] }; p.act = { type: 'rest' }; }
}

// ---------------------------------------------------------
// 移動
// ---------------------------------------------------------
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

export function resolvePlans(s) {
  if (s.phase !== 'plan') return;
  const alive = alivePlayers(s);
  for (const p of alive) if (!p.plan) p.plan = { kind: 'stay', to: p.cell, path: [] };
  const e = s.enemy;
  const order = alive.slice().sort((a, b) => MOVES[a.plan.kind].order - MOVES[b.plan.kind].order);
  for (const p of order) {
    const { kind, path } = p.plan;
    if (kind === 'stay' || !p.alive) continue;
    const from = p.cell;
    if (kind !== 'walk') p.dashLeft--;
    if (kind === 'bike') { ride(s, p); }
    else {
      // 通常・ダッシュ：怪物のいるマスは通れない（そこで止められる）。人は通り抜けられる
      let to = path[path.length - 1];
      for (const c of path) if (e.alive && e.cell === c) { to = c; break; }
      p.cell = to;
      if (e.alive && e.cell === to) say(p, `霧の中で${e.name}に行く手をふさがれた！`, 'bad');
    }
    if (p.cell !== from) { p.trail.push(from); if (p.trail.length > 4) p.trail.shift(); }
  }
  checkDeaths(s);
  if (checkEnd(s, false)) { s.phase = 'result'; return; }
  s.phase = 'act';
}

// 我喜屋雅希のバイク（20%でスノボ）
function ride(s, p) {
  const e = s.enemy;
  const snow = chance(SNOW_CHANCE);
  const dmg = snow ? SNOW_DMG : BIKE_DMG;
  const hits = [];
  let stopAt = p.cell, blocked = false;
  for (const c of p.plan.path) {
    stopAt = c;
    if (e.alive && e.cell === c) { blocked = true; if (snow) hurtEnemy(s, SNOW_DMG); break; }
    for (const q of s.players) if (q !== p && q.alive && q.cell === c) {
      const d = hurt(s, q, dmg, 'bike');
      say(q, `${p.name}の${snow ? 'スノボ' : 'バイク'}にはねられた！ ${d}ダメージ`, 'bad');
      hits.push(`${q.name}（-${d}）`);
    }
  }
  p.cell = stopAt;
  if (hits.length) s.noise++;
  let text = snow ? 'バイクのはずがスノボになった！' : 'バイクで駆け抜けた！';
  if (hits.length) text += ` はねた相手：${hits.join('、')}`;
  if (blocked) text += ` ${e.name}にぶつかって止まった！`;
  if (snow) { const d = hurt(s, p, SNOW_DMG, 'self'); text += ` 激突して${d}ダメージ`; }
  say(p, text, blocked || snow ? 'bad' : 'good');
}

// ---------------------------------------------------------
// 行動（戦う／ドキドキじゃんけん／アイテム／防御／アイテム探し）
// ---------------------------------------------------------
export function sameCell(s, p) {
  return alivePlayers(s).filter(q => q !== p && q.cell === p.cell);
}
export function needAct(s) {
  if (s.phase !== 'act') return [];
  return alivePlayers(s).filter(p => !p.act).map(p => p.id);
}
export function submitAct(s, pid, msg) {
  const p = s.players.find(x => x.id === pid);
  if (!p || !p.alive || s.phase !== 'act' || p.resting || !msg) return false;
  const others = sameCell(s, p).map(q => q.id);
  switch (msg.type) {
    case 'defend': case 'search': p.act = { type: msg.type }; return true;
    case 'attack':
      if (!others.includes(msg.target)) return false;
      p.act = { type: 'attack', target: msg.target }; return true;
    case 'janken':
      if (!has(p, 'c3') || !others.includes(msg.target) || !HANDS[msg.hand]) return false;
      p.act = { type: 'janken', target: msg.target, hand: msg.hand }; return true;
    case 'item': {
      const i = Number(msg.index);
      if (!(i >= 0 && i < p.items.length)) return false;
      p.act = { type: 'item', index: i }; return true;
    }
  }
  return false;
}

function useItem(s, p, i, auto) {
  const type = p.items[i];
  if (!type) return;
  p.items.splice(i, 1);
  const plus = has(p, 'c4') ? 1 : 0;
  const pre = auto ? '（躁）勝手に' : '';
  if (type === 'potion') {
    const before = p.hp; p.hp = Math.min(MAX_HP, p.hp + 5 + plus);
    say(p, `${pre}癒しの霊薬を飲んだ。体力+${p.hp - before}`, 'good');
  } else if (type === 'cracker') {
    s.crackers.push({ cell: p.cell, turns: 3 + plus });
    say(p, `${pre}爆竹を仕掛けた。怪物はしばらくここを目指す`, 'info');
  }
}

export function resolveActs(s) {
  if (s.phase !== 'act') return;
  const alive = alivePlayers(s);
  for (const p of alive) if (!p.act) p.act = { type: 'defend', auto: true };
  for (const p of alive) if (p.act.type === 'defend') { p.defend = true; say(p, p.act.auto ? '時間切れ…身を守った' : '身を守った', 'info'); }
  // アイテム
  for (const p of alive) if (p.act.type === 'item') useItem(s, p, p.act.index, false);
  // 躁：2回目は勝手にアイテムを使う
  for (const p of alive) if (p.mania && !p.resting) { if (p.items.length) useItem(s, p, Math.floor(Math.random() * p.items.length), true); else say(p, '（躁）2回目の行動…使えるアイテムがなかった', 'info'); }
  // アイテム探し
  for (const p of alive) if (p.act.type === 'search') {
    if (chance(SEARCH_CHANCE)) {
      const n = has(p, 'c5') ? 2 : 1;
      const got = [];
      for (let k = 0; k < n && p.items.length < MAX_ITEMS; k++) { const t = pick(ITEM_TYPES); p.items.push(t); got.push(ITEMS[t].icon + ITEMS[t].name); }
      say(p, got.length ? `アイテムを見つけた：${got.join('、')}` : '持ち物がいっぱいで拾えなかった', got.length ? 'good' : 'info');
    } else say(p, 'アイテムを探したが、何も見つからなかった', 'info');
  }
  // 戦う・ドキドキじゃんけん（順番はランダム）
  for (const p of shuffle(alive.filter(p => p.act.type === 'attack' || p.act.type === 'janken'))) {
    const t = s.players.find(q => q.id === p.act.target);
    if (!p.alive || !t || !t.alive) continue;
    s.noise++;
    if (p.act.type === 'janken') janken(s, p, t);
    else melee(s, p, t);
  }
  checkDeaths(s);
  monsterTurn(s);
  checkDeaths(s);
  if (s.noise) s.events.unshift(`霧の向こうで戦いの音が${s.noise}回した`);
  checkEnd(s, s.turn >= s.maxTurn);
  s.phase = 'result';
}

// プレイヤー同士：出目が大きい方がダメージを与える（仮：出目の差＋力）。同じなら力の差を力の低い方が受ける
function melee(s, a, d) {
  const ra = roll(), rd = roll();
  let line = `${a.name}（${ra}）→ ${d.name}（${rd}）：`;
  if (ra !== rd) {
    const [w, l] = ra > rd ? [a, d] : [d, a];
    let dmg = fullPower(s, w, Math.abs(ra - rd) + w.pow);
    dmg = hurt(s, l, dmg, 'attack');
    line += `${w.name}の勝ち。${l.name}に${dmg}ダメージ`;
  } else if (a.pow !== d.pow) {
    const [w, l] = a.pow > d.pow ? [a, d] : [d, a];
    let dmg = fullPower(s, w, w.pow - l.pow);
    dmg = hurt(s, l, dmg, 'attack');
    line += `同じ目。力の差で${l.name}に${dmg}ダメージ`;
  } else line += '同じ目・同じ力。どちらも無傷';
  say(a, '⚔️ ' + line, 'info'); say(d, '⚔️ 襲われた！ ' + line, 'info');
}

// 荻野天也のドキドキじゃんけん（相手の手はランダム）
function janken(s, a, d) {
  const ha = a.act.hand, hd = pick(Object.keys(HANDS));
  const res = ha === hd ? 'draw' : BEATS[ha] === hd ? 'win' : 'lose';
  let line = `ドキドキじゃんけん ${a.name}${HANDS[ha]} 対 ${d.name}${HANDS[hd]}：`;
  if (res === 'win') {
    if (d.items.length && a.items.length < MAX_ITEMS) {
      const t = d.items.splice(Math.floor(Math.random() * d.items.length), 1)[0];
      a.items.push(t); line += `勝ち！ ${ITEMS[t].name}を奪った`;
    } else line += '勝ち！ でも奪えるものがなかった';
  } else if (res === 'draw') {
    if (d.items.length && a.items.length) {
      const i = Math.floor(Math.random() * d.items.length), j = Math.floor(Math.random() * a.items.length);
      [d.items[i], a.items[j]] = [a.items[j], d.items[i]];
      line += `あいこ。${ITEMS[a.items[j]].name}と${ITEMS[d.items[i]].name}を交換した`;
    } else line += 'あいこ。交換できるものがなかった';
  } else line += '負け。何も奪えなかった';
  say(a, '✊ ' + line, 'info'); say(d, '✊ ' + line, 'info');
}

// ---------------------------------------------------------
// 怪物のターン
// ---------------------------------------------------------
function monsterBattle(s, p) {
  const e = s.enemy;
  const pd = roll(), ed = roll();
  const raw = pd > ed ? DMG_WIN : pd === ed ? DMG_DRAW : DMG_LOSE;
  const dmg = hurt(s, p, raw, 'monster');
  let edmg = 0;
  if (pd > ed) edmg = hurtEnemy(s, fullPower(s, p, p.pow * MONSTER_DMG_PER_POW));
  s.noise++;
  say(p, `👹 ${e.name}が襲ってきた！ あなた ${pd} 対 ${ed}：${pd > ed ? '押し勝った' : pd === ed ? '互角' : '押し負けた'}。あなた -${dmg}${edmg ? `、怪物 -${edmg}` : ''}`, 'bad');
  log(s, `${p.name}が${e.name}に襲われた`);
}

function monsterTurn(s) {
  const e = s.enemy;
  if (!e.alive) return;
  const alive = alivePlayers(s);
  const here = () => alive.filter(p => p.alive && p.cell === e.cell);
  if (here().length) { for (const p of here()) if (e.alive) monsterBattle(s, p); tickCrackers(s); return; }
  let next = null;
  // 最優先：爆竹
  if (s.crackers.length) {
    const c = s.crackers.slice().sort((a, b) => dist(a.cell, e.cell) - dist(b.cell, e.cell))[0];
    next = c.cell === e.cell ? e.cell : neighbors(e.cell).sort((a, b) => dist(a, c.cell) - dist(b, c.cell) || Math.random() - 0.5)[0];
  } else {
    const adj = neighbors(e.cell).filter(c => alive.some(p => p.cell === c));
    if (adj.length && chance(0.3)) next = pick(adj);
    else {
      // 人の多い方へ（全員までの距離の合計が小さくなるマス。人のいるマスには入らない）
      const opts = neighbors(e.cell).filter(c => !alive.some(p => p.cell === c));
      const score = c => alive.reduce((sum, p) => sum + dist(c, p.cell), 0);
      next = opts.sort((a, b) => score(a) - score(b) || Math.random() - 0.5)[0] ?? e.cell;
    }
  }
  e.cell = next;
  s.crackers = s.crackers.filter(c => c.cell !== e.cell); // 爆竹にたどり着いたら消える
  for (const p of here()) if (e.alive) monsterBattle(s, p);
  tickCrackers(s);
}
function tickCrackers(s) {
  for (const c of s.crackers) c.turns--;
  s.crackers = s.crackers.filter(c => c.turns > 0);
}

export function nextTurn(s) {
  if (s.ended) { s.phase = 'end'; return; }
  startTurn(s);
}

// ---------------------------------------------------------
// CPU
// ---------------------------------------------------------
export function botPlan(s, p) {
  const moves = movesFor(s, p);
  const scared = (s.roar || p.sense) && chance(0.8);
  if (scared) {
    const center = s.roar ? s.roar.region[4] : p.cell;
    const best = moves.slice().sort((a, b) => dist(b.to, center) - dist(a.to, center) || Math.random() - 0.5)[0];
    return { kind: best.kind, to: best.to };
  }
  const r = Math.random();
  const pool = r < 0.25 ? moves.filter(m => m.kind === 'stay') : r < 0.85 ? moves.filter(m => m.kind === 'walk') : moves.filter(m => m.kind === 'dash' || m.kind === 'bike');
  const m = pick(pool.length ? pool : moves);
  return { kind: m.kind, to: m.to };
}
export function botAct(s, p) {
  const others = sameCell(s, p);
  if (s.enemy.alive && s.enemy.cell === p.cell) {
    const pi = p.items.indexOf('potion');
    return p.hp <= 10 && pi >= 0 ? { type: 'item', index: pi } : { type: 'defend' };
  }
  if (others.length && chance(0.6)) {
    const t = pick(others);
    if (has(p, 'c3') && chance(0.4)) return { type: 'janken', target: t.id, hand: pick(Object.keys(HANDS)) };
    return { type: 'attack', target: t.id };
  }
  const pi = p.items.indexOf('potion');
  if (p.hp <= 12 && pi >= 0) return { type: 'item', index: pi };
  if (p.items.includes('cracker') && chance(0.15)) return { type: 'item', index: p.items.indexOf('cracker') };
  return chance(0.75) ? { type: 'search' } : { type: 'defend' };
}

// ---------------------------------------------------------
// そのプレイヤーに見えるものだけを渡す
// ---------------------------------------------------------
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
      planned: s.phase === 'plan' ? !!p.plan : s.phase === 'act' ? !!p.act : false, resting: p.resting,
      cell: showAll || p.id === pid || (meAlive && p.alive && p.cell === myCell) ? p.cell : null,
    })),
    me: me ? {
      cell: me.cell, hp: me.hp, pow: me.pow, mind: me.mind, dashLeft: me.dashLeft, alive: me.alive,
      resting: me.resting, mania: me.mania, trail: me.trail.slice(),
      items: me.items.slice(),
      plan: me.plan ? { kind: me.plan.kind, to: me.plan.to } : null,
      act: me.act ? { ...me.act } : null,
      moves: s.phase === 'plan' && me.alive ? movesFor(s, me).map(m => ({ kind: m.kind, to: m.to })) : [],
      results: me.results,
    } : null,
    enemy: {
      name: s.enemy.name, hp: s.enemy.hp, maxHp: s.enemy.maxHp, alive: s.enemy.alive,
      cell: showAll || (meAlive && s.enemy.alive && s.enemy.cell === myCell) ? s.enemy.cell : null,
    },
    roar: s.roar ? { region: s.roar.region, die: s.roar.die, resting: s.roar.resting } : null,
    events: s.phase === 'result' || s.phase === 'end' ? s.events : [],
    log: s.log.slice(-30),
  };
}
