import { useEffect, useRef, useState } from "react";
import { useUploadDocuments } from "../api/queries";
import { insertAt } from "../lib/text";

const draftKey = (id: number) => `eddystone.draft.${id}`;

/** What's being written to Eddy: the draft, which survives a reload or leaving the page, and files picked with +. */
export function useComposer(id: number) {
  const [draft, setDraft] = useState(() => localStorage.getItem(draftKey(id)) ?? "");
  const [attached, setAttached] = useState<File[]>([]);
  const upload = useUploadDocuments();
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
    if (draft) localStorage.setItem(draftKey(id), draft);
    else localStorage.removeItem(draftKey(id));
  }, [id, draft]);
  // What dictation put in the draft, to spot words the user corrects before sending (lib/heard).
  const dictatedRef = useRef<string[]>([]);
  const append = (t: string) => {
    dictatedRef.current.push(t);
    setDraft((d) => insertAt(d, t, null));
  };
  return { draft, setDraft, draftRef, attached, setAttached, upload, append, dictatedRef };
}

export type Composer = ReturnType<typeof useComposer>;
