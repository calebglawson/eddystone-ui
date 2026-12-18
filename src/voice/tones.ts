/**
 * Short tones that confirm a voice command, so it's clear it was heard without looking at the screen.
 * Synthesised, so they work with read-aloud off or no speech service.
 */
export type Tone = "pause" | "resume" | "armEnd" | "cantEnd";

// Frequencies in Hz, one per beep.
const BEEPS: Record<Tone, number[]> = {
  pause: [660, 440],
  resume: [440, 660],
  armEnd: [550],
  cantEnd: [220],
};
const BEEP_S = 0.12;
const GAP_S = 0.04;

let ctx: AudioContext | null = null;

export function playTone(tone: Tone) {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    let t = ctx.currentTime;
    for (const hz of BEEPS[tone]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone === "cantEnd" ? "square" : "sine";
      osc.frequency.value = hz;
      // A quick fade in and out, so the beep doesn't click.
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.15, t + 0.01);
      gain.gain.linearRampToValueAtTime(0, t + BEEP_S);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + BEEP_S);
      t += BEEP_S + GAP_S;
    }
  } catch {
    // No audio output: the banner and card still show what happened.
  }
}
