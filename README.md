# eddy-ui

> **Not medical care.** eddy is a personal self-reflection journal with an AI companion. It is not therapy, medical or mental-health care, and not for emergencies. If you might be in danger, call or text 988 in the US, or your local emergency number. See the [disclaimer](https://github.com/calebglawson/eddy/blob/main/DISCLAIMER.md).

The web app for [eddy](https://github.com/calebglawson/eddy): React, TypeScript, Vite, Tailwind and TanStack Query. It talks to eddy-api through `/api`.

## Run it

Set up from the API repo; its `scripts/setup.sh` clones this repo next to it and writes `.env.local`:

```sh
git clone https://github.com/calebglawson/eddy.git && cd eddy && scripts/setup.sh
make dev                        # API
cd ../eddy-ui && npm run dev    # UI at http://localhost:5173
```

By hand: put `EDDY_DEV_API_TOKEN=<api_token from eddy's config>` in `.env.local`, then `npm ci && npm run dev`. The Vite dev proxy sends `/api` to 127.0.0.1:8090 with that token. `npm run build` writes `dist/`, which Caddy serves in production (see eddy's `deploy/Caddyfile`).

**With Claude Code or Cursor:** open the eddy repo and ask the agent to set it up; [AGENTS.md](AGENTS.md) covers this repo.

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE): free for personal and other non-commercial use. Commercial use needs a separate license; ask through GitHub. Pull requests aren't accepted for now ([CONTRIBUTING.md](CONTRIBUTING.md)).
