// ゲームB「霧の廃都」のルール（ホストだけが動かす）
// 6×5マスのマップ。自分のいるマスしか見えない。怪物は1体。
// 残り2人まで生き残れば勝ち。3〜6人用。
//
// 1ターンの流れ：
//   ターン開始（怪我・躁鬱ダイス・聞き耳・雄叫び）
//   → 移動を選ぶ（plan：動かない／通常／ダッシュ／バイク）→ 移動
//   → 行動を選ぶ（act：戦う／ドキドキじゃんけん／アイテム／防御／アイテム探し）→ 行動
//   → 怪物のターン（同じマスの全員とじゃんけん：mjanken）→ 結果（result）

export const COLS = 6, ROWS = 5, CELLS = COLS * ROWS;
export const MAX_HP = 20;
export const MIN_PLAYERS = 3;
export const DEFAULT_MAX_TURN = 25;
export const ROAR_CHANCE = 0.2;
export const MAX_ITEMS = 6;

// 怪物とのじゃんけん：プレイヤーが受けるダメージ
export const DMG_WIN = 6, DMG_DRAW = 8, DMG_LOSE = 12;
export const MONSTER_POW = 12;          // あいこのときの怪物の力
export const DEFEND_RATE = 0.5;         // 防御：受けるダメージ半分
export const BIKE_DMG = 3, SNOW_DMG = 5, SNOW_CHANCE = 0.2;
export const HAMMER_DMG = 8;

// ステータス（固有スキルの増減を反映した値）
export const STATS = {
  c1: { pow: 1, mind: 3, dash: 1 },
  c2: { pow: 2, mind: 1, dash: 2 },
  c3: { pow: 2, mind: 2, dash: 2 },
  c4: { pow: 1, mind: 2, dash: 5 },
  c5: { pow: 3, mind: 1, dash: 2 },
  c6: { pow: 2, mind: 4, dash: 2 },
};

export const SKILLS = {
  c1: [['喫煙者', 'ダッシュ移動回数-1'], ['非力', '力-1'], ['無敵の人', '精神力+1'],
    ['躁鬱ダイス', 'ターン開始時30%で白黒ダイス。白なら「躁」で二回行動（2回目は勝手にアイテムを使う）、黒なら「鬱」で動けない'],
    ['罠師', '仕掛けたロープの罠の質は必ず2']],
  c2: [['精神薄弱', '精神力-1'], ['ADHD', 'ターン開始時50%で、周囲8マスに怪物がいるか聞き取れる。ただし30%で間違っている']],
  c3: [['てんねん', '30%で攻撃・魔法・アイテムの影響を受けない'], ['反射衣', '防御すると魔法を反射する（ダメージを与える魔法はまだありません）'],
    ['ドキドキじゃんけん', '戦う代わりに、同じマスの人へじゃんけんを仕掛けられる。勝てばアイテムを1つ奪って、もう1行動。あいこならアイテムを交換。負けなら何もなし']],
  c4: [['学士', 'ステータスが上がるアイテムの効果+1'], ['非力', '力-1'],
    ['二輪疾走', 'ダッシュ移動回数+3。ダッシュがバイク移動になり、まっすぐ進めなくなるまで走る。途中や止まったマスの人に3ダメージ。20%でスノボになり、壁に激突して自分も途中の相手も5ダメージ']],
  c5: [['剛力', '力+1、受けるダメージ-1、アイテム探しで2個拾える'], ['ガラスハート', '精神力-1'],
    ['突然の全力', '攻撃のとき30%で、体力の半分を使ってダメージを2倍にする']],
  c6: [['護マインド', '精神力+2'], ['怪我', '毎ターン30%で怪我をする（4ダメージ）'], ['邪悪', '魔法のダメージ+2（ダメージを与える魔法はまだありません）']],
};

// target: none（なし）/ near4（4マス以内のマス）/ adj8（隣8マス）/ adj4（上下左右）/ any（どこでも）/ four（4点＋集合場所）/ unit（人か怪物）
export const ITEMS = {
  scary: { name: '怖い話', icon: '👻', target: 'none', desc: '同じマスの人を震え上がらせる。話のクオリティ（1〜5のダイス）より精神力が低い人は、次のターン動けない' },
  mindDrug: { name: '精神薬', icon: '💊', target: 'none', stat: true, desc: '試合が終わるまで精神力+1（露田：ADHDの間違いがなくなり精神力+2、1回だけダメージ無効／橙山：躁鬱ダイスが起きなくなる）' },
  rope: { name: 'ロープ', icon: '🪢', target: 'none', desc: '今いるマスに罠を仕掛ける（質は1〜5のダイス）。来た人はダイスを振り、質より小さい目なら引っかかって行動できない。バイクには壊される' },
  bat: { name: '金属バット', icon: '🏏', target: 'none', stat: true, desc: '武器。次の戦闘だけ力+3' },
  excalibur: { name: 'エクスカリバー', icon: '🗡️', target: 'none', stat: true, desc: '武器。次の戦闘だけ力+5' },
  hammer: { name: 'メガトンハンマー', icon: '🔨', target: 'adj4', desc: '上下左右のマスを選んで振り上げ、次のターンに振り下ろす。そのマスにいる全員（怪物も）に8ダメージ' },
  rock: { name: '岩', icon: '🪨', target: 'adj8', desc: '隣のマスに岩を置いて道をふさぐ（重さは1〜5のダイス）。力が重さを超えないと壊せない' },
  illusion: { name: 'イリュージョン薬', icon: '🎭', target: 'unit', desc: '選んだ相手（怪物も可）と姿だけを入れ替える。入れ替わった怪物は雄叫びを上げない。戦うと元に戻る' },
  randCircle: { name: 'ランダム転移魔法陣', icon: '🌀', target: 'none', magic: true, desc: '今いるマスに設置。踏んだ者（怪物も）をランダムな場所へ飛ばす。移動の途中なら、飛んだ先から残りを進む' },
  redCircle: { name: '赤転移魔法陣', icon: '🔴', target: 'any', magic: true, desc: '今いるマスに設置し、飛ばし先を選ぶ。踏んだ者（怪物も）をその場所へ飛ばす' },
  fourCircle: { name: '四点一極魔法陣', icon: '✴️', target: 'four', magic: true, desc: '4つのマスと集合場所を選んで設置。4点のうち2点が踏まれると、4点の上にいる者を集合場所へ集める' },
  clairvoyance: { name: '千里眼', icon: '🔭', target: 'none', magic: true, desc: '魔法。ターンの終わりに全員と怪物の位置がわかる' },
  potion: { name: '癒しの霊薬', icon: '🧪', target: 'none', desc: '体力+10' },
  speedDrug: { name: '強走薬', icon: '⚡', target: 'none', stat: true, desc: 'ダッシュ移動回数+1' },
  torch: { name: 'たいまつ', icon: '🔥', target: 'none', desc: 'ターンの終わりに周り8マスが見える' },
  charm: { name: '絶対勝利お守り', icon: '🧿', target: null, desc: '持っているだけ。自分のダイスで最大の目（白黒なら白）を出す。使うかどうかは切り替えられる。じゃんけんには効かない' },
  cracker: { name: '爆竹', icon: '🧨', target: 'near4', desc: '4マス以内に投げる。怪物がそのマスへ一瞬で飛んでくる' },
  barrier: { name: '自動魔防障壁', icon: '🔰', target: null, desc: '持っているだけ。魔法を1回防ぐ' },
  doll: { name: '身代わり人形', icon: '🪆', target: null, desc: '持っているだけ。近くでの戦闘でダメージを受けたとき-5。1回でなくなる' },
  muscle: { name: 'ムキムキ薬', icon: '💪', target: 'near4', stat: true, desc: '力が2倍になる。自分のマスか、4マス以内に投げてそこにいる者に使える' },
};
export const ITEM_TYPES = Object.keys(ITEMS);
export const isUsable = t => ITEMS[t] && ITEMS[t].target !== null;

