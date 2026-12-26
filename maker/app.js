// 公開し直すときは、?v= の数字を index.html とここで一緒に上げる（古い画面が残らないように）
import { STATS, TYPES, ABILITIES, CLASSES, plain, matchups } from './data.js?v=3';
import { MOVES } from './moves.js?v=3';
const $ = id => document.getElementById(id);
const FONT = '"BIZ UDPGothic","Hiragino Sans","Yu Gothic UI",system-ui,sans-serif';
const SLOTS = ['特性']; // 特性は1人1つ
const known = new Map(ABILITIES);
const powerText = p => (/^(\d+|変動)$/.test(p) ? '威力' + p : p);
const clampStat = v => Math.min(255, Math.max(1, Math.round(+v) || 1));
const text = (v, n) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n);

const NOMOVES = () => [0, 1, 2, 3].map(() => ['', 'ノーマル', '物', '']);
const blank = () => ({ name: '', kind: '', memo: '', types: ['ノーマル', ''], stats: [80, 80, 80, 80, 80, 80], limit: 0, abilities: [['マイペース', known.get('マイペース')]], moves: NOMOVES(), photo: '' });
// リンクや保存から読んだ値は、形を整えてから使う
export function tidy(d) {
  const b = blank(); if (!d || typeof d !== 'object') return b;
  const t = Array.isArray(d.types) ? d.types : [], s = Array.isArray(d.stats) ? d.stats : [], a = Array.isArray(d.abilities) ? d.abilities : [];
  const t1 = Object.hasOwn(TYPES, t[0]) ? t[0] : 'ノーマル';
  return { name: text(d.name, 12), kind: text(d.kind, 14), memo: text(d.memo, 80), types: [t1, Object.hasOwn(TYPES, t[1]) && t[1] !== t1 ? t[1] : ''],
    stats: STATS.map((_, i) => clampStat(s[i] ?? 80)), limit: [400, 500, 600].includes(d.limit) ? d.limit : 0,
    abilities: SLOTS.map((_, i) => { const n = text(a[i]?.[0], 14); return [n, known.get(n) ?? text(a[i]?.[1], 44)]; }),
    moves: [0, 1, 2, 3].map(i => { const [n, t, c, p] = Array.isArray(d.moves?.[i]) ? d.moves[i] : []; return [text(n, 14), Object.hasOwn(TYPES, t) ? t : 'ノーマル', Object.hasOwn(CLASSES, c) ? c : '物', c === '変' ? '' : text(p, 4)]; }), photo: typeof d.photo === 'string' && d.photo.startsWith('data:image/') ? d.photo : '' };
}
let me = blank(), photoImg = null;
const sum = () => me.stats.reduce((a, b) => a + b, 0);

function toast(t) { const e = $('toast'); ($('picker').open ? $('picker') : document.body).append(e); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3500); }

