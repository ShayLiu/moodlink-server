const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const rooms = new Map();

function generateCode() {
  let code;
  do {
    code = String(Math.floor(100000 + Math.random() * 900000));
  } while (rooms.has(code));
  return code;
}

function broadcast(room, message, exclude) {
  for (const client of room) {
    if (client !== exclude && client.readyState === 1) {
      client.send(JSON.stringify(message));
    }
  }
}

const wss = new WebSocketServer({ port: PORT });

wss.on('connection', (ws) => {
  ws.roomCode = null;
  ws.isAlive = true;

  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === 'create_room') {
      const code = generateCode();
      rooms.set(code, new Set([ws]));
      ws.roomCode = code;
      ws.send(JSON.stringify({ type: 'room_created', code }));
    }

    else if (msg.type === 'join_room') {
      const code = String(msg.code);
      const room = rooms.get(code);
      if (!room) {
        ws.send(JSON.stringify({ type: 'error', message: '房间不存在' }));
        return;
      }
      if (room.size >= 2) {
        ws.send(JSON.stringify({ type: 'error', message: '房间已满' }));
        return;
      }
      room.add(ws);
      ws.roomCode = code;
      ws.send(JSON.stringify({ type: 'room_joined', code, members: room.size }));
      broadcast(room, { type: 'partner_joined' }, ws);
    }

    else if (msg.type === 'emotion') {
      if (!ws.roomCode) return;
      const room = rooms.get(ws.roomCode);
      if (!room) return;
      broadcast(room, { type: 'emotion', emotion: msg.emotion }, ws);
    }

    else if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong' }));
    }
  });

  ws.on('close', () => {
    if (!ws.roomCode) return;
    const room = rooms.get(ws.roomCode);
    if (!room) return;
    room.delete(ws);
    broadcast(room, { type: 'partner_disconnected' });
    if (room.size === 0) rooms.delete(ws.roomCode);
  });
});

// Heartbeat: detect broken connections
const heartbeat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on('close', () => clearInterval(heartbeat));

console.log(`MoodLink server running on port ${PORT}`);
