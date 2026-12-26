import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "./client";
import { finishStored } from "../voice/recorder";
import type {
  AppInfo,
  AuthState,
  GlossaryTerm,
  TermFields,
  Book,
  DraftJob,
  SessionMatch,
  BooksState,
  Doc,
  Estimate,
  PageRange,
  SkillDraft,
  Commitment,
  CommitmentPatch,
  Practice,
  FeelingRating,
  TherapyItem,
  TherapyItemStatus,
  Goal,
  GoalPatch,
  Suggestion,
  SuggestionPatch,
  QuestionnaireDefinition,
  QuestionnaireResponse,
  QuestionnaireSummary,
  Patterns,
  TimeUse,
  Profile,
  Identity,
  Person,
  PersonInput,
  TidiedAbout,
  Session,
  SessionListItem,
  SessionDetail,
  Memory,
  MergeResult,
  MergeSuggestion,
  TidyTagsPreview,
  TidyTagsResult,
  TidyThemesPreview,
  TidyThemesResult,
  TranscriptSpeakers,
  Explanation,
  RetiredSkill,
  TagMap,
  Skill,
  TimelineEvent,
  TimelineInput,
} from "./types";

/** Mutation meta for a change sent after its card or page may be gone: main.tsx shows this if it fails. */
const failing = (failed?: string) => (failed ? { failed } : undefined);

/** A mutation whose only follow-up is refreshing the given queries once it succeeds. failed: see failing. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function useInvalidating<F extends (...args: any[]) => Promise<any>>(mutationFn: F, invalidate: readonly (readonly unknown[])[], failed?: string) {
  const qc = useQueryClient();
  return useMutation<Awaited<ReturnType<F>>, Error, Parameters<F> extends [] ? void : Parameters<F>[0]>({
    mutationFn: mutationFn as never,
    meta: failing(failed),
    onSuccess: () => invalidate.forEach((queryKey) => qc.invalidateQueries({ queryKey })),
  });
}

export const keys = {
  app: ["app"],
  auth: ["auth"],
  settings: ["settings"],
  profile: ["profile"],
  people: ["people"],
  glossary: ["glossary"],
  memory: ["memory"],
  timeline: ["timeline"],
  questionnaires: ["questionnaires"],
  questionnaire: (code: string) => ["questionnaire", code],
  responses: (code: string) => ["responses", code],
  library: ["library"],
  sessions: ["sessions"],
  session: (id: number) => ["session", id],
  commitments: ["commitments"],
  practices: ["practices"],
  ratings: (sessionId: number) => ["ratings", sessionId],
  therapyItems: ["therapy-items"],
  goals: ["goals"],
  suggestions: ["suggestions"],
  documents: ["documents"],
  document: (id: number) => ["document", id],
  books: ["books"],
  drafts: ["drafts"],
  patterns: ["patterns"],
  timeUse: ["time-use"],
  overlaps: ["overlaps"],
  /** One skill's Markdown; with no slug, every skill's (for invalidating). */
  skillMarkdown: (slug?: string) => (slug === undefined ? ["skill-markdown"] : ["skill-markdown", slug]),
  retiredSkill: (slug: string) => ["retired-skill", slug],
  sessionSearch: (q: string) => ["session-search", q],
  voiceStatus: ["voice-status"],
  voices: ["voices"],
  liveRecordings: ["live-recordings"],
};

/** Whether a login exists and this browser is signed in; checked again whenever the tab comes back. */
export const useAuth = () => useQuery({ queryKey: keys.auth, queryFn: () => api.get<AuthState>("/auth"), staleTime: 0, refetchOnWindowFocus: true });
export const useApp = () => useQuery({ queryKey: keys.app, queryFn: () => api.get<AppInfo>("/app"), staleTime: Infinity });
export const useAcknowledge = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (version: string) => api.post<void>("/app/acknowledge", { version }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.app }),
  });
};
/** Lists the speaker labels in a transcript file, so the user can say which is them. */
export const useTranscriptSpeakers = () =>
  useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api.upload<TranscriptSpeakers>("/documents/speakers", form);
    },
  });
export const useProfile = () => useQuery({ queryKey: keys.profile, queryFn: () => api.get<Profile>("/profile") });
export const useTimeline = () => useQuery({ queryKey: keys.timeline, queryFn: () => api.get<TimelineEvent[]>("/timeline") });
// Lists that say what's due refetch when the app comes back into view, which on a phone may be hours later.
export const useQuestionnaires = () =>
  useQuery({ queryKey: keys.questionnaires, queryFn: () => api.get<QuestionnaireSummary[]>("/questionnaires"), refetchOnWindowFocus: true });