// ---- 入力欄 ----
const option = (v, t = v) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; };
Object.keys(TYPES).forEach(t => { $('type1').append(option(t)); $('type2').append(option(t)); });
$('type2').prepend(option('', 'なし'));
STATS.forEach((n, i) => {
  const d = document.createElement('div'); d.className = 'stat';
  d.innerHTML = `<span>${n}</span><input type="range" min="1" max="255" id="r${i}" aria-label="${n}"><input type="number" min="1" max="255" id="n${i}" aria-label="${n}の数字" inputmode="numeric">`;
  $('stats').append(d);
  const set = v => { const rest = me.limit ? me.limit - (sum() - me.stats[i]) : 255; me.stats[i] = Math.min(clampStat(v), Math.max(1, rest)); };
  $('r' + i).addEventListener('input', e => { set(e.target.value); fill(); });
  $('n' + i).addEventListener('change', e => { set(e.target.value); fill(); });
});
const own = { a: [], m: [] }; // 自分で作っている欄
SLOTS.forEach((n, i) => {
  const d = document.createElement('div'); d.className = 'pick';
  d.innerHTML = `<div class="prow"><button type="button" class="choose" id="a${i}" aria-label="${n}を選ぶ"><small>${n}</small><b></b></button><button type="button" id="ax${i}" aria-label="${n}を外す">外す</button></div>
    <p class="hint" id="ad${i}"></p><div id="aw${i}" class="two" hidden><label>特性の名前<input id="an${i}" maxlength="14"></label><label>効果<input id="ae${i}" maxlength="44"></label></div>`;
  $('abilities').append(d);
  $('a' + i).addEventListener('click', () => openPicker('a', i));
  $('ax' + i).addEventListener('click', () => { own.a[i] = false; me.abilities[i] = ['', '']; fill(); });
  $('an' + i).addEventListener('input', e => { me.abilities[i][0] = e.target.value; label(); draw(); });
  $('ae' + i).addEventListener('input', e => { me.abilities[i][1] = e.target.value; draw(); });
});
for (let i = 0; i < 4; i++) {
  const d = document.createElement('div'), n = '技' + (i + 1); d.className = 'pick';
  d.innerHTML = `<div class="prow"><button type="button" class="choose" id="m${i}" aria-label="${n}を選ぶ"><small>${n}</small><b></b></button><button type="button" id="mx${i}" aria-label="${n}を外す">外す</button></div>
    <div id="mw${i}" class="two" hidden><label>技の名前<input id="mn${i}" maxlength="14"></label><label>タイプ<select id="mt${i}"></select></label><label>分類<select id="mc${i}"></select></label><label>威力<input id="mp${i}" maxlength="4" inputmode="numeric" placeholder="例：80"></label></div>`;
  $('moves').append(d);
  Object.keys(TYPES).forEach(t => $('mt' + i).append(option(t))); Object.entries(CLASSES).forEach(([k, t]) => $('mc' + i).append(option(k, t)));
  $('m' + i).addEventListener('click', () => openPicker('m', i));
  $('mx' + i).addEventListener('click', () => { own.m[i] = false; me.moves[i] = NOMOVES()[0]; fill(); });
  ['mn', 'mt', 'mc', 'mp'].forEach((k, j) => $(k + i).addEventListener('input', e => { me.moves[i][j] = e.target.value; if (me.moves[i][2] === '変') me.moves[i][3] = ''; $('mp' + i).disabled = me.moves[i][2] === '変'; $('mp' + i).value = me.moves[i][3]; label(); draw(); }));
}
const isKnownMove = m => MOVES.some(k => k.every((v, j) => v === m[j]));
function label() {
  me.abilities.forEach(([n], i) => { $('a' + i).querySelector('b').textContent = n || '選ぶ'; $('ax' + i).hidden = !n && !own.a[i]; });
  me.moves.forEach(([n, t], i) => { const b = $('m' + i); b.querySelector('b').textContent = n || '選ぶ'; b.style.borderLeft = n ? `10px solid ${TYPES[t]}` : ''; $('mx' + i).hidden = !n && !own.m[i]; });
}

