# eddystone-ui: notes for coding agents

The React UI for Eddystone. Setup, the API and voice are documented in the API repo's AGENTS.md (https://github.com/calebglawson/eddystone); set up from there with `scripts/setup.sh`, which clones this repo next to it.

- Dev: `npm run dev` (needs eddystone-api on 127.0.0.1:8090 and `EDDYSTONE_DEV_API_TOKEN` in `.env.local`). Build: `npm run build`. Lint: `npm run lint`. Test: `npm test` (Vitest).
- API calls go through `src/api/client.ts` and the hooks in `src/api/queries.ts`. The API's types are generated from the Go structs into `src/api/generated/` (run `make types` in the eddystone repo; never edit them); `src/api/types.ts` re-exports them under the UI's names. Names follow the glossary in CONTRIBUTING.md.
- Sign-in: `SignInGate` (`src/components/SignIn.tsx`) wraps the app; keep its forms real `<form>`s with `autocomplete` attributes so password managers fill them. A dev token in `.env.local` skips sign-in.
- Keep the safety pieces working: `NoticeGate` and `SafetyPage` (`src/components/Notice.tsx`), the crisis card on questionnaire results, and `ConsentCheckbox` before recording or uploading a transcript (asked every time, never remembered).
- Wording: Eddystone is a reflection journal. Don't add copy that claims to diagnose, treat, or replace therapy. "Your therapist" is fine where it means the user's own.
- Controls: a `Switch`/`SwitchRow` for a setting that turns something on or off; a `Checkbox` for confirming you did something (consent, the notice, owning a book) and for picking items in a list (`src/components/ui.tsx`).
- Recording needs desktop Chrome or Edge (tab audio); other browsers get transcript upload.
- Never commit `.env.local`.