/** Switch a questionnaire on or off. */
export const useSetQuestionnaireActive = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, active }: { code: string; active: boolean }) => api.put<void>(`/questionnaires/${code}/active`, { active }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.questionnaires }),
  });
};
export const useQuestionnaire = (code: string) =>
  useQuery({ queryKey: keys.questionnaire(code), queryFn: () => api.get<QuestionnaireDefinition>(`/questionnaires/${code}`), staleTime: Infinity });
export const useQuestionnaireResponses = (code: string) =>
  useQuery({ queryKey: keys.responses(code), queryFn: () => api.get<QuestionnaireResponse[]>(`/questionnaires/${code}/responses`) });
export const useTimeUse = () => useQuery({ queryKey: keys.timeUse, queryFn: () => api.get<TimeUse>("/insights/time"), refetchOnWindowFocus: true });
export const usePatterns = () => useQuery({ queryKey: keys.patterns, queryFn: () => api.get<Patterns>("/insights/patterns") });
export const useLibrary = () => useQuery({ queryKey: keys.library, queryFn: () => api.get<Skill[]>("/library") });
/** "slow-exhale" as "Slow exhale", for a skill the library doesn't list. */
const deslug = (slug: string) => {
  const words = slug.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
/** Looks up a skill's title by slug, falling back to a readable slug while the library loads or for retired skills. */
export function useSkillTitle() {
  const lib = useLibrary();
  return (slug: string) => lib.data?.find((s) => s.slug === slug)?.title ?? deslug(slug);
}
/** Full-text search over what was said in sessions and their notes; idle under 3 characters. */
export const useSessionSearch = (q: string) =>
  useQuery({
    queryKey: keys.sessionSearch(q),
    queryFn: () => api.get<SessionMatch[]>(`/sessions/search?q=${encodeURIComponent(q)}`),
    enabled: q.length >= 3,
    placeholderData: (prev) => prev,
  });
// --- library editing and merging

const useLibraryMutation = <V, R = unknown>(fn: (v: V) => Promise<R>, failed?: string) => {
  const qc = useQueryClient();
  return useMutation({
    meta: failing(failed),
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.library });
      qc.invalidateQueries({ queryKey: keys.skillMarkdown() });
    },
  });
};
export const useSkillMarkdown = (slug: string, enabled: boolean) =>
  useQuery({ queryKey: keys.skillMarkdown(slug), queryFn: () => api.getText(`/library/${slug}/markdown`), enabled });
/** A skill that isn't in the library: whether it was removed, and what it was merged into. */
export const useRetiredSkill = (slug: string, enabled: boolean) =>
  useQuery({
    queryKey: keys.retiredSkill(slug),
    enabled,
    retry: false,
    queryFn: () =>
      api.get(`/library/${slug}`).then(
        () => null,
        (e: unknown) => {
          // 410 Gone: removed from the library; 404: never existed.
          if (!(e instanceof ApiError) || e.status !== 410) return null;
          return { mergedInto: (e.body as RetiredSkill).merged_into };
        },
      ),
  });
export const useEditSkill = () =>
  useLibraryMutation(({ slug, markdown }: { slug: string; markdown: string }) => api.put<Skill>(`/library/${slug}`, { markdown }));
export const useRetireSkill = () => useLibraryMutation((slug: string) => api.del(`/library/${slug}`), "Couldn't remove the skill");
export const useRestoreSkill = () => useLibraryMutation((slug: string) => api.post(`/library/${slug}/restore`));
export const useOverlaps = () => useQuery({ queryKey: keys.overlaps, queryFn: () => api.get<MergeSuggestion[]>("/library/overlaps") });
export function useFindOverlaps() {
  const qc = useQueryClient();
  return useMutation({
    // slugs limits the search to groups containing one of those skills.
    mutationFn: (slugs?: string[]) => api.post<MergeSuggestion[]>("/library/overlaps", slugs ? { slugs } : {}),
    onSuccess: (data) => qc.setQueryData(keys.overlaps, data),
  });
}
export const useDismissOverlap = () =>
  useInvalidating((id: number) => api.post(`/library/overlaps/${id}/dismiss`), [keys.overlaps], "Couldn't dismiss the overlap");
export function useMergeSkills() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (slugs: string[]) => api.post<MergeResult>("/library/merge", { slugs }),
    // The suggestion leaves the open list once its draft is written.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.drafts });
      qc.invalidateQueries({ queryKey: keys.overlaps });
    },
  });
}

