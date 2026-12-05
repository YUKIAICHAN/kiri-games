// ゲームA「霧の九間」画面と進行（ホスト／参加者共通）
import { hostRoom, joinRoom, normalizeCode } from '../shared/net.js';
import { CHARACTERS, getChar } from '../shared/characters.js';
import * as R from './rules.js';

const PREFIX = 'kirinokokonoma-a1-';
const PLAN_MS = 40000, HAND_MS = 15000, RESULT_MS = 6000, RESULT_BATTLE_MS = 9000;
const MAX_PLAYERS = 6;
const BOT_NAMES = ['迷い人', '旅の楽師', '墓守', '見習い僧', '落ち武者', '流れ者'];

const $app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let token = new URLSearchParams(location.search).has('fresh') ? null : sessionStorage.getItem('kk_token');
if (!token) { token = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('kk_token', token); }

// ---- UI状態 ----
const ui = { view: null, error: '', busy: false, deadline: null, selMove: null, selUse: null, planKey: '', joinCode: '', images: {}, hasFaces: false };
const params = new URLSearchParams(location.search);
ui.joinCode = normalizeCode(params.get('room') || '');

// ---- 画像 ----
// 他の人から届く画像は data:image の base64 だけを受け付ける
const safeImg = v => typeof v === 'string' && v.length < 200000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v);
const MAX_UPLOAD = 80000;

// 秘密の鍵入りリンク（#k=…）のときだけ、キャラの顔写真を復号する。
// 復号した写真はこのブラウザの中だけで使い、ほかの人には送らない。
const FACES = {};
const SECRET_NAMES = {};
// キャラの表示名：仲間用URLなら本当の名前、それ以外は仮の名前
const charName = id => SECRET_NAMES[id] || getChar(id)?.name || '';
const SECRET_KEY = new URLSearchParams(location.hash.slice(1)).get('k');
const b64bytes = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - s.length % 4) % 4); return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
async function loadFaces() {
  if (!SECRET_KEY) return;
  try {
    const key = await crypto.subtle.importKey('raw', b64bytes(SECRET_KEY), 'AES-GCM', false, ['decrypt']);
    const enc = await (await fetch('faces.enc', { cache: 'no-store' })).json();
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64bytes(enc.iv) }, key, b64bytes(enc.data));
    const obj = JSON.parse(new TextDecoder().decode(plain));
    for (const [k, v] of Object.entries(obj.faces || {})) if (getChar(k) && safeImg(v)) FACES[k] = v;
    for (const [k, v] of Object.entries(obj.names || {})) if (getChar(k) && typeof v === 'string') SECRET_NAMES[k] = v.slice(0, 20);
    ui.hasFaces = Object.keys(FACES).length > 0;
    ui.unlocked = true;
  } catch { ui.faceError = true; }
  render();
}

// 選んだ画像を正方形に切り抜いて小さくする
function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      const c = document.createElement('canvas'); c.width = c.height = 160;
      c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 160, 160);
      URL.revokeObjectURL(url);
      let q = 0.85, data = c.toDataURL('image/jpeg', q);
      while (data.length > MAX_UPLOAD && q > 0.3) { q -= 0.15; data = c.toDataURL('image/jpeg', q); }
      resolve(data);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('画像を読み込めませんでした')); };
    img.src = url;
  });
}

// =========================================================
// ホスト
// =========================================================
const host = {
  room: null, players: [], game: null, maxTurn: R.DEFAULT_MAX_TURN, timer: null, deadline: null, nextId: 1,
  myId: 'p0',
};

