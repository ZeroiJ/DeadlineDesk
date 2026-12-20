# DeadlineDesk frontend

React + Vite single-page app for DeadlineDesk. Plain CSS, self-hosted OpenMono
fonts, blue/white only. No API keys — it only calls the DeadlineDesk backend.

## Run

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173
npm run build    # production bundle in dist/
npm run check    # assert-based self-check for export/filter helpers
```

The API base defaults to `https://deadlinedesk-api-ts.zeroij.workers.dev`
(Cloudflare Worker, always-on). Override it with `VITE_API_BASE_URL`
(see `.env.example`; never commit `.env`).

## Features

- Paste notices, load sample notices, choose `today`, extract (`mode: "auto"`).
- Summary, filter chips (All / Needs confirmation / Confirmed / No deadline / Done),
  search box, and a "Next" deadline line.
- Task cards with explicit dates, raw vague phrases + "⚠ Needs confirmation"
  (never a guessed date), past marker, source line, merged duplicates.
- Done toggles persisted in `localStorage`.
- Client-side CSV, Markdown, and `.ics` calendar export, plus copy-clean-list.
- `Ctrl/⌘ + Enter` in the notices box extracts; loading, empty, error, and
  API-offline states; responsive at 375px+.
