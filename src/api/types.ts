// API types. The shapes come from the Go structs the API sends, generated into ./generated
// by `make types` in the eddystone repo; don't edit those files. This file gives them the
// names the UI uses and adds the few types that only exist on this side (request bodies,
// the stream event union).
import type * as assistant from "./generated/assistant";
import type * as authoring from "./generated/authoring";
import type * as database from "./generated/database";
import type * as handlers from "./generated/handlers";
import type * as instruments from "./generated/instruments";
import type * as library from "./generated/library";

export type Day = database.Day;

/** Who the user is and what they call Eddy. say_as is a sounds-like respelling of name for the voice. */
export type Identity = database.Identity;
export type Profile = database.Profile;

/** App settings, kept on the server so a browser that clears its storage keeps them. */
export type Settings = database.Settings;
/** Only the fields given change. */
export type SettingsUpdate = Partial<database.SettingsUpdate>;

/** Someone the user talks about. heard_as: how dictation mishears the name, fixed automatically. */
export type Person = database.Person;
export type PersonInput = Omit<Person, "id" | "updated_at">;
export type GlossaryTerm = database.GlossaryTerm;
export type TermFields = database.TermFields;
/** A person suggestion's proposed changes: for an existing person, lists add and notes append. */
export type PersonFields = database.PersonFields;
export type TidiedAbout = assistant.TidiedAbout;

/** The rolling working state of the reflection work, rewritten after each session. */
export type Memory = database.Memory;

export type TimelineEvent = database.TimelineEvent;
export type TimelineInput = Omit<TimelineEvent, "id">;

export type Scored = instruments.Scored;
export type QuestionnaireResult = instruments.Result;
export type QuestionnaireResponse = database.QuestionnaireResponse;
export type QuestionnaireSummary = handlers.QuestionnaireSummary;
export type QuestionnaireDefinition = instruments.Public;
export type ScoreReference = instruments.Reference;
export type ScoreMeta = instruments.PublicScore;
export type Patterns = handlers.Patterns;
/** Sessions and active minutes this week and last. */
export type TimeUse = handlers.TimeUse;

export type Source = library.Source;
export type Skill = library.Skill;
/** The 410 body for a skill removed from the library; merged_into is "" unless it was merged. */
export type RetiredSkill = handlers.RetiredSkill;
export type MergeSuggestion = database.MergeSuggestion;
export type MergeResult = authoring.MergeResult;
/** Renames from Claude: a framework or tag mapped to its canonical name; a tag mapped to "" is dropped. */
export type TagMap = authoring.TagMap;
export type TagSet = authoring.TagSet;
export type TagChange = authoring.TagChange;
export type TidyTagsPreview = handlers.TidyTagsPreview;

export type Session = database.Session;
/** A card Eddy showed in a session: pick a voice, or take a questionnaire (code). */
export type Offer = database.Offer;
/** A session as listed: with its note's themes and summary once it has ended. */
export type SessionListItem = database.SessionListItem;
export type SessionMatch = database.SessionMatch;
export type Message = database.Message;
export type Attachment = handlers.Attachment;
export type Note = database.Note;

export type CommitmentStatus = database.CommitmentStatus;
export type CommitmentChange = database.CommitmentChange;
export type Commitment = database.Commitment;
/** One time the user practised an open commitment. */
export type Practice = database.Practice;
/** Something set aside to bring to therapy. */
export type TherapyItem = database.TherapyItem;
export type TherapyItemStatus = database.TherapyItemStatus;
/** A feeling the user rated themselves during a session. */
export type FeelingRating = database.FeelingRating;
/** A PATCH: a key left out keeps the field, null clears it. */
export type CommitmentPatch = Partial<
  Pick<Commitment, "description" | "due_on" | "due_time" | "status" | "outcome_md" | "helpfulness" | "goal_id" | "later_review_on">
>;

export type GoalStatus = database.GoalStatus;
export type Goal = database.Goal;
export type GoalPatch = Partial<Pick<Goal, "title" | "why_md" | "target_on" | "target_time" | "status" | "link_commitment_ids">>;

/** fields: Partial<Identity> for an identity suggestion, PersonFields for a person. */
export type ProfileSuggestion = Omit<database.ProfileSuggestion, "fields"> & { fields: Record<string, unknown> };
export type SuggestionPatch = { status: "accepted" | "dismissed" } & Partial<
  Pick<ProfileSuggestion, "about_text" | "occurred_on" | "occurred_time" | "period_label" | "title" | "body_md" | "category" | "fields">
>;

/** A session's latest context size against the model's limit, in tokens. Null until a reply since the API started. */
export type ContextUse = NonNullable<handlers.SessionDetail["context"]>;
export type SessionDetail = Omit<handlers.SessionDetail, "suggestions"> & { suggestions: ProfileSuggestion[] };

/** One server-sent event of a reply (assistant.Event, split by type). */
export type StreamEvent =
  | { type: "text"; text: string }
  | { type: "text_end" }
  | { type: "commitment"; commitment: Commitment }
  | { type: "goal"; goal: Goal }
  | { type: "suggestion"; suggestion: ProfileSuggestion }
  | { type: "offer"; offer: Offer }
  | { type: "error"; text: string }
  | { type: "tool"; text: string }
  // A talk-over joined the reply (text is what the user said); rewind takes back a cut-short round's text.
  | { type: "joined"; text: string }
  | { type: "rewind"; text: string }
  | { type: "usage"; context: number; window: number }
  | { type: "done" };

export type Digest = database.Digest;
export type DocumentKind = database.DocumentKind;
export type Doc = database.Document;

export type Book = database.Book;
export type DraftJob = database.DraftJob;
export type BooksState = handlers.BooksState;
export type SkillDraft = database.SkillRow;
export type PageRange = { first_page: number; last_page: number; page_offset: number; focus: string };
export type Estimate = handlers.Estimate;

export type AppInfo = handlers.AppInfo;
/** Whether a login exists and this request is signed in; served signed out. */
export type AuthState = handlers.AuthState;
export type VoiceStatus = handlers.VoiceStatus;
export type DiscardResult = handlers.DiscardResult;
export type Explanation = handlers.Explanation;
export type Transcription = handlers.Transcription;
export type TranscriptSpeakers = handlers.TranscriptSpeakers;
export type TidyTagsResult = handlers.TidyTagsResult;
export type TidyThemesPreview = handlers.TidyThemesPreview;
export type TidyThemesResult = handlers.TidyThemesResult;
