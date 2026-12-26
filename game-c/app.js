// 「ざむイト」の画面と通信。部屋を作った人の画面が state を持つ。
import { hostRoom, joinRoom, normalizeCode } from '../shared/net.js';
import { newGame, join, act, viewFor, setOnline, cardsEach, autoLives, MAX_PLAYERS, MIN_PLAYERS } from './rules.js';

const PREFIX = 'kiri-c-';
const PING = 5000, HOST_LOST = 16000, GUEST_LOST = 25000;
const params = new URLSearchParams(location.search);
const TEST = params.has('fresh'); // 自動テスト用。保存を使わない
const mem = {};
const store = kind => ({
  get(k) { try { return TEST ? mem[k] ?? null : JSON.parse(window[kind].getItem('monosashi.' + k)); } catch { return null; } },
  set(k, v) { if (TEST) mem[k] = v; else try { window[kind].setItem('monosashi.' + k, JSON.stringify(v)); } catch { /* 保存できなくても遊べる */ } },
});
const local = store('localStorage'), tab = store('sessionStorage');
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ui = { screen: 'home', view: null, code: '', busy: '', lost: false, picked: null, editing: null, shown: 0, revealKey: '' };
let send = () => {};      // 自分の操作を送る
let host = null;          // 部屋を作った人だけが持つ
let guest = null;

// ---- 部屋を作る側 ----
async function openHost(name, saved) {
  ui.busy = saved ? '前の部屋を開き直しています…（最大1分ほど）' : '部屋を作っています…'; render();
  const h = { state: saved?.state || newGame(), conns: new Map(), myId: null, room: null };
  h.state.players.forEach(p => { p.online = false; });
  const push = () => {
    for (const [cid, c] of h.conns) h.room.send(cid, { t: 'view', view: viewFor(h.state, c.id) });
    local.set('host', { code: h.room.code, state: h.state, at: Date.now() });
    setView(viewFor(h.state, h.myId));
  };
  const lose = cid => {
    const c = h.conns.get(cid); if (!c) return;
    h.conns.delete(cid);
    if (![...h.conns.values()].some(o => o.id === c.id)) { setOnline(h.state, c.id, false); push(); }
  };
  try {
    h.room = await hostRoom(PREFIX, {
      onMessage(cid, m) {
        if (!m || typeof m !== 'object' || !h.myId) return;
        const c = h.conns.get(cid);
        if (c) c.seen = Date.now();
        if (m.t === 'ping') return h.room.send(cid, { t: c ? 'pong' : 'again' });
        if (m.t === 'join') {
          const known = h.state.players.find(p => p.key === m.key);
          const live = known && (known.id === h.myId || [...h.conns.values()].some(o => o.id === known.id && Date.now() - o.seen < 8000));
          if (live && !m.same) return h.room.send(cid, { t: 'dup' }); // 同じ端末の別タブは別の人として扱う
          if (known?.id === h.myId) return h.room.send(cid, { t: 'dup' });
          const r = join(h.state, m.key, m.name);
          if (r.error) return h.room.send(cid, { t: 'deny', text: r.error });
          for (const [old, o] of [...h.conns]) if (o.id === r.player.id && old !== cid) { h.room.send(old, { t: 'moved' }); h.conns.delete(old); }
          h.conns.set(cid, { id: r.player.id, seen: Date.now() });
          return push();
        }
        if (!c) return;
        const err = act(h.state, c.id, m);
        if (err) h.room.send(cid, { t: 'note', text: err });
        if (m.t === 'kick') dropKicked();
        push();
      },
      onClose: lose,
    }, saved?.code);
  } catch (e) {
    ui.busy = ''; ui.screen = 'home'; tab.set('role', null); render();
    return toast('部屋を作れませんでした。ネットの接続を確かめて、もう一度押してください。');
  }
  const dropKicked = () => {
    for (const [cid, c] of [...h.conns]) if (!h.state.players.some(p => p.id === c.id)) { h.room.send(cid, { t: 'kicked' }); h.conns.delete(cid); }
  };
  const mine = h.state.players.find(p => p.id === h.state.hostId);
  h.myId = mine ? mine.id : join(h.state, newKey(), name).player.id;
  if (mine) mine.online = true;
  send = m => { const err = act(h.state, h.myId, m); if (err) toast(err); if (m.t === 'kick') dropKicked(); push(); };
  h.timer = setInterval(() => { for (const [cid, c] of [...h.conns]) if (Date.now() - c.seen > GUEST_LOST) lose(cid); }, PING);
  host = h; ui.code = h.room.code; ui.busy = ''; ui.screen = 'room';
  tab.set('role', { host: true });
  push();
}