// ---- 検索して選ぶ画面（特性と技で共通） ----
const pick = { kind: 'a', i: 0, type: '' };
function openPicker(kind, i) {
  Object.assign(pick, { kind, i, type: '' }); $('pq').value = '';
  $('ptitle').textContent = kind === 'a' ? SLOTS[i] + 'を選ぶ' : `技${i + 1}を選ぶ`;
  $('pq').placeholder = kind === 'a' ? '名前や効果で検索' : '技の名前で検索'; $('pq').setAttribute('aria-label', $('pq').placeholder);
  $('ptypes').hidden = kind === 'a'; results(); $('picker').showModal(); $('plist').scrollTop = 0;
  if (matchMedia('(pointer:fine)').matches) $('pq').focus();
}
['', ...Object.keys(TYPES)].forEach(t => {
  const b = document.createElement('button'); b.type = 'button'; b.dataset.type = t; b.textContent = t || 'すべて'; b.style.setProperty('--t', TYPES[t] || '#1d2433');
  b.addEventListener('click', () => { pick.type = t; results(); $('plist').scrollTop = 0; }); $('ptypes').append(b);
});
function results() {
  const q = plain($('pq').value), a = pick.kind === 'a';
  const l = a ? ABILITIES.filter(([n, d]) => plain(n + ' ' + d).includes(q)) : MOVES.filter(m => (!pick.type || m[1] === pick.type) && plain(m[0]).includes(q));
  // 名前の先頭が合う物を上に、次に名前に入っている物、最後に効果だけ合う物
  const rank = x => { const at = plain(x[0]).indexOf(q); return at < 0 ? 2 : at ? 1 : 0; }; if (q) l.sort((x, y) => rank(x) - rank(y));
  for (const b of $('ptypes').children) b.setAttribute('aria-pressed', b.dataset.type === pick.type);
  $('pcount').textContent = l.length ? `${l.length}件` : '見つかりません。「自分で作る」で自由に作れます。';
  $('plist').replaceChildren(...l.map(x => {
    const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('small'); b.type = 'button'; n.textContent = x[0];
    s.textContent = a ? x[1] : `${x[1]}・${CLASSES[x[2]]}${x[3] ? '・' + powerText(x[3]) : ''}`; if (!a) b.style.borderLeft = `10px solid ${TYPES[x[1]]}`;
    b.append(n, s); b.onclick = () => choose(x); li.append(b); return li;
  }));
}
function choose(x) {
  const list = pick.kind === 'a' ? me.abilities : me.moves;
  if (list.some((y, i) => i !== pick.i && y[0] === x[0])) return toast(`「${x[0]}」は、もう選んでいます。`);
  list[pick.i] = [...x]; own[pick.kind][pick.i] = false; $('picker').close(); fill();
}
$('pq').addEventListener('input', results);
$('pclose').addEventListener('click', () => $('picker').close());
$('picker').addEventListener('click', e => { if (e.target === $('picker')) $('picker').close(); });
$('pown').addEventListener('click', () => {
  const { kind, i } = pick, typed = $('pq').value.trim().slice(0, 14); own[kind][i] = true;
  if (kind === 'a') me.abilities[i] = [typed, '']; else me.moves[i] = [typed, pick.type || me.types[0], '物', ''];
  $('picker').close(); fill(); $((kind === 'a' ? 'an' : 'mn') + i).focus();
});
for (const k of ['name', 'kind', 'memo']) $(k).addEventListener('input', e => { me[k] = e.target.value; draw(); });
$('type1').addEventListener('change', e => { me.types[0] = e.target.value; if (me.types[1] === me.types[0]) me.types[1] = ''; fill(); });
$('type2').addEventListener('change', e => { me.types[1] = e.target.value === me.types[0] ? '' : e.target.value; fill(); });
$('limit').addEventListener('change', e => { me.limit = +e.target.value; fit(); fill(); });
$('form').addEventListener('submit', e => e.preventDefault());

// 上限を超えていたら、比率を保って縮める
function fit() {
  if (!me.limit || sum() <= me.limit) return;
  const k = me.limit / sum(); me.stats = me.stats.map(v => Math.max(1, Math.floor(v * k)));
  for (let i = 0; sum() < me.limit; i = (i + 1) % 6) if (me.stats[i] < 255) me.stats[i]++;
  while (sum() > me.limit) me.stats[me.stats.indexOf(Math.max(...me.stats))]--;
}
$('random').addEventListener('click', () => {
  const goal = me.limit || 300 + Math.floor(Math.random() * 301), w = STATS.map(() => 0.35 + Math.random()), all = w.reduce((a, b) => a + b);
  me.stats = w.map(x => clampStat(goal * x / all));
  while (sum() > goal) me.stats[me.stats.indexOf(Math.max(...me.stats))]--;
  while (sum() < goal) me.stats[me.stats.indexOf(Math.min(...me.stats))]++;
  fill();
});

