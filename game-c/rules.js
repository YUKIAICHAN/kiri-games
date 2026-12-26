// 「ざむイト」のルール。画面や通信のことは知らない。
// state はホストだけが持ち、各プレイヤーには viewFor の結果（自分の数字だけ見える）を送る。
import { TOPICS } from './topics.js';

export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 2;
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

function shuffle(a, rnd) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function newGame() {
  return { phase: 'lobby', players: [], hostId: null, nextId: 1, settings: { rounds: 3, lives: 0, topic: 'auto' }, chooser: null,
    custom: [], used: [], round: 0, lives: 0, maxLives: 0, topic: null, cards: [], line: [], ready: [], result: null, history: [] };
}

// 参加または復帰。key は端末ごとの合言葉で、ほかの人には見せない
export function join(s, key, name) {
  key = clean(key, 60); name = clean(name, 10) || 'ななし';
  if (!key) return { error: '参加できませんでした' };
  const old = s.players.find(p => p.key === key);
  if (old) { old.online = true; old.name = uniqueName(s, name, old.id); return { player: old, back: true }; }
  if (s.players.length >= MAX_PLAYERS) {
    // 席がいっぱいでも、切断中でカードを持っていない人の席はゆずる
    const gone = s.players.find(p => !p.online && p.id !== s.hostId && !s.cards.some(c => c.owner === p.id));
    if (!gone) return { error: `満員です（最大${MAX_PLAYERS}人）` };
    s.players = s.players.filter(p => p !== gone);
  }
  const used = s.players.map(p => p.color);
  const player = { id: 'p' + s.nextId++, key, name: uniqueName(s, name), online: true, color: [0, 1, 2, 3, 4, 5].find(i => !used.includes(i)) };
  s.players.push(player);
  s.hostId ??= player.id;
  return { player };
}

function uniqueName(s, name, selfId) {
  const taken = n => s.players.some(p => p.id !== selfId && p.name === n);
  let n = name;
  for (let i = 2; taken(n); i++) n = name.slice(0, 8) + i;
  return n;
}

export function setOnline(s, id, online) {
  const p = s.players.find(p => p.id === id);
  if (p) p.online = online;
}

export const cardsEach = (round, players) => Math.min(round + (players === 2 ? 1 : 0), 3);
export const autoLives = n => (n <= 3 ? 3 : n === 4 ? 4 : 5);

function pickTopic(s, rnd) {
  // 自分たちで足したお題を先に使う。全部使ったら最初から
  for (const list of [s.custom, TOPICS]) {
    const rest = list.filter(t => !s.used.includes(t.text));
    if (rest.length) { const t = rest[Math.floor(rnd() * rest.length)]; s.used.push(t.text); return t; }
  }
  s.used = [];
  return pickTopic(s, rnd);
}

function readTopic(m) {
  const text = clean(m.text, 40);
  return text ? { text, low: clean(m.low, 16) || 'あてはまらない', high: clean(m.high, 16) || 'とてもあてはまる' } : null;
}
function useTopic(s, t) { s.topic = t; if (!s.used.includes(t.text)) s.used.push(t.text); }

function startRound(s, rnd) {
  s.round++;
  Object.assign(s, { cards: [], line: [], ready: [], result: null, topic: null, chooser: null });
  if (s.settings.topic === 'self') { // 順番に1人がお題を決める。数字はその後で配る
    const on = s.players.filter(p => p.online);
    s.chooser = on[(s.round - 1) % on.length].id;
    s.phase = 'topic';
  } else { s.topic = pickTopic(s, rnd); deal(s, rnd); }
}

function deal(s, rnd) {
  const on = s.players.filter(p => p.online);
  s.phase = 'play';
  const each = cardsEach(s.round, on.length);
  const nums = shuffle(Array.from({ length: 100 }, (_, i) => i + 1), rnd);
  s.cards = on.flatMap(p => Array.from({ length: each }, (_, i) => ({ id: `r${s.round}${p.id}c${i}`, owner: p.id, num: nums.pop(), clue: '' })));
}

