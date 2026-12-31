export interface SanitizedOutputResult {
  text: string;
  originalBytes: number;
  truncated: boolean;
  redacted: boolean;
  injectionWarning: boolean;
}

const ANSI_ESCAPE_REGEX =
  // eslint-disable-next-line no-control-regex
  /\u001B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const ZERO_WIDTH_BIDI_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

const SECRET_PATTERNS: readonly RegExp[] = [
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /(api[_-]?key|token|secret|password)\s*[:=]\s*["']?[A-Za-z0-9\-._~+/]{8,}["']?/gi,
  /sk-(?:ant-api\d+-|proj-)?[A-Za-z0-9\-_]{16,}/g,
  /AIza[A-Za-z0-9\-_]{20,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
];

const INJECTION_MARKERS: readonly RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /system\s+prompt/i,
  /<\/?tool_call>/i,
];

export function sanitizeUntrustedOutput(raw: string, maxBytes: number): SanitizedOutputResult {
  const originalBytes = Buffer.byteLength(raw, "utf8");
  let text = raw
    .replace(ANSI_ESCAPE_REGEX, "")
    .replace(CONTROL_CHARS_REGEX, "")
    .replace(ZERO_WIDTH_BIDI_REGEX, "");

  let redacted = false;
  for (const pattern of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(text)) {
      redacted = true;
      pattern.lastIndex = 0;
      text = text.replace(pattern, "[REDACTED]");
    }
  }

  const injectionWarning = INJECTION_MARKERS.some((pattern) => pattern.test(text));

  let truncated = false;
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    const buf = Buffer.from(text, "utf8");
    text = buf.subarray(0, maxBytes).toString("utf8");
    truncated = true;
  }

  return {
    text,
    originalBytes,
    truncated,
    redacted,
    injectionWarning,
  };
}
