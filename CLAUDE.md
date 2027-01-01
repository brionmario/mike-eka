# Working on Mike Eka

- Always run the app in dev mode while working on it: `cd frontend && npm run dev`.
  The party is on http://localhost:4173 and the studio on http://localhost:4174.
  Don't use `npm start` for this. It serves a build made when it started, so later
  changes don't show.
- If it's already running, check which way: `ps -ax | grep run.mjs` shows
  `run.mjs --dev` in dev mode. If it isn't, restart it in dev mode, unless a
  song is being converted or a movie made (http://localhost:4174/api/jobs).
- Restart it after changing `backend/`, `frontend/run.mjs` or `frontend/converter.mjs`.