// ---- 参加する側 ----
async function openGuest(name, code) {
  const g = guest = { name, code, net: null, seen: 0, stop: false, joined: false };
  ui.code = code; ui.busy = '部屋につないでいます…'; render();
  send = m => { if (g.net && !ui.lost) g.net.send(m); else toast('つなぎ直しています。少し待ってください。'); };
  const hello = () => {
    const mine = tab.get('key');
    const key = mine || local.get('key') || newKey();
    g.key = key; g.net.send({ t: 'join', key, name, same: !!mine });
  };
  const quit = text => { g.stop = true; g.net?.close(); clearInterval(g.timer); tab.set('role', null); Object.assign(ui, { screen: 'home', busy: '', view: null, lost: false }); render(); toast(text); };
  const connect = async () => {
    let dead = false;
    const over = () => { if (dead || g.stop) return; dead = true; g.net?.close(); g.net = null; ui.lost = true; render(); setTimeout(connect, 2000); };
    try {
      const net = await joinRoom(PREFIX, code, {
        onMessage(m) {
          if (dead || g.stop || !m) return;
          g.seen = Date.now();
          if (m.t === 'view') {
            tab.set('key', g.key); local.set('key', g.key); tab.set('role', { code, name });
            g.joined = true; ui.lost = false; ui.busy = ''; ui.screen = 'room'; setView(m.view);
          } else if (m.t === 'note') toast(m.text);
          else if (m.t === 'dup') { tab.set('key', newKey()); hello(); }
          else if (m.t === 'again') hello();
          else if (m.t === 'deny') quit(m.text);
          else if (m.t === 'kicked') quit('部屋から外れました。');
          else if (m.t === 'moved') quit('別の画面で同じ席につながったので、こちらは閉じました。');
        },
        onClose: over,
      });
      if (g.stop) return net.close();
      g.net = net; g.seen = Date.now(); g.over = over; hello();
    } catch (e) {
      if (g.stop) return;
      if (g.joined || ui.screen === 'room') setTimeout(connect, 3000);
      else quit(e?.type === 'peer-unavailable' ? '部屋が見つかりません。番号と、部屋を作った人の画面が開いているかを確かめてください。' : 'つながりませんでした。別の回線（スマホの通信など）でも試してください。');
    }
  };
  g.timer = setInterval(() => { if (!g.net) return; g.net.send({ t: 'ping' }); if (Date.now() - g.seen > HOST_LOST) g.over(); }, PING);
  g.leave = () => quit('部屋を出ました。同じリンクからまた入れます。');
  await connect();
}

// ---- 画面 ----
function toast(text) {
  const el = $('#toast'); el.textContent = text; el.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 4200);
}
// 中身が変わった所だけ書き換える（日本語入力の途中で入力欄を作り直さないため）
const last = new Map();
function put(id, html) {
  const el = document.getElementById(id);
  if (!el || last.get(el) === html) return;
  const drafts = [...el.querySelectorAll('input[id]')].map(i => [i.id, i.value]); // 書きかけの文字は残す
  last.set(el, html); el.innerHTML = html;
  for (const [k, val] of drafts) { const i = document.getElementById(k); if (i) i.value = val; }
}
let frame = '';
function setFrame(name, html) { if (frame !== name) { frame = name; $('#app').innerHTML = html; } }