export const ENEMY_TYPES = { wanderer: { name: '霧の徘徊者', hp: 100 } };

export const MOVES = {
  stay: { name: '動かない', order: 0 },
  walk: { name: '通常移動', order: 1 },
  dash: { name: 'ダッシュ移動', order: 2 },
  bike: { name: 'バイク移動', order: 3 },
};
export const HANDS = { rock: '✊', scissors: '✌️', paper: '✋' };
const BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
const jankenResult = (a, b) => a === b ? 'draw' : BEATS[a] === b ? 'win' : 'lose';

export const DIRS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
export const xy = c => [c % COLS, Math.floor(c / COLS)];
export const idx = (x, y) => (x < 0 || y < 0 || x >= COLS || y >= ROWS) ? -1 : y * COLS + x;
export const dist = (a, b) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return Math.max(Math.abs(ax - bx), Math.abs(ay - by)); };
export const neighbors = c => { const [x, y] = xy(c); return DIRS.map(([dx, dy]) => idx(x + dx, y + dy)).filter(i => i >= 0); };
export const ortho = c => { const [x, y] = xy(c); return [[0, -1], [-1, 0], [1, 0], [0, 1]].map(([dx, dy]) => idx(x + dx, y + dy)).filter(i => i >= 0); };
const validCell = c => Number.isInteger(c) && c >= 0 && c < CELLS;
export const roll = () => 1 + Math.floor(Math.random() * 5);
const chance = p => Math.random() < p;
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// そのアイテムで選べるマス（クライアントの画面でも使う）
export function itemCells(type, from) {
  const t = ITEMS[type]?.target;
  const all = [...Array(CELLS).keys()];
  if (t === 'near4') return all.filter(c => dist(c, from) <= 4);
  if (t === 'adj8') return neighbors(from);
  if (t === 'adj4') return ortho(from);
  if (t === 'any' || t === 'four') return all;
  return [];
}
export const pickCount = type => ({ near4: 1, adj8: 1, adj4: 1, any: 1, four: 5 }[ITEMS[type]?.target] || 0);

export const alivePlayers = s => s.players.filter(p => p.alive);
const has = (p, cid) => p.charId === cid;
const say = (p, text, tone = 'info') => { if (p && p.results) p.results.push({ text, tone }); };
const nameOf = (s, id) => id === 'enemy' ? s.enemy.name : (s.players.find(p => p.id === id)?.name || '?');
const unitOf = (s, id) => id === 'enemy' ? s.enemy : s.players.find(p => p.id === id);
const uid = (s, u) => u === s.enemy ? 'enemy' : u.id;
function log(s, text) { s.log.push({ turn: s.turn, text }); if (s.log.length > 80) s.log.shift(); }
const effPow = p => p.pow + (p.weapon || 0);

// 絶対勝利お守り：使う設定なら最大の目
function rollFor(p, white = false) {
  if (p && p.charmOn && p.items.includes('charm')) {
    p.items.splice(p.items.indexOf('charm'), 1);
    say(p, `🧿 絶対勝利お守りが光った！（${white ? '白' : '5'}）`, 'good');
    return white ? 1 : 5;
  }
  return white ? (chance(0.5) ? 1 : 0) : roll();
}

// ---------------------------------------------------------
// 移動の候補（dir 方向に steps マス。to は何もなければ着く場所）
// ---------------------------------------------------------
export function movesFor(s, p) {
  const list = [{ kind: 'stay', to: p.cell, dir: null, steps: 0 }];
  if (p.resting) return list;
  const [x, y] = xy(p.cell);
  for (const dir of DIRS) {
    const line = [];
    for (let k = 1; ; k++) { const c = idx(x + dir[0] * k, y + dir[1] * k); if (c < 0) break; line.push(c); }
    if (line.length >= 1) list.push({ kind: 'walk', to: line[0], dir, steps: 1 });
    if (p.dashLeft <= 0) continue;
    if (has(p, 'c4')) { if (line.length >= 2) list.push({ kind: 'bike', to: line[line.length - 1], dir, steps: 99 }); }
    else if (line.length >= 2) list.push({ kind: 'dash', to: line[1], dir, steps: 2 });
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
        weapon: 0, charmOn: true, look: null, nullify: false, noMania: false, noWrong: false,
        scaredNext: false, hammer: null,
        plan: null, act: null, hand: null, resting: false, caught: false, mania: false, defend: false,
        fightMonster: false, vision: null, visionReq: null, trail: [], diedTurn: null, results: [],
      };
    }),
    enemy: null, traps: [], rocks: [], roar: null, events: [], log: [], noise: 0, victims: [],
  };
  const far = cells.slice(players.length).filter(c => s.players.every(p => dist(p.cell, c) >= 2));
  const type = opts.enemyType || 'wanderer';
  s.enemy = { type, name: ENEMY_TYPES[type].name, hp: ENEMY_TYPES[type].hp, maxHp: ENEMY_TYPES[type].hp, pow: MONSTER_POW,
    cell: far.length ? pick(far) : cells[players.length], alive: true, look: null, teleported: false };
  startTurn(s);
  return s;
}

