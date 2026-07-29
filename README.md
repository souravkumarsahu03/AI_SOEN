# AI SOEN

A collaborative AI pair-programming workspace. Create a project, invite
collaborators, chat in real time, and ask `@ai` to generate a codebase that you
can edit and actually run in the browser.

**Stack:** React 19 + Vite · Express + Socket.IO · MongoDB · Google Gemini ·
WebContainer

---

## Quick start

```bash
# 1. install
npm run setup

# 2. configure
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
#    then edit backend/.env and set GOOGLE_AI_KEY + JWT_SECRET

# 3. make sure MongoDB is running, then:
npm run dev
```

Frontend: <http://localhost:5173> · API: <http://localhost:3000> ·
Health check: <http://localhost:3000/health>

---

## You do not need Redis

This project originally required a Redis instance for its logout token
blacklist. That free instance expired, and because the Redis client was imported
at startup, every authenticated request logged connection errors.

Redis is now **optional**. `backend/services/cache.service.js` exposes a small
key/value + TTL interface behind swappable drivers:

| `CACHE_DRIVER` | Behaviour                                                        |
| -------------- | ---------------------------------------------------------------- |
| `auto`         | **Default.** Redis if `REDIS_URL` is set, otherwise MongoDB.      |
| `mongo`        | MongoDB collection with a TTL index. No extra infrastructure.     |
| `redis`        | Redis via `ioredis`, for when an instance is available again.     |
| `memory`       | In-process `Map`. Single server only; cleared on restart.         |

The default path stores blacklisted tokens in MongoDB, which the app already
connects to, and MongoDB's TTL monitor expires them automatically. If you ever
get Redis back, set `REDIS_URL` and it switches over with no code change. If the
active driver fails at runtime it degrades to the in-memory store, so a cache
outage can never take authentication down with it.

Check which driver is live:

```bash
curl http://localhost:3000/health
# {"status":"ok","mongo":"connected","cache":{"driver":"mongo",...},"ai":{...}}
```

---

## Environment

### `backend/.env`

| Variable        | Required | Notes                                                    |
| --------------- | -------- | -------------------------------------------------------- |
| `PORT`          | no       | Defaults to `3000`.                                       |
| `MONGODB_URI`   | **yes**  | Local or Atlas connection string.                         |
| `JWT_SECRET`    | **yes**  | Long random string.                                       |
| `GOOGLE_AI_KEY` | **yes**  | From <https://aistudio.google.com/apikey>.                |
| `GEMINI_MODEL`  | no       | Pins a model; otherwise a fallback chain is used.         |
| `CACHE_DRIVER`  | no       | `auto` \| `mongo` \| `redis` \| `memory`.                 |
| `REDIS_URL`     | no       | Only if you actually have Redis.                          |
| `CORS_ORIGIN`   | no       | Comma-separated origins. Pin this in production.          |

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### `frontend/.env`

```
VITE_API_URL=http://localhost:3000
```

If the backend reports it started on a different port (because 3000 was busy),
update this to match.

---

## API

All routes except register/login require `Authorization: Bearer <token>`.

| Method   | Route                                | Purpose                        |
| -------- | ------------------------------------ | ------------------------------ |
| `GET`    | `/health`                            | Mongo + cache + AI status      |
| `POST`   | `/users/register`                    | Create account                 |
| `POST`   | `/users/login`                       | Sign in                        |
| `GET`    | `/users/profile`                     | Current user                   |
| `GET`    | `/users/logout`                      | Blacklist the token            |
| `GET`    | `/users/all`                         | Users for the collaborator picker |
| `POST`   | `/projects/create`                   | New project                    |
| `GET`    | `/projects/all`                      | Your projects                  |
| `GET`    | `/projects/get-project/:projectId`   | One project (members only)     |
| `PUT`    | `/projects/add-user`                 | Add collaborators              |
| `PUT`    | `/projects/update-file-tree`         | Persist the file tree          |
| `GET`    | `/projects/messages/:projectId`      | Chat history                   |
| `DELETE` | `/projects/delete/:projectId`        | Delete (owner only)            |
| `DELETE` | `/projects/:projectId/user/:userId`  | Remove collaborator (owner)    |
| `GET`    | `/ai/get-result?prompt=...`          | One-off AI call                |

### Socket.IO

Connect with `auth.token` and `query.projectId`. The handshake verifies the
token **and** that you are a member of that project.

| Event             | Direction       | Payload                             |
| ----------------- | --------------- | ----------------------------------- |
| `project-message` | client ⇄ server | `{ message, sender }`               |
| `ai-typing`       | server → client | `{ typing: boolean }`               |

Include `@ai` in a message to trigger a generation. The reply is always a JSON
string with a `text` key and optionally `fileTree`, `buildCommand`,
`startCommand`.

---

## Notes

**Gemini models get retired.** The project was pinned to `gemini-1.5-flash`,
which now returns 404. `ai.service.js` walks a candidate list
(`GEMINI_MODEL` → `gemini-flash-latest` → `gemini-3.5-flash` →
`gemini-2.0-flash`) and caches the first that answers. If you hit a quota error,
the free tier for that key is exhausted — wait, or use another key.

**WebContainer needs cross-origin isolation.** The `Cross-Origin-Embedder-Policy`
and `Cross-Origin-Opener-Policy` headers in `vite.config.js` are required for the
in-browser runtime. A production host must send them too, or "Run" will not boot.

**Never commit `.env`.** Both are gitignored. Rotate any key that has been
pushed — GitHub is scraped for API keys continuously.