// 並びの中で、正しい順に残せる一番多い枚数を求め、残りを「ずれ」とする
export function findMisses(nums) {
  const best = nums.map(() => 1), prev = nums.map(() => -1);
  let end = nums.length ? 0 : -1;
  for (let i = 0; i < nums.length; i++) {
    for (let j = 0; j < i; j++) if (nums[j] < nums[i] && best[j] + 1 > best[i]) { best[i] = best[j] + 1; prev[i] = j; }
    if (best[i] > best[end]) end = i;
  }
  const keep = new Set();
  for (let i = end; i >= 0; i = prev[i]) keep.add(i);
  return nums.map((_, i) => i).filter(i => !keep.has(i));
}

function reveal(s) {
  const order = s.line.map(id => s.cards.find(c => c.id === id));
  const misses = findMisses(order.map(c => c.num)).map(i => order[i].id);
  const before = s.lives;
  s.lives = misses.length ? Math.max(0, s.lives - misses.length) : Math.min(s.maxLives, s.lives + 1);
  s.result = { misses, before, after: s.lives, final: s.lives === 0 ? 'lose' : s.round >= s.settings.rounds ? 'win' : null };
  s.history.push({ topic: s.topic.text, cards: order.length, misses: misses.length });
  s.phase = 'result';
}

const allPlaced = s => s.cards.length > 0 && s.line.length === s.cards.length;
const holders = s => s.players.filter(p => s.cards.some(c => c.owner === p.id));

