// PeerJS を使ったルーム通信（ゲームA・Bで共通）。
// ホストのブラウザがゲームの「正」を持ち、参加者はホストに直接つながる。
// Peer はページで読み込む peerjs.min.js のグローバル。

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode(len = 4) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

export function normalizeCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// ホストとしてルームを作る。
// handlers: { onMessage(connId, msg), onClose(connId) }
// wantCode: 前と同じ番号で開き直すとき（前の接続が片付くまで少し待って試し直す）
export function hostRoom(prefix, handlers, wantCode = '') {
  return new Promise((resolve, reject) => {
    let tries = 0;
    const attempt = () => {
      const code = wantCode || randomCode();
      const peer = new Peer(prefix + code);
      const conns = new Map();
      let opened = false;
      peer.on('open', () => {
        opened = true;
        resolve({
          code,
          send(connId, msg) {
            const c = conns.get(connId);
            if (c && c.open) c.send(msg);
          },
          close() { peer.destroy(); },
        });
      });
      peer.on('connection', conn => {
        conn.on('open', () => conns.set(conn.connectionId, conn));
        conn.on('data', d => handlers.onMessage(conn.connectionId, d));
        conn.on('close', () => { conns.delete(conn.connectionId); handlers.onClose(conn.connectionId); });
        conn.on('error', () => {});
      });
      peer.on('disconnected', () => { if (opened && !peer.destroyed) peer.reconnect(); });
      peer.on('error', err => {
        if (!opened && err.type === 'unavailable-id' && tries++ < (wantCode ? 20 : 5)) { peer.destroy(); setTimeout(attempt, wantCode ? 3000 : 0); }
        else if (!opened) reject(err);
      });
    };
    attempt();
  });
}

// 参加者としてルームにつなぐ。
// handlers: { onMessage(msg), onClose() }
export function joinRoom(prefix, code, handlers) {
  return new Promise((resolve, reject) => {
    const peer = new Peer();
    let done = false;
    const fail = err => { if (!done) { done = true; peer.destroy(); reject(err); } };
    const timer = setTimeout(() => fail(new Error('timeout')), 12000);
    peer.on('open', () => {
      const conn = peer.connect(prefix + code, { reliable: true });
      conn.on('open', () => {
        done = true; clearTimeout(timer);
        resolve({
          send(msg) { if (conn.open) conn.send(msg); },
          close() { peer.destroy(); },
        });
      });
      conn.on('data', d => handlers.onMessage(d));
      conn.on('close', () => handlers.onClose());
      conn.on('error', fail);
    });
    peer.on('error', err => {
      if (!done) { clearTimeout(timer); fail(err); }
      else if (err.type === 'peer-unavailable' || err.type === 'network') handlers.onClose();
    });
  });
}
