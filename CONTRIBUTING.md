# Contributing

Thanks for your interest. Eddystone is a personal project, and pull requests aren't accepted for now, so the author keeps the ability to license it differently later. Bug reports and suggestions are welcome as GitHub issues. Please don't include personal or health information in an issue.

## Glossary

The UI's words are the API's words. Database tables keep their original names, because renaming them needs a migration and nobody sees them. When you rename something, change the UI copy, the API routes and JSON, the Go and TypeScript types, and this table in the same change, in both repos.

| The UI says | API (routes, JSON) | Go | Database |
|---|---|---|---|
| **Eddy** is the assistant, **Eddystone** is the app | | | (some deployments keep an `eddy` database) |
| Questionnaire: **Check-ins** are the scheduled ones (Insights tab); **background** ones (Big Five, ACE) sit on Profile | `/questionnaires/*`, `questionnaire_code`, offer kind `questionnaire` | `handlers.questionnaire*`, `database.QuestionnaireResponse`; scoring lives in package `instruments` | `instrument_response`, `measure_choice` |
| **Insights** → Check-ins, Patterns | `/insights/patterns` | `handlers.patterns` | |
| **Trying**: goals, and commitments ("things to try") | `/goals`, `/commitments` | `Goal`, `Commitment` | `goal`, `commitment` |
| A commitment's **due date** (never "check-in") | `due_on` | `DueOn` | `due_on` |
| **Later** (was Someday): commitments parked until a slot frees | status `later`, `later_review_on` | `CommitmentStatusLater`, `LaterReviewOn` | `commitment.status = 'later'`, `someday_review_on` |
| **Times practiced** (was reps) | `/practices`, `/commitments/:id/practices`, `target_times`; Eddy's tools `log_practice`, `delete_practice` | `database.Practice` | `commitment_rep`, `target_reps` |
| **Imports** (was History, then Import and Export): recordings, transcripts, conversations, notes; adding a file is **import**, never upload or add | `/documents`, `/recordings` | `database.Document`, package `imports` | `document` |
| **Summarize** (again) | `POST /documents/:id/summarize`; the result is the `digest` field, status `digested` | `imports.Processor` | `document.digest` |
| **Tidy tags & approaches**; a skill's **approach** (ACT, DBT…) | `/library/tidy-tags/preview`, `/apply`; the field stays `framework`, as in the skill files' front matter | `authoring.TidyTags`, `Skill.Framework`; config call key `skill_retag` (kept so existing configs work) | `skill` |
| **Tidy with Eddy** (About me; was Reshape) | `POST /profile/tidy` | `assistant.TidyAbout`; config call key `reshape` (kept so existing configs work) | |
| **Restore** an edited built-in skill | `POST /library/:slug/restore` | `restoreSkill` | deletes the `skill` row |

Leftover old names that are deliberate: the UI moves `eddy.*` localStorage keys to `eddystone.*` once on load (`src/main.tsx`), and `.gitignore` still blocks `.eddy_config.json` so an older checkout can't commit its database URL.

## UI standards

Every screen has to work on a phone and on a desktop. Build with the shared pieces in `src/components/ui.tsx` and `src/format.ts` rather than styling by hand. When a primitive doesn't fit, change the primitive.

- **Tap targets** are at least 44px (`min-h-11`, or `h-11 w-11` for icons). `Button`, `IconAction`, `ShowMore`, `BackLink`, `Chip`, `linkClass` and `<summary>` already meet this, so don't override their height.
- **Buttons**: `Button` with `primary` for the main action, `ghost` for secondary actions, `link` for quiet ones and `danger` for removing something for good. An icon-only action uses `IconAction` with a `label`. Labels are short verbs; drop the object when the screen already names it ("End", not "End session").
- **Links**: `linkClass` for a link on its own, `textLinkClass` for a link inside a sentence.
- **Headings**: `PageTitle` (one per page), then `SectionHead`, `SubHead` and `CardTitle`. Text is never smaller than `text-xs`.
- **Layout**: a page's sections are spaced `space-y-8`. Pages made of forms cap at `max-w-2xl`. A list of rows is a `listCardClass` container whose rows pad themselves with `px-4 py-3`. A row of buttons wraps (`flex-wrap`).
- **Forms**: every field has a visible label or an `aria-label`, because a placeholder doesn't count. Text fields use `inputClass` (16px, so iOS doesn't zoom). Checkboxes use `Checkbox`, switches `Switch`/`SwitchRow`, and one-of-a-few choices `Segmented`.
- **Showing more**: `ShowMore` for show/hide toggles, and `<details>` for an explanation the reader may open.
- **Touch**: nothing needed is only in a hover or a `title`. Charts take pointer events, so a tap shows what a hover would.
- **Deleting**: delete right away and offer undo (`deferDelete`, `offerUndo` in `src/lib/undo.ts`). Don't ask for confirmation first. Ending a session still asks, because it can't be undone.
- **States**: `Status` shows loading and errors. An empty list says what will fill it.
- **Color**: theme tokens only (`text-danger`, `bg-data`, `accent-water`, ...), so light and dark both work. Status colors are reserved for status.
