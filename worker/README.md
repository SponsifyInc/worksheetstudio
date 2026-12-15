# 💡 Helper server (Cloudflare Worker)

The site's Help button sends a picture of the problem and of your whiteboard here.
The server asks Claude for a hint and sends it back. The API key stays on the server and is never in the website.

## One-time setup (about 5 minutes, needs a computer)

1. Make a free Cloudflare account at https://dash.cloudflare.com/sign-up
2. Get an Anthropic API key at https://console.anthropic.com (Settings → API keys). Add a little credit and set a monthly spend limit.
3. In a terminal, from this `worker` folder:

```bash
npm install
```

```bash
npx wrangler login
```

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

```bash
npx wrangler deploy
```

4. `deploy` prints a URL such as `https://worksheet-helper.<you>.workers.dev`.
   Put it in `src/Helper.jsx` (`HELPER_URL`), or add a repository variable `VITE_HELPER_URL` under Settings → Secrets and variables → Actions → Variables. Then push.

## Notes
- Only the sites in `ALLOWED_ORIGINS` (wrangler.toml) can use it, and each person is limited to about 8 requests a minute.
- Anyone using the site can spend your credits, so keep a spend limit on the API key.
