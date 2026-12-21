require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const path = require('path');

const { initDb, closeDb, query, pool, standbyPools } = require('./src/config/db');
const { pub, sub } = require('./src/config/redis');
const { initSocket } = require('./src/config/socket');

const authRoutes = require('./src/routes/auth');
const usersRoutes = require('./src/routes/users');
const settingsRoutes = require('./src/routes/settings');
const clientsRoutes = require('./src/routes/clients');
const locationsRoutes = require('./src/routes/locations');
const billingLanesRoutes = require('./src/routes/billingLanes');
const routesRoutes = require('./src/routes/routes');
const plansRoutes = require('./src/routes/plans');
const calculationsRoutes = require('./src/routes/calculations');
const auditRoutes = require('./src/routes/audit');
const plannerRoutes = require('./src/routes/planner');
const { initPlannerSchema } = require('./src/services/plannerStore');

const { errorHandler } = require('./src/middleware/errorHandler');
const { authMiddleware } = require('./src/middleware/auth');

const app = express();
const server = http.createServer(app);
const io = initSocket(server, pub, sub);

// Security middleware
app.use(helmet());
app.use(helmet.crossOriginResourcePolicy({ policy: 'cross-origin' }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
app.use(cookieParser());

// CORS - restrict to configured frontend origins (supports comma-separated list & localhost/127.0.0.1 dev pair)
const rawOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const allowedOrigins = new Set(rawOrigins);
for (const o of rawOrigins) {
  if (o.includes('localhost')) allowedOrigins.add(o.replace('localhost', '127.0.0.1'));
  if (o.includes('127.0.0.1')) allowedOrigins.add(o.replace('127.0.0.1', 'localhost'));
}
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.has(origin) || process.env.NODE_ENV !== 'production') {
      return cb(null, true);
    }
    return cb(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Rate limiting
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/health',
  message: { error: 'Too many requests, please try again later.' },
});
app.use(globalLimiter);

// Snake_case → camelCase conversion for all JSON responses
const { toCamelCase } = require('./src/lib/camelcase');
app.use((req, res, next) => {
  const originalJson = res.json;
  res.json = function (data) {
    return originalJson.call(this, toCamelCase(data));
  };
  next();
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API routes
app.use('/api/planner', plannerRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/users', authMiddleware, usersRoutes);
app.use('/api/settings', authMiddleware, settingsRoutes);
app.use('/api/clients', authMiddleware, clientsRoutes);
app.use('/api/locations', authMiddleware, locationsRoutes);
app.use('/api/billing-lanes', authMiddleware, billingLanesRoutes);
app.use('/api/routes', authMiddleware, routesRoutes);
app.use('/api/plans', authMiddleware, plansRoutes);
app.use('/api/calculations', authMiddleware, calculationsRoutes);
app.use('/api/audit', authMiddleware, auditRoutes);

// 404
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Global error handler
app.use(errorHandler);

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, shutting down...');
  try { await pub.quit(); } catch (e) {}
  closeDb();
  server.close(() => process.exit(0));
});

process.on('SIGINT', async () => {
  console.log('SIGINT received, shutting down...');
  try { await pub.quit(); } catch (e) {}
  closeDb();
  server.close(() => process.exit(0));
});

const PORT = process.env.PORT || 4000;
try {
  initDb();
  initPlannerSchema();
  server.listen(PORT, () => {
    console.log(`LPG Planner server running on port ${PORT}`);
  });
} catch (err) {
  console.error('Failed to initialize database:', err);
  process.exit(1);
}

module.exports = { app, server, io };
