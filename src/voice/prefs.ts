export const VOICE_KEY = "eddy.voice";

export const readAloudVoice = (fallback: string) => localStorage.getItem(VOICE_KEY) || fallback;

// On headphones the mic can't hear eddy, so talking over a reply needs no echo guard. Default on.
export const HEADPHONES_KEY = "eddy.headphones";
export const onHeadphones = () => localStorage.getItem(HEADPHONES_KEY) !== "0";