let revealTimer = 0;
function setView(v) {
  const old = ui.view;
  ui.view = v;
  if (v.phase !== 'play' || old?.round !== v.round) { ui.picked = null; ui.editing = null; ui.rewrite = false; }
  if (ui.picked && !v.line.includes(ui.picked)) ui.picked = null;
  const key = v.phase === 'result' ? 'r' + v.round : '';
  if (key !== ui.revealKey) {
    ui.revealKey = key; clearInterval(revealTimer);
    ui.shown = 0;
    if (key) {
      const step = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650;
      if (!step) ui.shown = v.line.length;
      else revealTimer = setInterval(() => { ui.shown++; if (ui.shown >= v.line.length) clearInterval(revealTimer); render(); }, step);
      scrollTo({ top: 0 });
    }
  }
  render();
}

const hearts = (n, max) => `<span class="hearts" aria-label="ハート${n}個">${'♥'.repeat(n)}<i>${'♥'.repeat(Math.max(0, max - n))}</i></span>`;
const who = (v, id) => v.players.find(p => p.id === id) || { name: '抜けた人', color: 0 };
const tag = p => `<span class="tag c${p.color}">${esc(p.name)}</span>`;

function render() {
  if (ui.screen === 'home') return renderHome();
  const v = ui.view; if (!v) return;
  if (ui.wantPick && v.line.includes(ui.wantPick)) { // 出したカードは、そのまま置く場所を選べるようにする
    if (v.phase === 'play' && v.line.length > 1) ui.picked = ui.wantPick;
    ui.wantPick = null;
  }
  setFrame('room', `<div id="lost"></div><header id="head"></header><section id="main"></section><section id="line"></section><section id="mine"></section><section id="foot"></section><section id="topics"></section>`);
  put('lost', ui.lost ? '<p class="lost">接続が切れました。自動でつなぎ直しています…</p>' : '');
  if (v.phase === 'lobby') renderLobby(v); else if (v.phase === 'topic') renderTopic(v); else renderTable(v);
}

function renderHome() {
  const code = normalizeCode(params.get('r'));
  const saved = local.get('host');
  const resume = saved && Date.now() - saved.at < 6 * 3600e3 && !code;
  setFrame('home', `<div class="home">
    <h1>ざむ<span>イト</span></h1>
    <p class="lead">自分の数字を、お題に合う「例え」だけで伝える。<br>みんなで小さい順に並べられたら成功。</p>
    <label>あなたの名前<input id="name" maxlength="10" autocomplete="nickname" placeholder="10文字まで"></label>
    <div id="homeBtns"></div>
    <ol class="how"><li>1〜100の秘密の数字が配られます。</li><li>数字の大きさを、お題に合う物で例えます。</li><li>話し合って並べ、全員で一斉にめくります。</li></ol>
    <p class="fine">会話には、LINEやDiscordなどの通話を使ってください。数字そのものを言うのは反則です。</p></div>`);
  if (!$('#name').dataset.set) { $('#name').dataset.set = 1; $('#name').value = local.get('name') || ''; }
  put('homeBtns', ui.busy ? `<p class="busy">${esc(ui.busy)}</p>` : code
    ? `<button class="main" data-do="join">部屋 ${esc(code)} に入る</button><button class="sub" data-do="create">自分で新しい部屋を作る</button>`
    : `${resume ? `<button class="main" data-do="resume">前の部屋 ${esc(saved.code)} を続ける</button>` : ''}
       <button class="${resume ? 'sub' : 'main'}" data-do="create">部屋を作る</button>
       <div class="joinrow"><input id="code" maxlength="6" placeholder="部屋の番号" aria-label="部屋の番号" autocapitalize="characters" autocomplete="off"><button class="sub" data-do="join">入る</button></div>`);
}

const inviteLink = () => `${location.origin}${location.pathname}?r=${ui.code}`; // #以降（別ゲームの鍵）は入れない