/** Asks Claude which themes say the same thing; nothing is saved. */
export const usePreviewTidyThemes = () => useMutation({ mutationFn: () => api.post<TidyThemesPreview>("/insights/tidy-themes/preview") });
export const useApplyTidyThemes = () =>
  useInvalidating((aliases: Record<string, string>) => api.post<TidyThemesResult>("/insights/tidy-themes/apply", { aliases }), [keys.patterns]);

/** Asks Claude for a consolidated framework and tag vocabulary; nothing is saved. */
export const usePreviewTidyTags = () => useMutation({ mutationFn: () => api.post<TidyTagsPreview>("/library/tidy-tags/preview") });
export const useApplyTidyTags = () =>
  useInvalidating((map: TagMap) => api.post<TidyTagsResult>("/library/tidy-tags/apply", { map }), [keys.library, keys.drafts]);

export const useSessions = () => useQuery({ queryKey: keys.sessions, queryFn: () => api.get<SessionListItem[]>("/sessions"), refetchOnWindowFocus: true });
/** A session; polls while its note is being written. */
export const useSession = (id: number, enabled = true) =>
  useQuery({
    queryKey: keys.session(id),
    queryFn: () => api.get<SessionDetail>(`/sessions/${id}`),
    enabled,
    refetchInterval: (q) => (q.state.data?.note_pending ? 2000 : false),
  });
/** Deletes a session for good; the server rebuilds the client memory if it had a note. */
export const useDeleteSession = () =>
  useInvalidating(
    (id: number) => api.del(`/sessions/${id}`),
    [keys.sessions, keys.memory, keys.commitments, keys.goals, keys.suggestions, keys.therapyItems, keys.practices, keys.patterns, keys.timeUse],
    "Couldn't delete the session",
  );
export const useCommitments = (status?: string) =>
  useQuery({
    queryKey: [...keys.commitments, status ?? "all"],
    queryFn: () => api.get<Commitment[]>(`/commitments${status ? `?status=${status}` : ""}`),
    refetchOnWindowFocus: true,
  });

export const useGoals = () => useQuery({ queryKey: keys.goals, queryFn: () => api.get<Goal[]>("/goals") });
export const useSuggestions = (filter: { status?: string }) =>
  useQuery({
    queryKey: [...keys.suggestions, filter],
    queryFn: () => {
      const q = new URLSearchParams();
      if (filter.status) q.set("status", filter.status);
      return api.get<Suggestion[]>(`/profile/suggestions?${q}`);
    },
  });

export function useSaveGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: GoalPatch & { id?: number }) => (id ? api.patch<Goal>(`/goals/${id}`, patch) : api.post<Goal>("/goals", patch)),
    onSuccess: (g) => {
      qc.invalidateQueries({ queryKey: keys.goals });
      // Accepting a suggested goal can link commitments to it.
      qc.invalidateQueries({ queryKey: keys.commitments });
      if (g.session_id) qc.invalidateQueries({ queryKey: keys.session(g.session_id) });
    },
  });
}

export function useResolveSuggestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: SuggestionPatch & { id: number }) => api.patch<Suggestion>(`/profile/suggestions/${id}`, patch),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: keys.suggestions });
      qc.invalidateQueries({
        queryKey: {
          about: keys.profile,
          identity: keys.profile,
          timeline: keys.timeline,
          person: keys.people,
          commitment: keys.commitments,
          term: keys.glossary,
        }[s.kind],
      });
      if (s.session_id) qc.invalidateQueries({ queryKey: keys.session(s.session_id) });
    },
  });
}

export const useMemory = () => useQuery({ queryKey: keys.memory, queryFn: () => api.get<Memory>("/memory") });

export function useSaveMemory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body_md: string) => api.put<Memory>("/memory", { body_md }),
    onSuccess: (m) => qc.setQueryData(keys.memory, m),
  });
}

export function useSaveIdentity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: Identity) => api.put<Profile>("/profile/identity", id),
    onSuccess: (p) => qc.setQueryData(keys.profile, p),
  });
}

/** Proposes a rewrite of About me; nothing is saved. */
export const useTidyAbout = () =>
  useMutation({ mutationFn: (body: { text: string; instruction: string; fill_gaps: boolean }) => api.post<TidiedAbout>("/profile/tidy", body) });

export const usePeople = () => useQuery({ queryKey: keys.people, queryFn: () => api.get<Person[]>("/people") });