function hostLobbyView() {
  return {
    players: host.players.map(p => ({ id: p.id, name: p.name, charId: p.charId, bot: p.bot, online: p.bot || p.id === host.myId || !!p.connId })),
    maxTurn: host.maxTurn,
  };
}
function buildView(pid) {
  return {
    code: host.room?.code, myId: pid, hostId: host.myId,
    screen: host.game ? 'game' : 'lobby',
    lobby: hostLobbyView(),
    game: host.game ? R.viewFor(host.game, pid) : null,
    remain: host.deadline ? Math.max(0, host.deadline - Date.now()) : null,
  };
}
function broadcast() {
  for (const p of host.players) {
    if (p.bot) continue;
    if (p.id === host.myId) receiveView(buildView(p.id));
    else if (p.connId) host.room.send(p.connId, { t: 'view', view: buildView(p.id) });
  }
}
// 自分で選んだ画像は変わったときだけ全員に送る（毎回の状態には含めない）
function broadcastImages() {
  const images = {};
  for (const p of host.players) if (p.image) images[p.id] = p.image;
  for (const p of host.players) {
    if (p.bot) continue;
    if (p.id === host.myId) { ui.images = images; render(); }
    else if (p.connId) host.room.send(p.connId, { t: 'images', images });
  }
}
function freeChar() {
  const used = new Set(host.players.map(p => p.charId));
  return CHARACTERS.find(c => !used.has(c.id))?.id || null;
}
function setTimer(ms, fn) {
  clearTimeout(host.timer);
  host.deadline = Date.now() + ms;
  host.timer = setTimeout(fn, ms);
}
function clearTimer() { clearTimeout(host.timer); host.timer = null; host.deadline = null; }

async function createRoom(name) {
  host.players = [{ id: host.myId, name, charId: CHARACTERS[0].id, bot: false, token }];
  host.room = await hostRoom(PREFIX, {
    onMessage: (connId, msg) => hostOnMessage(connId, msg),
    onClose: connId => {
      const p = host.players.find(p => p.connId === connId);
      if (!p) return;
      p.connId = null;
      if (!host.game) { host.players = host.players.filter(x => x !== p); broadcastImages(); }
      broadcast();
    },
  });
  ui.role = 'host';
  history.replaceState(null, '', '?room=' + host.room.code + location.hash);
  broadcast();
}

function hostOnMessage(connId, msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'hello') {
    const name = String(msg.name || '').slice(0, 12) || '名無し';
    let p = host.players.find(p => p.token === msg.token && !p.bot);
    if (p) { p.connId = connId; }
    else {
      if (host.game) { host.room.send(connId, { t: 'reject', reason: 'ゲームはもう始まっています' }); return; }
      if (host.players.length >= MAX_PLAYERS) { host.room.send(connId, { t: 'reject', reason: 'ルームが満員です（最大6人）' }); return; }
      p = { id: 'p' + host.nextId++, name, charId: freeChar(), bot: false, token: msg.token, connId };
      host.players.push(p);
    }
    broadcast();
    broadcastImages();
    return;
  }
  const p = host.players.find(p => p.connId === connId);
  if (p) handleAction(p.id, msg);
}

function handleAction(pid, msg) {
  const p = host.players.find(x => x.id === pid);
  if (!p) return;
  const isHost = pid === host.myId;
  switch (msg.t) {
    case 'setChar':
      if (host.game || !getChar(msg.charId)) return;
      if (host.players.some(x => x !== p && x.charId === msg.charId)) return;
      p.charId = msg.charId; break;
    case 'setImage':
      if (host.game) return;
      if (msg.data === null) p.image = null;
      else if (safeImg(msg.data) && msg.data.length <= MAX_UPLOAD) p.image = msg.data;
      else return;
      broadcastImages(); return;
    case 'addBot':
      if (!isHost || host.game || host.players.length >= MAX_PLAYERS) return;
      host.players.push({ id: 'p' + host.nextId++, name: BOT_NAMES.find(n => !host.players.some(x => x.name === n)) || 'CPU', charId: freeChar(), bot: true });
      break;
    case 'removeBot':
      if (!isHost || host.game) return;
      host.players = host.players.filter(x => x.id !== msg.id || !x.bot); break;
    case 'maxTurn':
      if (!isHost || host.game) return;
      host.maxTurn = Math.min(30, Math.max(3, Number(msg.value) || R.DEFAULT_MAX_TURN)); break;
    case 'start':
      if (!isHost || host.game || host.players.length < 2) return;
      startGame(); return;
    case 'toLobby':
      if (!isHost || !host.game) return;
      clearTimer(); host.game = null;
      host.players = host.players.filter(x => x.bot || x.id === host.myId || x.connId);
      break;
    case 'plan':
      if (!host.game || host.game.phase !== 'plan') return;
      R.submitPlan(host.game, pid, msg);
      if (!R.needPlan(host.game).length) { resolvePlansNow(); return; }
      break;
    case 'hand':
      if (!host.game || host.game.phase !== 'janken') return;
      R.submitHand(host.game, pid, msg.hand);
      if (!R.needHand(host.game).length) { resolveHandsNow(); return; }
      break;
    default: return;
  }
  broadcast();
}

