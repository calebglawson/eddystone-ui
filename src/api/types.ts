/** Who the user is and what they call Eddy. say_as is a sounds-like respelling of name for the voice. */
export type Identity = { name: string; say_as: string; pronouns: string; gender_identity: string; assistant_name: string };
export type Profile = { about_md: string; updated_at: string } & Identity;

/** Someone the user talks about. heard_as: how dictation mishears the name, fixed automatically. */
export type Person = {
  id: number;
  name: string;
  aliases: string[];
  heard_as: string[];
  say_as: string;
  relationship: string;
  pronouns: string;
  gender_identity: string;
  notes_md: string;
  updated_at: string;
};
export type PersonInput = Omit<Person, "id" | "updated_at">;
/** A person suggestion's proposed changes: for an existing person, lists add and notes append. */
export type PersonFields = { name: string; aliases: string[] | null; heard_as: string[] | null; say_as: string; relationship: string; pronouns: string; gender_identity: string; notes: string };
export type Reshaped = { text: string; notes: string };

/** The rolling working state of the reflection work, rewritten after each session. */
export type Memory = { body_md: string; source_session_id: number | null; updated_at: string };

export type TimelineEvent = {
  id: number;
  occurred_on: string | null;
  period_label: string;
  title: string;
  body_md: string;
  category: string;
};
export type TimelineInput = Omit<TimelineEvent, "id">;

export type Scored = { code: string; name: string; raw: number; min: number; max: number; band?: string; band_source?: string; parent?: string };
export type QuestionnaireResult = { scores: Scored[]; skipped?: number; safety_concern?: boolean };
export type QuestionnaireResponse = { id: number; questionnaire_code: string; scores: QuestionnaireResult; completed_at: string; explanation_md: string | null };
export type QuestionnaireSummary = {
  code: string;
  name: string;
  cadence_days: number;
  last_completed: string | null;
  /** Whether the user does this questionnaire; one that is off is never due. */
  active: boolean;
  due: boolean;
  /** Each past result's top-level scores, oldest first. */
  history: { date: string; scores: Scored[] }[];
};
export type QuestionnaireDefinition = {
  code: string;
  name: string;
  citation: string;
  source_url: string;
  license_note: string;
  instructions: string;
  timeframe: string;
  note?: string;
  about?: string;
  optional_prompt?: string;
  allow_skip: boolean;
  cadence_days: number;
  scales: { code: string; options: { value: number; label: string }[] }[];
  items: { id: number; text: string; scale: string; optional?: boolean }[];
  scores: ScoreMeta[];
};
export type ScoreReference = {
  cutoff?: number;
  cutoff_label?: string;
  mean?: number;
  sd?: number;
  sample?: string;
  citation: string;
  source_url?: string;
};
export type ScoreMeta = {
  code: string;
  name: string;
  parent?: string;
  min: number;
  max: number;
  bands?: { min: number; max: number; label: string; description?: string }[];
  band_source?: string;
  description?: string;
  high_means?: string;
  low_means?: string;
  reference?: ScoreReference;
};
export type Patterns = {
  skills: { slug: string; completed: number; rated: number; average: number | null }[];
  themes: { theme: string; total: number; by_month: Record<string, number> }[];
  feelings: { date: string; session_id: number; name: string; about: string; intensity: number }[];
};

export type Source = { author: string; title: string; location?: string };
export type Skill = {
  slug: string;
  title: string;
  framework: string;
  tags: string[];
  when_to_use: string;
  sources: Source[];
  body: string;
  authored: boolean;
  /** A built-in skill whose text was changed in Eddystone; it can be restored. */
  edited: boolean;
};
/** The 410 body for a skill removed from the library; merged_into is "" unless it was merged. */
export type RetiredSkill = { error: string; merged_into: string };
export type MergeSuggestion = { id: number; slugs: string[]; reason: string };
export type MergeResult = { slug: string; without_pages: string[] };
/** Renames from Claude: a framework or tag mapped to its canonical name; a tag mapped to "" is dropped. */
export type TagMap = { frameworks: Record<string, string>; tags: Record<string, string> };
export type TagSet = { framework: string; tags: string[] };
export type TagChange = { slug: string; title: string; draft: boolean; from: TagSet; to: TagSet };
export type TidyTagsPreview = { map: TagMap; changes: TagChange[] };

