# Failed Auto-Pay Recovery App

Standalone customer EMI recovery payment portal and admin CRM.

## Project Structure

- `backend/` — Express API server and static frontend host
- `frontend/` — React + Vite + Tailwind application (`customer/`, `admin/`, `shared/`)
- `docs/` — Architecture, design system, and project rules

## Local database

Phase 5 requires MongoDB transactions, so MongoDB must run locally as a single-node replica set (`rs0`) from the start.

1. Install MongoDB Community Server (v7+ or v8+) on your machine.
2. In your `mongod.cfg` (or `mongod` flags), bind to `127.0.0.1` and enable replication:
   ```yaml
   net:
     port: 27017
     bindIp: 127.0.0.1

   replication:
     replSetName: "rs0"
   ```
3. Start (or restart) the `mongod` service.
4. Initialize the single-node replica set once using `mongosh`:
   ```js
   rs.initiate({
     _id: "rs0",
     members: [{ _id: 0, host: "127.0.0.1:27017" }]
   })
   ```
5. Verify the replica set status returns `ok: 1`:
   ```js
   rs.status()
   ```
6. Copy `backend/.env.example` to `backend/.env` and ensure `MONGO_URI` is set to:
   ```env
   MONGO_URI=mongodb://127.0.0.1:27017/autopay_recovery?replicaSet=rs0&directConnection=true
   ```

## Running the App

1. Install dependencies from the repository root:
   ```bash
   npm install
   npm --prefix backend install
   npm --prefix frontend install
   ```
2. Start development servers (backend + Vite dev server with `/api` proxy) with one command:
   ```bash
   npm run dev
   ```
3. Build and run production mode (Express serves `frontend/dist` and `/api`):
   ```bash
   npm run build
   npm start
   ```

## Generating Secrets

Generate a 32-byte hex key for `JWT_ADMIN_SECRET` or `TWO_FACTOR_ENC_KEY`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Deployment

- The login rate limiter uses an in-memory store, so the application must run as a single Node.js process (do not run multiple PM2 cluster workers).
