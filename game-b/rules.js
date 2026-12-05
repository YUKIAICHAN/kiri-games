// ゲームB「霧の廃都」のルール（ホストだけが動かす）
// 6×5マスのマップ。自分のいるマスしか見えない。怪物は1体で、倒せない（逃げるもの）。
// 残り2人まで生き残れば勝ち。3〜6人用。
//
// 1ターンの流れ：
//   ターン開始（怪我・躁鬱ダイス・聞き耳・雄叫び）
//   → plan：移動を選ぶ（千里眼・たいまつはここで使える）→ 移動
//   → act：行動を選ぶ（戦う／ドキドキじゃんけん／アイテム・魔法／防御／アイテム探し）
//   → アイテム・魔法 → duel：人同士の戦いのダイス（自分でスワイプ）
//   → 怪物の移動 → mjanken：怪物とじゃんけん
//   → replay：このターンの戦いを場所を伏せて全員に見せる → result

export const COLS = 6, ROWS = 5, CELLS = COLS * ROWS;
export const MAX_HP = 20;
export const MIN_PLAYERS = 3;
export const DEFAULT_MAX_TURN = 25;
export const ROAR_CHANCE = 0.2;
export const MAX_ITEMS = 15;

export const DMG_WIN = 6, DMG_DRAW = 8, DMG_LOSE = 12; // 怪物とのじゃんけんで受けるダメージ
export const DEFEND_RATE = 0.5;
export const BIKE_DMG = 3, SNOW_DMG = 5, SNOW_CHANCE = 0.2;
export const HAMMER_DMG = 8;
export const ROCK_POW = 3;      // 岩を壊すのに必要な力
export const TORCH_RANGE = 2;   // たいまつで見える距離
export const C3_MONSTER_WIN_ITEMS = 5;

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
    ['躁鬱ダイス', 'ターン開始時30%で白黒ダイス。白なら「躁」：そのターンは通常・ダッシュの移動量2倍、アイテム探し2倍、力2倍、魔法ダメージ+2。黒なら「鬱」で動けない'],
    ['罠師', '仕掛けたロープの罠の質は必ず2']],
  c2: [['精神薄弱', '精神力-1'], ['ADHD', 'ターン開始時50%で、周囲8マスに怪物がいるか聞き取れる。ただし30%で間違っている']],
  c3: [['てんねん', '30%で攻撃・魔法・アイテムの影響を受けない'], ['反射衣', '防御しているとき、魔法を受けたら同じダメージを放った相手に返す'],
    ['ドキドキじゃんけん', '戦う代わりに、同じマスの人へじゃんけんを仕掛けられる。勝てばアイテムを1つ奪う、あいこなら交換、負けなら何もなし。怪物とのじゃんけんに勝つとアイテムを5個もらえる']],
  c4: [['学士', 'ステータスが上がるアイテムの効果+1'], ['非力', '力-1'],
    ['二輪疾走', 'ダッシュ移動回数+3。ダッシュがバイク移動になり、まっすぐ進めなくなるまで走る。途中や止まったマスの人に3ダメージ。20%でスノボになり、壁に激突して自分も途中の相手も5ダメージ']],
  c5: [['剛力', '力+1、受けるダメージ-1、アイテム探しで2個拾える'], ['ガラスハート', '精神力-1'],
    ['突然の全力', '攻撃のとき30%で、体力の半分を使ってダメージを2倍にする']],
  c6: [['護マインド', '精神力+2'], ['怪我', '毎ターン30%で怪我をする（4ダメージ）'], ['邪悪', '魔法のダメージ+2']],
};