function fill() {
  for (const k of ['name', 'kind', 'memo']) if ($(k).value !== me[k]) $(k).value = me[k];
  $('type1').value = me.types[0]; $('type2').value = me.types[1]; $('limit').value = me.limit;
  me.stats.forEach((v, i) => { $('r' + i).value = v; $('n' + i).value = v; });
  $('sum').textContent = sum() + (me.limit ? `（あと${me.limit - sum()}）` : '');
  me.abilities.forEach(([n, d], i) => {
    if (n && known.get(n) !== d) own.a[i] = true;
    $('aw' + i).hidden = !own.a[i]; $('ad' + i).textContent = own.a[i] ? '' : d;
    if (own.a[i]) { $('an' + i).value = n; $('ae' + i).value = d; }
  });
  me.moves.forEach((m, i) => {
    if (m[0] && !isKnownMove(m)) own.m[i] = true;
    $('mw' + i).hidden = !own.m[i]; if (own.m[i]) ['mn', 'mt', 'mc', 'mp'].forEach((k, j) => { $(k + i).value = m[j]; }); $('mp' + i).disabled = m[2] === '変';
  });
  label();
  $('nophoto').hidden = !me.photo;
  draw();
}
async function load(d) {
  me = tidy(d); own.a = []; own.m = []; photoImg = null;
  if (me.photo) try { photoImg = await image(me.photo); } catch { me.photo = ''; }
  fit(); fill();
}
const image = src => new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ng; i.src = src; });
$('photo').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const url = URL.createObjectURL(f);
  try { // 真ん中を正方形に切り、小さくして持つ
    const im = await image(url), n = Math.min(im.width, im.height), c = document.createElement('canvas'); c.width = c.height = 520;
    c.getContext('2d').drawImage(im, (im.width - n) / 2, (im.height - n) / 2, n, n, 0, 0, 520, 520);
    me.photo = c.toDataURL('image/jpeg', 0.85); photoImg = await image(me.photo); fill();
  } catch { toast('この画像は開けませんでした。JPEGかPNGを選んでください。'); }
  URL.revokeObjectURL(url);
});
$('nophoto').addEventListener('click', () => { me.photo = ''; photoImg = null; fill(); });

