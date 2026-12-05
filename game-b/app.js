// ゲームB「霧の廃都」画面と進行（ホスト／参加者共通）
import { hostRoom, joinRoom, normalizeCode } from '../shared/net.js';
import { CHARACTERS, getChar } from '../shared/characters.js';
import * as R from './rules.js';

const PREFIX = 'kirinohaito-b1-';
const PLAN_MS = 40000, ACT_MS = 40000, HAND_MS = 15000, RESULT_MS = 7000, RESULT_BATTLE_MS = 11000;
const MAX_PLAYERS = 6;
const BOT_NAMES = ['迷い人', '旅の楽師', '墓守', '見習い僧', '落ち武者', '流れ者'];
const TITLE = '霧の廃都';

const $app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let token = new URLSearchParams(location.search).has('fresh') ? null : sessionStorage.getItem('kb_token');
if (!token) { token = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('kb_token', token); }

const ui = { view: null, error: '', busy: false, deadline: null, sel: null, planKey: '', joinCode: '', images: {} };
ui.joinCode = normalizeCode(new URLSearchParams(location.search).get('room') || '');

// ---- 画像（各自が選んだものだけ。ルームの中だけで共有） ----
const safeImg = v => typeof v === 'string' && v.length < 200000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v);
const MAX_UPLOAD = 80000;

// 仲間用URL（#k=鍵）なら本当の名前を出す。暗号化した名前はゲームAと同じファイルを使う
const SECRET_NAMES = {};
const charName = id => SECRET_NAMES[id] || getChar(id)?.name || '';
const SECRET_KEY = new URLSearchParams(location.hash.slice(1)).get('k');
const b64bytes = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - s.length % 4) % 4); return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
async function loadNames() {
  if (!SECRET_KEY) return;
  try {
    const key = await crypto.subtle.importKey('raw', b64bytes(SECRET_KEY), 'AES-GCM', false, ['decrypt']);
    const enc = await (await fetch('../game-a/faces.enc', { cache: 'no-store' })).json();
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64bytes(enc.iv) }, key, b64bytes(enc.data));
    const obj = JSON.parse(new TextDecoder().decode(plain));
    for (const [k, v] of Object.entries(obj.names || {})) if (getChar(k) && typeof v === 'string') SECRET_NAMES[k] = v.slice(0, 20);
    ui.unlocked = true;
  } catch { ui.keyError = true; }
  render();
}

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
const host = { room: null, players: [], game: null, maxTurn: R.DEFAULT_MAX_TURN, timer: null, deadline: null, nextId: 1, myId: 'p0' };

function buildView(pid) {
  return {
    code: host.room?.code, myId: pid, hostId: host.myId,
    screen: host.game ? 'game' : 'lobby',
    lobby: {
      players: host.players.map(p => ({ id: p.id, name: p.name, charId: p.charId, bot: p.bot, online: p.bot || p.id === host.myId || !!p.connId })),
      maxTurn: host.maxTurn,
    },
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
function setTimer(ms, fn) { clearTimeout(host.timer); host.deadline = Date.now() + ms; host.timer = setTimeout(fn, ms); }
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
    if (p) p.connId = connId;
    else {
      if (host.game) { host.room.send(connId, { t: 'reject', reason: 'ゲームはもう始まっています' }); return; }
      if (host.players.length >= MAX_PLAYERS) { host.room.send(connId, { t: 'reject', reason: 'ルームが満員です（最大6人）' }); return; }
      p = { id: 'p' + host.nextId++, name, charId: freeChar(), bot: false, token: msg.token, connId };
      host.players.push(p);
    }
    broadcast(); broadcastImages();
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
      host.maxTurn = Math.min(60, Math.max(5, Number(msg.value) || R.DEFAULT_MAX_TURN)); break;
    case 'start':
      if (!isHost || host.game || host.players.length < R.MIN_PLAYERS) return;
      startGame(); return;
    case 'toLobby':
      if (!isHost || !host.game) return;
      clearTimer(); host.game = null;
      host.players = host.players.filter(x => x.bot || x.id === host.myId || x.connId);
      break;
    case 'plan':
      if (!host.game || host.game.phase !== 'plan') return;
      if (!R.submitPlan(host.game, pid, msg)) return;
      if (!R.needPlan(host.game).length) { resolveNow(); return; }
      break;
    case 'act':
      if (!host.game || host.game.phase !== 'act') return;
      if (!R.submitAct(host.game, pid, msg)) return;
      if (!R.needAct(host.game).length) { resolveActNow(); return; }
      break;
    case 'hand':
      if (!host.game || host.game.phase !== 'mjanken') return;
      if (!R.submitHand(host.game, pid, msg.hand)) return;
      if (!R.needHand(host.game).length) { resolveHandNow(); return; }
      break;
    case 'charm':
      if (!host.game) return;
      R.setCharm(host.game, pid, msg.on); break;
    default: return;
  }
  broadcast();
}