function startGame() {
  for (const p of host.players) if (!p.charId) p.charId = freeChar();
  host.game = R.createGame(host.players.map(p => ({ id: p.id, name: p.name, charId: p.charId, bot: p.bot })), { maxTurn: host.maxTurn });
  enterPlan();
}
function botLater(fn) { setTimeout(fn, 800 + Math.random() * 2500); }
function enterPlan() {
  const g = host.game;
  setTimer(PLAN_MS, resolvePlansNow);
  for (const p of g.players) if (p.bot && p.alive) {
    const turn = g.turn;
    botLater(() => {
      if (host.game !== g || g.phase !== 'plan' || g.turn !== turn) return;
      R.submitPlan(g, p.id, R.botPlan(g, p));
      if (!R.needPlan(g).length) resolvePlansNow(); else broadcast();
    });
  }
  broadcast();
}
function resolvePlansNow() {
  const g = host.game;
  if (!g || g.phase !== 'plan') return;
  clearTimer();
  R.resolvePlans(g);
  if (g.phase === 'janken') {
    setTimer(HAND_MS, resolveHandsNow);
    const turn = g.turn;
    for (const id of R.needHand(g)) {
      const p = g.players.find(x => x.id === id);
      if (p.bot) botLater(() => {
        if (host.game !== g || g.phase !== 'janken' || g.turn !== turn) return;
        R.submitHand(g, id, R.randomHand());
        if (!R.needHand(g).length) resolveHandsNow(); else broadcast();
      });
    }
    broadcast();
  } else enterResult(false);
}
function resolveHandsNow() {
  const g = host.game;
  if (!g || g.phase !== 'janken') return;
  clearTimer();
  R.resolveHands(g);
  enterResult(true);
}
function enterResult(hadBattle) {
  const g = host.game;
  setTimer(hadBattle ? RESULT_BATTLE_MS : RESULT_MS, () => {
    if (host.game !== g) return;
    R.nextTurn(g);
    if (g.phase === 'end') { clearTimer(); broadcast(); }
    else enterPlan();
  });
  broadcast();
}

// =========================================================
// 参加者
// =========================================================
const client = { room: null };

async function joinGame(code, name) {
  client.room = await joinRoom(PREFIX, code, {
    onMessage: msg => {
      if (msg.t === 'view') receiveView(msg.view);
      else if (msg.t === 'images') {
        const images = {};
        for (const [id, v] of Object.entries(msg.images || {})) if (safeImg(v)) images[id] = v;
        ui.images = images; render();
      }
      else if (msg.t === 'reject') { ui.error = msg.reason; ui.view = null; client.room.close(); client.room = null; ui.role = null; render(); }
    },
    onClose: () => { ui.error = 'ホストとの接続が切れました。ルームコードで入り直せます。'; ui.view = null; ui.role = null; client.room = null; render(); },
  });
  ui.role = 'client';
  client.room.send({ t: 'hello', token, name });
  history.replaceState(null, '', '?room=' + code + location.hash);
}

function send(msg) {
  if (ui.role === 'host') handleAction(host.myId, msg);
  else if (client.room) client.room.send(msg);
}

// =========================================================
// 描画
// =========================================================
function receiveView(view) {
  ui.view = view;
  ui.deadline = view.remain != null ? Date.now() + view.remain : null;
  const g = view.game;
  const key = g ? `${g.turn}-${g.phase}` : '';
  if (key !== ui.planKey) {
    ui.planKey = key;
    ui.selMove = g?.myPlan?.move ?? null;
    ui.selUse = g?.myPlan?.use ?? null;
  }
  render();
}

function render() {
  const v = ui.view;
  if (!v) return renderHome();
  if (v.screen === 'lobby') return renderLobby(v);
  return renderGame(v);
}