// cat：item（道具）/ weapon（武器）/ magic（魔法）/ circle（魔法陣）/ passive（持っているだけ）
// target：none / vision（移動を選ぶときに使う）/ near4・near3（その距離以内のマス）/ adj8・adj4（隣）/ dir8（方向）/ any / four / unit
// w：出やすさ（大きいほど出やすい）
export const ITEMS = {
  // 道具
  potion: { name: '癒しの霊薬', icon: '🧪', cat: 'item', target: 'none', w: 10, desc: '体力+5' },
  scary: { name: '怖い話', icon: '👻', cat: 'item', target: 'none', w: 8, desc: '同じマスの人を震え上がらせる。話のクオリティ（1〜5）より精神力が低い人は次のターン動けない' },
  rope: { name: 'ロープ', icon: '🪢', cat: 'item', target: 'none', w: 9, desc: '今いるマスに罠（質1〜5）。来た人はダイスを振り、質より小さい目なら引っかかって行動できない。かかっても抜けられても罠は壊れる。バイクには壊される' },
  rock: { name: '岩', icon: '🪨', cat: 'item', target: 'adj8', w: 7, desc: '周り8マスのどこかに岩を置いて道をふさぐ。力3以上（武器込み、その場合武器は消費）でないと壊して進めない' },
  cracker: { name: '爆竹', icon: '🧨', cat: 'item', target: 'near4', w: 8, desc: '4マス以内に投げる。怪物がそのマスへ一瞬で飛んでくる' },
  torch: { name: 'たいまつ', icon: '🕯️', cat: 'item', target: 'vision', w: 8, desc: '移動を選ぶときに使う。周り2マスの範囲が見える' },
  mindDrug: { name: '精神薬', icon: '💊', cat: 'item', target: 'none', stat: true, w: 6, desc: '試合が終わるまで精神力+1（露田：ADHDの間違いがなくなり精神力+2、1回だけダメージ無効／橙山：躁鬱ダイスが起きなくなる）' },
  speedDrug: { name: '強走薬', icon: '🪶', cat: 'item', target: 'none', stat: true, w: 6, desc: 'ダッシュ移動回数+1' },
  muscle: { name: 'ムキムキ薬', icon: '💪', cat: 'item', target: 'near4', stat: true, w: 4, desc: '次の戦闘1回だけ力2倍。自分のマスか、4マス以内に投げてそこにいる人に使える' },
  hammer: { name: 'メガトンハンマー', icon: '🔨', cat: 'item', target: 'adj4', w: 3, desc: '上下左右のマスを選んで振り上げ、次のターンに振り下ろす。そのマスの全員に8ダメージ' },
  illusion: { name: 'イリュージョン薬', icon: '🎭', cat: 'item', target: 'unit', w: 3, desc: '選んだ相手（怪物も可）と姿だけを入れ替える。入れ替わった怪物は雄叫びを上げない。戦うと元に戻る' },
  // 武器（次の戦闘1回だけ）
  rustySword: { name: '錆びた剣', icon: '🗡️', cat: 'weapon', target: 'none', stat: true, pow: 2, w: 9, desc: '武器。次の戦闘だけ力+2' },
  bat: { name: '金属バット', icon: '🏏', cat: 'weapon', target: 'none', stat: true, pow: 3, w: 6, desc: '武器。次の戦闘だけ力+3' },
  battleAxe: { name: '戦斧', icon: '🪓', cat: 'weapon', target: 'none', stat: true, pow: 4, w: 3, desc: '武器。次の戦闘だけ力+4' },
  excalibur: { name: 'エクスカリバー', icon: '⚔️', cat: 'weapon', target: 'none', stat: true, pow: 5, w: 1, desc: '伝説の武器。次の戦闘だけ力+5' },
  // 魔法（ダメージは邪悪・躁で増える。反射衣・自動魔防障壁・てんねんで防がれる）
  thunder: { name: 'ストレートサンダ', icon: '⚡', cat: 'magic', target: 'dir8', w: 6, desc: '魔法・使い捨て。選んだ方向へ壁まで一直線に7ダメージ' },
  wind: { name: 'ウィンドカッター', icon: '🌪️', cat: 'magic', target: 'none', w: 6, desc: '魔法・使い捨て。自分を中心に5×5マスへ5ダメージ（自分には当たらない）' },
  fireball: { name: 'ファイアボール', icon: '🔥', cat: 'magic', target: 'near4', w: 3, desc: '魔法・使い捨て。4マス以内のマスに9ダメージ、その周り8マスに5ダメージ' },
  blizzard: { name: 'ブリザード', icon: '❄️', cat: 'magic', target: 'near4', w: 3, desc: '魔法・使い捨て。4マス以内のマスを中心に5×5マスへ5ダメージ' },
  meteor: { name: 'メテオ', icon: '☄️', cat: 'magic', target: 'any', w: 1, desc: '伝説の魔法・使い捨て。マップのどこでも。中心12、周り1マスに8、周り2マスに4ダメージ' },
  clairvoyance: { name: '千里眼', icon: '🔮', cat: 'magic', target: 'vision', w: 3, desc: '魔法。移動を選ぶときに使う。全員と怪物の位置がわかる' },
  // 魔法陣（仕掛けた本人は、一度そのマスを離れるまでかからない）
  randCircle: { name: 'ランダム転移魔法陣', icon: '🌀', cat: 'circle', target: 'none', w: 6, desc: '今いるマスに設置。踏んだ者（怪物も）をランダムな場所へ飛ばす。移動の途中なら、飛んだ先から残りを進む' },
  redCircle: { name: '赤転移魔法陣', icon: '🔴', cat: 'circle', target: 'any', w: 3, desc: '今いるマスに設置し、飛ばし先を選ぶ。踏んだ者（怪物も）をその場所へ飛ばす' },
  fourCircle: { name: '四点一極魔法陣', icon: '✴️', cat: 'circle', target: 'four', w: 1, desc: '4つのマスと集合場所を選んで設置。4点のうち2点が踏まれると、4点の上にいる者を集合場所へ集める' },
  // 持っているだけ
  doll: { name: '身代わり人形', icon: '🪆', cat: 'passive', target: null, w: 6, desc: '持っているだけ。近くでの戦闘でダメージを受けたとき-5。1回でなくなる' },
  barrier: { name: '自動魔防障壁', icon: '🔰', cat: 'passive', target: null, w: 3, desc: '持っているだけ。魔法を1回防ぐ' },
  charm: { name: '絶対勝利お守り', icon: '🧿', cat: 'passive', target: null, w: 1, desc: '持っているだけ。ダイスを振る前に使うか選べる。最大の目（白黒なら白）が出る。じゃんけんには効かない' },
};
export const ITEM_TYPES = Object.keys(ITEMS);
const TOTAL_W = ITEM_TYPES.reduce((a, t) => a + ITEMS[t].w, 0);
export const dropRate = t => ITEMS[t].w / TOTAL_W;
function randomItem() {
  let r = Math.random() * TOTAL_W;
  for (const t of ITEM_TYPES) { r -= ITEMS[t].w; if (r < 0) return t; }
  return 'potion';
}
export const isActUsable = t => ITEMS[t] && ITEMS[t].target !== null && ITEMS[t].target !== 'vision';

export const ENEMY_TYPES = { wanderer: { name: '霧の徘徊者' } };

export const MOVES = {
  stay: { name: '動かない', order: 0 },
  walk: { name: '通常移動', order: 1 },
  dash: { name: 'ダッシュ移動', order: 2 },
  bike: { name: 'バイク移動', order: 3 },
};
export const HANDS = { rock: '✊', scissors: '✌️', paper: '✋' };
const BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
const jankenResult = (a, b) => a === b ? 'draw' : BEATS[a] === b ? 'win' : 'lose';
export const RES_NAME = { win: '勝ち', draw: 'あいこ', lose: '負け' };

export const DIRS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
export const xy = c => [c % COLS, Math.floor(c / COLS)];
export const idx = (x, y) => (x < 0 || y < 0 || x >= COLS || y >= ROWS) ? -1 : y * COLS + x;
export const dist = (a, b) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return Math.max(Math.abs(ax - bx), Math.abs(ay - by)); };
export const neighbors = c => { const [x, y] = xy(c); return DIRS.map(([dx, dy]) => idx(x + dx, y + dy)).filter(i => i >= 0); };
export const ortho = c => { const [x, y] = xy(c); return [[0, -1], [-1, 0], [1, 0], [0, 1]].map(([dx, dy]) => idx(x + dx, y + dy)).filter(i => i >= 0); };
export const roll = () => 1 + Math.floor(Math.random() * 5);
const chance = p => Math.random() < p;
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const ALL = [...Array(CELLS).keys()];

