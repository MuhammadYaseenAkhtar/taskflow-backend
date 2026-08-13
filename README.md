# TaskFlow Backend

<p align="center">
  <a href="https://github.com/MuhammadYaseenAkhtar/taskflow-backend/actions">
    <img src="https://img.shields.io/badge/CI-passing-brightgreen?style=flat-square" alt="CI">
  </a>
  <a href="https://github.com/MuhammadYaseenAkhtar/taskflow-backend">
    <img src="https://img.shields.io/badge/tests-923%20passing-brightgreen?style=flat-square" alt="Tests">
  </a>
  <a href="https://www.typescriptlang.org/">
    <img src="https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square&logo=typescript" alt="TypeScript">
  </a>
  <a href="https://nodejs.org/">
    <img src="https://img.shields.io/badge/Node.js-24-339933?style=flat-square&logo=nodedotjs" alt="Node.js">
  </a>
  <a href="https://opensource.org/licenses/ISC">
    <img src="https://img.shields.io/badge/license-ISC-blue?style=flat-square" alt="License">
  </a>
  <a href="https://taskflow-api-3574.onrender.com/api/v1/docs">
    <img src="https://img.shields.io/badge/API%20Docs-Swagger-85EA2D?style=flat-square&logo=swagger" alt="Swagger">
  </a>
</p>

