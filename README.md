# Node Express Starter Template

A production-grade Node.js + Express + TypeScript starter. Built with the decisions already made so you can focus on your domain logic from day one.

---

## What This Is

This is an opinionated backend starter — not a minimal boilerplate, not a kitchen-sink framework. Every piece in here exists because it solves a real production problem. Nothing is included for novelty.

**Stack:**

| Layer | Choice | Why |
|---|---|---|
| Runtime | Node.js 24 | LTS, native ESM, `--env-file` support |
| Language | TypeScript (strict) | Full strict mode + additional checks beyond `strict: true` |
| Framework | Express 5 | Stable, battle-tested, async error propagation built-in |
| ORM | Prisma 7 | Type-safe queries, migration tooling, driver adapter architecture |
| Database | PostgreSQL 17 | ACID compliance, JSON support, industry standard |
| DB Driver | pg + @prisma/adapter-pg | Native PostgreSQL driver, required by Prisma 7 |
| Validation | Zod 4 | Schema-first, type inference, parse-don't-validate pattern |
| Logging | Pino + pino-http | Structured JSON logging, lowest overhead of any Node logger |
| Testing | Vitest | ESM-native, fast, Jest-compatible API |
| Linting | ESLint 10 (flat config) | TypeScript-aware, Prettier-compatible |
| Formatting | Prettier | Opinionated, non-negotiable formatting |
| Git Hooks | Husky + lint-staged | Lint and format enforced at commit time |

---

## Prerequisites

- Node.js >= 24.0.0 (see `.nvmrc`)
- Docker (for local PostgreSQL)
- npm

---

## Getting Started

**1. Clone and install:**

```bash
git clone git@github.com:your-username/node-express-starter-template.git my-project
cd my-project
rm -rf .git && git init && git add . && git commit -m "chore: initial commit from template"
npm install
```

**2. Configure environment:**

```bash
cp .env.example .env
```

The default values in `.env.example` match the local Docker setup exactly — no changes needed for local development.

**3. Start the database:**

```bash
docker compose up -d
```

**4. Generate the Prisma client:**

```bash
npx prisma generate
```

**5. Run migrations** (after adding your models to `prisma/schema.prisma`):

```bash
npx prisma migrate dev --name init
```

**6. Start the development server:**

```bash
npm run dev
```

Server starts at `http://localhost:3000`. The `/health` endpoint confirms it's running.

---

## Project Structure

```
├── prisma/
│   ├── schema.prisma        # Data models — add yours here
│   └── migrations/          # Auto-generated migration history
├── src/
│   ├── config/
│   │   ├── db.ts            # Prisma singleton with globalThis hot-reload guard
│   │   ├── env.ts           # Zod-validated environment variables
│   │   └── logger.ts        # Pino logger (pretty in dev, JSON in production)
│   ├── features/            # Add your feature modules here
│   │   └── .gitkeep
│   ├── middlewares/
│   │   ├── globalErrorHandler.ts  # Centralized error handling
│   │   └── validate.ts            # Zod validation middleware factory
│   ├── types/
│   │   └── express.d.ts     # Express Request augmentation (req.user)
│   ├── utils/
│   │   ├── ApiError.ts      # Typed operational error class
│   │   └── ApiResponse.ts   # Consistent success response shape
│   ├── app.ts               # Express app — middleware, routes, error handler
│   └── server.ts            # Entry point — DB connect, listen, graceful shutdown
├── .env.example             # Environment variable reference
├── .nvmrc                   # Node version pin
├── docker-compose.yml       # Local PostgreSQL container
├── prisma.config.ts         # Prisma 7 CLI configuration
├── eslint.config.js         # ESLint flat config
├── tsconfig.json            # Strict TypeScript configuration
└── vitest.config.ts         # Vitest test configuration
```

---

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | Yes | `3000` | Server port |
| `NODE_ENV` | Yes | `development` | `development` \| `production` \| `test` \| `staging` |
| `LOG_LEVEL` | Yes | `info` | `debug` \| `info` \| `warn` \| `error` |
| `CORS_ORIGIN` | Yes | `*` | Comma-separated list of allowed origins |
| `DATABASE_URL` | Yes | — | PostgreSQL connection string |

Environment variables are validated with Zod at startup. The process exits immediately with a clear error message if any required variable is missing or malformed — not mid-request.

---

## Available Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run start` | Run compiled production build |
| `npm run lint:check` | Check for lint errors |
| `npm run lint:fix` | Auto-fix lint errors |
| `npm run format:check` | Check formatting |
| `npm run format:fix` | Auto-fix formatting |
| `npm run test` | Run tests once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Run tests with coverage report |
| `npm run prisma:generate` | Generate Prisma client after schema changes |
| `npm run prisma:migrate` | Create and apply a new migration |

---

## Key Design Decisions

**Feature-based module structure**

Each feature lives in `src/features/<feature-name>/` with its own controller, service, repository, routes, validation, and types. This keeps related code co-located and makes features independently navigable as the codebase grows.

**Clean architecture layers**

```
Route → Controller → Service → Repository → Prisma
```

Each layer has one responsibility. Routes define endpoints. Controllers handle HTTP — parse request, call service, send response. Services contain business logic. Repositories handle all database access. Nothing crosses these boundaries.

**Prisma singleton with globalThis**

In development, `tsx watch` restarts the module graph on every file save. Without the `globalThis` guard, each restart creates a new `PrismaClient` instance — eventually exhausting the PostgreSQL connection pool. Storing the client on `globalThis` means hot reloads reuse the existing connection rather than creating a new one.

**Validate all sources before replacing**

The `validate` middleware validates body, params, and query simultaneously before replacing any of them. This means the client receives all validation errors in a single response rather than fixing one error at a time.

**Operational vs non-operational errors**

`ApiError` carries an `isOperational` flag. Operational errors are expected failures — 404, 422, 401. Non-operational errors are programmer mistakes or unexpected failures — they get logged as errors and return a generic message in production. This distinction drives different logging levels and different response shapes in `globalErrorHandler`.

**Graceful shutdown**

`server.ts` listens for `SIGTERM` and `SIGINT`, stops accepting new connections, waits for in-flight requests to complete, disconnects from the database, then exits cleanly. A 10-second timeout forces exit if shutdown hangs. This prevents data corruption and connection leaks when the process is stopped.

---

## Adding a New Feature

1. Create `src/features/<name>/` with these files:
   - `<name>.types.ts` — DTOs and interfaces
   - `<name>.validation.ts` — Zod schemas
   - `<name>.repository.ts` — database access
   - `<name>.service.ts` — business logic
   - `<name>.controller.ts` — HTTP handling
   - `<name>.routes.ts` — route definitions and dependency wiring

2. Add your models to `prisma/schema.prisma`

3. Run `npx prisma migrate dev --name <description>`

4. Register the router in `src/app.ts` under `// Register your feature routes here`

---

## Production Deployment

Before deploying:

- Set `NODE_ENV=production` — disables stack traces in error responses, switches Pino to JSON output
- Set `DATABASE_URL` to your production database connection string
- Run `npm run build` then `npm run start`
- Run `npx prisma migrate deploy` (not `migrate dev`) in your deployment pipeline — applies existing migrations without creating new ones

---

## License

ISC
