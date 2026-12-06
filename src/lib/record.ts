// Recording captures another tab's audio, which only desktop Chromium browsers support.
export const canRecord =
  typeof navigator !== "undefined" &&
  /Chrome\//.test(navigator.userAgent) &&
  !/Mobi|Android/.test(navigator.userAgent) &&
  typeof navigator.mediaDevices?.getDisplayMedia === "function";