// そのアイテムで選べるマス（画面でも使う）
export function itemCells(type, from) {
  const t = ITEMS[type]?.target;
  if (t === 'near4') return ALL.filter(c => dist(c, from) <= 4);
  if (t === 'near3') return ALL.filter(c => dist(c, from) <= 3);
  if (t === 'adj8' || t === 'dir8') return neighbors(from);
  if (t === 'adj4') return ortho(from);
  if (t === 'any' || t === 'four') return ALL;
  return [];
}
export const pickCount = type => ({ near4: 1, near3: 1, adj8: 1, dir8: 1, adj4: 1, any: 1, four: 5 }[ITEMS[type]?.target] || 0);
// 魔法の当たる範囲と、マスごとの基本ダメージ
export function magicHits(type, from, cells) {
  const c = cells?.[0];
  const m = new Map();
  const ring = (center, r, dmg) => { for (const n of ALL) if (dist(n, center) <= r && !m.has(n)) m.set(n, dmg); };
  if (type === 'thunder') {
    const [fx, fy] = xy(from), [tx, ty] = xy(c);
    const dx = tx - fx, dy = ty - fy;
    for (let k = 1; ; k++) { const n = idx(fx + dx * k, fy + dy * k); if (n < 0) break; m.set(n, 7); }
  } else if (type === 'wind') ring(from, 2, 5);
  else if (type === 'blizzard') ring(c, 2, 5);
  else if (type === 'fireball') { m.set(c, 9); ring(c, 1, 5); }
  else if (type === 'meteor') { m.set(c, 12); ring(c, 1, 8); ring(c, 2, 4); }
  return m;
}
export const magicArea = (type, from, cells) => [...magicHits(type, from, cells).keys()];

export const alivePlayers = s => s.players.filter(p => p.alive);
const has = (p, cid) => p.charId === cid;
const say = (p, text, tone = 'info') => { if (p && p.results) p.results.push({ text, tone }); };
const nameOf = (s, id) => id === 'enemy' ? s.enemy.name : (s.players.find(p => p.id === id)?.name || '?');
const unitOf = (s, id) => id === 'enemy' ? s.enemy : s.players.find(p => p.id === id);
const uid = (s, u) => u === s.enemy ? 'enemy' : u.id;
function log(s, text) { s.log.push({ turn: s.turn, text }); if (s.log.length > 80) s.log.shift(); }
export const effPow = p => (p.pow + (p.weapon || 0)) * (p.muscle ? 2 : 1) * (p.mania ? 2 : 1);
const addItems = (p, n) => { const got = []; for (let k = 0; k < n && p.items.length < MAX_ITEMS; k++) { const t = randomItem(); p.items.push(t); got.push(ITEMS[t].icon + ITEMS[t].name); } return got; };

// 自分のダイス（お守りを使う設定なら最大の目）。戦いのダイスは duel で別に振る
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
  const mul = p.mania ? 2 : 1;
  const [x, y] = xy(p.cell);
  for (const dir of DIRS) {
    const line = [];
    for (let k = 1; ; k++) { const c = idx(x + dir[0] * k, y + dir[1] * k); if (c < 0) break; line.push(c); }
    if (!line.length) continue;
    const walkN = Math.min(mul, line.length);
    list.push({ kind: 'walk', to: line[walkN - 1], dir, steps: walkN });
    if (p.dashLeft <= 0 || line.length < 2) continue;
    if (has(p, 'c4')) list.push({ kind: 'bike', to: line[line.length - 1], dir, steps: 99 });
    else {
      const n = Math.min(2 * mul, line.length);
      if (line[n - 1] !== line[walkN - 1]) list.push({ kind: 'dash', to: line[n - 1], dir, steps: n });
    }
  }
  return list;
}

// ---------------------------------------------------------
// ゲーム作成
// ---------------------------------------------------------
export function createGame(players, opts = {}) {
  const cells = shuffle(ALL.slice());
  const s = {
    turn: 0, maxTurn: opts.maxTurn || DEFAULT_MAX_TURN, phase: 'plan', ended: false, winners: [],
    players: players.map((p, i) => {
      const st = STATS[p.charId] || { pow: 2, mind: 2, dash: 2 };
      return {
        id: p.id, name: p.name, charId: p.charId, bot: !!p.bot,
        hp: MAX_HP, alive: true, cell: cells[i], pow: st.pow, mind: st.mind, dashLeft: st.dash, items: [],
        weapon: 0, muscle: false, charmOn: true, look: null, nullify: false, noMania: false, noWrong: false,
        scaredNext: false, hammer: null, sense: null,
        plan: null, act: null, hand: null, duelRoll: null, duelCharm: false,
        resting: false, caught: false, mania: false, defend: false,
        vision: null, trail: [], diedTurn: null, results: [],
      };
    }),
    enemy: null, traps: [], rocks: [], roar: null, events: [], log: [], victims: [],
    duels: [], battles: [], magicFx: [], noiseCells: [], magicCells: [],
  };
  const far = cells.slice(players.length).filter(c => s.players.every(p => dist(p.cell, c) >= 2));
  const type = opts.enemyType || 'wanderer';
  s.enemy = { type, name: ENEMY_TYPES[type].name, cell: far.length ? pick(far) : cells[players.length], alive: true, look: null, teleported: false };
  startTurn(s);
  return s;
}

