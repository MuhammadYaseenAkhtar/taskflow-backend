# TaskFlow Backend

Multi-tenant team task management API. Users create workspaces, invite members, organize projects, assign tasks, and track progress through a dashboard.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Node.js 24 |
| Language | TypeScript 6 |
| Framework | Express 5 |
| ORM | Prisma 7 |
| Database | PostgreSQL 17 |
| Validation | Zod 4 |
| Logging | Pino |
| Auth | JWT (access + refresh tokens, rotation, httpOnly cookies) |
| Email | Resend |
| Testing | Vitest + Supertest (real DB, not mocked) |

## Features

- **Auth** — Register, login, logout (single + all devices), refresh-token rotation with transactional guarantees
- **Users** — Profile management, password change
- **Workspaces** — CRUD with soft-delete and filtered unique indexes (name reuse after deletion)
- **Workspace Members** — Role-based access (owner / member)
- **Invites** — Email-based invitation flow via Resend with transactional rollback on failure
- **Projects** — Scoped within workspaces, CRUD with soft-delete
- **Project Members** — Workspace owners assign members to projects (separate from workspace membership)
- **Tasks** — CRUD with soft-delete, field-level permissions (creator vs assignee vs owner), filtering & cursor-based pagination
- **Dashboard** — Aggregated workspace statistics

## Getting Started

### Prerequisites

- Node.js 24
- PostgreSQL 17
- npm

### Installation

```bash
git clone https://github.com/MuhammadYaseenAkhtar/taskflow-backend.git
cd taskflow-backend
npm install
```

### Environment Setup

```bash
cp .env.example .env
```

Key variables: `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN`, `RESEND_API_KEY`.

### Database

```bash
docker compose up -d      # Start PostgreSQL
npm run prisma:migrate     # Run migrations
npm run prisma:generate    # Generate Prisma client
```

### Development

```bash
npm run dev
```

Server starts at `http://localhost:3000`.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Compile TypeScript |
| `npm start` | Run compiled build |
| `npm test` | Run all 923+ integration tests |
| `npm run test:coverage` | Run tests with coverage report |
| `npm run lint:check` | Check lint errors |
| `npm run format:check` | Check formatting |
| `npm run lint:fix` / `format:fix` | Fix lint / format |

## Testing

923+ integration tests running against a real PostgreSQL instance (no mocking). Tests truncate all tables between cases and cover every endpoint.

```bash
npm test
npm run test:coverage
```

## API Reference

**Base URL:** `/api/v1`

### Response Format

```json
{ "success": true, "message": "Success", "data": {}, "meta": {} }
```

### Error Format

```json
{ "success": false, "message": "Error message", "errors": [], "data": null }
```

### Auth

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/auth/register` | Register a new account |
| `POST` | `/auth/login` | Login with email/password |
| `POST` | `/auth/logout` | Logout current session |
| `POST` | `/auth/logout-all` | Logout all sessions |
| `POST` | `/auth/refresh` | Refresh access token |

### Users

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/users/me` | Get current user profile |
| `PATCH` | `/users/me` | Update profile |
| `PATCH` | `/users/me/password` | Change password |

### Workspaces

| Method | Endpoint | Access |
|--------|----------|--------|
| `POST` | `/workspaces` | Authenticated |
| `GET` | `/workspaces` | Authenticated |
| `GET` | `/workspaces/:workspaceId` | Member |
| `PATCH` | `/workspaces/:workspaceId` | Owner |
| `DELETE` | `/workspaces/:workspaceId` | Owner |

### Workspace Members

| Method | Endpoint | Access |
|--------|----------|--------|
| `GET` | `/workspaces/:workspaceId/members` | Member |
| `DELETE` | `/workspaces/:workspaceId/members/:userId` | Owner |

### Invites

| Method | Endpoint | Access |
|--------|----------|--------|
| `POST` | `/workspaces/:workspaceId/invites` | Owner |
| `GET` | `/workspaces/:workspaceId/invites` | Owner |
| `DELETE` | `/workspaces/:workspaceId/invites/:inviteId` | Owner |
| `POST` | `/invites/accept/:token` | Public |

### Projects

| Method | Endpoint | Access |
|--------|----------|--------|
| `POST` | `/workspaces/:workspaceId/projects` | Owner |
| `GET` | `/workspaces/:workspaceId/projects` | Member |
| `GET` | `/workspaces/:workspaceId/projects/:projectId` | Member |
| `PATCH` | `/workspaces/:workspaceId/projects/:projectId` | Owner |
| `DELETE` | `/workspaces/:workspaceId/projects/:projectId` | Owner |

### Project Members

| Method | Endpoint | Access |
|--------|----------|--------|
| `POST` | `/workspaces/:workspaceId/projects/:projectId/members` | Owner |
| `GET` | `/workspaces/:workspaceId/projects/:projectId/members` | Member |
| `DELETE` | `/workspaces/:workspaceId/projects/:projectId/members/:userId` | Owner |

### Tasks

| Method | Endpoint | Access |
|--------|----------|--------|
| `POST` | `/workspaces/:workspaceId/projects/:projectId/tasks` | Member |
| `GET` | `/workspaces/:workspaceId/projects/:projectId/tasks` | Member |
| `GET` | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId` | Member |
| `PATCH` | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId` | Member |
| `DELETE` | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId` | Owner |

### Dashboard

| Method | Endpoint | Access |
|--------|----------|--------|
| `GET` | `/workspaces/:workspaceId/dashboard` | Member |

### Health

| Method | Endpoint |
|--------|----------|
| `GET` | `/health` |

## Architecture

### Project Structure

```
src/
├── app.ts                  # Express app setup and middleware
├── server.ts               # Server entry, graceful shutdown
├── config/                 # Environment, database, logger
├── features/               # Feature modules (auth, users, workspaces, invites, projects, tasks, dashboard)
├── middlewares/            # Auth, validation, rate limiting, error handling
├── utils/                  # ApiError, ApiResponse, password, tokens
└── tests/                  # Integration tests
```

### Feature Module Pattern

```
features/<name>/
├── <name>.controller.ts    # Request handling
├── <name>.service.ts       # Business logic
├── <name>.repository.ts    # Database queries (Prisma)
├── <name>.schemas.ts       # Zod validation schemas
├── <name>.types.ts         # TypeScript types
└── <name>.routes.ts        # Router, middleware wiring
```

### Authorization Model

| Role | Permissions |
|------|-------------|
| **Owner** | Full workspace control — CRUD projects, manage members, send invites |
| **Member** | Read access, create/update tasks, view dashboard |

Project membership is separate from workspace membership. Owners must explicitly assign members to projects.

### Key Design Decisions

- **Strict TypeScript** — `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`
- **Soft delete** on all major entities with filtered unique indexes (allows name reuse after deletion)
- **Refresh token rotation** — old token deleted before new one stored (transactional)
- **Cursor-based pagination** — `page`, `limit`, `totalItems`, `totalPages` in response `meta`
- **Request ID tracking** — UUID (`x-request-id` header) propagated through logs
- **Layered architecture** — Constructor-based DI, repository pattern with `withTransaction` for testability
- **Real integration tests** — 923+ tests against PostgreSQL, no mocking
- **Security** — Helmet, CORS, rate limiting (general + strict tiers), auth via httpOnly cookies + Bearer headers
- **Graceful shutdown** — SIGTERM/SIGINT, double-shutdown protection, 10s timeout

## License

ISC
