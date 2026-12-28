# Backend (server-only code)

Everything here may import `server-only` and must never be imported from `src/components` (enforced by ESLint).

| Path              | Responsibility                                                                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `env.js`          | Validated environment (fails fast, never prints values)                                                                                             |
| `db.js`           | Prisma client singleton. The only place the DB client is created                                                                                    |
| `logger.js`       | Structured JSON logs with secret redaction                                                                                                          |
| `errors.js`       | Typed errors mapped to HTTP statuses                                                                                                                |
| `api.js`          | `route()` wrapper (request id, logging, uniform error JSON), `parseJson()`                                                                          |
| `audit.js`        | Append-only audit trail; never throws                                                                                                               |
| `rate-limit.js`   | Postgres-backed rate limiting                                                                                                                       |
| `auth/`           | Sessions, password hashing, current-user lookup (next phase)                                                                                        |
| `storage/`        | Private object storage, pre-signed URLs (document phase)                                                                                            |
| `modules/<name>/` | Business logic per domain: clients, engagements, tasks, documents, appointments, admin. Framework-agnostic; route handlers stay thin and call these |

Rule for modules: a module function takes an `actor` and a validated input, authorizes via the
policy layer, scopes every query by `workspaceId`, writes an audit record for sensitive actions.