const charIcon = id => getChar(id)?.icon || '?';
const charColor = id => getChar(id)?.color || '#555';
// 駒の中身：自分で選んだ画像 → （鍵入りリンクなら）キャラの顔写真 → キャラのアイコン
const avatar = (pid, charId) => {
  const img = ui.images[pid] || FACES[charId];
  return img ? `<img src="${img}" alt="">` : charIcon(charId);
};
const hpStr = hp => `<span class="hp">${'♥'.repeat(Math.max(0, hp))}<span class="lost">${'♥'.repeat(R.MAX_HP - Math.max(0, hp))}</span></span>`;

function renderHome() {
  const name = localStorage.getItem('kk_name') || '';
  $app.innerHTML = `
    <div class="home">
      <h1>霧の九間</h1>
      <p class="sub">9つの間をさまよう怪物から、最後まで生き残れ。2〜6人用</p>
      <div class="panel">
        <label class="sans dim">あなたの名前</label>
        <input class="txt" id="name" maxlength="12" value="${esc(name)}" placeholder="例：たろう">
        <button class="btn primary" id="create" ${ui.busy ? 'disabled' : ''}>ルームを作る</button>
        <div class="sans dim" style="text-align:center">または</div>
        <div class="row"><input class="txt" id="code" maxlength="4" placeholder="ルームコード" style="flex:1;text-transform:uppercase;letter-spacing:.2em" value="${esc(ui.joinCode)}">
        <button class="btn" id="join" ${ui.busy ? 'disabled' : ''}>参加する</button></div>
        ${ui.busy ? '<div class="sans dim">接続中…</div>' : ''}
        ${ui.error ? `<div class="err sans">${esc(ui.error)}</div>` : ''}
      </div>
    </div>`;
  const getName = () => {
    const n = document.getElementById('name').value.trim().slice(0, 12);
    if (!n) { ui.error = '名前を入れてください'; render(); return null; }
    localStorage.setItem('kk_name', n); return n;
  };
  document.getElementById('code').oninput = e => { ui.joinCode = normalizeCode(e.target.value); };
  document.getElementById('create').onclick = async () => {
    const n = getName(); if (!n) return;
    ui.busy = true; ui.error = ''; render();
    try { await createRoom(n); } catch (e) { ui.error = 'ルームを作れませんでした（' + (e.type || e.message) + '）'; }
    ui.busy = false; render();
  };
  document.getElementById('join').onclick = async () => {
    const n = getName(); if (!n) return;
    const code = normalizeCode(document.getElementById('code').value);
    if (code.length !== 4) { ui.error = 'ルームコードは4文字です'; render(); return; }
    ui.busy = true; ui.error = ''; render();
    try { await joinGame(code, n); } catch (e) { ui.error = 'ルームが見つかりませんでした。コードを確認してください。'; }
    ui.busy = false; render();
  };
}