export type Session = { id: number; title: string; started_at: string; ended_at: string | null; kind: "regular" | "setup" };
/** A card Eddy showed in a session: pick a voice, or take a questionnaire (code). */
export type Offer = { id: number; kind: "voice" | "questionnaire"; code: string; created_at: string };
/** A session as listed: with its note's themes and summary once it has ended. */
export type SessionListItem = Session & { themes: string[] | null; summary_md: string | null };
export type Message = { id: number; role: "user" | "assistant"; text: string; created_at: string };
export type Note = {
  session_id: number;
  summary_md: string;
  themes: string[];
  feelings: { name: string; about?: string; intensity: number }[];
  skills_discussed: string[];
  created_at: string;
};

export type CommitmentStatus = "proposed" | "active" | "done" | "dropped";
export type Commitment = {
  id: number;
  session_id: number | null;
  skill_slug: string | null;
  description: string;
  due_on: string | null;
  status: CommitmentStatus;
  outcome_md: string | null;
  helpfulness: number | null;
  followed_up_at: string | null;
  goal_id: number | null;
  created_at: string;
};
/** A PATCH: a key left out keeps the field, null clears it. */
export type CommitmentPatch = Partial<Pick<Commitment, "description" | "due_on" | "status" | "outcome_md" | "helpfulness" | "goal_id">>;

export type GoalStatus = "proposed" | "active" | "achieved" | "dropped";
export type Goal = {
  id: number;
  session_id: number | null;
  title: string;
  why_md: string;
  status: GoalStatus;
  target_on: string | null;
  created_at: string;
  updated_at: string;
};
export type GoalPatch = Partial<Pick<Goal, "title" | "why_md" | "target_on" | "status">>;

export type ProfileSuggestion = {
  id: number;
  session_id: number | null;
  document_id: number | null;
  kind: "about" | "timeline" | "identity" | "person";
  /** identity: Partial<Identity>; person: PersonFields. */
  fields: Record<string, unknown>;
  person_id: number | null;
  about_text: string;
  occurred_on: string | null;
  period_label: string;
  title: string;
  body_md: string;
  category: string;
  reason: string;
  status: "proposed" | "accepted" | "dismissed";
  created_at: string;
};
export type SuggestionPatch = { status: "accepted" | "dismissed" } & Partial<Pick<ProfileSuggestion, "about_text" | "occurred_on" | "period_label" | "title" | "body_md" | "category" | "fields">>;

/** A session's latest context size against the model's limit, in tokens. Null until a reply since the API started. */
export type ContextUse = { tokens: number; window: number };
export type SessionDetail = { session: Session; messages: Message[]; note: Note | null; commitments: Commitment[]; goals: Goal[]; suggestions: ProfileSuggestion[]; offers: Offer[]; context: ContextUse | null; note_pending: boolean; note_error: string };

export type StreamEvent =
  | { type: "text"; text: string }
  | { type: "commitment"; commitment: Commitment }
  | { type: "goal"; goal: Goal }
  | { type: "suggestion"; suggestion: ProfileSuggestion }
  | { type: "offer"; offer: Offer }
  | { type: "error"; text: string }
  | { type: "tool"; text: string }
  | { type: "usage"; context: number; window: number }
  | { type: "done" };

export type Digest = {
  summary_md: string;
  themes: string[];
  insights: string[];
  homework: string[];
  key_moments: { speaker: string; quote: string; why: string }[];
  profile_suggestions: string[];
};
export type DocumentKind = "transcript" | "personal_note";
export type Doc = {
  id: number;
  kind: DocumentKind;
  title: string;
  occurred_on: string | null;
  filename: string;
  self_label: string | null;
  other_label: string | null;
  status: "recording" | "pending" | "digested" | "failed";
  error: string | null;
  digest: Digest | null;
  created_at: string;
};

export type Book = { id: number; title: string; author: string; filename: string; page_count: number; created_at: string };
export type DraftJob = {
  id: number;
  book_id: number;
  first_page: number;
  last_page: number;
  page_offset: number;
  focus: string;
  status: "pending" | "done" | "failed";
  error: string | null;
  batches_done: number;
  batches_total: number;
  created_at: string;
};
export type BooksState = { enabled: boolean; hint?: string; batch_pages: number; books: Book[]; jobs: DraftJob[] };
export type SkillDraft = { slug: string; markdown: string; status: "draft" | "approved"; job_id: number | null; replaces: string[]; updated_at: string };
export type PageRange = { first_page: number; last_page: number; page_offset: number; focus: string };
export type Estimate = { pages: number; estimated_tokens: number; batches: number; batch_pages: number; first_page_preview: string; preview_page: number };