export const useSavePerson = () =>
  useInvalidating(({ id, ...p }: PersonInput & { id?: number }) => (id ? api.put<Person>(`/people/${id}`, p) : api.post<Person>("/people", p)), [keys.people]);

export const useDeletePerson = () => useInvalidating((id: number) => api.del(`/people/${id}`), [keys.people], "Couldn't delete the person");

export const useGlossary = () => useQuery({ queryKey: keys.glossary, queryFn: () => api.get<GlossaryTerm[]>("/glossary") });

export const useSaveTerm = () =>
  useInvalidating(
    ({ id, ...t }: TermFields & { id?: number }) => (id ? api.put<GlossaryTerm>(`/glossary/${id}`, t) : api.post<GlossaryTerm>("/glossary", t)),
    [keys.glossary],
  );

export const useDeleteTerm = () => useInvalidating((id: number) => api.del(`/glossary/${id}`), [keys.glossary], "Couldn't delete the term");

/** Asks Eddy to find people in past sessions; they arrive as suggestions. */
export const useFindPeople = () => useInvalidating(() => api.post<Suggestion[]>("/people/find"), [keys.suggestions]);

export function useSaveProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (about_md: string) => api.put<Profile>("/profile", { about_md }),
    onSuccess: (p) => qc.setQueryData(keys.profile, p),
  });
}

export function useSaveTimelineEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: TimelineInput & { id?: number }) =>
      id ? api.put<TimelineEvent>(`/timeline/${id}`, input) : api.post<TimelineEvent>("/timeline", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.timeline }),
  });
}

export const useDeleteTimelineEvent = () => useInvalidating((id: number) => api.del(`/timeline/${id}`), [keys.timeline], "Couldn't delete the event");

export function useSubmitResponse(code: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (answers: Record<number, number>) => api.post<QuestionnaireResponse>(`/questionnaires/${code}/responses`, { answers }),
    onSuccess: (r) => {
      // Shown at once, so a crisis card on the results doesn't wait for (or depend on) the reload.
      qc.setQueryData<QuestionnaireResponse[]>(keys.responses(code), (old) => old && [...old, r]);
      qc.invalidateQueries({ queryKey: keys.responses(code) });
      qc.invalidateQueries({ queryKey: keys.questionnaires });
    },
  });
}

export function useExplain(code: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.post<Explanation>(`/questionnaires/${code}/responses/${id}/explain`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.responses(code) }),
  });
}

export const useCreateSession = () => useInvalidating((opts?: { setup?: boolean }) => api.post<Session>("/sessions", opts ?? {}), [keys.sessions]);

export function useEndSession(id: number) {
  const qc = useQueryClient();
  return useMutation({
    // The note is written in the background; the session polls until it lands.
    mutationFn: () => api.post<void>(`/sessions/${id}/end`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.session(id) });
      qc.invalidateQueries({ queryKey: keys.sessions });
    },
  });
}

export function usePatchCommitment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: CommitmentPatch & { id: number }) => api.patch<Commitment>(`/commitments/${id}`, patch),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: keys.commitments });
      qc.invalidateQueries({ queryKey: keys.patterns });
      if (c.session_id) qc.invalidateQueries({ queryKey: keys.session(c.session_id) });
    },
  });
}

export type NewCommitment = { description: string; goal_id?: number | null; due_on?: string | null; due_time?: string | null; skill_slug?: string | null };
export const useCreateCommitment = () => useInvalidating((c: NewCommitment) => api.post<Commitment>("/commitments", c), [keys.commitments]);

export const useDocuments = () =>
  useQuery({
    queryKey: keys.documents,
    queryFn: () => api.get<Doc[]>("/documents"),
    refetchInterval: (q) => (q.state.data?.some((d) => d.status === "pending") ? 3000 : false),
  });
export const useDocument = (id: number) =>
  useQuery({
    queryKey: keys.document(id),
    queryFn: () => api.get<Doc>(`/documents/${id}`),
    refetchInterval: (q) => (q.state.data?.status === "pending" ? 3000 : false),
  });

export const useUploadDocuments = () => useInvalidating((form: FormData) => api.upload<Doc[]>("/documents", form), [keys.documents]);

/** Sends any audio this browser still holds for the recording, then finishes it. */
export const useFinishRecording = () => useInvalidating(finishStored, [keys.documents]);

export function useResummarize() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.post<void>(`/documents/${id}/summarize`),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: keys.documents });
      qc.invalidateQueries({ queryKey: keys.document(id) });
    },
  });
}

