import { afterEach, beforeEach, expect, test, vi } from "vitest";

const api = vi.hoisted(() => ({ addRecordingSegment: vi.fn(), finishRecording: vi.fn() }));
vi.mock("../api/client", async (original) => ({ ...(await original<object>()), ...api }));

const held: { name: string }[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { addEventListener: () => {} });
  vi.stubGlobal("document", { addEventListener: () => {} });
  vi.stubGlobal("navigator", { locks: { query: async () => ({ held }) } });
});
afterEach(() => {
  held.length = 0;
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// No IndexedDB here, so the outbox keeps clips in memory.
async function stored(docId: number) {
  const outbox = await import("./outbox");
  await outbox.putSession({ docId, startedAt: Date.now(), stopped: false });
  await outbox.putClip({ docId, speaker: "you", startMs: 0, wav: new Blob(["x"]) });
  return { outbox, ...(await import("./recorder")) };
}

test("a clip is kept until the server takes it, and only then is the recording finished", async () => {
  const { outbox, finishStored } = await stored(1);
  api.addRecordingSegment.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({ text: "hi" });
  const done = finishStored(1);
  await vi.advanceTimersByTimeAsync(500);
  expect(await outbox.listClips(1)).toHaveLength(1);
  expect(api.finishRecording).not.toHaveBeenCalled();
  await vi.runAllTimersAsync();
  await done;
  expect(await outbox.listClips(1)).toHaveLength(0);
  expect(api.finishRecording).toHaveBeenCalledOnce();
});

test("a recording that is live in another tab can't be finished from this one", async () => {
  const { outbox, finishStored } = await stored(2);
  held.push({ name: "eddystone.recording.2" });
  await expect(finishStored(2)).rejects.toThrow("another tab");
  expect(await outbox.listClips(2)).toHaveLength(1);
  expect(api.finishRecording).not.toHaveBeenCalled();
});