// ---- カードの絵。画面に見えている物がそのまま画像になる ----
function draw() {
  const c = $('card'), g = c.getContext('2d'), W = c.width, H = c.height, c1 = TYPES[me.types[0]], c2 = TYPES[me.types[1]] || c1;
  const put = (t, x, y, size, o = {}) => { // 幅に収まるまで字を小さくする
    do g.font = `${o.bold ? 700 : 400} ${size}px ${FONT}`; while (o.max && g.measureText(t).width > o.max && --size > 14);
    g.fillStyle = o.color || '#1d2433'; g.textAlign = o.align || 'left'; g.fillText(t, x, y); return g.measureText(t).width;
  };
  const wrap = (t, x, y, size, max, lines) => { g.font = `400 ${size}px ${FONT}`; let l = '', n = 0; for (const ch of t) { if (g.measureText(l + ch).width > max) { put(l, x, y + n * size * 1.45, size); l = ''; if (++n >= lines) return; } l += ch; } put(l, x, y + n * size * 1.45, size); };
  const box = (x, y, w, h, r, color) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const chip = (t, x, y, size = 26) => { g.font = `700 ${size}px ${FONT}`; const w = g.measureText(t).width + size * 1.1; box(x, y, w, size * 1.65, 8, TYPES[t]); put(t, x + w / 2, y + size * 1.19, size, { bold: 1, color: '#fff', align: 'center' }); return w; };
  g.textBaseline = 'alphabetic';
  g.fillStyle = c1; g.fillRect(0, 0, W, H);
  g.fillStyle = c2; g.beginPath(); g.moveTo(W, 0); g.lineTo(W, H); g.lineTo(W * 0.25, H); g.closePath(); g.fill();
  box(30, 30, W - 60, H - 60, 22, '#fbfcfe');
  // 上：写真と名前
  g.save(); g.beginPath(); g.roundRect(60, 60, 260, 260, 18); g.clip();
  if (photoImg) g.drawImage(photoImg, 60, 60, 260, 260);
  else { g.fillStyle = c1; g.fillRect(60, 60, 260, 260); put([...me.name][0] || '？', 190, 240, 140, { bold: 1, color: '#fff', align: 'center' }); }
  g.restore();
  put(me.name || '名前', 350, 122, 60, { bold: 1, max: 485 });
  if (me.kind) put('分類：' + me.kind, 350, 166, 26, { max: 485, color: '#4b566a' });
  let x = 350; for (const t of me.types.filter(Boolean)) x += chip(t, x, 188, 30) + 12;
  wrap(me.memo, 350, 278, 23, 485, 4);
  // 中：六角形グラフ。並びは上から時計回り
  const cx = 265, cy = 560, R = 140, order = [0, 1, 2, 5, 4, 3], top = Math.max(150, ...me.stats);
  const pt = (k, r) => [cx + r * Math.sin(k * Math.PI / 3), cy - r * Math.cos(k * Math.PI / 3)];
  const poly = f => { g.beginPath(); for (let k = 0; k < 6; k++) g.lineTo(...pt(k, f(k))); g.closePath(); };
  poly(() => R); g.fillStyle = '#e6ebf2'; g.fill();
  g.strokeStyle = '#b9c2d0'; g.lineWidth = 2; for (const f of [1 / 3, 2 / 3, 1]) { poly(() => R * f); g.stroke(); }
  for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(...pt(k, R)); g.lineTo(...pt(k + 3, R)); g.stroke(); }
  poly(k => R * me.stats[order[k]] / top); g.globalAlpha = 0.72; g.fillStyle = c1; g.fill(); g.globalAlpha = 1; g.strokeStyle = c1; g.lineWidth = 4; g.stroke();
  order.forEach((s, k) => { const [px, py] = pt(k, R + 24); put(STATS[s], px, py + (k === 0 ? 0 : k === 3 ? 16 : 8), 22, { bold: 1, align: ['center', 'left', 'left', 'center', 'right', 'right'][k], max: 92 }); });
  // 中の右：数字と棒
  me.stats.forEach((v, i) => { const y = 402 + i * 50; put(STATS[i], 520, y + 24, 24); put(String(v), 696, y + 25, 28, { bold: 1, align: 'right' }); box(712, y + 6, 122, 18, 4, '#e6ebf2'); box(712, y + 6, Math.max(4, 122 * v / 255), 18, 4, c1); });
  put('合計', 520, 730, 26, { bold: 1 }); put(String(sum()), 696, 732, 38, { bold: 1, align: 'right' });
  // 下：特性、技、相性
  let y = 790; const line = () => { g.fillStyle = '#b9c2d0'; g.fillRect(60, y - 32, W - 120, 2); };
  line();
  me.abilities.forEach(([n, d], i) => { if (!n) return; put(SLOTS[i], 60, y + 12, 24, { bold: 1 }); put(n, 140, y + 14, 34, { bold: 1, max: 695 }); if (d) put(d, 140, y + 54, 24, { max: 695 }); });
  y = 908; line();
  me.moves.forEach(([n, t, k, p], i) => {
    const x = 60 + (i % 2) * 395, by = y - 12 + (i >> 1) * 84; box(x, by, 385, 72, 10, n ? TYPES[t] : '#e6ebf2');
    if (!n) return put('―', x + 192, by + 46, 26, { align: 'center', color: '#7d899c' });
    put(n, x + 16, by + 33, 27, { bold: 1, color: '#fff', max: 353 });
    put(`${t}　${CLASSES[k]}${p ? '　' + powerText(p) : ''}`, x + 16, by + 60, 20, { color: '#fff', max: 353 });
  });
  y = 1102; line();
  const m = matchups(me.types), name = { 4: '×4', 2: '×2', 0.5: '½', 0.25: '¼', 0: '' };
  const row = (label, l) => { // 右端まで来たら折り返す
    put(label, 60, y + 23, 22, { bold: 1 }); let x = 140; const s = 19; if (!l.length) put('なし', x, y + 23, 22);
    for (const [t, e] of l) {
      g.font = `700 ${s}px ${FONT}`; const w = g.measureText(t).width + s * 1.1, all = w + (name[e] ? 34 : 6);
      if (x + all > W - 56) { x = 140; y += 39; }
      chip(t, x, y, s); put(name[e], x + w + 4, y + 23, 18, { bold: 1 }); x += all + 4;
    }
    y += 43;
  };
  row('弱点', m.weak); row('強い', m.resist); row('無効', m.none);
}