function renderLobby(v) {
  const isHost = v.myId === v.hostId;
  const me = v.lobby.players.find(p => p.id === v.myId);
  const url = location.origin + location.pathname + '?room=' + v.code;
  $app.innerHTML = `
    <h1>霧の九間</h1>
    <p class="sub">ルームで仲間を待っています</p>
    <div class="layout">
      <div>
        <div class="panel">
          <h3>ルームコード</h3>
          <div class="code">${esc(v.code)}</div>
          <div class="row sans" style="justify-content:center;margin-top:8px">
            <button class="btn small" id="copy">招待URLをコピー</button>
            ${SECRET_KEY ? '<button class="btn small" id="copysecret">仲間用URL（顔写真あり）をコピー</button>' : ''}
          </div>
          <div class="sans dim" style="font-size:12px;text-align:center;margin-top:6px;word-break:break-all">${esc(url)}</div>
          ${SECRET_KEY ? '<div class="sans dim" style="font-size:12px;text-align:center;margin-top:4px">⚠️ 仲間用URLは秘密の6人以外に送らないでください</div>' : ''}
        </div>
        <div class="panel">
          <h3>あなたの駒の画像</h3>
          <div class="row sans">
            <div class="p ${me ? 'me' : ''}" style="width:56px;height:56px;font-size:24px;background:${charColor(me?.charId)}">${me ? avatar(me.id, me.charId) : ''}</div>
            <label class="btn small">画像を選ぶ<input type="file" accept="image/*" id="imgfile" hidden></label>
            ${ui.images[v.myId] ? '<button class="btn small" id="imgclear">画像を外す</button>' : ''}
          </div>
          <div class="sans dim" style="font-size:12px;margin-top:8px">選んだ画像は、このルームにいる人にだけ見えます（どこにも保存されません）。選ばなければ${ui.hasFaces ? 'キャラの顔写真' : 'キャラのアイコン'}になります。</div>
          ${ui.faceError ? '<div class="err sans" style="font-size:12px">顔写真の鍵が合いませんでした。仲間用URLをもう一度確認してください。</div>' : ''}
          ${ui.imgError ? `<div class="err sans" style="font-size:12px">${esc(ui.imgError)}</div>` : ''}
        </div>
        <div class="panel">
          <h3>キャラクターを選ぶ</h3>
          <div class="chars">
            ${CHARACTERS.map(c => {
              const owner = v.lobby.players.find(p => p.charId === c.id);
              const mine = me && me.charId === c.id;
              const taken = owner && !mine;
              return `<button class="char ${mine ? 'mine' : ''} ${taken ? 'taken' : ''}" data-char="${c.id}" ${taken ? 'disabled' : ''}>
                <div class="nm">${FACES[c.id] ? `<img class="face" src="${FACES[c.id]}" alt="">` : c.icon} ${esc(charName(c.id))}</div>
                <div class="ds">${esc(c.desc)}</div>
                ${taken ? `<div class="ds">→ ${esc(owner.name)}</div>` : ''}
              </button>`;
            }).join('')}
          </div>
        </div>
      </div>
      <div>
        <div class="panel plist">
          <h3>参加者 ${v.lobby.players.length} / ${MAX_PLAYERS}</h3>
          ${v.lobby.players.map(p => `
            <div class="player">
              <div class="p mini ${p.id === v.myId ? 'me' : ''}" style="background:${charColor(p.charId)}">${avatar(p.id, p.charId)}</div>
              <span class="nm">${esc(p.name)}${p.id === v.hostId ? ' 👑' : ''}${p.bot ? ' <span class="st">CPU</span>' : ''}${!p.online ? ' <span class="st">切断中</span>' : ''}</span>
              ${isHost && p.bot ? `<button class="btn small" data-rmbot="${p.id}">外す</button>` : ''}
            </div>`).join('')}
          ${isHost ? `
            <div class="row" style="margin-top:10px">
              <button class="btn small" id="addbot" ${v.lobby.players.length >= MAX_PLAYERS ? 'disabled' : ''}>＋ CPUを入れる</button>
            </div>
            <div class="row sans" style="margin-top:12px">
              <label>ターン数</label>
              <select id="maxturn" class="btn small">${[6, 8, 10, 12, 15].map(n => `<option ${n === v.lobby.maxTurn ? 'selected' : ''}>${n}</option>`).join('')}</select>
            </div>
            <button class="btn primary" id="start" style="width:100%;margin-top:14px" ${v.lobby.players.length < 2 ? 'disabled' : ''}>ゲーム開始</button>
            ${v.lobby.players.length < 2 ? '<div class="sans dim" style="font-size:12px;margin-top:6px">2人以上で始められます（CPUも可）</div>' : ''}
          ` : `<div class="sans dim" style="margin-top:10px">ホストが開始するのを待っています…（${v.lobby.maxTurn}ターン）</div>`}
        </div>
      </div>
    </div>`;
  $app.querySelectorAll('[data-char]').forEach(b => b.onclick = () => send({ t: 'setChar', charId: b.dataset.char }));
  $app.querySelectorAll('[data-rmbot]').forEach(b => b.onclick = () => send({ t: 'removeBot', id: b.dataset.rmbot }));
  const q = id => document.getElementById(id);
  q('copy').onclick = () => navigator.clipboard?.writeText(url).then(() => { q('copy').textContent = 'コピーしました'; });
  if (q('copysecret')) q('copysecret').onclick = () => navigator.clipboard?.writeText(url + '#k=' + SECRET_KEY).then(() => { q('copysecret').textContent = 'コピーしました'; });
  q('imgfile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    ui.imgError = '';
    try { send({ t: 'setImage', data: await shrinkImage(f) }); }
    catch (err) { ui.imgError = err.message; render(); }
  };
  if (q('imgclear')) q('imgclear').onclick = () => send({ t: 'setImage', data: null });
  if (isHost) {
    q('addbot').onclick = () => send({ t: 'addBot' });
    q('maxturn').onchange = e => send({ t: 'maxTurn', value: e.target.value });
    q('start').onclick = () => send({ t: 'start' });
  }
}