> **🔗 Live Demo:** [taskflow-yaseen.vercel.app](https://taskflow-yaseen.vercel.app) — log in with `yaseen@taskflow.dev` / `password123`

Multi-tenant task management API for small teams. Users create workspaces, invite members, organize projects, assign tasks, and track progress — with role-based access control at every level.

### 🌐 Deployments

| Service | URL |
|---|---|
| Frontend (Vercel) | [taskflow-yaseen.vercel.app](https://taskflow-yaseen.vercel.app) |
| Backend API (Render) | [taskflow-api-3574.onrender.com](https://taskflow-api-3574.onrender.com) |
| Database | Neon PostgreSQL (Singapore) |

---

- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [API Overview](#api-overview)
- [Database](#database)
- [Design Decisions](#design-decisions)
- [Getting Started](#getting-started)
- [Testing](#testing)
- [License](#license)

---

## Tech Stack

| Layer | Choice |
|-------|--------|
| Runtime | Node.js 24 |
| Language | TypeScript 6 (strict mode) |
| Framework | Express 5 |
| ORM | Prisma 7 |
| Database | PostgreSQL 17 |
| Validation | Zod 4 |
| Auth | JWT (access + refresh tokens with rotation) |
| Logging | Pino (structured JSON) |
| Email | Resend (transactional invites) |
| Testing | Vitest + Supertest |

**Why these choices:** Prisma gives us a declarative schema as the single source of truth, auto-generated types that stay in sync with migrations, and a type-safe query client — which eliminates an entire class of runtime errors. The tradeoff is the Prisma engine binary (~40MB) and occasionally falling back to raw SQL for complex aggregations, but for a CRUD-heavy API, the productivity gain is significant. PostgreSQL was chosen for its MVCC concurrency model, JSONB support, partial indexes for soft-delete filtering, and CTEs for reporting queries.

---

## Architecture

### Full-Stack Deployment

```
 ┌──────────────────────┐      ┌──────────────────────┐      ┌──────────────────────┐
 │                      │      │                      │      │                      │
 │   Browser (SPA)      │─────▶│   Vercel Edge         │─────▶│   Render (API)       │
 │                      │      │   (rewrite proxy)     │      │                      │
 │   taskflow-yaseen    │      │   /api/* → Render     │      │   taskflow-api-3574   │
 │   .vercel.app        │      │                      │      │   .onrender.com      │
 │                      │      │                      │      │                      │
 └──────────────────────┘      └──────────────────────┘      └──────────┬───────────┘
                                                                        │
                                                                        │ Prisma
                                                                        ▼
                                                                ┌──────────────────┐
                                                                │                  │
                                                                │   Neon           │
                                                                │   PostgreSQL 17  │
                                                                │   (Singapore)    │
                                                                │                  │
                                                                └──────────────────┘
```

The SPA sends all API requests to its own domain (`/api/v1/...`). Vercel's edge rewrite proxies these to the Render backend, making requests same-origin so cookies work in all browsing modes.

### Application Architecture

```
Client ──HTTP──▶ Express 5 ──▶ Middleware Pipeline ──▶ Feature Module ──▶ Prisma ──▶ PostgreSQL
                      │          (Helmet, CORS,            │
                      │           Rate Limit, Auth,         ├── Controller (req/res handling)
                      │           Validation, Error)        ├── Service    (business logic)
                                                            ├── Repository (data access)
                                                            └── Schema     (Zod validation)
```

Every endpoint flows through the same middleware stack — security headers, CORS, rate limiting, authentication, and validation — before reaching the feature controller. The global error handler catches everything at the end and returns a consistent JSON envelope.

### Module Layout

```
src/features/<name>/
├── <name>.routes.ts        # Routes + middleware wiring
├── <name>.controller.ts    # Request parsing, response formatting
├── <name>.service.ts       # Business logic, transactions
├── <name>.repository.ts    # Prisma queries
├── <name>.schemas.ts       # Zod validation schemas
└── <name>.types.ts         # TypeScript interfaces
```

This keeps all files for a feature colocated. When you're working on invites, you don't navigate between five different directories. The controller never talks to the database directly, and the repository never formats HTTP responses — each layer has one job.

---

## API Overview

**Base URL:** `/api/v1`

**Auth:** Bearer token in `Authorization` header, fallback to httpOnly cookie.

**Response format:**

```json
{ "success": true, "message": "...", "data": {}, "meta": {} }
```

**Error format:**

```json
{ "success": false, "message": "...", "errors": [], "data": null }
```

### Endpoints

#### Auth

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/auth/register` | Create account |
| `POST` | `/auth/login` | Authenticate |
| `POST` | `/auth/refresh` | Rotate refresh token |
| `POST` | `/auth/logout` | End session |
| `POST` | `/auth/logout-all` | End all sessions |

Authentication uses a hybrid approach: short-lived access tokens (15 min, stateless) for normal requests, and single-use refresh tokens stored in the database. Refresh is an atomic operation — the old token is deleted and a new one created in a single Prisma transaction. This prevents replay attacks without needing a token blocklist.

#### Workspaces & Members

| Method | Path | Access |
|--------|------|--------|
| `POST` | `/workspaces` | Authenticated |
| `GET` | `/workspaces` | Authenticated |
| `GET` | `/workspaces/:id` | Member |
| `PATCH` | `/workspaces/:id` | Owner |
| `DELETE` | `/workspaces/:id` | Owner |
| `GET` | `/workspaces/:id/members` | Member |
| `DELETE` | `/workspaces/:id/members/:userId` | Owner |

#### Projects

| Method | Path | Access |
|--------|------|--------|
| `POST` | `/workspaces/:id/projects` | Owner |
| `GET` | `/workspaces/:id/projects` | Member |
| `GET` | `/workspaces/:id/projects/:projectId` | Member |
| `PATCH` | `/workspaces/:id/projects/:projectId` | Owner |
| `DELETE` | `/workspaces/:id/projects/:projectId` | Owner |

#### Tasks

| Method | Path | Access |
|--------|------|--------|
| `POST` | `/workspaces/:wid/projects/:pid/tasks` | Member |
| `GET` | `/workspaces/:wid/projects/:pid/tasks` | Member |
| `GET` | `/workspaces/:wid/projects/:pid/tasks/:tid` | Member |
| `PATCH` | `/workspaces/:wid/projects/:pid/tasks/:tid` | Member |
| `DELETE` | `/workspaces/:wid/projects/:pid/tasks/:tid` | Owner |

Task endpoints support filtering by status, priority, and assignee, plus offset-based pagination (`page`, `limit`, `totalItems`, `totalPages` in response meta).

#### Invites

| Method | Path | Access |
|--------|------|--------|
| `POST` | `/workspaces/:id/invites` | Owner |
| `GET` | `/workspaces/:id/invites` | Owner |
| `DELETE` | `/workspaces/:id/invites/:inviteId` | Owner |
| `POST` | `/invites/accept/:token` | Public |

#### Dashboard & Health

| Method | Path | Access |
|--------|------|--------|
| `GET` | `/workspaces/:id/dashboard` | Member |
| `GET` | `/health/live` | Public |
| `GET` | `/health` | Public |

Dashboard returns aggregated stats for a workspace: total projects, tasks by status, overdue count, and member count.

`/health/live` is a dependency-free liveness check (no database) used by the keep-alive cron so automated pings don't wake the Neon compute. `/health` performs a database round-trip and is for manual diagnostics only.

---

## Database

### Schema

The database has 7 models centered around workspace-scoped multi-tenancy:

```
User ──→ Workspace (owner)
      ──→ WorkspaceMember
      ──→ Project (creator)
      ──→ Task (creator, assignee, assigner)
      ──→ RefreshToken
      ──→ Invite (sender)

Workspace ──→ WorkspaceMember
           ──→ Project
           ──→ Invite

Project ──→ ProjectMember
        ──→ Task
```

**Soft deletes** — Every major entity has a `deletedAt` timestamp. Queries filter on `WHERE deletedAt IS NULL`. Composite unique constraints (e.g., `@@unique([ownerId, name])` on workspaces) allow name reuse after soft-deletion, avoiding a common antipattern where you can't recreate a resource with the same name.

**Refresh token rotation** — The `RefreshToken` model stores one token per session. On refresh, the old token is deleted and a new one is created in a Prisma transaction — atomic, no half-applied state.

**Indexes** — Composite indexes on `[workspaceId, userId]` for membership lookups and `[projectId]` for task queries ensure multi-tenant queries stay index-only scans.

---

## Design Decisions

### Soft delete over hard delete

Every delete sets `deletedAt` instead of removing the row. This costs an extra `WHERE deletedAt IS NULL` on every query, but it means data can be recovered, foreign key constraints don't break on cascade, and you get a deletion timestamp without a separate audit table. The risk is missing the filter in a query — but repository-layer encapsulation makes that harder to miss than raw SQL.

### JWT + refresh token rotation over sessions

Session auth requires a database lookup on every request. Stateless JWTs can't be revoked. The compromise: short-lived access tokens (15 minutes) for the 95% of requests that need fast auth, and database-backed refresh tokens (single-use, rotated atomically) for revocation. A stolen refresh token is automatically invalidated after the first legitimate use.

### Offset pagination over cursor

Offset pagination (`page`/`limit`) doesn't scale past thousands of rows the way cursor-based pagination does, but it supports random page access ("go to page 5") which cursor pagination doesn't. For a task management API where workspaces typically have fewer than 1,000 tasks, the performance difference is negligible. Both strategies are abstracted behind the repository layer, so swapping would be a one-file change.

### Feature colocation over flat structure

All files for a feature live in one directory rather than being split across `routes/`, `controllers/`, `services/`. This means when you edit the tasks feature, you don't leave the `features/tasks/` directory. The tradeoff is that shared logic needs to be extracted into `utils/` — we extract only when the same pattern appears three times.

---

## Getting Started

### Prerequisites

- Node.js >= 24
- PostgreSQL >= 17
- npm

### Setup

```bash
git clone https://github.com/MuhammadYaseenAkhtar/taskflow-backend.git
cd taskflow-backend
npm install
cp .env.example .env
```

Key environment variables:

| Variable | Required | Default | Notes |
|----------|----------|---------|-------|
| `DATABASE_URL` | ✅ | — | `postgresql://user:pass@host:5432/db` (direct; used for migrations) |
| `POOLED_DATABASE_URL` | ❌ | — | Neon pooled (`-pooler`) URL for the runtime; keeps the compute suspendable. Falls back to `DATABASE_URL` |
| `JWT_SECRET` | ✅ | — | Min 32 characters |
| `CORS_ORIGIN` | ❌ | `http://localhost:5173` | Frontend origin |
| `RATE_LIMIT_WINDOW_MS` | ❌ | `900000` | Rate limit window |
| `RATE_LIMIT_MAX` | ❌ | `200` | General API limit |
| `AUTH_RATE_LIMIT_MAX` | ❌ | `50` | Auth endpoint limit |

### Database + Seed

```bash
docker compose up -d           # Start PostgreSQL
npm run prisma:migrate          # Apply migrations
npm run prisma:generate         # Generate Prisma client
npm run seed                    # Optional: populate with sample data
```

The seed script creates 5 users, 4 workspaces, 10 projects, 52 tasks, and 3 invites — including edge cases like an empty workspace, expired invites, soft-deleted entities, and a project with 15 tasks for pagination testing.

Login: `yaseen@taskflow.dev` / `password123`

### Development

```bash
npm run dev
```

Server starts at `http://localhost:3000` with hot reload.

### All Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Development server |
| `npm run build` | Compile TypeScript |
| `npm start` | Production server |
| `npm test` | Run 923+ integration tests |
| `npm run test:watch` | Watch mode |
| `npm run test:coverage` | Coverage report |
| `npm run lint:check` | ESLint check |
| `npm run lint:fix` | Auto-fix lint |
| `npm run seed` | Seed database |
| `npm run prisma:migrate` | Run migrations |

---

## Testing

923 integration tests running against a real PostgreSQL instance. No mocking — every test sends real HTTP requests through the Express app and asserts on the full response envelope (status, body, headers).

Tests truncate all tables between cases (not rollback), which catches schema drift and migration issues that mocked tests would miss. The test suite runs in CI on every push and is the deployment gate.

---

## License

ISC — see [LICENSE](LICENSE) for details.

---

<p align="center">
  Built by <a href="https://github.com/MuhammadYaseenAkhtar"><strong>Muhammad Yaseen Akhtar</strong></a>
  <br />
  <a href="https://github.com/MuhammadYaseenAkhtar">GitHub</a>
</p>