// 操作。通ったら null、だめなら理由の文字列を返す
export function act(s, id, m, rnd = Math.random) {
  const me = s.players.find(p => p.id === id);
  if (!me || !m || typeof m !== 'object') return '参加していません';
  const isHost = id === s.hostId;
  const card = typeof m.card === 'string' ? s.cards.find(c => c.id === m.card) : null;
  switch (m.t) {
    case 'settings': {
      if (!isHost || s.phase !== 'lobby') return '今は変えられません';
      if ([1, 2, 3, 4, 5].includes(m.rounds)) s.settings.rounds = m.rounds;
      if ([0, 1, 2, 3, 4, 5, 6, 7].includes(m.lives)) s.settings.lives = m.lives;
      if (['auto', 'self'].includes(m.topic)) s.settings.topic = m.topic;
      return null;
    }
    case 'addTopic': {
      const t = readTopic(m);
      if (!t) return 'お題を書いてください';
      if (s.custom.length >= 100) return 'お題は100個までです';
      if (s.custom.some(c => c.text === t.text)) return '同じお題があります';
      s.custom.push(t);
      return null;
    }
    case 'delTopic':
      if (s.phase !== 'lobby') return '今は消せません';
      s.custom = s.custom.filter(c => c.text !== m.text);
      return null;
    case 'start': {
      if (!isHost || s.phase !== 'lobby') return '始められません';
      const n = s.players.filter(p => p.online).length;
      if (n < MIN_PLAYERS) return `${MIN_PLAYERS}人以上で始められます`;
      s.round = 0; s.history = [];
      s.lives = s.maxLives = s.settings.lives || autoLives(n);
      startRound(s, rnd);
      return null;
    }
    case 'setTopic': {
      // 決める人が切断中なら、だれでも決められる
      const chooser = s.players.find(p => p.id === s.chooser);
      if (s.phase !== 'topic' || m.round !== s.round) return null;
      if (id !== s.chooser && !isHost && chooser?.online) return '今回お題を決めるのは別の人です';
      if (s.players.filter(p => p.online).length < MIN_PLAYERS) return `${MIN_PLAYERS}人そろうまで待ってください`;
      const t = m.random ? pickTopic(s, rnd) : readTopic(m);
      if (!t) return 'お題を書いてください';
      if (!m.random) useTopic(s, t);
      s.topic = t; deal(s, rnd);
      return null;
    }
    case 'changeTopic':
      // text があれば書いたお題、無ければ用意したお題から選ぶ
      if (!isHost || s.phase !== 'play') return '今は変えられません';
      if (m.text !== undefined) { const t = readTopic(m); if (!t) return 'お題を書いてください'; useTopic(s, t); }
      else s.topic = pickTopic(s, rnd);
      s.cards.forEach(c => { c.clue = ''; });
      s.line = []; s.ready = [];
      return null;
    case 'clue': {
      if (s.phase !== 'play' || !card || card.owner !== id) return 'そのカードは書けません';
      const clue = clean(m.clue, 30);
      if (!clue) return '例えを書いてください';
      card.clue = clue;
      if (!s.line.includes(card.id)) s.line.push(card.id);
      s.ready = [];
      return null;
    }
    case 'move': {
      // before のカードの手前へ。before が無ければ一番下へ
      if (s.phase !== 'play' || !card || !s.line.includes(card.id)) return '動かせません';
      if (m.before === card.id) return null;
      if (m.before && !s.line.includes(m.before)) return '動かせません';
      const was = s.line.join();
      s.line = s.line.filter(x => x !== card.id);
      s.line.splice(m.before ? s.line.indexOf(m.before) : s.line.length, 0, card.id);
      if (s.line.join() !== was) s.ready = [];
      return null;
    }
    case 'ready': {
      if (s.phase !== 'play' || !allPlaced(s)) return 'まだ全部のカードが出ていません';
      if (!s.cards.some(c => c.owner === id)) return '次の回から参加します';
      // 押した瞬間に並びが変わっていたら、見ていない並びに賛成したことにしない
      if (m.v && m.line !== s.line.join()) return '並びが変わりました。もう一度確かめてください';
      s.ready = s.ready.filter(x => x !== id);
      if (m.v) s.ready.push(id);
      if (holders(s).every(p => !p.online || s.ready.includes(p.id))) reveal(s);
      return null;
    }
    case 'dropGone': {
      if (!isHost || s.phase !== 'play') return '今はできません';
      const gone = s.players.filter(p => !p.online).map(p => p.id);
      s.cards = s.cards.filter(c => !gone.includes(c.owner));
      s.line = s.line.filter(x => s.cards.some(c => c.id === x));
      s.ready = [];
      return null;
    }
    case 'next':
      if (s.phase !== 'result' || m.round !== s.round) return null; // 二人が同時に押しても1回だけ進む
      if (s.result.final) { Object.assign(s, { phase: 'lobby', cards: [], line: [], ready: [], result: null, topic: null }); return null; }
      if (s.players.filter(p => p.online).length < MIN_PLAYERS) return `${MIN_PLAYERS}人そろうまで待ってください`;
      startRound(s, rnd);
      return null;
    case 'kick':
      if (!isHost || s.phase !== 'lobby' || m.id === id) return '外せません';
      s.players = s.players.filter(p => p.id !== m.id);
      return null;
    case 'toLobby':
      if (!isHost) return '部屋を作った人だけができます';
      Object.assign(s, { phase: 'lobby', cards: [], line: [], ready: [], result: null, topic: null });
      return null;
  }
  return '知らない操作です';
}

export function viewFor(s, id) {
  const open = s.phase === 'result';
  return {
    me: id, hostId: s.hostId, phase: s.phase, round: s.round, rounds: s.settings.rounds, settings: s.settings,
    lives: s.lives, maxLives: s.maxLives, topic: s.topic, line: s.line, ready: s.ready, result: s.result, history: s.history,
    custom: s.custom, chooser: s.chooser, unused: s.custom.filter(t => !s.used.includes(t.text)),
    players: s.players.map(p => ({ id: p.id, name: p.name, online: p.online, color: p.color })),
    cards: s.cards.map(c => ({ id: c.id, owner: c.owner, clue: c.clue, num: open || c.owner === id ? c.num : null })),
  };
}
