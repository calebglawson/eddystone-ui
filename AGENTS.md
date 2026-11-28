# eddystone-ui: notes for coding agents

The React UI for Eddystone. Setup, the API and voice are documented in the API repo's AGENTS.md (https://github.com/calebglawson/eddystone); set up from there with `scripts/setup.sh`, which clones this repo next to it.

- Dev: `npm run dev` (needs eddystone-api on 127.0.0.1:8090 and `EDDYSTONE_DEV_API_TOKEN` in `.env.local`). Build: `npm run build`. Lint: `npm run lint`.
- API calls go through `src/api/client.ts` and the hooks in `src/api/queries.ts`; types in `src/api/types.ts` mirror the Go JSON.
- Keep the safety pieces working: `NoticeGate` and `SafetyPage` (`src/components/Notice.tsx`), the crisis card on questionnaire results, and `ConsentCheckbox` before recording or uploading a transcript (asked every time, never remembered).
- Wording: Eddystone is a reflection journal. Don't add copy that claims to diagnose, treat, or replace therapy. "Your therapist" is fine where it means the user's own.
- Recording needs desktop Chrome or Edge (tab audio); other browsers get transcript upload.
- Never commit `.env.local`.