function renderLobby(v) {
  const isHost = v.me === v.hostId, on = v.players.filter(p => p.online).length;
  put('head', `<h2>部屋 <b class="code">${esc(ui.code)}</b></h2><button class="sub small" data-do="copy">招待リンクをコピー</button>`);
  put('main', `<h3>集まった人（${v.players.length}/${MAX_PLAYERS}）</h3><ul class="people">${v.players.map(p =>
    `<li class="${p.online ? '' : 'off'}">${tag(p)}${p.id === v.hostId ? '<small>部屋を作った人</small>' : ''}${p.id === v.me ? '<small>あなた</small>' : ''}${p.online ? '' : '<small>切断中</small>'}
     ${isHost && p.id !== v.me ? `<button class="link" data-do="kick" data-id="${p.id}">外す</button>` : ''}</li>`).join('')}</ul>`);
  const opt = (list, val) => list.map(([x, t]) => `<option value="${x}" ${x === val ? 'selected' : ''}>${t}</option>`).join('');
  put('line', isHost ? `<div class="sets"><label>回数<select id="rounds">${opt([1, 2, 3, 4, 5].map(n => [n, n + '回']), v.settings.rounds)}</select></label>
    <label>ハート<select id="lives">${opt([[0, `おまかせ（${autoLives(on)}個）`], ...[1, 2, 3, 4, 5, 6, 7].map(n => [n, n + '個'])], v.settings.lives)}</select></label>
    <label class="wide">お題の決め方<select id="topicMode">${opt([['auto', '自動で出す'], ['self', '自分たちで決める（毎回、順番に1人が書く）']], v.settings.topic)}</select></label></div>`
    : `<p class="fine">${v.settings.rounds}回勝負・ハート${v.settings.lives || autoLives(on)}個・お題は${v.settings.topic === 'self' ? '自分たちで決める' : '自動'}</p>`);
  put('mine', '');
  put('foot', isHost ? `<button class="main" data-do="start" ${on < MIN_PLAYERS ? 'disabled' : ''}>${on < MIN_PLAYERS ? 'あと1人で始められます' : `${on}人で始める`}</button><p class="fine">この画面を閉じるとゲームが止まります。PCで開いておくと安心です。</p>`
    : '<p class="busy">部屋を作った人が始めるのを待っています…</p><button class="link" data-do="leave">部屋を出る</button>');
  if (!$('#tform')) { document.getElementById('topics').innerHTML = `<form id="tform"><h3>自分たちのお題を足す</h3>
    <input id="ttext" maxlength="40" placeholder="例：このメンバーで行きたい場所" aria-label="お題">
    <div class="ends"><input id="tlow" maxlength="16" placeholder="1に近いほど…" aria-label="1に近いほど"><input id="thigh" maxlength="16" placeholder="100に近いほど…" aria-label="100に近いほど"></div>
    <button class="sub">足す</button></form><ul id="tlist"></ul>`; }
  put('tlist', v.custom.map(t => `<li><span>${esc(t.text)}<small>${esc(t.low)} → ${esc(t.high)}</small></span><button class="link" data-do="delTopic" data-text="${esc(t.text)}">消す</button></li>`).join('') || '<li class="fine">ここで足したお題は先に使われます。無くても、用意したお題110個で遊べます。</li>');
}

// お題を書く欄。始める前のお題決めと、ゲーム中の書き直しで使う
const topicForm = (id, label) => `<form id="${id}" class="write"><input id="ntext" maxlength="40" autocomplete="off" placeholder="例：このメンバーで行きたい場所" aria-label="お題">
  <div class="ends"><input id="nlow" maxlength="16" autocomplete="off" placeholder="1に近いほど…" aria-label="1に近いほど"><input id="nhigh" maxlength="16" autocomplete="off" placeholder="100に近いほど…" aria-label="100に近いほど"></div>
  <button class="main">${label}</button></form>`;
