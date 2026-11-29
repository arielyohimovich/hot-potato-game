# 🔥 Hot Potato

<img width="678" height="590" alt="Hot Potato gameplay" src="https://github.com/user-attachments/assets/c4fafcb0-3e14-4af1-a201-4c9ee520cdca" /><br>

A browser game where you keep a hot potato in the air. There's nothing to click: move your mouse close to the falling potato to make it jump. Every jump scores a point and makes gravity a little stronger. The game is over when the potato hits the ground.

When the round ends, enter your name and email to save your score to the **global leaderboard**. It shows the top 12 players worldwide, each with their best score, with 🥇🥈🥉 medals for the top 3. Your row is highlighted, and if you're not in the top 12, you see your rank below the table. Only names are shown; emails stay private. Hit **PLAY AGAIN** to start a new round right away, without reloading the page.

## Tech stack

| Part | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, HTML Canvas |
| API | Node.js, Express 5, TypeScript |
| Database | PostgreSQL ([Neon](https://neon.tech) free tier, or a local install), accessed with [`pg`](https://node-postgres.com) and parameterized queries |
| Tooling | ESLint, `tsx`, `concurrently` |

The browser only talks to the API; it never connects to the database directly.

## Running locally

**You need:** Node.js 20.12 or newer, and a PostgreSQL database. A free Neon project works, or install PostgreSQL locally.

1. **Install dependencies** for the frontend and the server:

   ```bash
   npm install
   npm install --prefix server
   ```

2. **Create `server/.env`** from the example file:

   ```bash
   cp server/.env.example server/.env
   ```

   Open `server/.env` and set `DATABASE_URL`:
   - **Neon:** create a project at [neon.tech](https://neon.tech), click **Connect**, choose the **pooled connection**, and paste the string. Keep `?sslmode=require` at the end.
   - **Local Postgres:** create a database (e.g. `hotpotato`) and use `postgresql://postgres:<your-password>@localhost:5432/hotpotato`.

   `server/.env` is gitignored. Never commit it.

3. **Create the database table** (safe to run again):

   ```bash
   npm run db:migrate
   ```

4. **Start the game and the API together:**

   ```bash
   npm run dev:all
   ```

   Open the URL Vite prints (usually http://localhost:5173). The API runs on port 3001, and Vite forwards `/api` requests to it.

   `npm run dev` starts only the frontend. The game still works, but the leaderboard shows "Couldn't load leaderboard".

## Scripts

| Command | What it does |
|---|---|
| `npm run dev:all` | Frontend + API in watch mode |
| `npm run dev` | Frontend only |
| `npm run db:migrate` | Apply `server/db/schema.sql` to the database |
| `npm run lint` | Lint the frontend and the server |
| `npm run build` | Type-check and build the frontend into `dist/` |
| `npm run build:server` | Compile the API into `server/dist/` |
| `npm run build:all` | Both builds |

## API

| Endpoint | Description |
|---|---|
| `POST /api/scores` | Body `{ name, email, jumps }`. Saves a finished game and returns the player's best score and rank. Limited to 5 requests per minute per IP. |
| `GET /api/leaderboard` | The top 12 players, one entry each (their best score). Names only. |
| `GET /api/health` | Checks that the API can reach the database. |

## Project layout

```
src/
  game/          game logic and physics (no React)
  components/    GameCanvas (render loop and round flow), ScoreForm, Leaderboard
  api/           fetch helpers for the API
  shared/        client-side form validation
server/
  db/schema.sql  scores table, constraints, index
  src/           Express app, routes, SQL queries, validation
```

## Deploying

Both parts run on [Render](https://render.com)'s free plan, defined in [`render.yaml`](render.yaml) (a Render Blueprint). In the dashboard, choose **New → Blueprint** and pick this repo.
- **`hot-potato-game-api`** is a web service in `server/`. It needs `DATABASE_URL` (your Neon pooled connection string) and `CORS_ORIGIN` (the game's URL). Its health check is `/api/health`.
- **`hot-potato-game`** is a static site built from the repo root and served from `dist/`. It needs `VITE_API_URL` (the API's URL). That value is baked in at build time, so redeploy the site after changing it.

Run `npm run db:migrate` once against the production database to create the table.

The free API sleeps when idle, so the first request after a break can take up to a minute. The game shows "Waking up the server…" while it waits.

## Credits

- Sound effects from [freesound](https://freesound.org/).
