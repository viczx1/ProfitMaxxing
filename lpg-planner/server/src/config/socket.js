const { CHANNELS } = require('./redis');

let ioInstance = null;
let pubInstance = null;
let subInstance = null;

function initSocket(server, pub, sub) {
  const { Server } = require('socket.io');

  const rawOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowedOrigins = new Set(rawOrigins);
  for (const o of rawOrigins) {
    if (o.includes('localhost')) allowedOrigins.add(o.replace('localhost', '127.0.0.1'));
    if (o.includes('127.0.0.1')) allowedOrigins.add(o.replace('127.0.0.1', 'localhost'));
  }

  const io = new Server(server, {
    cors: {
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.has(origin) || process.env.NODE_ENV !== 'production') {
          return cb(null, true);
        }
        return cb(new Error('Not allowed by CORS'));
      },
      credentials: true,
    },
    pingTimeout: 60000,
    pingInterval: 25000,
    transports: ['websocket', 'polling'],
  });

  // Helper to parse cookies from handshake header
  function parseCookie(cookieHeader, name) {
    if (!cookieHeader) return null;
    const parts = cookieHeader.split(';');
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const key = part.slice(0, idx).trim();
      if (key === name) {
        return decodeURIComponent(part.slice(idx + 1).trim());
      }
    }
    return null;
  }

  // Auth middleware for socket connections (supports httpOnly cookie OR bearer token)
  io.use((socket, next) => {
    const cookieToken = parseCookie(socket.handshake.headers['cookie'], 'access_token');
    const token = socket.handshake.auth?.token || socket.handshake.headers['authorization'] || cookieToken;
    if (!token) {
      return next(new Error('Authentication required'));
    }
    try {
      const jwt = require('jsonwebtoken');
      const cleanToken = String(token).replace(/^Bearer\s+/i, '');
      const decoded = jwt.verify(cleanToken, process.env.JWT_SECRET || 'dev-secret-change-me');
      socket.userId = decoded.userId;
      socket.username = decoded.username;
      next();
    } catch (err) {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id} (user: ${socket.username})`);
    socket.join('org:lpg');

    socket.on('disconnect', () => {
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });

  // Subscribe to Redis/in-memory channels for cross-instance broadcast
  sub.setMessageHandler((channel, message) => {
    try {
      const data = JSON.parse(message);
      io.to('org:lpg').emit(channel, data);
    } catch (err) {
      console.error('Pub/sub message parse error:', err.message);
    }
  });

  // Subscribe to all channels
  sub.subscribe(CHANNELS.PLAN_UPDATED, CHANNELS.LEG_UPDATED, CHANNELS.SETTINGS_UPDATED, CHANNELS.MASTER_DATA_CHANGED);

  ioInstance = io;
  pubInstance = pub;
  subInstance = sub;

  return io;
}

function getIo() {
  if (!ioInstance) throw new Error('Socket.io not initialized');
  return ioInstance;
}

function getPub() {
  return pubInstance;
}

module.exports = { initSocket, getIo, getPub };
