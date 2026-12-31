const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, online: clients.size, rooms: rooms.size }));
    return;
  }

  let filePath = urlPath === '/' ? path.join(PUBLIC_DIR, 'index.html') : path.join(PUBLIC_DIR, decodeURIComponent(urlPath));
  filePath = path.resolve(filePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

// ---- Real-time PvP WebSocket layer ----
const wss = new WebSocketServer({ server });
const clients = new Map(); // id -> client state
const rooms = new Map();   // code -> room state
const matchQueue = [];     // array of client ids

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TRACK_ORDER = ['shinewood', 'pier', 'canyon', 'docks'];

function generateCode() {
  for (let i = 0; i < 40; i++) {
    let code = '';
    for (let j = 0; j < 4; j++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

function send(ws, msg) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastOnlineCount() {
  const payload = JSON.stringify({ type: 'online_count', count: clients.size });
  for (const c of clients.values()) {
    if (c.ws.readyState === 1) c.ws.send(payload);
  }
}

function sanitizeName(name) {
  const clean = String(name || 'Racer').trim().replace(/[^\w\s-]/g, '').slice(0, 16);
  return clean || 'Racer';
}

function sanitizeLoadout(msg) {
  return {
    name: sanitizeName(msg.name),
    carId: String(msg.carId || 'bug').slice(0, 20),
    level: Math.max(1, Math.min(8, Number(msg.level) || 1)),
    color: /^#[0-9a-fA-F]{6}$/.test(msg.color || '') ? msg.color : '#ff6b1a',
    trophies: Math.max(0, Math.min(99999, Number(msg.trophies) || 0)),
  };
}

function sanitizeTrack(trackId) {
  return TRACK_ORDER.includes(trackId) ? trackId : 'shinewood';
}

function removeFromQueue(id) {
  const idx = matchQueue.indexOf(id);
  if (idx !== -1) matchQueue.splice(idx, 1);
}

function roomPlayerSnapshot(c) {
  return {
    id: c.id,
    name: c.loadout.name,
    carId: c.loadout.carId,
    level: c.loadout.level,
    color: c.loadout.color,
    trophies: c.loadout.trophies,
    ready: Boolean(c.ready),
    rematch: Boolean(c.rematch),
  };
}

function getOpponent(room, clientId) {
  const oppId = room.players.find((pid) => pid !== clientId);
  return oppId ? clients.get(oppId) : null;
}

function notifyRoomUpdate(room) {
  const players = room.players.map((pid) => clients.get(pid)).filter(Boolean).map(roomPlayerSnapshot);
  for (const pid of room.players) {
    const c = clients.get(pid);
    if (c) {
      send(c.ws, {
        type: 'room_update',
        code: room.code,
        trackId: room.trackId,
        hostId: room.hostId,
        state: room.state,
        players,
      });
    }
  }
}

function clearRoomTimers(room) {
  if (room.finishTimeout) {
    clearTimeout(room.finishTimeout);
    room.finishTimeout = null;
  }
}

function leaveRoom(client, silent = false) {
  removeFromQueue(client.id);
  const code = client.roomCode;
  if (!code) return;
  client.roomCode = null;
  client.ready = false;
  client.rematch = false;

  const room = rooms.get(code);
  if (!room) return;

  room.players = room.players.filter((pid) => pid !== client.id);
  if (room.players.length === 0) {
    clearRoomTimers(room);
    rooms.delete(code);
    return;
  }

  const remaining = clients.get(room.players[0]);
  clearRoomTimers(room);
  room.state = 'waiting';
  room.results = {};
  room.hostId = remaining ? remaining.id : room.players[0];
  if (remaining) {
    remaining.ready = false;
    remaining.rematch = false;
    if (!silent) {
      send(remaining.ws, { type: 'opponent_left', name: client.loadout.name });
    }
    notifyRoomUpdate(room);
  }
}

function startRaceCountdown(room) {
  clearRoomTimers(room);
  room.state = 'countdown';
  room.results = {};
  for (const pid of room.players) {
    const c = clients.get(pid);
    if (c) {
      c.ready = false;
      c.rematch = false;
    }
  }
  const serverNow = Date.now();
  // 3.6s total countdown: 0.6s sync buffer + READY (0.7s) + 3 (0.7s) + 2 (0.7s) + 1 (0.7s) -> GO!
  const goAt = serverNow + 3600;
  room.goAt = goAt;
  room.players.forEach((pid, laneIdx) => {
    const c = clients.get(pid);
    if (!c) return;
    const opp = getOpponent(room, pid);
    send(c.ws, {
      type: 'race_countdown',
      code: room.code,
      trackId: room.trackId,
      lane: laneIdx, // 0 = left, 1 = right
      serverNow,
      goAt,
      opponent: opp ? roomPlayerSnapshot(opp) : null,
    });
  });
}

function finalizeRoomRace(room) {
  if (room.state === 'finished') return;
  clearRoomTimers(room);
  room.state = 'finished';

  const entries = Object.entries(room.results);
  let winnerId = null;
  if (entries.length === 1) {
    winnerId = entries[0][0];
  } else if (entries.length >= 2) {
    entries.sort((a, b) => a[1].finishTime - b[1].finishTime);
    winnerId = entries[0][1].finishTime === entries[1][1].finishTime ? 'tie' : entries[0][0];
  }

  for (const pid of room.players) {
    const c = clients.get(pid);
    if (c) {
      send(c.ws, {
        type: 'race_result',
        winnerId,
        results: room.results,
      });
    }
  }
}

function tryMatchmake() {
  while (matchQueue.length >= 2) {
    const idA = matchQueue.shift();
    const clientA = clients.get(idA);
    if (!clientA || clientA.roomCode) continue;

    // Prefer closest trophy count among queued racers
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < matchQueue.length; i++) {
      const cand = clients.get(matchQueue[i]);
      if (!cand || cand.roomCode) continue;
      const diff = Math.abs(cand.loadout.trophies - clientA.loadout.trophies);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    const [idB] = matchQueue.splice(bestIdx, 1);
    const clientB = clients.get(idB);
    if (!clientB || clientB.roomCode) {
      matchQueue.unshift(idA);
      break;
    }

    const code = generateCode();
    const idxA = TRACK_ORDER.indexOf(clientA.preferredTrack);
    const idxB = TRACK_ORDER.indexOf(clientB.preferredTrack);
    const trackId = TRACK_ORDER[Math.max(0, Math.min(idxA < 0 ? 0 : idxA, idxB < 0 ? 0 : idxB))];

    const room = {
      code,
      hostId: clientA.id,
      trackId,
      players: [clientA.id, clientB.id],
      state: 'waiting',
      results: {},
      isQuickMatch: true,
      finishTimeout: null,
    };
    rooms.set(code, room);
    clientA.roomCode = code;
    clientB.roomCode = code;
    clientA.ready = true;
    clientB.ready = true;

    notifyRoomUpdate(room);
    // Slight pause so players see opponent preview card before countdown begins
    setTimeout(() => {
      if (rooms.get(code) === room && room.players.length === 2 && room.state === 'waiting') {
        startRaceCountdown(room);
      }
    }, 900);
  }
}

wss.on('connection', (ws) => {
  const id = crypto.randomBytes(6).toString('hex');
  const client = {
    id,
    ws,
    alive: true,
    roomCode: null,
    ready: false,
    rematch: false,
    preferredTrack: 'shinewood',
    loadout: sanitizeLoadout({}),
  };
  clients.set(id, client);

  send(ws, { type: 'welcome', playerId: id, serverNow: Date.now(), onlineCount: clients.size });
  broadcastOnlineCount();

  ws.on('pong', () => {
    client.alive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    switch (msg.type) {
      case 'ping':
        send(ws, { type: 'pong', t: msg.t, serverNow: Date.now() });
        break;

      case 'hello':
      case 'update_loadout':
        client.loadout = sanitizeLoadout(msg);
        if (msg.trackId) client.preferredTrack = sanitizeTrack(msg.trackId);
        if (client.roomCode) {
          const room = rooms.get(client.roomCode);
          if (room) {
            if (msg.trackId && room.hostId === client.id && room.state === 'waiting') {
              room.trackId = sanitizeTrack(msg.trackId);
            }
            notifyRoomUpdate(room);
          }
        }
        break;

      case 'find_match':
        leaveRoom(client, true);
        client.loadout = sanitizeLoadout(msg);
        client.preferredTrack = sanitizeTrack(msg.trackId);
        removeFromQueue(client.id);
        matchQueue.push(client.id);
        send(ws, { type: 'searching' });
        tryMatchmake();
        break;

      case 'cancel_match':
        removeFromQueue(client.id);
        send(ws, { type: 'search_cancelled' });
        break;

      case 'create_room': {
        leaveRoom(client, true);
        client.loadout = sanitizeLoadout(msg);
        const code = generateCode();
        const trackId = sanitizeTrack(msg.trackId);
        const room = {
          code,
          hostId: client.id,
          trackId,
          players: [client.id],
          state: 'waiting',
          results: {},
          isQuickMatch: false,
          finishTimeout: null,
        };
        rooms.set(code, room);
        client.roomCode = code;
        client.ready = false;
        send(ws, { type: 'room_created', code, trackId });
        notifyRoomUpdate(room);
        break;
      }

      case 'join_room': {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          send(ws, { type: 'room_error', message: `Room "${code}" not found.` });
          break;
        }
        if (room.players.length >= 2) {
          send(ws, { type: 'room_error', message: `Room "${code}" is full.` });
          break;
        }
        leaveRoom(client, true);
        client.loadout = sanitizeLoadout(msg);
        client.roomCode = code;
        client.ready = false;
        room.players.push(client.id);
        notifyRoomUpdate(room);
        break;
      }

      case 'set_ready': {
        const room = rooms.get(client.roomCode);
        if (!room || room.state !== 'waiting') break;
        client.ready = Boolean(msg.ready);
        notifyRoomUpdate(room);
        if (room.players.length === 2) {
          const bothReady = room.players.every((pid) => {
            const c = clients.get(pid);
            return c && c.ready;
          });
          if (bothReady) startRaceCountdown(room);
        }
        break;
      }

      case 'telemetry': {
        const room = rooms.get(client.roomCode);
        if (!room) break;
        if (room.state === 'countdown') room.state = 'racing';
        const opp = getOpponent(room, client.id);
        if (opp) {
          send(opp.ws, {
            type: 'opp_telemetry',
            x: Number(msg.x) || 0,
            v: Number(msg.v) || 0,
            rpm: Number(msg.rpm) || 0,
            gear: Number(msg.gear) || 1,
            wheelie: Number(msg.wheelie) || 0,
            nitro: Boolean(msg.nitro),
            elapsed: Number(msg.elapsed) || 0,
          });
        }
        break;
      }

      case 'finished': {
        const room = rooms.get(client.roomCode);
        if (!room || room.state === 'finished') break;
        if (!room.results[client.id]) {
          room.results[client.id] = {
            finishTime: Math.max(2, Number(msg.finishTime) || 99),
            topSpeed: Number(msg.topSpeed) || 0,
            reactionTime: Number(msg.reactionTime) || 0,
            perfectShifts: Number(msg.perfectShifts) || 0,
            wheelieDist: Number(msg.wheelieDist) || 0,
          };
        }
        const opp = getOpponent(room, client.id);
        if (opp) {
          send(opp.ws, { type: 'opp_finished', result: room.results[client.id] });
        }
        if (Object.keys(room.results).length >= room.players.length) {
          finalizeRoomRace(room);
        } else if (!room.finishTimeout) {
          room.finishTimeout = setTimeout(() => finalizeRoomRace(room), 6500);
        }
        break;
      }

      case 'rematch': {
        const room = rooms.get(client.roomCode);
        if (!room || room.players.length < 2) break;
        client.rematch = true;
        notifyRoomUpdate(room);
        const both = room.players.every((pid) => {
          const c = clients.get(pid);
          return c && c.rematch;
        });
        if (both) startRaceCountdown(room);
        break;
      }

      case 'leave_room':
        leaveRoom(client, false);
        break;
    }
  });

  ws.on('close', () => {
    leaveRoom(client, false);
    clients.delete(id);
    broadcastOnlineCount();
  });
});

// Ping sweep to drop stale connections
setInterval(() => {
  for (const c of clients.values()) {
    if (!c.alive) {
      c.ws.terminate();
      continue;
    }
    c.alive = false;
    c.ws.ping();
  }
}, 25000);

function getLanUrls(port) {
  const urls = [];
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n=== DRAG CLASH WEB SERVER ===`);
  console.log(`Local: http://localhost:${PORT}`);
  const lans = getLanUrls(PORT);
  for (const u of lans) console.log(`LAN:   ${u}`);
  console.log(`Open the link above in Chrome/Edge to play AI or PvP!\n`);
});