function startGame() {
  for (const p of host.players) if (!p.charId) p.charId = freeChar();
  host.game = R.createGame(host.players.map(p => ({ id: p.id, name: p.name, charId: p.charId, bot: p.bot })), { maxTurn: host.maxTurn });
  enterPlan();
}
const botLater = fn => setTimeout(fn, 800 + Math.random() * 2500);
function enterPlan() {
  const g = host.game;
  if (g.phase === 'end') { clearTimer(); broadcast(); return; }
  if (!R.needPlan(g).length) { resolveNow(); return; } // 全員動けないとき
  setTimer(PLAN_MS, resolveNow);
  const turn = g.turn;
  for (const p of g.players) if (p.bot && p.alive && !p.plan) botLater(() => {
    if (host.game !== g || g.phase !== 'plan' || g.turn !== turn) return;
    R.submitPlan(g, p.id, R.botPlan(g, p));
    if (!R.needPlan(g).length) resolveNow(); else broadcast();
  });
  broadcast();
}
function resolveNow() {
  const g = host.game;
  if (!g || g.phase !== 'plan') return;
  clearTimer();
  R.resolvePlans(g);
  if (g.phase === 'act') enterAct(); else enterResult();
}
function enterAct() {
  const g = host.game;
  if (!R.needAct(g).length) { resolveActNow(); return; }
  setTimer(ACT_MS, resolveActNow);
  const turn = g.turn;
  for (const p of g.players) if (p.bot && p.alive && !p.act) botLater(() => {
    if (host.game !== g || g.phase !== 'act' || g.turn !== turn) return;
    R.submitAct(g, p.id, R.botAct(g, p));
    if (!R.needAct(g).length) resolveActNow(); else broadcast();
  });
  broadcast();
}
function resolveActNow() {
  const g = host.game;
  if (!g || g.phase !== 'act') return;
  clearTimer();
  R.resolveActs(g);
  if (g.phase === 'mjanken') enterHand(); else enterResult();
}
function enterHand() {
  const g = host.game;
  if (!R.needHand(g).length) { resolveHandNow(); return; }
  setTimer(HAND_MS, resolveHandNow);
  const turn = g.turn;
  for (const id of R.needHand(g)) {
    const p = g.players.find(x => x.id === id);
    if (p.bot) botLater(() => {
      if (host.game !== g || g.phase !== 'mjanken' || g.turn !== turn) return;
      R.submitHand(g, id, R.randomHand());
      if (!R.needHand(g).length) resolveHandNow(); else broadcast();
    });
  }
  broadcast();
}
function resolveHandNow() {
  const g = host.game;
  if (!g || g.phase !== 'mjanken') return;
  clearTimer();
  R.resolveHands(g);
  enterResult();
}
function enterResult() {
  const g = host.game;
  setTimer(g.noise ? RESULT_BATTLE_MS : RESULT_MS, () => {
    if (host.game !== g) return;
    R.nextTurn(g);
    enterPlan();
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
  if (key !== ui.planKey) { ui.planKey = key; ui.sel = g?.me?.plan || null; ui.hand = null; ui.pick = null; ui.bonus = 'search'; }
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
const avatar = (pid, charId) => ui.images[pid] ? `<img src="${ui.images[pid]}" alt="">` : charIcon(charId);
const token$ = (p, myId, cls = '') => `<div class="p ${cls} ${p.id === myId ? 'me' : ''}" title="${esc(p.name)}" style="background:${charColor(p.charId)}">${avatar(p.id, p.charId)}</div>`;
const statLine = id => { const st = R.STATS[id]; return st ? `力${st.pow}・精神力${st.mind}・ダッシュ${st.dash}回` : ''; };
const skillHtml = id => (R.SKILLS[id] || []).map(([n, d]) => `<div>「${esc(n)}」${esc(d)}</div>`).join('');

function renderHome() {
  const name = localStorage.getItem('kk_name') || '';
  $app.innerHTML = `
    <div class="home">
      <h1>${TITLE}</h1>
      <p class="sub">自分のいる場所しか見えない霧の都。怪物から逃げ、ほかの人より生き延びて、最後の2人に残れ。3〜6人用</p>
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
    try { await joinGame(code, n); } catch { ui.error = 'ルームが見つかりませんでした。コードを確認してください。'; }
    ui.busy = false; render();
  };
}

function renderLobby(v) {
  const isHost = v.myId === v.hostId;
  const me = v.lobby.players.find(p => p.id === v.myId);
  const url = location.origin + location.pathname + '?room=' + v.code;
  const n = v.lobby.players.length;
  $app.innerHTML = `
    <h1>${TITLE}</h1>
    <p class="sub">ルームで仲間を待っています</p>
    <div class="layout">
      <div>
        <div class="panel">
          <h3>ルームコード</h3>
          <div class="code">${esc(v.code)}</div>
          <div class="row sans" style="justify-content:center;margin-top:8px">
            <button class="btn small" id="copy">招待URLをコピー</button>
            ${SECRET_KEY ? '<button class="btn small" id="copysecret">仲間用URL（本名あり）をコピー</button>' : ''}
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
          <div class="sans dim" style="font-size:12px;margin-top:8px">選んだ画像は、このルームにいる人にだけ見えます（どこにも保存されません）。選ばなければキャラのアイコンになります。</div>
          ${ui.keyError ? '<div class="err sans" style="font-size:12px">仲間用URLの鍵が合いませんでした。URLをもう一度確認してください。</div>' : ''}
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
                <div class="nm">${c.icon} ${esc(charName(c.id))}</div>
                <div class="ds"><b>${statLine(c.id)}</b>${skillHtml(c.id)}</div>
                ${taken ? `<div class="ds">→ ${esc(owner.name)}</div>` : ''}
              </button>`;
            }).join('')}
          </div>
        </div>
      </div>
      <div>
        <div class="panel plist">
          <h3>参加者 ${n} / ${MAX_PLAYERS}</h3>
          ${v.lobby.players.map(p => `
            <div class="player">
              <div class="p mini ${p.id === v.myId ? 'me' : ''}" style="background:${charColor(p.charId)}">${avatar(p.id, p.charId)}</div>
              <span class="nm">${esc(p.name)}${p.id === v.hostId ? ' 👑' : ''}${p.bot ? ' <span class="st">CPU</span>' : ''}${!p.online ? ' <span class="st">切断中</span>' : ''}</span>
              ${isHost && p.bot ? `<button class="btn small" data-rmbot="${p.id}">外す</button>` : ''}
            </div>`).join('')}
          ${isHost ? `
            <div class="row" style="margin-top:10px">
              <button class="btn small" id="addbot" ${n >= MAX_PLAYERS ? 'disabled' : ''}>＋ CPUを入れる</button>
            </div>
            <div class="row sans" style="margin-top:12px">
              <label>最大ターン数</label>
              <select id="maxturn" class="btn small">${[15, 20, 25, 30, 40].map(t => `<option ${t === v.lobby.maxTurn ? 'selected' : ''}>${t}</option>`).join('')}</select>
            </div>
            <button class="btn primary" id="start" style="width:100%;margin-top:14px" ${n < R.MIN_PLAYERS ? 'disabled' : ''}>ゲーム開始</button>
            ${n < R.MIN_PLAYERS ? '<div class="sans dim" style="font-size:12px;margin-top:6px">3人以上で始められます（CPUも可）</div>' : ''}
          ` : `<div class="sans dim" style="margin-top:10px">ホストが開始するのを待っています…（最大${v.lobby.maxTurn}ターン）</div>`}
        </div>
        <div class="panel sans" style="font-size:13px;line-height:1.7">
          <h3>ルール</h3>
          ・6×5マスの霧の都。<b>自分のいるマスしか見えません</b><br>
          ・毎ターン、まず全員が同時に移動を選びます：動かない／通常移動（8方向に1マス）／ダッシュ移動（まっすぐ2マス・回数制限あり）<br>
          ・ダッシュは人のいるマスを通り抜けられますが、怪物のいるマスでは止められ、怪物に襲われます<br>
          ・次に行動を選びます：戦う（同じマスに人か怪物がいるとき）／アイテム（魔法も）／防御／アイテム探し<br>
          ・人と戦う：1〜5のダイスで目の大きい方が自分の力ぶんのダメージ。同じ目なら力の差を力の低い方が受ける<br>
          ・最後に怪物のターン。同じマスの全員とじゃんけん：勝ち→6ダメージ、あいこ→8、負け→12（体力20）。「戦う」を選んでいれば勝ったとき怪物に力ぶんのダメージ<br>
          ・怪物はときどき雄叫びを上げ、大体の位置がばれる代わりに、精神力の低い者は動けなくなる<br>
          ・<b>残り2人</b>まで生き残れば勝ち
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

const MONSTER_SVG = `<svg class="monster" viewBox="0 0 100 100">
<path d="M22 88 C18 60 26 30 50 22 C74 30 82 60 78 88 C70 80 64 92 58 82 C54 92 46 92 42 82 C36 92 30 80 22 88Z" fill="#120a10" stroke="#5a1a2a" stroke-width="1.5"/>
<path d="M30 30 L22 12 L38 26 Z M70 30 L78 12 L62 26 Z" fill="#120a10" stroke="#5a1a2a"/>
<g class="eyes"><ellipse cx="40" cy="46" rx="5" ry="3" fill="#ff2b45"/><ellipse cx="60" cy="46" rx="5" ry="3" fill="#ff2b45"/></g>
<path d="M38 62 Q50 70 62 62" stroke="#ff2b45" stroke-width="1.5" fill="none"/></svg>`;

const PHASE_LABEL = { plan: '移動をこっそり選ぶ', act: '行動を選ぶ', mjanken: '怪物とじゃんけん！', result: '結果', end: 'ゲーム終了' };
const KIND_SHORT = { stay: '待機', walk: '歩く', dash: 'ダッシュ', bike: 'バイク' };
const ACT_NAME = { attack: '戦う', janken: 'ドキドキじゃんけん', defend: '防御', search: 'アイテム探し', item: 'アイテム', rest: '休み' };
const legendColor = { walk: '#1b2a24', dash: '#2a2516', bike: '#331a22' };
const TRAP_ICON = { rope: '🪢', randCircle: '🌀', redCircle: '🔴', fourCircle: '✴️' };

// 見た目（イリュージョン薬で入れ替わっていることがある）
const lookToken = (lk, myId, cls = '') => lk.kind === 'monster'
  ? `<span class="mini-monster ${cls}" title="怪物">👹</span>`
  : token$({ id: lk.pid, name: lk.name, charId: lk.charId }, myId, cls);
const lookName = lk => lk.kind === 'monster' ? '怪物' : esc(lk.name);

function renderGame(v) {
  const g = v.game;
  const me = g.me;
  const myP = g.players.find(p => p.id === v.myId);
  const byId = id => g.players.find(p => p.id === id);
  const canPlan = g.phase === 'plan' && me?.alive && !me.resting;
  const canAct = g.phase === 'act' && me?.alive && !me.resting && !me.caught;
  const isHost = v.myId === v.hostId;
  const roarCells = new Set(g.roar && g.phase === 'plan' ? g.roar.region : []);
  const trail = new Set(me?.trail || []);
  const moveAt = new Map();
  if (canPlan) for (const m of me.moves) moveAt.set(m.to, m);
  const pick = canAct ? ui.pick : null;
  const pickable = new Set(pick ? R.itemCells(pick.type, me.cell) : []);
  const showVision = me?.vision && (g.phase === 'plan' || g.phase === 'result');
  const marks = {};
  const mark = (c, html) => { (marks[c] = marks[c] || []).push(html); };
  if (me) {
    for (const t of me.traps) { for (const c of t.cells) mark(c, TRAP_ICON[t.type]); if (t.dest != null) mark(t.dest, '🎯'); }
    for (const c of me.rocks) mark(c, '🪨');
    if (me.hammer != null) mark(me.hammer, '🔨');
  }
  if (pick) pick.picks.forEach((c, i) => mark(c, `<b class="pnum">${pick.type === 'fourCircle' && i === 4 ? '集' : i + 1}</b>`));

  const cells = [];
  for (let i = 0; i < g.cols * g.rows; i++) {
    const cls = ['c'];
    const mine = me && me.cell === i && me.alive;
    if (mine) cls.push('here');
    if (trail.has(i)) cls.push('trail');
    if (roarCells.has(i)) cls.push('roar');
    const m = moveAt.get(i);
    if (m) cls.push('can', m.kind !== 'stay' ? 'k-' + m.kind : '');
    if (canPlan && ui.sel && ui.sel.to === i) cls.push('chosen');
    if (pickable.has(i)) cls.push('can', 'k-pick');
    let inner = '';
    if (g.phase === 'end') {
      if (g.enemy.cell === i) inner += MONSTER_SVG;
      inner += `<div class="tokens">${g.players.filter(p => p.alive && p.cell === i).map(p => token$(p, v.myId)).join('')}</div>`;
    } else if (mine) {
      if (g.here.some(h => h.kind === 'monster')) inner += MONSTER_SVG;
      inner += `<div class="tokens">${token$(myP, v.myId)}${g.here.filter(h => h.kind === 'player').map(h => lookToken(h, v.myId)).join('')}</div>`;
    } else if (showVision) {
      const seen = me.vision.seen.filter(x => x.cell === i);
      if (seen.length) inner += `<div class="tokens seen">${seen.map(x => lookToken(x, v.myId, 'mini')).join('')}</div>`;
    }
    if (marks[i]) inner += `<span class="marks">${marks[i].join('')}</span>`;
    if (m && canPlan) inner += `<span class="k">${KIND_SHORT[m.kind]}</span>`;
    const data = m && canPlan ? `data-kind="${m.kind}" data-to="${i}"` : pickable.has(i) ? `data-pick="${i}"` : '';
    cells.push(`<div class="${cls.join(' ')}" ${data}>${inner}</div>`);
  }
  const kinds = canPlan ? [...new Set(me.moves.map(m => m.kind))].filter(k => k !== 'stay') : [];

  $app.innerHTML = `
    <h1>${TITLE}</h1>
    <div class="layout">
      <div>
        <div class="panel">
          <div class="turn"><span>ターン <b>${g.turn}</b> / ${g.maxTurn}　<span class="dim sans" style="font-size:12px">ルーム ${esc(v.code)}</span></span>
            <span class="phase">${PHASE_LABEL[g.phase]}${ui.deadline && g.phase !== 'end' ? `（<span id="timer"></span>）` : ''}</span></div>
          ${g.roar && g.phase === 'plan' ? `<div class="roarbox sans">🗣️ ${esc(g.enemy.name)}が雄叫びを上げた！ 赤く光る辺りにいるようだ。<br>精神力ダイス <span class="dice">${g.roar.die}</span> → 精神力${g.roar.die}未満は動けない${g.roar.resting.length ? `：${g.roar.resting.map(id => esc(byId(id).name)).join('・')}` : '（誰も怯まなかった）'}</div>` : ''}
          ${showVision ? `<div class="roarbox sans" style="background:#141f2a;border-color:#3b6b8a;color:#bfe3ff">${me.vision.kind === 'all' ? '🔭 千里眼' : '🔥 たいまつ'}で見えた位置を表示しています（ターンの終わり時点）</div>` : ''}
          <div class="mapb">${cells.join('')}</div>
          ${kinds.length ? `<div class="legend sans">${kinds.map(k => `<span><i style="background:${legendColor[k]}"></i>${R.MOVES[k].name}</span>`).join('')}<span>👣 自分の足あと</span></div>` : ''}
          <div class="action">${renderAction(v, g, me, byId, isHost, canAct)}</div>
        </div>
      </div>
      <div>
        <div class="panel">
          <h3>${esc(g.enemy.name)}</h3>
          <div class="sans dim" style="font-size:12px">${g.enemy.alive ? `体力 ${g.enemy.hp} / ${g.enemy.maxHp}` : '倒された'}</div>
          <div class="ebar"><b style="width:${100 * g.enemy.hp / g.enemy.maxHp}%"></b></div>
        </div>
        <div class="panel">
          <h3>生存者 ${g.players.filter(p => p.alive).length} 人</h3>
          ${g.players.map(p => `
            <div class="player ${p.alive ? '' : 'out'}">
              <div class="p mini ${p.id === v.myId ? 'me' : ''}" style="background:${charColor(p.charId)}">${avatar(p.id, p.charId)}</div>
              <span class="nm">${esc(p.name)}<br><span class="st">${esc(charName(p.charId))}${!p.alive ? '・脱落' : p.resting ? '・動けない' : p.planned ? '・決定済' : ''}</span></span>
              <span class="hpb">♥ ${p.hp}</span>
            </div>`).join('')}
        </div>
        ${myP && me ? `<div class="panel"><h3>あなた：${esc(charIcon(myP.charId))} ${esc(charName(myP.charId))}</h3>
          <div class="sans" style="font-size:13px;margin-bottom:6px">力${me.pow}${me.weapon ? `<b style="color:var(--gold)">+${me.weapon}</b>` : ''}・精神力${me.mind}・ダッシュ残り<b>${me.dashLeft}</b>回${me.look ? `<br>🎭 いまの姿：${lookName(me.look)}` : ''}</div>
          <div class="cards" style="margin-bottom:8px">${me.items.map(t => `<div class="card"><span class="ic">${R.ITEMS[t].icon}</span><b>${esc(R.ITEMS[t].name)}</b><br>${esc(R.ITEMS[t].desc)}</div>`).join('') || '<div class="sans dim" style="font-size:12px">アイテムはありません</div>'}</div>
          ${me.items.includes('charm') ? `<label class="sans" style="font-size:13px;display:block;margin-bottom:8px"><input type="checkbox" id="charm" ${me.charmOn ? 'checked' : ''}> 🧿 次の自分のダイスでお守りを使う</label>` : ''}
          <div class="sans dim" style="font-size:12px;line-height:1.5">${skillHtml(myP.charId)}</div></div>` : ''}
        <div class="panel"><h3>記録</h3><div class="log">${g.log.slice().reverse().map(l => `<div>T${l.turn}：${esc(l.text)}</div>`).join('')}</div></div>
      </div>
    </div>`;

  $app.querySelectorAll('[data-to]').forEach(el => el.onclick = () => {
    ui.sel = { kind: el.dataset.kind, to: Number(el.dataset.to) }; render();
  });
  $app.querySelectorAll('[data-pick]').forEach(el => el.onclick = () => {
    const c = Number(el.dataset.pick);
    const p = ui.pick;
    if (p.type === 'fourCircle' && p.picks.length < 4 && p.picks.includes(c)) return;
    p.picks.push(c);
    if (p.picks.length >= R.pickCount(p.type)) { send({ t: 'act', type: 'item', index: p.index, cells: p.picks }); ui.pick = null; }
    render();
  });
  const q = id => document.getElementById(id);
  if (q('decide')) q('decide').onclick = () => send({ t: 'plan', ...(ui.sel || { kind: 'stay', to: me.cell }) });
  if (q('charm')) q('charm').onchange = e => send({ t: 'charm', on: e.target.checked });
  if (q('tolobby')) q('tolobby').onclick = () => send({ t: 'toLobby' });
  if (q('pickcancel')) q('pickcancel').onclick = () => { ui.pick = null; render(); };
  if (q('bonus')) q('bonus').onchange = e => { ui.bonus = e.target.value; };
  $app.querySelectorAll('[data-hand]').forEach(el => el.onclick = () => {
    if (g.phase === 'mjanken') { send({ t: 'hand', hand: el.dataset.hand }); return; }
    ui.hand = ui.hand === el.dataset.hand ? null : el.dataset.hand; render();
  });
  $app.querySelectorAll('[data-act]').forEach(el => el.onclick = () => {
    const a = { t: 'act', type: el.dataset.act };
    if (el.dataset.unit) { send({ t: 'act', type: 'item', index: ui.pick.index, unit: el.dataset.unit }); ui.pick = null; render(); return; }
    if (el.dataset.target) a.target = el.dataset.target;
    if (a.type === 'janken') { if (!ui.hand) return; a.hand = ui.hand; a.bonus = ui.bonus || 'search'; }
    if (a.type === 'item') {
      a.index = Number(el.dataset.index);
      const type = me.items[a.index];
      const tg = R.ITEMS[type].target;
      if (tg === 'unit') { ui.pick = { index: a.index, type, unit: true, picks: [] }; render(); return; }
      if (tg !== 'none') { ui.pick = { index: a.index, type, picks: [] }; render(); return; }
    }
    send(a);
  });
  tick();
}

function renderAction(v, g, me, byId, isHost, canAct) {
  if (!me) return '';
  const resultsHtml = me.results.length ? `<div class="events" style="margin-bottom:10px">${me.results.map(r => `<div class="t-${r.tone}">${esc(r.text)}</div>`).join('')}</div>` : '';
  const waiting = g.players.filter(p => p.alive && !p.planned).length;
  if (g.phase === 'plan') {
    if (!me.alive) return '<div class="msg dim">あなたは脱落しました。霧の向こうから見守りましょう…</div>';
    if (me.resting) return resultsHtml + '<div class="msg">このターンは動けません…</div>';
    const sel = ui.sel || { kind: 'stay', to: me.cell };
    return resultsHtml + `<div class="msg">まず移動するかを決めます。色のついたマスで行き先、今のマスで「動かない」。どちらでも、このあと行動を選べます。</div>
      <div class="row"><span>選択中：<b>${R.MOVES[sel.kind].name}</b></span>
      <button class="btn primary" id="decide">${me.plan ? '選び直して決定' : '決定'}</button>
      <span class="dim">${me.plan ? `決定済み。ほかの ${waiting} 人を待っています` : '動く順番：動かない → 通常 → ダッシュ → バイク'}</span></div>`;
  }
  if (g.phase === 'act') {
    if (!me.alive) return resultsHtml + '<div class="msg dim">あなたは脱落しました。</div>';
    if (me.resting || me.caught) return resultsHtml + '<div class="msg">このターンは行動できません…</div>';
    const here = g.here;
    let html = resultsHtml;
    const monsterHere = here.some(h => h.kind === 'monster');
    html += `<div class="msg">${here.length ? `霧の中に気配が… ${here.map(lookName).join('・')} がいる。` : 'このマスには誰もいないようだ。'}${monsterHere ? '<br>⚠️ 怪物と同じマスにいると、このあと怪物のターンに襲われます（「戦う」を選ぶと反撃できる）' : ''}</div>`;
    if (ui.pick) {
      const it = R.ITEMS[ui.pick.type];
      if (ui.pick.unit) {
        const opts = [...g.players.filter(p => p.alive && p.id !== v.myId).map(p => ({ id: p.id, nm: esc(p.name) })), ...(g.enemy.alive ? [{ id: 'enemy', nm: '👹 怪物' }] : [])];
        html += `<div class="msg">${it.icon} ${esc(it.name)}：相手を選んでください</div><div class="row">${opts.map(o => `<button class="btn" data-act="item" data-unit="${o.id}">${o.nm}</button>`).join('')}<button class="btn small" id="pickcancel">やめる</button></div>`;
      } else {
        const need = R.pickCount(ui.pick.type);
        const hint = ui.pick.type === 'fourCircle' ? (ui.pick.picks.length < 4 ? `魔法陣の点を選んでください（${ui.pick.picks.length + 1}/4）` : '集合場所を選んでください') : '光っているマスを選んでください';
        html += `<div class="msg">${it.icon} ${esc(it.name)}：${hint}${need > 1 ? '' : ''}</div><button class="btn small" id="pickcancel">やめる</button>`;
      }
      return html;
    }
    html += '<div class="row" style="margin-bottom:8px">';
    for (const h of here) html += `<button class="btn" data-act="attack" data-target="${h.target}">${h.kind === 'monster' ? '👹 怪物と戦う' : `⚔️ ${esc(h.name)}と戦う`}</button>`;
    html += `<button class="btn" data-act="defend">🛡️ 防御</button><button class="btn" data-act="search">🔍 アイテム探し</button>`;
    me.items.forEach((t, i) => { if (R.isUsable(t)) html += `<button class="btn" data-act="item" data-index="${i}">${R.ITEMS[t].icon} ${esc(R.ITEMS[t].name)}</button>`; });
    html += '</div>';
    const isC3 = byId(v.myId)?.charId === 'c3';
    if (isC3 && here.length) {
      html += `<div class="row" style="margin-bottom:8px"><span>ドキドキじゃんけん：</span>
        <span class="rps">${Object.entries(R.HANDS).map(([k, ic]) => `<button data-hand="${k}" class="${ui.hand === k ? 'sel' : ''}" style="width:44px;height:44px;font-size:20px">${ic}</button>`).join('')}</span>
        <label class="sans">勝ったら <select id="bonus" class="btn small">${[['search', 'アイテム探し'], ['defend', '防御'], ['attack', '続けて戦う']].map(([k, n]) => `<option value="${k}" ${ui.bonus === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        ${here.map(h => `<button class="btn" data-act="janken" data-target="${h.target}" ${ui.hand ? '' : 'disabled'}>✊ ${lookName(h)}に仕掛ける</button>`).join('')}</div>`;
    }
    if (me.act) {
      const tgt = me.act.target ? here.find(h => h.target === me.act.target) : null;
      html += `<div class="dim">決定：<b>${me.act.item ? R.ITEMS[me.act.item].name : ACT_NAME[me.act.type]}</b>${tgt ? `（${lookName(tgt)}）` : ''}。ほかの ${waiting} 人を待っています（選び直せます）</div>`;
    }
    return html;
  }
  if (g.phase === 'mjanken') {
    if (me.victim) {
      return resultsHtml + `<div class="stage"><div style="font-size:42px;filter:drop-shadow(0 0 10px #ff2b45)">👹</div><span class="vs">VS</span>
        <div class="rps">${Object.entries(R.HANDS).map(([k, ic]) => `<button data-hand="${k}" class="${me.hand === k ? 'sel' : ''}" ${me.hand ? 'disabled' : ''}>${ic}</button>`).join('')}</div></div>
        <div class="sans dim" style="text-align:center;font-size:12px;margin-top:8px">怪物が襲ってきた！ 勝ち -6 ／ あいこ -8 ／ 負け -12${me.hand ? '　— 出しました' : ''}</div>`;
    }
    return resultsHtml + '<div class="msg dim">霧の向こうで、怪物が誰かに襲いかかっている…</div>';
  }
  let html = '';
  if (g.phase === 'end' || g.ended) {
    const ws = (g.winners || []).map(id => byId(id));
    html += `<div class="winner">${ws.length ? `🏆 ${ws.map(p => esc(p.name)).join('・')} の勝ち！` : `👹 誰も生き残らなかった…`}</div>`;
  }
  html += resultsHtml;
  html += `<div class="events">${(g.events || []).map(e => `<div>${esc(e)}</div>`).join('') || '<div>霧の中は静かだった…</div>'}</div>`;
  if (g.phase === 'end') html += isHost ? '<div class="row" style="justify-content:center;margin-top:14px"><button class="btn primary" id="tolobby">ロビーに戻る</button></div>' : '<div class="dim" style="text-align:center;margin-top:12px">ホストがロビーに戻すのを待っています</div>';
  return html;
}

function tick() {
  const el = document.getElementById('timer');
  if (el && ui.deadline) el.textContent = '残り ' + Math.max(0, Math.ceil((ui.deadline - Date.now()) / 1000)) + '秒';
}
setInterval(tick, 250);

window.__kb = { host, ui, R, send, broadcast };

render();
loadNames();
