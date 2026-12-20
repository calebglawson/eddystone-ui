import { afterEach, expect, test, vi } from "vitest";
import { Disconnected, streamGreeting } from "./client";

/** A response whose body arrives in the given chunks, then ends. */
function serve(chunks: string[]) {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const s of chunks) c.enqueue(new TextEncoder().encode(s));
      c.close();
    },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { status: 200 })),
  );
}

async function collect(chunks: string[]) {
  serve(chunks);
  const out: unknown[] = [];
  for await (const ev of streamGreeting(1, false)) out.push(ev);
  return out;
}

afterEach(() => vi.unstubAllGlobals());

test("frames split across chunks are joined, and the stream ends at done", async () => {
  const evs = await collect(['data: {"type":"text","te', 'xt":"Hi"}\n\ndata: {"type":"text","text":"!"}\n', '\ndata: {"type":"done"}\n\n']);
  expect(evs).toEqual([
    { type: "text", text: "Hi" },
    { type: "text", text: "!" },
  ]);
});

test("a stream that closes before done is a disconnect, so the reply can be resumed", async () => {
  await expect(collect(['data: {"type":"text","text":"Hi"}\n\n'])).rejects.toBeInstanceOf(Disconnected);
});