// ---------------------------------------------------------
// ダメージ
// kind: attack（人同士）/ monster / bike / hammer / magic / injury / self
// ---------------------------------------------------------
function tennen(p) {
  if (has(p, 'c3') && chance(0.3)) { say(p, '「てんねん」で何事もなかった！', 'good'); return true; }
  return false;
}
function hurt(s, target, amount, kind) {
  if (!target.alive || amount <= 0) return 0;
  if (['attack', 'monster', 'bike', 'hammer', 'magic'].includes(kind) && tennen(target)) return 0;
  if (target.nullify && kind !== 'self') { target.nullify = false; say(target, '精神薬の加護でダメージを無効にした！', 'good'); return 0; }
  if (target.defend && ['attack', 'monster', 'hammer', 'magic'].includes(kind)) amount = Math.floor(amount * DEFEND_RATE);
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
function affected(p, magic) {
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
function useBuffs(p) {
  if (p.weapon) { say(p, `武器（+${p.weapon}）を使い切った`, 'info'); p.weapon = 0; }
  if (p.muscle) { say(p, 'ムキムキ薬の効き目が切れた', 'info'); p.muscle = false; }
}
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

// 仕掛けた本人は、一度その場所を離れるまで魔法陣にかからない
function armTraps(s) {
  for (const t of s.traps) {
    if (t.armed) continue;
    const owner = unitOf(s, t.owner);
    const cells = t.points || [t.cell];
    if (!owner || !owner.alive || !cells.includes(owner.cell)) t.armed = true;
  }
}

// ---------------------------------------------------------
// ターン開始
// ---------------------------------------------------------
export function startTurn(s) {
  s.turn++;
  s.phase = 'plan';
  s.events = []; s.roar = null; s.victims = []; s.duels = []; s.battles = []; s.magicFx = []; s.noiseCells = []; s.magicCells = [];
  s.enemy.teleported = false;
  for (const p of s.players) {
    p.plan = null; p.act = null; p.hand = null; p.duelRoll = null; p.duelCharm = false; p.resting = false; p.caught = false;
    p.mania = false; p.defend = false; p.results = []; p.vision = null;
  }
  armTraps(s);
  for (const p of alivePlayers(s)) {
    const got = addItems(p, 1);
    if (got.length) say(p, `ターンの始まりにアイテムが配られた：${got[0]}`, 'good');
  }
  for (const p of alivePlayers(s)) {
    if (p.scaredNext) { p.scaredNext = false; p.resting = true; say(p, '怖い話が頭から離れない…このターンは動けない', 'bad'); }
    if (has(p, 'c6') && chance(0.3)) { const d = hurt(s, p, 4, 'injury'); say(p, `「怪我」をした… ${d}ダメージ`, 'bad'); }
    if (has(p, 'c1') && !p.noMania && chance(0.3)) {
      if (rollFor(p, true)) { p.mania = true; say(p, '躁鬱ダイス：白！「躁」で移動量2倍・アイテム探し2倍・力2倍・魔法ダメージ+2', 'good'); }
      else { p.resting = true; say(p, '躁鬱ダイス：黒…「鬱」でこのターンは動けない', 'bad'); }
    }
    p.sense = null;
    if (has(p, 'c2') && chance(0.5)) {
      const real = dist(p.cell, s.enemy.cell) <= 1;
      const near = !p.noWrong && chance(0.3) ? !real : real;
      say(p, `「ADHD」：周囲8マスに怪物の気配が${near ? 'する…' : 'しない'}${p.noWrong ? '（確か）' : '（間違いかもしれない）'}`, near ? 'bad' : 'info');
      p.sense = near;
    }
  }
  checkDeaths(s);
  if (checkEnd(s, false)) { s.phase = 'end'; return; }
  if (!s.enemy.look && chance(ROAR_CHANCE)) {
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
// 千里眼・たいまつ：移動を選ぶときに使い、すぐに見える
export function useVision(s, pid, type) {
  const p = s.players.find(x => x.id === pid);
  if (!p || !p.alive || s.phase !== 'plan' || ITEMS[type]?.target !== 'vision' || !p.items.includes(type)) return false;
  p.items.splice(p.items.indexOf(type), 1);
  const all = type === 'clairvoyance';
  const seen = [];
  for (const q of alivePlayers(s)) if (q !== p && (all || dist(q.cell, p.cell) <= TORCH_RANGE)) seen.push({ cell: q.cell, id: q.id });
  if (all || dist(s.enemy.cell, p.cell) <= TORCH_RANGE) seen.push({ cell: s.enemy.cell, id: 'enemy' });
  p.vision = { kind: type, seen, range: all ? null : TORCH_RANGE };
  say(p, all ? '🔮 千里眼で霧の向こうを見通した' : '🕯️ たいまつで周りを照らした', 'good');
  return true;
}

function teleport(s, u, cell, why) {
  if (u.cell !== cell && u.trail) { u.trail.push(u.cell); if (u.trail.length > 4) u.trail.shift(); }
  u.cell = cell;
  if (u !== s.enemy) say(u, `${why}でどこかへ飛ばされた！`, 'info');
}

// 罠を踏む。'stop' か 'moved' か null を返す
function stepOnTraps(s, u, c, bike) {
  const isP = u !== s.enemy;
  const id = uid(s, u);
  let out = null;
  for (const t of s.traps.slice()) {
    if (!s.traps.includes(t)) continue;
    if (t.owner === id && !t.armed) continue;
    const owner = unitOf(s, t.owner);
    if (t.type === 'rope' && t.cell === c) {
      if (!isP || t.owner === id) continue;
      s.traps.splice(s.traps.indexOf(t), 1);
      if (bike) { say(u, 'バイクでロープの罠を引きちぎった', 'good'); continue; }
      const r = rollFor(u);
      if (r < t.quality && affected(u, false)) {
        u.caught = true;
        say(u, `🪢 ロープの罠に引っかかった！（出目${r} ＜ 質${t.quality}）このターンは行動できない`, 'bad');
        say(owner, '仕掛けたロープの罠に誰かがかかった手応えがある', 'good');
        return 'stop';
      }
      say(u, `🪢 ロープの罠を振りほどいて壊した（出目${r} ≧ 質${t.quality}）`, 'info');
      say(owner, '仕掛けたロープの罠が壊された…', 'info');
      continue;
    }
    if ((t.type === 'randCircle' || t.type === 'redCircle') && t.cell === c) {
      s.traps.splice(s.traps.indexOf(t), 1);
      if (u !== owner) say(owner, `${ITEMS[t.type].name}が発動した`, 'good');
      if (isP && !affected(u, true)) continue;
      teleport(s, u, t.type === 'randCircle' ? Math.floor(Math.random() * CELLS) : t.dest, ITEMS[t.type].name);
      return 'moved';
    }
    if (t.type === 'fourCircle' && t.points.includes(c)) {
      t.stepped = [...new Set([...t.stepped, c])];
      if (t.stepped.length >= 2) {
        s.traps.splice(s.traps.indexOf(t), 1);
        say(owner, '四点一極魔法陣が発動した！', 'good');
        const units = [...alivePlayers(s), s.enemy].filter(x => t.points.includes(x.cell) && !(uid(s, x) === t.owner && !t.armed));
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
      if (!isP || effPow(u) >= ROCK_POW) {
        s.rocks.splice(s.rocks.indexOf(rock), 1);
        if (isP) { say(u, `🪨 岩を砕いて進んだ（力${effPow(u)}）`, 'good'); useBuffs(u); }
      } else { say(u, `🪨 岩に行く手をふさがれた（力${effPow(u)}では壊せない）`, 'bad'); res.stop = 'rock'; break; }
    }
    if (isP && e.cell === c) {
      u.trail.push(u.cell); if (u.trail.length > 4) u.trail.shift();
      u.cell = c;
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
    const t = stepOnTraps(s, u, c, mode === 'bike' || mode === 'snow');
    if (t === 'stop') { res.stop = 'caught'; break; }
    if (t === 'moved' && isP && e.cell === u.cell) { say(u, `飛ばされた先に${e.name}がいた！`, 'bad'); res.stop = 'enemy'; break; }
  }
  armTraps(s);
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
export function unitsHere(s, p) {
  const list = alivePlayers(s).filter(q => q !== p && q.cell === p.cell).map(q => q.id);
  if (s.enemy.cell === p.cell) list.push('enemy');
  return list;
}
export function needAct(s) {
  if (s.phase !== 'act') return [];
  return alivePlayers(s).filter(p => !p.act).map(p => p.id);
}
function checkItemArgs(s, p, type, args) {
  const t = ITEMS[type]?.target;
  if (!t || t === 'vision') return null;
  if (t === 'none') return {};
  if (t === 'unit') {
    const id = args?.unit;
    if (id === 'enemy' || alivePlayers(s).some(q => q.id === id && q !== p)) return { unit: id };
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
export function submitAct(s, pid, msg) {
  const p = s.players.find(x => x.id === pid);
  if (!p || !p.alive || s.phase !== 'act' || p.resting || p.caught || !msg) return false;
  const people = unitsHere(s, p).filter(id => id !== 'enemy');
  switch (msg.type) {
    case 'defend': case 'search': p.act = { type: msg.type }; return true;
    case 'attack':
      if (!people.includes(msg.target)) return false;
      p.act = { type: 'attack', target: msg.target }; return true;
    case 'janken':
      if (!has(p, 'c3') || !people.includes(msg.target) || !HANDS[msg.hand]) return false;
      p.act = { type: 'janken', target: msg.target, hand: msg.hand }; return true;
    case 'item': {
      const i = Number(msg.index);
      const type = p.items[i];
      if (!type || !isActUsable(type)) return false;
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

function castMagic(s, p, type, cells, pre) {
  const it = ITEMS[type];
  const hits = magicHits(type, p.cell, cells);
  const area = [...hits.keys()];
  const bonus = (has(p, 'c6') ? 2 : 0) + (p.mania ? 2 : 0);
  s.magicFx.push({ icon: it.icon, cells: area });
  for (const c of area) if (!s.magicCells.includes(c)) s.magicCells.push(c);
  const hit = [];
  for (const q of alivePlayers(s)) {
    if (q === p || !area.includes(q.cell)) continue;
    const dmg = hits.get(q.cell) + bonus;
    if (has(q, 'c3') && q.defend) {
      const back = hurt(s, p, dmg, 'magic');
      say(q, `「反射衣」で${it.name}を跳ね返した！`, 'good');
      say(p, `${it.name}が跳ね返された！ ${back}ダメージ`, 'bad');
      hit.push(`${q.name}（反射）`);
      continue;
    }
    if (!affected(q, true)) { hit.push(`${q.name}（無効）`); continue; }
    const d = hurt(s, q, dmg, 'magic');
    say(q, `${it.icon} ${it.name}が直撃した！ ${d}ダメージ`, 'bad');
    hit.push(`${q.name}（-${d}）`);
  }
  say(p, `${pre}${it.icon}${it.name}を放った！ ${hit.length ? hit.join('、') + 'に命中' : '手応えはなかった'}`, hit.length ? 'good' : 'info');
  log(s, `どこかで${it.name}が放たれた`);
}

function useItem(s, p, type, args) {
  const i = p.items.indexOf(type);
  if (i < 0) return;
  p.items.splice(i, 1);
  const it = ITEMS[type];
  const plus = has(p, 'c4') && it.stat ? 1 : 0;
  const pre = '';
  const nm = it.icon + it.name;
  if (it.cat === 'magic') { castMagic(s, p, type, args.cells, pre); return; }
  if (it.cat === 'weapon') {
    const b = it.pow + plus;
    p.weapon = Math.max(p.weapon, b);
    say(p, `${nm}を装備した。次の戦闘だけ力+${b}`, 'good');
    return;
  }
  switch (type) {
    case 'scary': {
      const q = rollFor(p);
      const hit = alivePlayers(s).filter(o => o !== p && o.cell === p.cell && o.mind < q && affected(o, false));
      for (const o of hit) { o.scaredNext = true; say(o, `${p.name}の怖い話（クオリティ${q}）に震え上がった…次のターン動けない`, 'bad'); }
      say(p, `${nm}をした（クオリティ${q}）。${hit.length ? hit.map(o => o.name).join('・') + 'が震え上がった' : '誰も怖がらなかった'}`, hit.length ? 'good' : 'info');
      break;
    }
    case 'mindDrug':
      if (has(p, 'c2')) { p.mind += 2 + plus; p.noWrong = true; p.nullify = true; say(p, `${nm}を飲んだ。精神力+${2 + plus}、ADHDの間違いがなくなり、1回だけダメージ無効`, 'good'); }
      else {
        p.mind += 1 + plus;
        if (has(p, 'c1')) p.noMania = true;
        say(p, `${nm}を飲んだ。精神力+${1 + plus}${has(p, 'c1') ? '。躁鬱ダイスが起きなくなった' : ''}`, 'good');
      }
      break;
    case 'rope': {
      const q = has(p, 'c1') ? 2 : rollFor(p);
      s.traps.push({ type: 'rope', owner: p.id, cell: p.cell, quality: q, armed: false });
      say(p, `${nm}の罠を仕掛けた（質${q}）`, 'info');
      break;
    }
    case 'hammer':
      p.hammer = { cell: args.cells[0], turn: s.turn + 1 };
      say(p, `${nm}を振り上げた！ 次のターンに振り下ろす`, 'info');
      break;
    case 'rock': {
      const c = args.cells[0];
      if (!s.rocks.some(r => r.cell === c)) s.rocks.push({ cell: c, owner: p.id });
      say(p, `${nm}を置いて道をふさいだ`, 'info');
      break;
    }
    case 'illusion': {
      const target = unitOf(s, args.unit);
      if (!target || (target !== s.enemy && !target.alive)) { say(p, `${nm}…相手がいなかった`, 'info'); break; }
      if (target !== s.enemy && !affected(target, false)) { say(p, `${nm}を使ったが効かなかった`, 'info'); break; }
      clearLook(s, p); clearLook(s, target);
      p.look = uid(s, target); target.look = p.id;
      say(p, `${nm}で${nameOf(s, args.unit)}と姿を入れ替えた`, 'good');
      if (target !== s.enemy) say(target, '何者かと姿が入れ替わったようだ…', 'info');
      break;
    }
    case 'randCircle': case 'redCircle': {
      const t = { type, owner: p.id, cell: p.cell, armed: false };
      if (type === 'redCircle') t.dest = args.cells[0];
      s.traps.push(t);
      say(p, `${nm}を足元に描いた`, 'info');
      break;
    }
    case 'fourCircle':
      s.traps.push({ type, owner: p.id, points: args.cells.slice(0, 4), gather: args.cells[4], stepped: [], armed: false });
      say(p, `${nm}を描いた`, 'info');
      break;
    case 'potion': { const b = p.hp; p.hp = Math.min(MAX_HP, p.hp + 5); say(p, `${nm}を飲んだ。体力+${p.hp - b}`, 'good'); break; }
    case 'speedDrug': p.dashLeft += 1 + plus; say(p, `${nm}を飲んだ。ダッシュ回数+${1 + plus}`, 'good'); break;
    case 'cracker': {
      const c = args.cells[0];
      s.enemy.cell = c; s.enemy.teleported = true;
      say(p, `${nm}を投げた！ 怪物がそこへ飛んでいった`, 'good');
      log(s, '爆竹の音が響いた');
      break;
    }
    case 'muscle': {
      const c = args.cells[0];
      const targets = c === p.cell ? [p] : alivePlayers(s).filter(q => q.cell === c);
      for (const q of targets) {
        if (q !== p && !affected(q, false)) continue;
        q.muscle = true;
        if (plus && q === p) q.weapon += plus;
        say(q, q === p ? `${nm}を飲んだ！ 次の戦闘だけ力2倍${plus ? '（学士で+1）' : ''}` : 'どこからか飛んできたムキムキ薬を浴びた！ 次の戦闘だけ力2倍', 'good');
      }
      if (c !== p.cell) say(p, `${nm}を投げた`, 'info');
      break;
    }
  }
}

export function randomItemArgs(s, p, type) {
  const t = ITEMS[type]?.target;
  if (t === 'none') return {};
  if (t === 'unit') {
    const opts = [...alivePlayers(s).filter(q => q !== p).map(q => q.id), 'enemy'];
    return { unit: pick(opts) };
  }
  const cells = itemCells(type, p.cell);
  if (!cells.length) return null;
  if (t === 'four') return { cells: [...shuffle(cells.slice()).slice(0, 4), pick(cells)] };
  return { cells: [pick(cells)] };
}

function search(s, p) {
  const n = (has(p, 'c5') ? 2 : 1) * (p.mania ? 2 : 1);
  const got = addItems(p, n);
  say(p, got.length ? `アイテムを見つけた：${got.join('、')}` : '持ち物がいっぱいで拾えなかった', got.length ? 'good' : 'info');
}

// ドキドキじゃんけん（相手の手はランダム）
function doJanken(s, a, d) {
  const ha = a.act.hand, hd = pick(Object.keys(HANDS));
  const res = jankenResult(ha, hd);
  clearLook(s, a); clearLook(s, d);
  let line = `${a.name}${HANDS[ha]} 対 ${d.name}${HANDS[hd]}：${RES_NAME[res]}`;
  if (res === 'win') {
    if (d.items.length && a.items.length < MAX_ITEMS) {
      const t = d.items.splice(Math.floor(Math.random() * d.items.length), 1)[0];
      a.items.push(t); line += `。${ITEMS[t].name}を奪った`;
    } else line += '。奪えるものがなかった';
  } else if (res === 'draw') {
    if (d.items.length && a.items.length) {
      const i = Math.floor(Math.random() * d.items.length), j = Math.floor(Math.random() * a.items.length);
      [d.items[i], a.items[j]] = [a.items[j], d.items[i]];
      line += `。アイテムを交換した`;
    } else line += '。交換できるものがなかった';
  } else line += '。何も奪えなかった';
  say(a, '✊ ドキドキじゃんけん ' + line, res === 'win' ? 'good' : 'info');
  say(d, '✊ ドキドキじゃんけんを仕掛けられた！ ' + line, 'info');
  s.battles.push({ kind: 'janken', ids: [a.id, d.id], text: line, ha, hd, res });
  s.noiseCells.push(a.cell);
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
    if (hit.length) s.noiseCells.push(c);
    say(p, `🔨 メガトンハンマーを振り下ろした！ ${hit.length ? hit.join('・') + 'に命中' : '手応えはなかった'}`, hit.length ? 'good' : 'info');
  }
  // アイテム・魔法
  for (const p of shuffle(alive.filter(p => p.act.type === 'item'))) if (p.alive) useItem(s, p, p.act.item, p.act);
  for (const p of alive) if (p.act.type === 'search') search(s, p);
  checkDeaths(s);
  // 戦い：魔法が直撃したマスの戦いは中断
  const seen = new Set();
  for (const p of shuffle(alive.filter(p => p.alive && (p.act.type === 'attack' || p.act.type === 'janken')))) {
    const t = unitOf(s, p.act.target);
    if (!t || !t.alive || t.cell !== p.cell) { say(p, '相手はもうそこにいなかった', 'info'); continue; }
    if (s.magicCells.includes(p.cell)) {
      const key = [p.id, t.id].sort().join();
      if (!seen.has(key)) { seen.add(key); s.battles.push({ kind: 'canceled', ids: [p.id, t.id] }); }
      say(p, '魔法の直撃で、戦いどころではなくなった！', 'bad');
      continue;
    }
    if (p.act.type === 'janken') doJanken(s, p, t);
    else s.duels.push({ a: p.id, d: t.id });
  }
  if (s.duels.length) { s.phase = 'duel'; return; }
  afterDuels(s);
}

// ---------------------------------------------------------
// 人同士の戦い（ダイスは自分で振る）
// ---------------------------------------------------------
export function needRoll(s) {
  if (s.phase !== 'duel') return [];
  const ids = new Set(s.duels.flatMap(d => [d.a, d.d]));
  return [...ids].filter(id => { const p = unitOf(s, id); return p.alive && p.duelRoll == null; });
}
export function submitRoll(s, pid, useCharm) {
  const p = s.players.find(x => x.id === pid);
  if (!p || s.phase !== 'duel' || p.duelRoll != null || !needRoll(s).includes(pid)) return false;
  if (useCharm && p.items.includes('charm')) {
    p.items.splice(p.items.indexOf('charm'), 1);
    p.duelRoll = 5; p.duelCharm = true;
    say(p, '🧿 絶対勝利お守りを使った！ 出目5', 'good');
  } else p.duelRoll = roll();
  return true;
}
export function resolveDuels(s) {
  if (s.phase !== 'duel') return;
  for (const id of needRoll(s)) { const p = unitOf(s, id); submitRoll(s, id, p.charmOn && p.bot); }
  for (const { a: aid, d: did } of s.duels) {
    const a = unitOf(s, aid), d = unitOf(s, did);
    if (!a.alive || !d.alive) continue;
    clearLook(s, a); clearLook(s, d);
    const ra = a.duelRoll, rd = d.duelRoll;
    const pa = effPow(a), pd = effPow(d);
    let line = `${a.name}🎲${ra} 対 ${d.name}🎲${rd}：`;
    let loserId = null, dmg = 0;
    if (ra !== rd) {
      const [w, l] = ra > rd ? [a, d] : [d, a];
      dmg = hurt(s, l, fullPower(s, w, effPow(w)), 'attack'); loserId = l.id;
      line += `${w.name}の勝ち（力${effPow(w)}）。${l.name}に${dmg}ダメージ`;
    } else if (pa !== pd) {
      const [w, l] = pa > pd ? [a, d] : [d, a];
      dmg = hurt(s, l, fullPower(s, w, Math.abs(pa - pd)), 'attack'); loserId = l.id;
      line += `同じ目。力の差で${l.name}に${dmg}ダメージ`;
    } else line += '同じ目・同じ力。どちらも無傷';
    say(a, '⚔️ ' + line, 'info'); say(d, '⚔️ 襲われた！ ' + line, 'info');
    s.battles.push({ kind: 'pvp', ids: [a.id, d.id], rolls: [ra, rd], loser: loserId, dmg, text: line });
    s.noiseCells.push(a.cell);
  }
  for (const { a, d } of s.duels) { useBuffs(unitOf(s, a)); useBuffs(unitOf(s, d)); }
  afterDuels(s);
}

function afterDuels(s) {
  checkDeaths(s);
  monsterMove(s);
  const here = alivePlayers(s).filter(p => p.cell === s.enemy.cell);
  if (here.length && s.magicCells.includes(s.enemy.cell)) {
    for (const p of here) say(p, '魔法の直撃に紛れて、怪物の牙を逃れた！', 'good');
    s.battles.push({ kind: 'canceled', ids: [...here.map(p => p.id), 'enemy'] });
    s.victims = [];
  } else s.victims = here.map(p => p.id);
  if (s.victims.length) { s.phase = 'mjanken'; return; }
  finishTurn(s);
}

// ---------------------------------------------------------
// 怪物のターン（倒せない。戦いの音がしたところへ向かう）
// ---------------------------------------------------------
function monsterMove(s) {
  const e = s.enemy;
  const alive = alivePlayers(s);
  if (alive.some(p => p.cell === e.cell) || e.teleported) return;
  let next;
  // 魔法が使われたターンは、魔法の轟音で武器のぶつかる音がかき消される
  if (s.noiseCells.length && !s.magicFx.length) {
    const target = s.noiseCells.slice().sort((a, b) => dist(a, e.cell) - dist(b, e.cell))[0];
    next = neighbors(e.cell).sort((a, b) => dist(a, target) - dist(b, target) || Math.random() - 0.5)[0];
  } else {
    const adj = neighbors(e.cell).filter(c => alive.some(p => p.cell === c));
    if (adj.length && chance(0.3)) next = pick(adj);
    else {
      const opts = neighbors(e.cell).filter(c => !alive.some(p => p.cell === c));
      const score = c => alive.reduce((sum, p) => sum + dist(c, p.cell), 0);
      next = opts.sort((a, b) => score(a) - score(b) || Math.random() - 0.5)[0];
    }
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
    if (!p.alive) continue;
    const ph = p.hand || randomHand(), mh = randomHand();
    const res = jankenResult(ph, mh);
    clearLook(s, p); clearLook(s, e);
    const dmg = hurt(s, p, res === 'win' ? DMG_WIN : res === 'draw' ? DMG_DRAW : DMG_LOSE, 'monster');
    let extra = '';
    if (res === 'win' && has(p, 'c3')) { const got = addItems(p, C3_MONSTER_WIN_ITEMS); extra = got.length ? `。怪物から${got.length}個のアイテムを奪った：${got.join('、')}` : ''; }
    say(p, `👹 ${e.name}が襲ってきた！ あなた${HANDS[ph]} 対 ${HANDS[mh]}：${RES_NAME[res]}。${dmg}ダメージ${extra}`, 'bad');
    s.battles.push({ kind: 'monster', ids: [p.id, 'enemy'], ph, mh, res, dmg });
    log(s, `${p.name}が${e.name}に襲われた`);
  }
  finishTurn(s);
}

function finishTurn(s) {
  checkDeaths(s);
  for (const b of s.battles) if (b.kind !== 'canceled') { s.events.unshift(`霧の向こうで戦いが${s.battles.filter(x => x.kind !== 'canceled').length}回起きた`); break; }
  checkEnd(s, s.turn >= s.maxTurn);
  s.phase = s.battles.length || s.magicFx.length ? 'replay' : 'result';
}
export function endReplay(s) { if (s.phase === 'replay') s.phase = 'result'; }

export function nextTurn(s) {
  if (s.phase === 'replay') { s.phase = 'result'; return; }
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
  const people = unitsHere(s, p).filter(id => id !== 'enemy');
  const itemAct = type => { const args = randomItemArgs(s, p, type); return args ? { type: 'item', index: p.items.indexOf(type), ...args } : null; };
  if (p.hp <= 12 && p.items.includes('potion')) return itemAct('potion');
  if (people.length) {
    const w = ['excalibur', 'battleAxe', 'bat', 'rustySword', 'muscle'].find(t => p.items.includes(t));
    if (w && chance(0.4)) return itemAct(w);
    if (chance(0.6)) {
      const t = pick(people);
      if (has(p, 'c3') && chance(0.4)) return { type: 'janken', target: t, hand: randomHand() };
      return { type: 'attack', target: t };
    }
  }
  const usable = p.items.filter(isActUsable);
  if (usable.length && chance(0.35)) { const a = itemAct(pick(usable)); if (a) return a; }
  return chance(0.8) ? { type: 'search' } : { type: 'defend' };
}
export function botVision(s, p) {
  const v = p.items.find(t => ITEMS[t].target === 'vision');
  if (v && chance(0.3)) useVision(s, p.id, v);
}

// ---------------------------------------------------------
// そのプレイヤーに見えるものだけを渡す
// ---------------------------------------------------------
function looksOf(s, id) {
  const u = unitOf(s, id);
  const as = u?.look || id;
  if (as === 'enemy') return { kind: 'monster' };
  const q = unitOf(s, as);
  return { kind: 'player', pid: q.id, name: q.name, charId: q.charId };
}
export function viewFor(s, pid) {
  const me = s.players.find(p => p.id === pid);
  const showAll = s.phase === 'end';
  const here = me && me.alive ? unitsHere(s, me).map(id => ({ target: id, ...looksOf(s, id) })) : [];
  const after = s.phase === 'replay' || s.phase === 'result';
  const myDuels = s.duels.filter(d => d.a === pid || d.d === pid).map(d => d.a === pid ? d.d : d.a);
  return {
    turn: s.turn, maxTurn: s.maxTurn, phase: s.phase, ended: s.ended, winners: s.winners,
    cols: COLS, rows: ROWS,
    players: s.players.map(p => ({
      id: p.id, name: p.name, charId: p.charId, hp: p.hp, alive: p.alive, resting: p.resting,
      planned: s.phase === 'plan' ? !!p.plan : s.phase === 'act' ? !!p.act : s.phase === 'mjanken' ? !!p.hand : s.phase === 'duel' ? p.duelRoll != null : false,
      cell: showAll || p.id === pid ? p.cell : null,
    })),
    here,
    me: me ? {
      cell: me.cell, hp: me.hp, pow: me.pow, effPow: effPow(me), weapon: me.weapon, muscle: me.muscle, mind: me.mind, dashLeft: me.dashLeft, alive: me.alive,
      resting: me.resting, caught: me.caught, mania: me.mania, trail: me.trail.slice(), charmOn: me.charmOn,
      look: me.look ? looksOf(s, me.look) : null,
      items: me.items.slice(),
      plan: me.plan ? { kind: me.plan.kind, to: me.plan.to } : null,
      act: me.act ? { type: me.act.type, target: me.act.target, item: me.act.item } : null,
      hand: me.hand, victim: s.victims.includes(pid) && s.phase === 'mjanken',
      duelWith: s.phase === 'duel' ? myDuels : [], duelRoll: me.duelRoll, needRoll: needRoll(s).includes(pid),
      moves: s.phase === 'plan' && me.alive ? movesFor(s, me).map(m => ({ kind: m.kind, to: m.to })) : [],
      results: me.results,
      vision: me.vision ? { kind: me.vision.kind, range: me.vision.range, seen: me.vision.seen.map(v => ({ cell: v.cell, ...looksOf(s, v.id) })) } : null,
      traps: s.traps.filter(t => t.owner === pid).map(t => ({ type: t.type, cells: t.points || [t.cell], dest: t.dest ?? t.gather ?? null })),
      rocks: s.rocks.filter(r => r.owner === pid).map(r => r.cell),
      hammer: me.hammer ? me.hammer.cell : null,
    } : null,
    enemy: { name: s.enemy.name, cell: showAll ? s.enemy.cell : null },
    roar: s.roar ? { region: s.roar.region, die: s.roar.die, resting: s.roar.resting } : null,
    battles: after || showAll ? s.battles : [],
    magicFx: after || showAll ? s.magicFx : [],
    events: after || showAll ? s.events : [],
    log: s.log.slice(-30),
  };
}
