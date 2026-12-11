# eddystone-ui

> **Not medical care.** Eddystone is a personal self-reflection journal with an AI companion. It is not therapy, medical or mental-health care, and not for emergencies. If you might be in danger, call or text 988 in the US, or your local emergency number. See the [disclaimer](https://github.com/calebglawson/eddystone/blob/main/DISCLAIMER.md).

The web app for [Eddystone](https://github.com/calebglawson/eddystone): React, TypeScript, Vite, Tailwind and TanStack Query. It talks to eddystone-api through `/api`.

## Screenshots

<p>
  <img src="https://raw.githubusercontent.com/calebglawson/eddystone/main/docs/screenshots/01-session-reply.png" width="260" alt="Session chat: the user asks to make restringing the guitar smaller and give it a day, and Eddy explains a card that shrinks it to one string after dinner, on a day that avoids tonight's text to Jamie">
  <img src="https://raw.githubusercontent.com/calebglawson/eddystone/main/docs/screenshots/02-suggestion-cards.png" width="260" alt="A suggestion card asking &quot;Update this commitment?&quot; for &quot;Put new strings on the guitar&quot;, with new wording to change just one string after dinner, a due date, and an Update button beside edit and dismiss icons">
  <img src="https://raw.githubusercontent.com/calebglawson/eddystone/main/docs/screenshots/03-home.png" width="260" alt="Home screen with Eddy's greeting mentioning the waiting card about the guitar strings, a Start a session button, check-ins due, and that suggestion below">
  <img src="https://raw.githubusercontent.com/calebglawson/eddystone/main/docs/screenshots/04-home-lower.png" width="260" alt="Further down Home: things you're trying with one overdue and two due soon, a Bring to therapy list, and recent sessions with short summaries">
  <img src="https://raw.githubusercontent.com/calebglawson/eddystone/main/docs/screenshots/05-trying.png" width="260" alt="Trying page sorted by due date: the overdue commitment to restring the guitar, linked to the goal of playing guitar most days, followed by the text to Jamie due tonight">
  <img src="https://raw.githubusercontent.com/calebglawson/eddystone/main/docs/screenshots/06-sessions.png" width="260" alt="Past sessions, each with a title, a short summary and themes, plus search across everything said">
</p>

From a demo install with a made-up user. None of it is real.

## About this project

Eddystone isn't a therapy app. It's a reflection journal I built for myself, and it's meant for personal use only.

An AI coding agent wrote all of it, quickly, as a personal project. My goal was implementation speed. My standards for professional code are higher than what you'll find here.

I believe tools like this belong in people's hands, which is why it's free for personal and other non-commercial use under the [PolyForm Noncommercial License](LICENSE).

If you're in crisis, get professional help. In the US, call or text 988 (Suicide & Crisis Lifeline) or call 911. Elsewhere, call your local emergency number.

You're responsible for deploying it securely. Don't expose it to the public internet; see [Security](#security).

## Run it

Set up from the API repo; its `scripts/setup.sh` clones this repo next to it and writes `.env.local`:

```sh
git clone https://github.com/calebglawson/eddystone.git && cd eddystone && scripts/setup.sh
make dev                        # API
cd ../eddystone-ui && npm run dev    # UI at http://localhost:5173
```

By hand: put `EDDYSTONE_DEV_API_TOKEN=<api_token from Eddystone's config>` in `.env.local`, then `npm ci && npm run dev`. The Vite dev proxy sends `/api` to 127.0.0.1:8090 with that token. `npm run build` writes `dist/`, which Caddy serves in production (see Eddystone's `deploy/Caddyfile`).

**With Claude Code or Cursor:** open the Eddystone repo and ask the agent to set it up; [AGENTS.md](AGENTS.md) covers this repo.

## Security

You're responsible for securing your deployment. Keep it on a private network (a VPN or your LAN), never on the public internet, with HTTPS, and create Eddystone's login before anyone else can reach it. See [Security](https://github.com/calebglawson/eddystone#security) in the API README for the full list of suggestions.

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE): free for personal and other non-commercial use. Commercial use needs a separate license; ask through GitHub. Pull requests aren't accepted for now ([CONTRIBUTING.md](CONTRIBUTING.md)).