export const useDeleteDocument = () =>
  useInvalidating((id: number) => api.del(`/documents/${id}`), [keys.documents, keys.patterns], "Couldn't delete the import");

export const useBooks = () =>
  useQuery({
    queryKey: keys.books,
    queryFn: () => api.get<BooksState>("/books"),
    refetchInterval: (q) => (q.state.data?.jobs.some((j) => j.status === "pending") ? 3000 : false),
  });

export const useUploadBook = () => useInvalidating((form: FormData) => api.upload<Book>("/books", form), [keys.books]);

export const useDeleteBook = () => useInvalidating((id: number) => api.del(`/books/${id}`), [keys.books], "Couldn't remove the book");

export const useEstimate = () =>
  useMutation({ mutationFn: ({ bookId, range }: { bookId: number; range: PageRange }) => api.post<Estimate>(`/books/${bookId}/estimate`, range) });

export const useCreateDraftJob = () =>
  useInvalidating(({ bookId, range }: { bookId: number; range: PageRange }) => api.post<DraftJob>(`/books/${bookId}/jobs`, range), [keys.books]);

export const useRetryDraftJob = () => useInvalidating((id: number) => api.post<void>(`/books/jobs/${id}/retry`), [keys.books]);

export const useDrafts = () => useQuery({ queryKey: keys.drafts, queryFn: () => api.get<SkillDraft[]>("/skill-drafts") });

function useDraftMutation<V>(fn: (v: V) => Promise<unknown>, failed?: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: failing(failed),
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.drafts });
      qc.invalidateQueries({ queryKey: keys.library });
      // Approving a merged draft closes its suggestion; discarding one reopens it.
      qc.invalidateQueries({ queryKey: keys.overlaps });
    },
  });
}
export const useSaveDraft = () =>
  useDraftMutation(({ slug, markdown }: { slug: string; markdown: string }) => api.put<SkillDraft>(`/skill-drafts/${slug}`, { markdown }));
export const useApproveDraft = () => useDraftMutation((slug: string) => api.post(`/skill-drafts/${slug}/approve`));
export const useDeleteDraft = () => useDraftMutation((slug: string) => api.del(`/skill-drafts/${slug}`), "Couldn't discard the draft");

// --- times practiced and the bring-to-therapy list

export const usePractices = () => useQuery({ queryKey: keys.practices, queryFn: () => api.get<Practice[]>("/practices"), refetchOnWindowFocus: true });
export const useAddPractice = () =>
  useInvalidating(
    ({ commitmentId, note_md }: { commitmentId: number; note_md: string }) => api.post<Practice>(`/commitments/${commitmentId}/practices`, { note_md }),
    [keys.practices],
  );
export const useDeletePractice = () => useInvalidating((id: number) => api.del(`/practices/${id}`), [keys.practices], "Couldn't delete the time practiced");
export function useSetTargetTimes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ commitmentId, target_times }: { commitmentId: number; target_times: number | null }) =>
      api.put<Commitment>(`/commitments/${commitmentId}/target-times`, { target_times }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.commitments }),
  });
}

/** The open bring-to-therapy items; with all, the brought and dropped ones too. */
export const useTherapyItems = (all = false) =>
  useQuery({
    queryKey: [...keys.therapyItems, all],
    queryFn: () => api.get<TherapyItem[]>(`/therapy-items${all ? "?all=1" : ""}`),
    refetchOnWindowFocus: true,
  });
function useTherapyMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: keys.therapyItems }) });
}
export const useAddTherapyItem = () => useTherapyMutation((body_md: string) => api.post<TherapyItem>("/therapy-items", { body_md }));
export const useUpdateTherapyItem = () =>
  useTherapyMutation(({ id, body_md, status }: { id: number; body_md: string; status: TherapyItemStatus }) =>
    api.put<TherapyItem>(`/therapy-items/${id}`, { body_md, status }),
  );

// --- feeling ratings

export const useFeelingRatings = (sessionId: number) =>
  useQuery({ queryKey: keys.ratings(sessionId), queryFn: () => api.get<FeelingRating[]>(`/sessions/${sessionId}/ratings`) });
export function useAddFeelingRating(sessionId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (r: { name: string; about: string; intensity: number }) => api.post<FeelingRating>(`/sessions/${sessionId}/ratings`, r),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.ratings(sessionId) }),
  });
}
export function useDeleteFeelingRating(sessionId: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: number) => api.del(`/ratings/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: keys.ratings(sessionId) }) });
}
