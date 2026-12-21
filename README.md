# Toolstack Meetings

Standalone browser-based video meeting app powered by **Agora RTC** and **Supabase Realtime** (optional presence/chat fallback via `BroadcastChannel`).

## Features
- Instant meetings & scheduled meetings (with shareable links, `.ics` download, and Google Calendar export)
- Multi-participant video & audio calls
- Full-screen screen sharing with participants stacked neatly in the right sidebar
- Virtual backgrounds (blur, preset images, or custom upload)
- In-call chat & participant list
- Device switcher (camera, microphone, speaker)
- Minimizable draggable mini-call widget

## Environment Variables / Credentials
Copy `.env.example` to `.env` (or configure directly in your Netlify site settings):

| Variable | Where used | Required |
| --- | --- | --- |
| `AGORA_APP_ID` | `netlify/functions/agora-token.js` (server-side) | Yes |
| `AGORA_APP_CERTIFICATE` | `netlify/functions/agora-token.js` (server-side secret) | Yes |
| `REACT_APP_SUPABASE_URL` | `src/lib/supabaseClient.js` (client-side) | Optional (cross-device names, screen-share state & chat) |
| `REACT_APP_SUPABASE_ANON_KEY` | `src/lib/supabaseClient.js` (client-side) | Optional |

> **Security note:** Never prefix `AGORA_APP_ID` or `AGORA_APP_CERTIFICATE` with `REACT_APP_`.

## Local Development
Because Agora tokens are minted server-side by `netlify/functions/agora-token.js`, run locally with Netlify CLI:

```bash
npm install
npx netlify dev
```

## Build & Deploy (Netlify)
1. Push this folder to its own Git repository (or deploy directly with `netlify deploy --prod`).
2. Netlify automatically picks up `netlify.toml`:
   - Build command: `npm run build`
   - Publish directory: `build`
   - Functions directory: `netlify/functions`
3. Add `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`, `REACT_APP_SUPABASE_URL`, and `REACT_APP_SUPABASE_ANON_KEY` in **Site settings → Environment variables**.