const MONSTER_SVG = `<svg class="monster" viewBox="0 0 100 100"><defs><radialGradient id="mg" cx="50%" cy="45%" r="55%"><stop offset="0" stop-color="#3b1424"/><stop offset="1" stop-color="#0a0508" stop-opacity="0"/></radialGradient></defs>
<circle cx="50" cy="50" r="48" fill="url(#mg)"/>
<path d="M22 88 C18 60 26 30 50 22 C74 30 82 60 78 88 C70 80 64 92 58 82 C54 92 46 92 42 82 C36 92 30 80 22 88Z" fill="#120a10" stroke="#5a1a2a" stroke-width="1.5"/>
<path d="M30 30 L22 12 L38 26 Z M70 30 L78 12 L62 26 Z" fill="#120a10" stroke="#5a1a2a"/>
<g class="eyes"><ellipse cx="40" cy="46" rx="5" ry="3" fill="#ff2b45"/><ellipse cx="60" cy="46" rx="5" ry="3" fill="#ff2b45"/><circle cx="40" cy="46" r="1.3" fill="#fff"/><circle cx="60" cy="46" r="1.3" fill="#fff"/></g>
<path d="M38 62 Q50 70 62 62" stroke="#ff2b45" stroke-width="1.5" fill="none"/>
<path d="M41 63 l2 4 l2 -3 l2 4 l2 -4 l2 4 l2 -3 l2 4 l2-4" stroke="#e8d9d9" stroke-width="1" fill="none"/></svg>`;

const PHASE_LABEL = { plan: '移動先をこっそり選ぶ', janken: 'じゃんけん！', result: '結果', end: 'ゲーム終了' };

