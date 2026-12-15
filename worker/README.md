# 💡 Helper server (Cloudflare Worker)

The site's Help button sends a picture of the problem and of your whiteboard here.
The server asks Claude for a hint and sends it back. The API key stays on the server and is never in the website.

## Free option (no card): Cloudflare Workers AI

Do steps 2-4 and 6 below, skip the API key, and instead:
worker → **Settings** → **Bindings** → **Add** → **Workers AI** → variable name `AI` → **Deploy**.
It uses a free daily allowance. Hints are less accurate than with Claude. To switch to Claude later, just add the `ANTHROPIC_API_KEY` secret.

## Setup in the browser (works on a Chromebook)

1. Get an Anthropic API key at https://console.anthropic.com (Settings → API keys). Add a few dollars of credit and set a monthly spend limit.
2. Make a free Cloudflare account at https://dash.cloudflare.com/sign-up
3. In Cloudflare: **Compute (Workers)** → **Create** → **Start with Hello World** → name it `worksheet-helper` → **Deploy**.
4. Click **Edit code**. Delete everything, paste in all of `worker/src/index.js` (open it on GitHub, click **Raw**, Ctrl+A, Ctrl+C), then click **Deploy**.
5. Go back to the worker → **Settings** → **Variables and Secrets** → **Add** → type **Secret**, name `ANTHROPIC_API_KEY`, paste your key → **Deploy**.
6. Copy the worker's URL (looks like `https://worksheet-helper.<you>.workers.dev`) and put it in the repo variable `VITE_HELPER_URL` (Settings → Secrets and variables → Actions → Variables), or send it to whoever maintains the site.

## Setup with a terminal (alternative)

From this folder: `npm install`, `npx wrangler login`, `npx wrangler secret put ANTHROPIC_API_KEY`, `npx wrangler deploy`.

## Notes
- Only the sites in `ALLOWED_ORIGINS` (wrangler.toml) can use it, and each person is limited to about 8 requests a minute.
- Anyone using the site can spend your credits, so keep a spend limit on the API key.