// ---- 出力 ----
const share = () => { const { photo, ...d } = me; return d; };
export const encode = d => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(d)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const decode = s => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
export function asText() {
  const m = matchups(me.types), l = a => a.map(([t, e]) => t + (e === 4 ? '(4倍)' : e === 0.25 ? '(1/4)' : '')).join('・') || 'なし';
  return [`【${me.name || '名前'}】${me.kind ? '分類：' + me.kind : ''}`, `タイプ：${me.types.filter(Boolean).join('・')}`, STATS.map((n, i) => `${n} ${me.stats[i]}`).join(' / '), `合計 ${sum()}`,
    ...me.abilities.flatMap(([n, d], i) => (n ? [`${SLOTS[i]}：${n}${d ? `（${d}）` : ''}`] : [])), ...me.moves.filter(v => v[0]).map(([n, t, k, p]) => `技：${n}（${t}・${CLASSES[k]}${p ? '・' + powerText(p) : ''}）`), `弱点：${l(m.weak)}`, `強い：${l(m.resist)}`, `無効：${l(m.none)}`, ...(me.memo ? [me.memo] : [])].join('\n');
}
async function copy(t, ok) { try { await navigator.clipboard.writeText(t); toast(ok); } catch { prompt('ここからコピーしてください', t); } }
$('png').addEventListener('click', () => $('card').toBlob(async b => {
  const file = new File([b], `${(me.name || 'card').replace(/[\\/:*?"<>|]/g, '_')}.png`, { type: 'image/png' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('画像を保存しました。');
}, 'image/png'));
$('text').addEventListener('click', () => copy(asText(), '文章をコピーしました。'));
$('link').addEventListener('click', () => copy(`${location.origin}${location.pathname}#d=${encode(share())}`, 'リンクをコピーしました。'));

// ---- この端末に保存 ----
const KEY = 'jibun-maker';
const people = () => { try { const l = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(l) ? l.map(tidy) : []; } catch { return []; } };
const keep = l => { try { localStorage.setItem(KEY, JSON.stringify(l)); return true; } catch { toast('保存できませんでした。だれかを消してから試してください。'); return false; } };
function roster() {
  const l = people(); $('people').hidden = !l.length; $('roster').replaceChildren(...l.map(p => {
    const s = document.createElement('span'), a = document.createElement('button'), b = document.createElement('button'); s.className = 'person'; a.type = b.type = 'button';
    a.textContent = p.name; a.onclick = () => load(p); b.textContent = '消す'; b.setAttribute('aria-label', p.name + 'を消す');
    b.onclick = () => { if (confirm(`${p.name}の保存を消しますか？`)) { keep(people().filter(q => q.name !== p.name)); roster(); } };
    s.append(a, b); return s;
  }), Object.assign(document.createElement('button'), { type: 'button', textContent: '新しく作る', onclick: () => load(null) }));
}
$('save').addEventListener('click', () => {
  if (!me.name.trim()) { toast('先に名前を入れてください。'); return $('name').focus(); }
  const l = people(), i = l.findIndex(p => p.name === me.name); if (i >= 0) l[i] = me; else l.push(me);
  if (keep(l)) { roster(); toast(`${me.name}を保存しました。`); }
});

roster();
const read = () => { const m = location.hash.match(/^#d=([\w-]+)$/); if (!m) return null; try { return decode(m[1]); } catch { toast('リンクの中身を読めませんでした。'); return null; } };
await load(read());
addEventListener('hashchange', () => { const d = read(); if (d) load(d); });
document.fonts?.ready.then(draw);