const clearTopics = () => { if ($('#tform')) { $('#topics').innerHTML = ''; last.delete($('#topics')); } };

function renderTopic(v) {
  clearTopics();
  const c = who(v, v.chooser), isHost = v.me === v.hostId, mine = v.me === v.chooser, can = mine || !c.online;
  put('head', `<h2>${v.round}<small> / ${v.rounds}回目</small></h2>${hearts(v.lives, v.maxLives)}`);
  put('main', can ? `<h3 class="big">${mine ? 'あなたがお題を決める番です' : `${esc(c.name)}さんが切断中です。だれでもお題を決められます`}</h3><p class="fine">決めると、全員に数字が配られます。</p>${topicForm('nform', 'このお題で始める')}`
    : `<p class="busy">${tag(c)} がお題を考えています…</p>`);
  put('line', can && v.unused.length ? `<h3>足しておいたお題から選ぶ</h3><div class="stock">${v.unused.map((t, i) => `<button class="sub" data-do="stock" data-i="${i}">${esc(t.text)}</button>`).join('')}</div>` : '');
  put('mine', '');
  put('foot', `${can || isHost ? '<button class="sub" data-do="randomTopic">用意したお題にまかせる</button>' : ''}
    ${isHost ? '<button class="link" data-do="toLobby">中止して部屋に戻る</button>' : '<button class="link" data-do="leave">部屋を出る</button>'}`);
}

function renderTable(v) {
  const isHost = v.me === v.hostId, open = v.phase === 'result', card = id => v.cards.find(c => c.id === id);
  const done = open && ui.shown >= v.line.length;
  const mine = v.cards.filter(c => c.owner === v.me);
  const livesNow = open && !done ? v.result.before : v.lives;
  clearTopics();
  put('head', `<h2>${v.round}<small> / ${v.rounds}回目</small></h2>${hearts(livesNow, v.maxLives)}`);
  put('main', `<div class="topic"><small>お題</small><strong>${esc(v.topic.text)}</strong>${isHost && !open ? `<div><button class="link" data-do="changeTopic">別のお題にする</button><button class="link" data-do="rewrite">${ui.rewrite ? '書くのをやめる' : '自分で書く'}</button></div>` : ''}</div>${isHost && !open && ui.rewrite ? topicForm('rform', 'このお題に変える') : ''}`);

  // ものさし：上が1、下が100
  const slot = before => ui.picked && !open ? `<button class="slot" data-do="slot" data-before="${before}">ここに置く</button>` : '';
  const idx = v.line.indexOf(ui.picked);
  const rows = v.line.map((id, i) => {
    const c = card(id), p = who(v, c.owner), up = open && i < ui.shown, miss = done && v.result.misses.includes(id);
    const num = up ? c.num : c.owner === v.me && !open ? c.num : '?';
    const s = i === idx || i === idx + 1 ? '' : slot(id);
    return `${s}<button class="card c${p.color} ${up ? 'up' : ''} ${up && i === ui.shown - 1 ? 'turn' : ''} ${miss ? 'miss' : ''} ${id === ui.picked ? 'picked' : ''} ${c.owner === v.me ? 'own' : ''}" data-do="pick" data-id="${id}" ${open ? 'disabled' : ''}>
      <span class="num">${num}</span><span class="clue">${esc(c.clue)}</span><span class="by">${esc(p.name)}${miss ? '・ずれ' : ''}</span></button>`;
  }).join('') + (idx === v.line.length - 1 ? '' : slot(''));
  const left = v.cards.length - v.line.length;
  put('line', `<div class="ruler"><p class="end">1　${esc(v.topic.low)}</p>${rows || '<p class="empty">例えを書いて出すと、ここに並びます</p>'}<p class="end">100　${esc(v.topic.high)}</p></div>
    ${!open && v.line.length ? `<p class="fine center">${ui.picked ? '置く場所を選んでください' : 'カードを押すと動かせます。だれのカードでも動かせます'}</p>` : ''}`);

  if (open) { put('mine', ''); put('foot', done ? resultHtml(v) : `<p class="busy">めくっています…</p>`); return; }

  const need = mine.filter(c => !c.clue || c.id === ui.editing);
  put('mine', !mine.length ? '<p class="busy">次の回から参加します。今は見ていてください。</p>'
    : need.map(c => `<form class="hand" data-card="${c.id}"><span class="num">${c.num}</span><div><label for="i${c.id}">この数字を例えると？</label>
      <input id="i${c.id}" maxlength="30" autocomplete="off" enterkeyhint="done"></div><button class="main">${c.clue ? '直す' : '出す'}</button></form>`).join('')
      + (need.length ? '' : `<p class="fine center">自分のカード：${mine.map(c => `<button class="link" data-do="edit" data-id="${c.id}">${c.num}「${esc(c.clue)}」を書き直す</button>`).join(' ')}</p>`));

  const play = v.players.filter(p => v.cards.some(c => c.owner === p.id));
  const gone = play.filter(p => !p.online), ok = v.ready.includes(v.me);
  const stuck = ok && play.every(p => !p.online || v.ready.includes(p.id));
  put('foot', `<ul class="state">${play.map(p => { const n = v.cards.filter(c => c.owner === p.id && !v.line.includes(c.id)).length;
      return `<li class="${p.online ? '' : 'off'}">${tag(p)}<small>${!p.online ? '切断中' : n ? `あと${n}枚` : v.ready.includes(p.id) ? 'OK ✓' : '相談中'}</small></li>`; }).join('')}</ul>
    ${mine.length ? left ? `<button class="main" disabled>あと${left}枚出ると、めくれます</button>`
      : stuck ? '<button class="main" data-do="ready">切断中の人を待たずにめくる</button>'
      : `<button class="${ok ? 'sub' : 'main'}" data-do="${ok ? 'unready' : 'ready'}">${ok ? 'OKを取り消す' : 'この並びでOK'}</button><p class="fine center">全員がOKを押すと、一斉にめくります</p>` : ''}
    ${isHost && gone.length ? `<button class="sub" data-do="dropGone">切断中の人（${gone.map(p => esc(p.name)).join('、')}）のカードを抜く</button>` : ''}
    ${isHost ? '<button class="link" data-do="toLobby">中止して部屋に戻る</button>' : '<button class="link" data-do="leave">部屋を出る</button>'}`);
}