function renderGame(v) {
  const g = v.game;
  const me = g.players.find(p => p.id === v.myId);
  const byId = id => g.players.find(p => p.id === id);
  const canPlan = g.phase === 'plan' && me?.alive;
  const fightCells = new Set(g.battles.map(b => b.cell));
  const isHost = v.myId === v.hostId;

  const cells = [];
  for (let i = 0; i < 9; i++) {
    const ps = g.players.filter(p => p.alive && p.cell === i);
    const cls = ['cell'];
    if (g.monster.cell === i) cls.push('danger');
    if (ps.length) cls.push('hasp');
    if (g.phase === 'janken' && fightCells.has(i)) cls.push('fight');
    const movable = canPlan && !me.stuck && R.canMove(me.cell, i);
    if (movable) cls.push('can');
    if (canPlan && (ui.selMove ?? me.cell) === i) cls.push('chosen');
    const ground = g.ground.filter(x => x.cell === i);
    const traps = g.traps.filter(x => x.cell === i);
    cells.push(`<div class="${cls.join(' ')}" ${movable ? `data-cell="${i}"` : ''}>
      <span class="name">${esc(R.CELL_NAMES[i])}</span><div class="mist"></div>
      ${g.monster.cell === i ? MONSTER_SVG : ''}
      <div class="tokens">${ps.map(p => `<div class="p ${p.id === v.myId ? 'me' : ''} ${p.stuck ? 'stuck' : ''}" title="${esc(p.name)}" style="background:${charColor(p.charId)}">${avatar(p.id, p.charId)}</div>`).join('')}</div>
      ${ground.length ? `<div class="item" title="${esc(ground.map(x => R.ITEMS[x.type].name).join('、'))}">${ground.map(x => R.ITEMS[x.type].icon).join('')}</div>` : ''}
      ${traps.length ? `<div class="trap" title="あなたの罠">${traps.map(x => R.ITEMS[x.type].icon).join('')}</div>` : ''}
      ${g.monster.steps.includes(i) ? `<div class="steps">${i === g.monster.cell ? '…唸り声がする' : '▼ 足音が聞こえる…'}</div>` : ''}
    </div>`);
  }

  $app.innerHTML = `
    <h1>霧の九間</h1>
    <div class="layout">
      <div>
        <div class="panel">
          <div class="turn"><span>ターン <b>${g.turn}</b> / ${g.maxTurn}　<span class="dim sans" style="font-size:12px">ルーム ${esc(v.code)}</span></span>
            <span class="phase">${PHASE_LABEL[g.phase]}${ui.deadline && g.phase !== 'end' ? `（<span id="timer"></span>）` : ''}</span></div>
          <div class="board">${cells.join('')}</div>
          <div class="action">${renderAction(v, g, me, byId, isHost)}</div>
        </div>
      </div>
      <div>
        <div class="panel">
          <h3>生存者</h3>
          ${g.players.map(p => `
            <div class="player ${p.alive ? '' : 'out'}">
              <div class="p mini ${p.id === v.myId ? 'me' : ''}" style="background:${charColor(p.charId)}">${avatar(p.id, p.charId)}</div>
              <span class="nm">${esc(p.name)}<br><span class="st">${esc(charName(p.charId))}・道具${p.itemCount}${p.stuck ? '・拘束中' : ''}${!p.alive ? '・脱落' : g.phase === 'plan' && p.planned ? '・決定済' : ''}</span></span>
              ${hpStr(p.hp)}
            </div>`).join('')}
        </div>
        ${me ? `<div class="panel"><h3>あなた：${esc(getChar(me.charId)?.icon)} ${esc(charName(me.charId))}</h3>
          <div class="sans dim" style="font-size:12px;margin-bottom:10px">${esc(getChar(me.charId)?.desc)}</div>
          <div class="cards">${(me.items || []).map((t, idx) => {
            const it = R.ITEMS[t];
            const sel = canPlan && ui.selUse === idx;
            return canPlan
              ? `<button class="card ${sel ? 'sel' : ''}" data-use="${idx}"><span class="ic">${it.icon}</span><b>${esc(it.name)}</b><br>${esc(it.desc)}</button>`
              : `<div class="card"><span class="ic">${it.icon}</span><b>${esc(it.name)}</b><br>${esc(it.desc)}</div>`;
          }).join('') || '<div class="sans dim" style="font-size:12px">道具はありません</div>'}</div>
          ${canPlan && me.items.length ? '<div class="sans dim" style="font-size:12px;margin-top:8px">使う道具をタップ（1ターン1つ。もう一度タップで取り消し）</div>' : ''}
        </div>` : ''}
        <div class="panel"><h3>記録</h3><div class="log">${g.log.slice().reverse().map(l => `<div>T${l.turn}：${esc(l.text)}</div>`).join('')}</div></div>
      </div>
    </div>`;

  $app.querySelectorAll('[data-cell]').forEach(el => el.onclick = () => { ui.selMove = Number(el.dataset.cell); render(); });
  $app.querySelectorAll('[data-use]').forEach(el => el.onclick = () => {
    const i = Number(el.dataset.use); ui.selUse = ui.selUse === i ? null : i; render();
  });
  const q = id => document.getElementById(id);
  if (q('decide')) q('decide').onclick = () => send({ t: 'plan', move: ui.selMove ?? me.cell, use: ui.selUse });
  $app.querySelectorAll('[data-hand]').forEach(el => el.onclick = () => send({ t: 'hand', hand: el.dataset.hand }));
  if (q('tolobby')) q('tolobby').onclick = () => send({ t: 'toLobby' });
  tick();
}

