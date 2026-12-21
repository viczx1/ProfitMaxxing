# LPG Transportation Trip Planner

A complete, secure, real-time LPG trip-planning and net-contribution calculator built with:

- **Frontend:** React + Tailwind CSS + Framer Motion + Lucide icons (dark mode, custom fonts)
- **Middleware:** Node.js + Express + Socket.io (WebSocket live sync)
- **Database:** PostgreSQL primary + 2 hot standby replicas + Redis cache/pub-sub
- **Security:** Helmet, CORS, rate limiting, bcrypt, HttpOnly JWT cookies, Zod validation, parameterized queries

## Features

- Manual data entry only — no GPS, no APIs, no Excel
- 10 users, single organisation, identical read/write access
- Plan builder with loaded/empty legs, KM-based and flat-rate billing
- Live net-contribution calculation synced across all users via WebSocket + Redis
- Dashboard with plan comparison and best-plan indicator
- Master data: Clients, Locations, Billing Lanes, Routes, Settings
- Audit log of all changes
- Dark-mode UI, accessible components, Framer Motion transitions

## Folder Structure

```
lpg-planner/
├── server/            # Node.js middleware
│   ├── index.js       # Entry point
│   ├── src/
│   │   ├── config/    # DB (primary + standbys), Redis, Socket.io
│   │   ├── middleware/# Auth, error handling
│   │   ├── routes/    # REST API endpoints
│   │   └── services/  # Calculation engine, sync service
│   ├── migrations/    # PostgreSQL schema
│   ├── .env.example
│   └── package.json
├── client/            # React frontend
│   ├── src/
│   │   ├── components/layout/   # Navbar, TopBar
│   │   ├── context/             # Theme, Auth, Socket
│   │   ├── lib/                 # API, validations, calculations
│   │   ├── pages/               # All pages
│   │   ├── App.jsx
│   │   └── index.css
│   ├── index.html
│   ├── tailwind.config.js
│   └── package.json
└── README.md
```

## Prerequisites

- Node.js 18+
- PostgreSQL 14+ (primary) + 2 streaming-replica standbys (ports 5432, 5433, 5434)
- Redis 7+
- A modern browser

## Quick Start

### 1. Database

Create the primary database and two standby replicas. PostgreSQL streaming replication keeps the standbys in sync for crash recovery and failover.

```sql
CREATE DATABASE lpg_planner;
```

### 2. Server

```bash
cd lpg-planner/server
cp .env.example .env
# edit .env with your DB/Redis credentials
npm install
npm run migrate     # creates schema + default admin user
npm run dev         # starts on http://localhost:4000
```

Default admin: username `admin`, password `Admin123!` (change on first login).

### 3. Client

```bash
cd lpg-planner/client
npm install
npm run dev         # starts on http://localhost:5173
```

Open `http://localhost:5173` and log in.

## Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `DB_PRIMARY_HOST` | `localhost` | Primary Postgres host |
| `DB_PRIMARY_PORT` | `5432` | Primary Postgres port |
| `DB_STANDBY1_HOST/PORT` | `localhost:5433` | First standby |
| `DB_STANDBY2_HOST/PORT` | `localhost:5434` | Second standby |
| `REDIS_HOST/PORT` | `localhost:6379` | Redis cache + pub/sub |
| `JWT_SECRET` | — | Access token secret (change in production) |
| `REFRESH_SECRET` | — | Refresh token secret (change in production) |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | CORS origin |
| `NODE_ENV` | `development` | `production` enables secure cookies |

## Security Design

- All database queries use parameterized statements (no string concatenation)
- Passwords hashed with bcrypt (10 rounds)
- JWT access tokens in HttpOnly Secure SameSite cookies; refresh tokens rotated
- Helmet security headers, CORS restricted to frontend origin, rate limiting on auth and global routes
- Zod validation on every request body
- Row-level visibility: all data is organisation-scoped (single org, 10 users)

## Crash & Corruption Resistance

- Primary PostgreSQL with streaming WAL replication to two standby databases
- Point-in-time recovery (PITR) recommended via `pg_basebackup` + WAL archiving
- Connection pool with timeouts and slow-query logging
- Graceful shutdown on SIGTERM/SIGINT closes DB and Redis cleanly

## Calculation Rules (per spec)

- **Actual KM** drives diesel, mileage, and loaded/empty distance
- **Billing KM** drives freight revenue and driver bonus
- Loaded freight: `capacity × billing KM × rate` (KM-based) or fixed flat rate
- Empty movements: zero freight revenue, zero driver bonus
- Driver salary: `monthly salary ÷ salary divisor × total plan days`
- Driver bonus: `loaded billing KM × bonus rate`
- Net contribution = total freight revenue − total expenses
- Recalculations broadcast to all connected users in real time