function resultHtml(v) {
  const r = v.result, n = r.misses.length;
  const title = r.final === 'win' ? 'クリア！' : r.final === 'lose' ? 'ハートがなくなりました' : n ? `${n}枚ずれていました` : 'ぴったり！';
  const change = n ? `ずれ${n}枚で、ハートが${r.before - r.after}個減りました。` : r.after > r.before ? '全部正しい順です。ハートが1個戻りました。' : '全部正しい順です。';
  return `<div class="result ${r.final || (n ? 'bad' : 'good')}"><h3>${title}</h3><p>${change}</p>
    ${r.final ? `<ul>${v.history.map((h, i) => `<li>${i + 1}回目「${esc(h.topic)}」　${h.misses ? `ずれ${h.misses}枚` : 'ぴったり'}（${h.cards}枚）</li>`).join('')}</ul>` : `<p class="fine">次は1人${cardsEach(v.round + 1, v.players.filter(p => p.online).length)}枚です。</p>`}
    <button class="main" data-do="next">${r.final ? '部屋に戻る' : '次の回へ'}</button></div>`;
}

// ---- 操作 ----
const myName = () => { const n = $('#name').value.trim(); if (!n) { toast('名前を入れてください。'); $('#name').focus(); return null; } local.set('name', n); return n; };
const sureChange = () => !ui.view.line.length || confirm('お題を変えると、出した例えは全部消えます。変えますか？');
const written = () => ({ text: $('#ntext').value, low: $('#nlow').value, high: $('#nhigh').value });
const doing = {
  create() { const n = myName(); if (n) { local.set('host', null); openHost(n); } },
  resume() { const n = myName(); if (n) openHost(n, local.get('host')); },
  join() {
    const n = myName(); if (!n) return;
    const code = normalizeCode($('#code')?.value || params.get('r'));
    if (code.length !== 4) return toast('部屋の番号は4文字です。');
    openGuest(n, code);
  },
  leave() { guest?.leave(); },
  async copy() { try { await navigator.clipboard.writeText(inviteLink()); toast('招待リンクをコピーしました。友達に送ってください。'); } catch { prompt('このリンクを送ってください', inviteLink()); } },
  start: () => send({ t: 'start' }),
  kick: d => send({ t: 'kick', id: d.id }),
  delTopic: d => send({ t: 'delTopic', text: d.text }),
  changeTopic: () => { if (sureChange()) { ui.rewrite = false; send({ t: 'changeTopic' }); } },
  rewrite() { ui.rewrite = !ui.rewrite; render(); $('#ntext')?.focus(); },
  randomTopic: () => send({ t: 'setTopic', round: ui.view.round, random: true }),
  stock: d => send({ t: 'setTopic', round: ui.view.round, ...ui.view.unused[+d.i] }),
  toLobby: () => { if (confirm('このゲームを中止して、部屋に戻りますか？')) send({ t: 'toLobby' }); },
  dropGone: () => send({ t: 'dropGone' }),
  pick(d) { ui.picked = ui.picked === d.id ? null : d.id; render(); },
  slot(d) { const card = ui.picked; ui.picked = null; send({ t: 'move', card, before: d.before || null }); render(); },
  edit(d) { ui.editing = d.id; render(); const el = document.getElementById('i' + d.id); el.value = ui.view.cards.find(c => c.id === d.id).clue; el.focus(); },
  ready: () => send({ t: 'ready', v: true, line: ui.view.line.join() }),
  unready: () => send({ t: 'ready', v: false }),
  next: () => send({ t: 'next', round: ui.view.round }),
};
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) doing[b.dataset.do](b.dataset); });
document.addEventListener('change', e => {
  if (e.target.id === 'rounds') send({ t: 'settings', rounds: +e.target.value });
  if (e.target.id === 'lives') send({ t: 'settings', lives: +e.target.value });
  if (e.target.id === 'topicMode') send({ t: 'settings', topic: e.target.value });
});
document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'tform') {
    if (!$('#ttext').value.trim()) return toast('お題を書いてください。');
    send({ t: 'addTopic', text: $('#ttext').value, low: $('#tlow').value, high: $('#thigh').value });
    e.target.reset(); $('#ttext').focus();
  } else if (e.target.id === 'nform' || e.target.id === 'rform') {
    if (!$('#ntext').value.trim()) return toast('お題を書いてください。');
    if (e.target.id === 'nform') send({ t: 'setTopic', round: ui.view.round, ...written() });
    else if (sureChange()) { const w = written(); ui.rewrite = false; send({ t: 'changeTopic', ...w }); }
  } else if (e.target.dataset.card) {
    const id = e.target.dataset.card, clue = e.target.querySelector('input').value.trim();
    if (!clue) return toast('例えを書いてください。');
    if (ui.lost) return toast('つなぎ直しています。少し待ってください。');
    const first = !ui.view.line.includes(id);
    ui.editing = null;
    if (first) ui.wantPick = id;
    send({ t: 'clue', card: id, clue }); render();
  }
});
addEventListener('beforeunload', e => { if (host && !TEST) e.preventDefault(); });

render();
const role = tab.get('role'); // 画面を読み直しただけなら、そのまま席に戻る
if (role?.host && local.get('host')) openHost(local.get('name') || 'ホスト', local.get('host'));
else if (role?.code) openGuest(role.name, role.code);
if (TEST) window.__m = { ui, get host() { return host; }, get guest() { return guest; }, mem, openGuest };