// ---------------------------------------------------------
// ダメージ
// kind: attack（人同士）/ monster / bike / hammer / injury / self
// ---------------------------------------------------------
function tennen(p) {
  if (has(p, 'c3') && chance(0.3)) { say(p, '「てんねん」で何事もなかった！', 'good'); return true; }
  return false;
}
function hurt(s, target, amount, kind) {
  if (!target.alive || amount <= 0) return 0;
  if (['attack', 'monster', 'bike', 'hammer'].includes(kind) && tennen(target)) return 0;
  if (target.nullify && kind !== 'self') { target.nullify = false; say(target, '精神薬の加護でダメージを無効にした！', 'good'); return 0; }
  if (target.defend && ['attack', 'monster', 'hammer'].includes(kind)) amount = Math.floor(amount * DEFEND_RATE);
  if (has(target, 'c5') && kind !== 'self') amount -= 1;
  if ((kind === 'attack' || kind === 'monster') && amount > 0 && target.items.includes('doll')) {
    target.items.splice(target.items.indexOf('doll'), 1);
    amount -= 5;
    say(target, '🪆 身代わり人形がダメージを肩代わりした（-5）', 'good');
  }
  amount = Math.max(0, amount);
  target.hp -= amount;
  return amount;
}
function hurtEnemy(s, amount) {
  const e = s.enemy;
  if (!e.alive || amount <= 0) return 0;
  e.hp -= amount;
  if (e.hp <= 0) { e.hp = 0; e.alive = false; clearLook(s, e); s.events.push(`${e.name}が倒された！`); log(s, `${e.name}が倒された`); }
  return amount;
}
// アイテム・魔法の影響を受けるか（てんねん・自動魔防障壁）
function affected(p, magic) {
  if (p === null || !p.items) return true; // 怪物
  if (tennen(p)) return false;
  if (magic && p.items.includes('barrier')) {
    p.items.splice(p.items.indexOf('barrier'), 1);
    say(p, '🔰 自動魔防障壁が魔法を防いだ', 'good');
    return false;
  }
  return true;
}
function fullPower(s, p, dmg) {
  if (!has(p, 'c5') || dmg <= 0 || p.hp < 2 || !chance(0.3)) return dmg;
  const cost = Math.floor(p.hp / 2);
  p.hp -= cost;
  say(p, `「突然の全力」！ 体力を${cost}使ってダメージ2倍`, 'info');
  return dmg * 2;
}
function useWeapon(p) { if (p.weapon) { say(p, `武器の力（+${p.weapon}）を使い切った`, 'info'); p.weapon = 0; } }
function clearLook(s, u) {
  if (!u.look) return;
  const partner = unitOf(s, u.look);
  if (partner && partner.look === uid(s, u)) partner.look = null;
  u.look = null;
}
function checkDeaths(s) {
  for (const p of s.players) if (p.alive && p.hp <= 0) {
    p.hp = 0; p.alive = false; p.diedTurn = s.turn; clearLook(s, p);
    say(p, 'あなたは倒れた…', 'bad');
    s.events.push(`${p.name}が霧の中に倒れた…`);
    log(s, `${p.name}が脱落`);
  }
}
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
  s.victims = [];
  s.enemy.teleported = false;
  for (const p of s.players) {
    p.plan = null; p.act = null; p.hand = null; p.resting = false; p.caught = false; p.mania = false;
    p.defend = false; p.fightMonster = false; p.results = []; p.visionReq = null;
  }
  for (const p of alivePlayers(s)) {
    if (p.scaredNext) { p.scaredNext = false; p.resting = true; say(p, '怖い話が頭から離れない…このターンは動けない', 'bad'); }
    if (has(p, 'c6') && chance(0.3)) { const d = hurt(s, p, 4, 'injury'); say(p, `「怪我」をした… ${d}ダメージ`, 'bad'); }
    if (has(p, 'c1') && !p.noMania && chance(0.3)) {
      if (rollFor(p, true)) { p.mania = true; say(p, '躁鬱ダイス：白！「躁」で二回行動（2回目は勝手にアイテムを使う）', 'good'); }
      else { p.resting = true; say(p, '躁鬱ダイス：黒…「鬱」でこのターンは動けない', 'bad'); }
    }
    if (has(p, 'c2') && s.enemy.alive && chance(0.5)) {
      const real = dist(p.cell, s.enemy.cell) <= 1;
      const near = !p.noWrong && chance(0.3) ? !real : real;
      say(p, `「ADHD」：周囲8マスに怪物の気配が${near ? 'する…' : 'しない'}${p.noWrong ? '（確か）' : '（間違いかもしれない）'}`, near ? 'bad' : 'info');
      p.sense = near;
    } else p.sense = null;
  }
  checkDeaths(s);
  if (checkEnd(s, false)) { s.phase = 'end'; return; }
  if (s.enemy.alive && !s.enemy.look && chance(ROAR_CHANCE)) {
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
  for (const p of alivePlayers(s)) if (p.resting) { p.plan = { kind: 'stay', to: p.cell, dir: null, steps: 0 }; p.act = { type: 'rest' }; }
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

function teleport(s, u, cell, why) {
  if (u.cell !== cell && u.trail) { u.trail.push(u.cell); if (u.trail.length > 4) u.trail.shift(); }
  u.cell = cell;
  if (u !== s.enemy) say(u, `${why}でどこかへ飛ばされた！`, 'info');
}

// 罠を踏む（rope / randCircle / redCircle / fourCircle）。'stop' か 'moved' か null を返す
function stepOnTraps(s, u, c, mode) {
  const isP = u !== s.enemy;
  const id = uid(s, u);
  let out = null;
  for (const t of s.traps.slice()) {
    if (t.owner === id || !s.traps.includes(t)) continue;
    if (t.type === 'rope' && t.cell === c) {
      if (!isP) continue;
      if (mode === 'bike') { s.traps.splice(s.traps.indexOf(t), 1); say(u, 'バイクでロープの罠を引きちぎった', 'good'); continue; }
      const r = rollFor(u);
      if (r < t.quality && affected(u, false)) {
        s.traps.splice(s.traps.indexOf(t), 1);
        u.caught = true;
        say(u, `🪢 ロープの罠に引っかかった！（出目${r} ＜ 質${t.quality}）このターンは行動できない`, 'bad');
        say(unitOf(s, t.owner), '仕掛けたロープの罠に誰かがかかった手応えがある', 'good');
        return 'stop';
      }
      say(u, `🪢 ロープの罠を抜け出した（出目${r} ≧ 質${t.quality}）`, 'info');
    }
    if ((t.type === 'randCircle' || t.type === 'redCircle') && t.cell === c) {
      s.traps.splice(s.traps.indexOf(t), 1);
      say(unitOf(s, t.owner), `${ITEMS[t.type].name}が誰かを飛ばした`, 'good');
      if (isP && !affected(u, true)) continue;
      teleport(s, u, t.type === 'randCircle' ? Math.floor(Math.random() * CELLS) : t.dest, ITEMS[t.type].name);
      return 'moved';
    }
    if (t.type === 'fourCircle' && t.points.includes(c)) {
      t.stepped = [...new Set([...t.stepped, c])];
      if (t.stepped.length >= 2) {
        s.traps.splice(s.traps.indexOf(t), 1);
        say(unitOf(s, t.owner), '四点一極魔法陣が発動した！', 'good');
        const units = [...alivePlayers(s), ...(s.enemy.alive ? [s.enemy] : [])].filter(x => t.points.includes(x.cell) && uid(s, x) !== t.owner);
        for (const x of units) {
          if (x !== s.enemy && !affected(x, true)) continue;
          teleport(s, x, t.gather, '四点一極魔法陣');
          if (x === u) out = 'moved';
        }
        if (out) return out;
      }
    }
  }
  return out;
}

// 1マスずつ進む。mode: walk / dash / bike / snow / monster
function travel(s, u, dir, steps, mode) {
  const isP = u !== s.enemy;
  const e = s.enemy;
  const res = { hits: [], stop: null };
  let left = steps;
  while (left > 0) {
    const [x, y] = xy(u.cell);
    const c = idx(x + dir[0], y + dir[1]);
    if (c < 0) { res.stop = 'wall'; break; }
    const rock = s.rocks.find(r => r.cell === c);
    if (rock) {
      const pw = isP ? effPow(u) : e.pow;
      if (pw > rock.weight) { s.rocks.splice(s.rocks.indexOf(rock), 1); if (isP) say(u, `🪨 岩（重さ${rock.weight}）を砕いて進んだ`, 'good'); }
      else { if (isP) say(u, `🪨 岩（重さ${rock.weight}）に行く手をふさがれた`, 'bad'); res.stop = 'rock'; break; }
    }
    if (isP && e.alive && e.cell === c) {
      u.trail.push(u.cell); if (u.trail.length > 4) u.trail.shift();
      u.cell = c;
      if (mode === 'snow') hurtEnemy(s, SNOW_DMG);
      say(u, `霧の中で${e.name}に行く手をふさがれた！`, 'bad');
      res.stop = 'enemy'; break;
    }
    if (u.trail) { u.trail.push(u.cell); if (u.trail.length > 4) u.trail.shift(); }
    u.cell = c; left--;
    if (isP && (mode === 'bike' || mode === 'snow')) {
      for (const q of s.players) if (q !== u && q.alive && q.cell === c) {
        const d = hurt(s, q, mode === 'snow' ? SNOW_DMG : BIKE_DMG, 'bike');
        say(q, `${u.name}の${mode === 'snow' ? 'スノボ' : 'バイク'}にはねられた！ ${d}ダメージ`, 'bad');
        res.hits.push(`${q.name}（-${d}）`);
      }
    }
    const t = stepOnTraps(s, u, c, mode === 'snow' ? 'bike' : mode);
    if (t === 'stop') { res.stop = 'caught'; break; }
    if (t === 'moved' && isP && e.alive && e.cell === u.cell) { say(u, `飛ばされた先に${e.name}がいた！`, 'bad'); res.stop = 'enemy'; break; }
  }
  return res;
}

export function resolvePlans(s) {
  if (s.phase !== 'plan') return;
  const alive = alivePlayers(s);
  for (const p of alive) if (!p.plan) p.plan = { kind: 'stay', to: p.cell, dir: null, steps: 0 };
  const order = alive.slice().sort((a, b) => MOVES[a.plan.kind].order - MOVES[b.plan.kind].order);
  for (const p of order) {
    const { kind, dir, steps } = p.plan;
    if (kind === 'stay' || !p.alive) continue;
    if (kind !== 'walk') p.dashLeft--;
    if (kind === 'bike') {
      const snow = chance(SNOW_CHANCE);
      const r = travel(s, p, dir, 99, snow ? 'snow' : 'bike');
      if (r.hits.length) s.noise++;
      let text = snow ? 'バイクのはずがスノボになった！' : 'バイクで駆け抜けた！';
      if (r.hits.length) text += ` はねた相手：${r.hits.join('、')}`;
      if (snow) { const d = hurt(s, p, SNOW_DMG, 'self'); text += ` 激突して${d}ダメージ`; }
      say(p, text, snow ? 'bad' : 'good');
    } else travel(s, p, dir, steps, kind);
  }
  for (const p of alive) if (p.alive && p.caught) p.act = { type: 'rest' };
  checkDeaths(s);
  if (checkEnd(s, false)) { s.phase = 'result'; return; }
  s.phase = 'act';
}

// ---------------------------------------------------------
// 行動
// ---------------------------------------------------------
// 同じマスにいる相手（id は本当の相手、見た目は別）
export function unitsHere(s, p) {
  const list = alivePlayers(s).filter(q => q !== p && q.cell === p.cell).map(q => q.id);
  if (s.enemy.alive && s.enemy.cell === p.cell) list.push('enemy');
  return list;
}
export function needAct(s) {
  if (s.phase !== 'act') return [];
  return alivePlayers(s).filter(p => !p.act).map(p => p.id);
}

function checkItemArgs(s, p, type, args) {
  const t = ITEMS[type]?.target;
  if (!t) return null;
  if (t === 'none') return {};
  if (t === 'unit') {
    const id = args?.unit;
    if (id === 'enemy' ? s.enemy.alive : alivePlayers(s).some(q => q.id === id && q !== p)) return { unit: id };
    return null;
  }
  const cells = (Array.isArray(args?.cells) ? args.cells : []).map(Number);
  const ok = itemCells(type, p.cell);
  if (t === 'four') {
    if (cells.length !== 5 || !cells.every(c => ok.includes(c)) || new Set(cells.slice(0, 4)).size !== 4) return null;
    return { cells };
  }
  if (cells.length !== 1 || !ok.includes(cells[0])) return null;
  return { cells };
}

const BONUS_TYPES = ['search', 'defend', 'attack'];
export function submitAct(s, pid, msg) {
  const p = s.players.find(x => x.id === pid);
  if (!p || !p.alive || s.phase !== 'act' || p.resting || p.caught || !msg) return false;
  const here = unitsHere(s, p);
  switch (msg.type) {
    case 'defend': case 'search': p.act = { type: msg.type }; return true;
    case 'attack':
      if (!here.includes(msg.target)) return false;
      p.act = { type: 'attack', target: msg.target }; return true;
    case 'janken': {
      if (!has(p, 'c3') || !here.includes(msg.target) || !HANDS[msg.hand]) return false;
      const bonus = BONUS_TYPES.includes(msg.bonus) ? msg.bonus : 'search';
      p.act = { type: 'janken', target: msg.target, hand: msg.hand, bonus }; return true;
    }
    case 'item': {
      const i = Number(msg.index);
      const type = p.items[i];
      if (!type || !isUsable(type)) return false;
      const args = checkItemArgs(s, p, type, msg);
      if (!args) return false;
      p.act = { type: 'item', index: i, item: type, ...args }; return true;
    }
  }
  return false;
}
export function setCharm(s, pid, on) {
  const p = s.players.find(x => x.id === pid);
  if (p) p.charmOn = !!on;
}

// アイテムの効果
function useItem(s, p, type, args, auto) {
  const i = p.items.indexOf(type);
  if (i < 0) return;
  p.items.splice(i, 1);
  const plus = has(p, 'c4') && ITEMS[type].stat ? 1 : 0;
  const pre = auto ? '（躁）勝手に' : '';
  const nm = ITEMS[type].icon + ITEMS[type].name;
  const others = () => alivePlayers(s).filter(q => q !== p && q.cell === p.cell);
  switch (type) {
    case 'scary': {
      const q = rollFor(p);
      const hit = others().filter(o => o.mind < q && affected(o, false));
      for (const o of hit) { o.scaredNext = true; say(o, `${p.name}の怖い話（クオリティ${q}）に震え上がった…次のターン動けない`, 'bad'); }
      say(p, `${pre}${nm}をした（クオリティ${q}）。${hit.length ? hit.map(o => o.name).join('・') + 'が震え上がった' : '誰も怖がらなかった'}`, hit.length ? 'good' : 'info');
      break;
    }
    case 'mindDrug':
      if (has(p, 'c2')) { p.mind += 2 + plus; p.noWrong = true; p.nullify = true; say(p, `${pre}${nm}を飲んだ。精神力+${2 + plus}、ADHDの間違いがなくなり、1回だけダメージ無効`, 'good'); }
      else {
        p.mind += 1 + plus;
        if (has(p, 'c1')) p.noMania = true;
        say(p, `${pre}${nm}を飲んだ。精神力+${1 + plus}${has(p, 'c1') ? '。躁鬱ダイスが起きなくなった' : ''}`, 'good');
      }
      break;
    case 'rope': {
      const q = has(p, 'c1') ? 2 : rollFor(p);
      s.traps.push({ type: 'rope', owner: p.id, cell: p.cell, quality: q });
      say(p, `${pre}${nm}の罠を仕掛けた（質${q}）`, 'info');
      break;
    }
    case 'bat': case 'excalibur': {
      const b = (type === 'bat' ? 3 : 5) + plus;
      p.weapon = Math.max(p.weapon, b);
      say(p, `${pre}${nm}を構えた。次の戦闘だけ力+${b}`, 'good');
      break;
    }
    case 'hammer':
      p.hammer = { cell: args.cells[0], turn: s.turn + 1 };
      say(p, `${pre}${nm}を振り上げた！ 次のターンに振り下ろす`, 'info');
      break;
    case 'rock': {
      const w = rollFor(p);
      const c = args.cells[0];
      s.rocks = s.rocks.filter(r => r.cell !== c);
      s.rocks.push({ cell: c, weight: w, owner: p.id });
      say(p, `${pre}${nm}を置いた（重さ${w}）`, 'info');
      break;
    }
    case 'illusion': {
      const target = unitOf(s, args.unit);
      if (!target || (target !== s.enemy && !target.alive) || (target === s.enemy && !target.alive)) { say(p, `${pre}${nm}…相手がいなかった`, 'info'); break; }
      if (target !== s.enemy && !affected(target, false)) { say(p, `${pre}${nm}を使ったが効かなかった`, 'info'); break; }
      clearLook(s, p); clearLook(s, target);
      p.look = uid(s, target); target.look = p.id;
      say(p, `${pre}${nm}で${nameOf(s, args.unit)}と姿を入れ替えた`, 'good');
      if (target !== s.enemy) say(target, '何者かと姿が入れ替わったようだ…', 'info');
      break;
    }
    case 'randCircle': case 'redCircle': {
      const t = { type, owner: p.id, cell: p.cell };
      if (type === 'redCircle') t.dest = args.cells[0];
      s.traps.push(t);
      say(p, `${pre}${nm}を足元に描いた`, 'info');
      break;
    }
    case 'fourCircle':
      s.traps.push({ type, owner: p.id, points: args.cells.slice(0, 4), gather: args.cells[4], stepped: [] });
      say(p, `${pre}${nm}を描いた`, 'info');
      break;
    case 'clairvoyance': p.visionReq = 'all'; say(p, `${pre}${nm}を唱えた。ターンの終わりに全員の位置が見える`, 'good'); break;
    case 'torch': p.visionReq = p.visionReq || 'near'; say(p, `${pre}${nm}を灯した。ターンの終わりに周り8マスが見える`, 'good'); break;
    case 'potion': { const b = p.hp; p.hp = Math.min(MAX_HP, p.hp + 10); say(p, `${pre}${nm}を飲んだ。体力+${p.hp - b}`, 'good'); break; }
    case 'speedDrug': p.dashLeft += 1 + plus; say(p, `${pre}${nm}を飲んだ。ダッシュ回数+${1 + plus}`, 'good'); break;
    case 'cracker': {
      const c = args.cells[0];
      if (!s.enemy.alive) { say(p, `${pre}${nm}を鳴らしたが、怪物はもういない`, 'info'); break; }
      s.enemy.cell = c; s.enemy.teleported = true;
      say(p, `${pre}${nm}を投げた！ 怪物がそこへ飛んでいった`, 'good');
      log(s, '爆竹の音が響いた');
      break;
    }
    case 'muscle': {
      const c = args.cells[0];
      const targets = c === p.cell ? [p] : alivePlayers(s).filter(q => q.cell === c);
      const enemyHit = c !== p.cell && s.enemy.alive && s.enemy.cell === c;
      for (const q of targets) {
        if (q !== p && !affected(q, false)) continue;
        q.pow = q.pow * 2 + plus;
        say(q, q === p ? `${pre}${nm}を飲んだ！ 力が${q.pow}になった` : `どこからか飛んできたムキムキ薬を浴びた！ 力が${q.pow}になった`, 'good');
      }
      if (enemyHit) s.enemy.pow *= 2;
      if (c !== p.cell) say(p, `${pre}${nm}を投げた`, 'info');
      break;
    }
  }
}

// 躁のとき、勝手にアイテムを使う（相手や場所はランダム）
export function randomItemArgs(s, p, type) {
  const t = ITEMS[type]?.target;
  if (t === 'none') return {};
  if (t === 'unit') {
    const opts = [...alivePlayers(s).filter(q => q !== p).map(q => q.id), ...(s.enemy.alive ? ['enemy'] : [])];
    return opts.length ? { unit: pick(opts) } : null;
  }
  const cells = itemCells(type, p.cell);
  if (!cells.length) return null;
  if (t === 'four') return { cells: [...shuffle(cells.slice()).slice(0, 4), pick(cells)] };
  return { cells: [pick(cells)] };
}

// 人同士：出目が大きい方が自分の力ぶんのダメージ。同じなら力の差を力の低い方が受ける
function melee(s, a, d) {
  clearLook(s, a); clearLook(s, d);
  const ra = rollFor(a), rd = rollFor(d);
  const pa = effPow(a), pd = effPow(d);
  let line = `${a.name}（${ra}）→ ${d.name}（${rd}）：`;
  if (ra !== rd) {
    const [w, l] = ra > rd ? [a, d] : [d, a];
    const dmg = hurt(s, l, fullPower(s, w, effPow(w)), 'attack');
    line += `${w.name}の勝ち。${l.name}に${dmg}ダメージ`;
  } else if (pa !== pd) {
    const [w, l] = pa > pd ? [a, d] : [d, a];
    const dmg = hurt(s, l, fullPower(s, w, Math.abs(pa - pd)), 'attack');
    line += `同じ目。力の差で${l.name}に${dmg}ダメージ`;
  } else line += '同じ目・同じ力。どちらも無傷';
  useWeapon(a); useWeapon(d);
  say(a, '⚔️ ' + line, 'info'); say(d, '⚔️ 襲われた！ ' + line, 'info');
}

function doJanken(s, a, targetId) {
  const d = unitOf(s, targetId);
  const ha = a.act.hand, hd = pick(Object.keys(HANDS));
  const res = jankenResult(ha, hd);
  clearLook(s, a); clearLook(s, d);
  let line = `ドキドキじゃんけん ${a.name}${HANDS[ha]} 対 ${nameOf(s, targetId)}${HANDS[hd]}：`;
  const dItems = d === s.enemy ? [] : d.items;
  if (res === 'win') {
    if (dItems.length && a.items.length < MAX_ITEMS) {
      const t = dItems.splice(Math.floor(Math.random() * dItems.length), 1)[0];
      a.items.push(t); line += `勝ち！ ${ITEMS[t].name}を奪った`;
    } else line += '勝ち！ でも奪えるものがなかった';
  } else if (res === 'draw') {
    if (dItems.length && a.items.length) {
      const i = Math.floor(Math.random() * dItems.length), j = Math.floor(Math.random() * a.items.length);
      [dItems[i], a.items[j]] = [a.items[j], dItems[i]];
      line += `あいこ。${ITEMS[a.items[j]].name}と${ITEMS[dItems[i]].name}を交換した`;
    } else line += 'あいこ。交換できるものがなかった';
  } else line += '負け。何も奪えなかった';
  say(a, '✊ ' + line, res === 'win' ? 'good' : 'info');
  if (d !== s.enemy) say(d, '✊ ' + line, 'info');
  if (res === 'win') bonusAction(s, a, targetId);
}
// ドキドキじゃんけんに勝ったときの、もう1行動
function bonusAction(s, p, targetId) {
  const b = p.act.bonus;
  say(p, `もう1行動：${{ search: 'アイテム探し', defend: '防御', attack: '戦う' }[b]}`, 'good');
  if (b === 'search') search(s, p);
  else if (b === 'defend') p.defend = true;
  else if (b === 'attack') {
    if (targetId === 'enemy') { if (s.enemy.alive && s.enemy.cell === p.cell) p.fightMonster = true; }
    else { const d = unitOf(s, targetId); if (d && d.alive && d.cell === p.cell) melee(s, p, d); }
  }
}
function search(s, p) {
  const n = has(p, 'c5') ? 2 : 1;
  const got = [];
  for (let k = 0; k < n && p.items.length < MAX_ITEMS; k++) { const t = pick(ITEM_TYPES); p.items.push(t); got.push(ITEMS[t].icon + ITEMS[t].name); }
  say(p, got.length ? `アイテムを見つけた：${got.join('、')}` : '持ち物がいっぱいで拾えなかった', got.length ? 'good' : 'info');
}

export function resolveActs(s) {
  if (s.phase !== 'act') return;
  const alive = alivePlayers(s);
  for (const p of alive) if (!p.act) p.act = { type: 'defend', auto: true };
  for (const p of alive) if (p.act.type === 'defend') { p.defend = true; say(p, p.act.auto ? '時間切れ…身を守った' : '身を守った', 'info'); }
  // 前のターンに振り上げたハンマー
  for (const p of alive) if (p.hammer && p.hammer.turn === s.turn) {
    const c = p.hammer.cell; p.hammer = null;
    const hit = [];
    for (const q of alivePlayers(s)) if (q !== p && q.cell === c) { const d = hurt(s, q, HAMMER_DMG, 'hammer'); say(q, `🔨 頭上からハンマーが降ってきた！ ${d}ダメージ`, 'bad'); hit.push(q.name); }
    if (s.enemy.alive && s.enemy.cell === c) { hurtEnemy(s, HAMMER_DMG); hit.push(s.enemy.name); }
    if (hit.length) s.noise++;
    say(p, `🔨 メガトンハンマーを振り下ろした！ ${hit.length ? hit.join('・') + 'に命中' : '手応えはなかった'}`, hit.length ? 'good' : 'info');
  }
  // アイテム
  for (const p of shuffle(alive.filter(p => p.act.type === 'item'))) if (p.alive) useItem(s, p, p.act.item, p.act, false);
  // 躁：2回目は勝手にアイテム
  for (const p of alive) if (p.mania && !p.resting && p.alive) {
    const usable = p.items.filter(isUsable);
    const type = usable.length ? pick(usable) : null;
    const args = type && randomItemArgs(s, p, type);
    if (type && args) useItem(s, p, type, args, true); else say(p, '（躁）2回目の行動…使えるアイテムがなかった', 'info');
  }
  // アイテム探し
  for (const p of alive) if (p.act.type === 'search') search(s, p);
  // 戦う・ドキドキじゃんけん
  for (const p of shuffle(alive.filter(p => p.act.type === 'attack' || p.act.type === 'janken'))) {
    if (!p.alive) continue;
    const tid = p.act.target;
    if (tid === 'enemy') {
      if (p.act.type === 'attack') { if (s.enemy.alive && s.enemy.cell === p.cell) p.fightMonster = true; else say(p, '怪物はもうそこにいなかった', 'info'); continue; }
      if (!(s.enemy.alive && s.enemy.cell === p.cell)) continue;
      s.noise++; doJanken(s, p, tid); continue;
    }
    const t = unitOf(s, tid);
    if (!t || !t.alive || t.cell !== p.cell) { say(p, '相手はもうそこにいなかった', 'info'); continue; }
    s.noise++;
    if (p.act.type === 'janken') doJanken(s, p, tid); else melee(s, p, t);
  }
  checkDeaths(s);
  monsterMove(s);
  s.victims = s.enemy.alive ? alivePlayers(s).filter(p => p.cell === s.enemy.cell).map(p => p.id) : [];
  if (s.victims.length) { s.phase = 'mjanken'; return; }
  finishTurn(s);
}

// ---------------------------------------------------------
// 怪物のターン
// ---------------------------------------------------------
function monsterMove(s) {
  const e = s.enemy;
  if (!e.alive) return;
  const alive = alivePlayers(s);
  if (alive.some(p => p.cell === e.cell) || e.teleported) return; // その場で襲う
  let next;
  const adj = neighbors(e.cell).filter(c => alive.some(p => p.cell === c));
  if (adj.length && chance(0.3)) next = pick(adj);
  else {
    const opts = neighbors(e.cell).filter(c => !alive.some(p => p.cell === c));
    const score = c => alive.reduce((sum, p) => sum + dist(c, p.cell), 0);
    next = opts.sort((a, b) => score(a) - score(b) || Math.random() - 0.5)[0];
  }
  if (next == null) return;
  const [ex, ey] = xy(e.cell), [nx, ny] = xy(next);
  travel(s, e, [nx - ex, ny - ey], 1, 'monster');
}

export function needHand(s) {
  if (s.phase !== 'mjanken') return [];
  return s.victims.filter(id => { const p = unitOf(s, id); return p && p.alive && !p.hand; });
}
export function submitHand(s, pid, hand) {
  const p = s.players.find(x => x.id === pid);
  if (!p || s.phase !== 'mjanken' || !s.victims.includes(pid) || !HANDS[hand]) return false;
  p.hand = hand;
  return true;
}
export const randomHand = () => pick(Object.keys(HANDS));

export function resolveHands(s) {
  if (s.phase !== 'mjanken') return;
  const e = s.enemy;
  for (const id of s.victims) {
    const p = unitOf(s, id);
    if (!p.alive || !e.alive) continue;
    const ph = p.hand || randomHand(), mh = randomHand();
    const res = jankenResult(ph, mh);
    clearLook(s, p); clearLook(s, e);
    const dmg = hurt(s, p, res === 'win' ? DMG_WIN : res === 'draw' ? DMG_DRAW : DMG_LOSE, 'monster');
    let edmg = 0;
    if (p.fightMonster) {
      const pw = effPow(p);
      if (res === 'win') edmg = hurtEnemy(s, fullPower(s, p, pw));
      else if (res === 'draw' && pw > e.pow) edmg = hurtEnemy(s, fullPower(s, p, pw - e.pow));
      useWeapon(p);
    }
    s.noise++;
    say(p, `👹 ${e.name}が襲ってきた！ あなた${HANDS[ph]} 対 ${HANDS[mh]}：${{ win: '勝ち', draw: 'あいこ', lose: '負け' }[res]}。あなた -${dmg}${edmg ? `、怪物 -${edmg}` : p.fightMonster ? '' : '（戦うを選んでいないので反撃できない）'}`, 'bad');
    log(s, `${p.name}が${e.name}に襲われた`);
  }
  finishTurn(s);
}

function finishTurn(s) {
  checkDeaths(s);
  // 千里眼・たいまつ
  for (const p of alivePlayers(s)) {
    if (!p.visionReq) { p.vision = null; continue; }
    const cells = p.visionReq === 'all' ? null : new Set(neighbors(p.cell));
    const seen = [];
    for (const q of alivePlayers(s)) if (q !== p && (!cells || cells.has(q.cell))) seen.push({ cell: q.cell, id: q.id });
    if (s.enemy.alive && (!cells || cells.has(s.enemy.cell))) seen.push({ cell: s.enemy.cell, id: 'enemy' });
    p.vision = { kind: p.visionReq, seen };
  }
  if (s.noise) s.events.unshift(`霧の向こうで戦いの音が${s.noise}回した`);
  checkEnd(s, s.turn >= s.maxTurn);
  s.phase = 'result';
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
  if ((s.roar || p.sense) && chance(0.8)) {
    const center = s.roar ? s.roar.region[4] : p.cell;
    const best = moves.slice().sort((a, b) => dist(b.to, center) - dist(a.to, center) || Math.random() - 0.5)[0];
    return { kind: best.kind, to: best.to };
  }
  const r = Math.random();
  const pool = r < 0.3 ? moves.filter(m => m.kind === 'stay') : r < 0.88 ? moves.filter(m => m.kind === 'walk') : moves.filter(m => m.kind === 'dash' || m.kind === 'bike');
  const m = pick(pool.length ? pool : moves);
  return { kind: m.kind, to: m.to };
}
export function botAct(s, p) {
  const here = unitsHere(s, p);
  const itemAct = type => { const args = randomItemArgs(s, p, type); return args ? { type: 'item', index: p.items.indexOf(type), ...args } : null; };
  if (p.hp <= 12 && p.items.includes('potion')) return itemAct('potion');
  if (here.length) {
    const w = ['excalibur', 'bat'].find(t => p.items.includes(t));
    if (w && chance(0.5)) return itemAct(w);
    if (here.includes('enemy')) return chance(0.5) ? { type: 'attack', target: 'enemy' } : { type: 'defend' };
    if (chance(0.6)) {
      const t = pick(here);
      if (has(p, 'c3') && chance(0.4)) return { type: 'janken', target: t, hand: randomHand(), bonus: pick(BONUS_TYPES) };
      return { type: 'attack', target: t };
    }
  }
  const usable = p.items.filter(isUsable);
  if (usable.length && chance(0.35)) { const a = itemAct(pick(usable)); if (a) return a; }
  return chance(0.8) ? { type: 'search' } : { type: 'defend' };
}

// ---------------------------------------------------------
// そのプレイヤーに見えるものだけを渡す
// ---------------------------------------------------------
function looksOf(s, id) {
  const u = unitOf(s, id);
  const lk = u?.look;
  const as = lk || id;
  if (as === 'enemy') return { kind: 'monster' };
  const q = unitOf(s, as);
  return { kind: 'player', pid: q.id, name: q.name, charId: q.charId };
}
export function viewFor(s, pid) {
  const me = s.players.find(p => p.id === pid);
  const showAll = s.phase === 'end';
  const here = me && me.alive ? unitsHere(s, me).map(id => ({ target: id, ...looksOf(s, id) })) : [];
  return {
    turn: s.turn, maxTurn: s.maxTurn, phase: s.phase, ended: s.ended, winners: s.winners,
    cols: COLS, rows: ROWS,
    players: s.players.map(p => ({
      id: p.id, name: p.name, charId: p.charId, hp: p.hp, alive: p.alive, resting: p.resting,
      planned: s.phase === 'plan' ? !!p.plan : s.phase === 'act' ? !!p.act : s.phase === 'mjanken' ? !!p.hand : false,
      cell: showAll || p.id === pid ? p.cell : null,
    })),
    here,
    me: me ? {
      cell: me.cell, hp: me.hp, pow: me.pow, weapon: me.weapon, mind: me.mind, dashLeft: me.dashLeft, alive: me.alive,
      resting: me.resting, caught: me.caught, mania: me.mania, trail: me.trail.slice(), charmOn: me.charmOn,
      look: me.look ? looksOf(s, me.look) : null,
      items: me.items.slice(),
      plan: me.plan ? { kind: me.plan.kind, to: me.plan.to } : null,
      act: me.act ? { type: me.act.type, target: me.act.target, item: me.act.item } : null,
      hand: me.hand, victim: s.victims.includes(pid) && s.phase === 'mjanken',
      moves: s.phase === 'plan' && me.alive ? movesFor(s, me).map(m => ({ kind: m.kind, to: m.to })) : [],
      results: me.results,
      vision: me.vision ? { kind: me.vision.kind, seen: me.vision.seen.map(v => ({ cell: v.cell, ...looksOf(s, v.id) })) } : null,
      traps: s.traps.filter(t => t.owner === pid).map(t => ({ type: t.type, cells: t.points || [t.cell], dest: t.dest ?? t.gather ?? null })),
      rocks: s.rocks.filter(r => r.owner === pid).map(r => r.cell),
      hammer: me.hammer ? me.hammer.cell : null,
    } : null,
    enemy: {
      name: s.enemy.name, hp: s.enemy.hp, maxHp: s.enemy.maxHp, alive: s.enemy.alive,
      cell: showAll && s.enemy.alive ? s.enemy.cell : null,
    },
    roar: s.roar ? { region: s.roar.region, die: s.roar.die, resting: s.roar.resting } : null,
    events: s.phase === 'result' || s.phase === 'end' ? s.events : [],
    log: s.log.slice(-30),
  };
}