function renderAction(v, g, me, byId, isHost) {
  if (g.phase === 'plan') {
    if (!me?.alive) return '<div class="msg dim">あなたは脱落しました。霧の向こうから見守りましょう…</div>';
    const decided = g.myPlan;
    const waiting = g.players.filter(p => p.alive && !p.planned).length;
    const moveText = me.stuck ? '蜘蛛の糸に絡まっていて、このターンは動けません' : '光っているマス（今いる場所か上下左右）をタップして移動先を選んでください';
    return `<div class="msg">${moveText}</div>
      <div class="row"><button class="btn primary" id="decide">${decided ? '選び直して決定' : '決定'}</button>
      <span class="dim">${decided ? `決定済み。ほかの ${waiting} 人を待っています` : '「足音」は2か所。どちらかに次の怪物が来ます'}</span></div>`;
  }
  if (g.phase === 'janken') {
    const mine = g.battles.find(b => b.ids.includes(v.myId));
    const others = g.battles.filter(b => b !== mine).map(b => `${R.CELL_NAMES[b.cell]}で${b.kind === 'monster' ? '怪物と' : ''}戦闘中：${b.ids.map(id => esc(byId(id).name)).join('・')}`);
    let html = '';
    if (mine) {
      const opp = mine.kind === 'monster'
        ? `<div style="font-size:42px;filter:drop-shadow(0 0 10px #ff2b45)">👹</div>`
        : mine.ids.filter(id => id !== v.myId).map(id => `<div class="p" style="background:${charColor(byId(id).charId)}" title="${esc(byId(id).name)}">${avatar(id, byId(id).charId)}</div>`).join('');
      html += `<div class="stage">
        <div class="p me" style="background:${charColor(me.charId)};width:52px;height:52px;font-size:24px">${avatar(me.id, me.charId)}</div>
        <div class="vs">VS</div>${opp}
        <div class="rps">${Object.entries(R.HANDS).map(([k, ic]) => `<button data-hand="${k}" class="${g.myHand === k ? 'sel' : ''}" ${g.myHand ? 'disabled' : ''}>${ic}</button>`).join('')}</div>
      </div>
      ${mine.hint ? `<div class="hint">👁️ 占い：怪物は ${R.HANDS[mine.hint]} を出さない</div>` : ''}
      <div class="sans dim" style="text-align:center;font-size:12px;margin-top:8px">${mine.kind === 'monster' ? '怪物戦：勝ち 失点0 ／ あいこ 失点1 ／ 負け 失点2' : '対人戦：負けた人は1失点、勝った人は道具を1つ奪う'}${g.myHand ? '　— 出しました。相手を待っています' : ''}</div>`;
    } else html += '<div class="msg">あなたは戦闘に巻き込まれていません</div>';
    if (others.length) html += `<div class="dim" style="margin-top:10px">${others.join('<br>')}</div>`;
    return html;
  }
  if (g.phase === 'result' || g.phase === 'end') {
    let html = '';
    if (g.phase === 'end' || g.ended) {
      const ws = (g.winners || []).map(id => byId(id));
      html += `<div class="winner">${ws.length ? `🏆 ${ws.map(p => esc(p.name)).join('・')} の勝ち！` : '👹 誰も生き残らなかった…怪物の勝ち'}</div>`;
    }
    for (const r of g.results) {
      if (r.kind === 'monster') html += `<div class="stage" style="margin-bottom:8px">👹 ${R.HANDS[r.monsterHand]} ${r.rows.map(x => `<span class="rrow"><span class="p mini" style="background:${charColor(byId(x.id).charId)}">${avatar(x.id, byId(x.id).charId)}</span> ${esc(byId(x.id).name)} ${R.HANDS[x.hand]} <b>${{ win: '勝ち', draw: 'あいこ', lose: '負け' }[x.result]}</b>（-${x.dmg}）</span>`).join(' ')}</div>`;
      else html += `<div class="stage" style="margin-bottom:8px">${r.rows.map(x => `<span class="rrow"><span class="p mini" style="background:${charColor(byId(x.id).charId)}">${avatar(x.id, byId(x.id).charId)}</span> ${esc(byId(x.id).name)} ${R.HANDS[x.hand]} <b>${{ win: '勝ち', draw: 'あいこ', lose: '負け' }[x.result]}</b></span>`).join(' ')}</div>`;
    }
    html += `<div class="events">${(g.events || []).map(e => `<div>${esc(e)}</div>`).join('') || '<div>静かなターンだった…</div>'}</div>`;
    if (g.phase === 'end') html += isHost ? '<div class="row" style="justify-content:center;margin-top:14px"><button class="btn primary" id="tolobby">ロビーに戻る</button></div>' : '<div class="dim" style="text-align:center;margin-top:12px">ホストがロビーに戻すのを待っています</div>';
    return html;
  }
  return '';
}

function tick() {
  const el = document.getElementById('timer');
  if (el && ui.deadline) el.textContent = '残り ' + Math.max(0, Math.ceil((ui.deadline - Date.now()) / 1000)) + '秒';
}
setInterval(tick, 250);

// テスト用：コンソールから状態を見られるように
window.__kk = { host, ui, R, FACES, send };

render();
loadFaces();
