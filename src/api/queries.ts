import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, finishRecording } from "./client";
import type {
  AppInfo,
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
  Rep,
  FeelingRating,
  TherapyItem,
  TherapyItemStatus,
  Goal,
  GoalPatch,
  ProfileSuggestion,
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
  Reshaped,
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

export const keys = {
  app: ["app"],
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
  opening: ["opening"],
  session: (id: number) => ["session", id],
  commitments: ["commitments"],
  reps: ["reps"],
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
};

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

const useLibraryMutation = <V, R = unknown>(fn: (v: V) => Promise<R>) => {
  const qc = useQueryClient();
  return useMutation({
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
export const useRetireSkill = () => useLibraryMutation((slug: string) => api.del(`/library/${slug}`));
export const useRestoreSkill = () => useLibraryMutation((slug: string) => api.post(`/library/${slug}/restore`));
export const useOverlaps = () => useQuery({ queryKey: keys.overlaps, queryFn: () => api.get<MergeSuggestion[]>("/library/overlaps") });
export function useFindOverlaps() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<MergeSuggestion[]>("/library/overlaps"),
    onSuccess: (data) => qc.setQueryData(keys.overlaps, data),
  });
}
export function useDismissOverlap() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.post(`/library/overlaps/${id}/dismiss`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.overlaps }),
  });
}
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
export function useApplyTidyThemes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (aliases: Record<string, string>) => api.post<TidyThemesResult>("/insights/tidy-themes/apply", { aliases }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.patterns }),
  });
}

/** Asks Claude for a consolidated framework and tag vocabulary; nothing is saved. */
export const usePreviewTidyTags = () => useMutation({ mutationFn: () => api.post<TidyTagsPreview>("/library/tidy-tags/preview") });
export function useApplyTidyTags() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (map: TagMap) => api.post<TidyTagsResult>("/library/tidy-tags/apply", { map }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.library });
      qc.invalidateQueries({ queryKey: keys.drafts });
    },
  });
}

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
export function useDeleteSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.del(`/sessions/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.sessions });
      qc.invalidateQueries({ queryKey: keys.memory });
      qc.invalidateQueries({ queryKey: keys.commitments });
      qc.invalidateQueries({ queryKey: keys.patterns });
    },
  });
}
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
      return api.get<ProfileSuggestion[]>(`/profile/suggestions?${q}`);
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
    mutationFn: ({ id, ...patch }: SuggestionPatch & { id: number }) => api.patch<ProfileSuggestion>(`/profile/suggestions/${id}`, patch),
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
export const useReshapeAbout = () =>
  useMutation({ mutationFn: (body: { text: string; instruction: string; fill_gaps: boolean }) => api.post<Reshaped>("/profile/reshape", body) });

export const usePeople = () => useQuery({ queryKey: keys.people, queryFn: () => api.get<Person[]>("/people") });

export function useSavePerson() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...p }: PersonInput & { id?: number }) => (id ? api.put<Person>(`/people/${id}`, p) : api.post<Person>("/people", p)),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.people }),
  });
}

export function useDeletePerson() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: number) => api.del(`/people/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: keys.people }) });
}

export const useGlossary = () => useQuery({ queryKey: keys.glossary, queryFn: () => api.get<GlossaryTerm[]>("/glossary") });

export function useSaveTerm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...t }: TermFields & { id?: number }) => (id ? api.put<GlossaryTerm>(`/glossary/${id}`, t) : api.post<GlossaryTerm>("/glossary", t)),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.glossary }),
  });
}

export function useDeleteTerm() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: number) => api.del(`/glossary/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: keys.glossary }) });
}

/** Asks Eddy to find people in past sessions; they arrive as suggestions. */
export function useFindPeople() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<ProfileSuggestion[]>("/people/find"),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.suggestions }),
  });
}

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

export function useDeleteTimelineEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.del(`/timeline/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.timeline }),
  });
}

export function useSubmitResponse(code: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (answers: Record<number, number>) => api.post<QuestionnaireResponse>(`/questionnaires/${code}/responses`, { answers }),
    onSuccess: () => {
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

/**
 * The waiting session that holds Home's greeting, made by the server if needed (or null while a
 * session is in progress). Refetched on focus: the server swaps a greeting over an hour old.
 */
export const useOpeningSession = (enabled: boolean) =>
  useQuery({
    queryKey: keys.opening,
    queryFn: async () => (await api.post<Session | undefined>("/sessions/opening")) ?? null,
    enabled,
    refetchOnWindowFocus: true,
  });

export function useCreateSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (opts?: { setup?: boolean }) => api.post<Session>("/sessions", opts ?? {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.sessions }),
  });
}

export function useEndSession(id: number) {
  const qc = useQueryClient();
  return useMutation({
    // The note is written in the background; the session polls until it lands.
    mutationFn: () => api.post<void>(`/sessions/${id}/end`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.session(id) }),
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
export function useCreateCommitment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (c: NewCommitment) => api.post<Commitment>("/commitments", c),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.commitments }),
  });
}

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

export function useUploadDocuments() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (form: FormData) => api.upload<Doc[]>("/documents", form),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.documents }),
  });
}

export function useFinishRecording() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: finishRecording,
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.documents }),
  });
}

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

export function useDeleteDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.del(`/documents/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.documents });
      qc.invalidateQueries({ queryKey: keys.patterns });
    },
  });
}

export const useBooks = () =>
  useQuery({
    queryKey: keys.books,
    queryFn: () => api.get<BooksState>("/books"),
    refetchInterval: (q) => (q.state.data?.jobs.some((j) => j.status === "pending") ? 3000 : false),
  });

export function useUploadBook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (form: FormData) => api.upload<Book>("/books", form),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.books }),
  });
}

export function useDeleteBook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.del(`/books/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.books }),
  });
}

export const useEstimate = () =>
  useMutation({ mutationFn: ({ bookId, range }: { bookId: number; range: PageRange }) => api.post<Estimate>(`/books/${bookId}/estimate`, range) });

export function useCreateDraftJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ bookId, range }: { bookId: number; range: PageRange }) => api.post<DraftJob>(`/books/${bookId}/jobs`, range),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.books }),
  });
}

export function useRetryDraftJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.post<void>(`/books/jobs/${id}/retry`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.books }),
  });
}

export const useDrafts = () => useQuery({ queryKey: keys.drafts, queryFn: () => api.get<SkillDraft[]>("/skill-drafts") });

function useDraftMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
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
export const useDeleteDraft = () => useDraftMutation((slug: string) => api.del(`/skill-drafts/${slug}`));

// --- practice reps and the bring-to-therapy list

export const useReps = () => useQuery({ queryKey: keys.reps, queryFn: () => api.get<Rep[]>("/reps"), refetchOnWindowFocus: true });
export function useAddRep() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ commitmentId, note_md }: { commitmentId: number; note_md: string }) => api.post<Rep>(`/commitments/${commitmentId}/reps`, { note_md }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.reps }),
  });
}
export function useDeleteRep() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: number) => api.del(`/reps/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: keys.reps }) });
}
export function useSetTargetReps() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ commitmentId, target_reps }: { commitmentId: number; target_reps: number | null }) =>
      api.put<Commitment>(`/commitments/${commitmentId}/target-reps`, { target_reps }),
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
export const useDeleteTherapyItem = () => useTherapyMutation((id: number) => api.del(`/therapy-items/${id}`));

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
