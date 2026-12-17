// App logger: writes to the browser console and to every mounted toolkit's
// diagnostics panel. The app logs through this module instead of patching the
// global `console`, so an embedded <media-converter> never captures (or shows)
// the host page's own logs. The standalone site, which owns its page, can opt
// in to mirroring the whole console (library warnings included) with
// `captureConsole()`.

type Level = "log" | "warn" | "error";

const MAX_LINES = 500;
const COLORS: Record<Level, string> = { log: "#a6e22e", warn: "#fd971f", error: "#f92672" };

const sinks = new Set<HTMLElement>();
let capturing = false;

function stringifyArg(a: unknown): string {
  if (a instanceof Error) return a.stack || `${a.name}: ${a.message}`;
  if (typeof a !== "object" || a === null) return String(a);
  try {
    return JSON.stringify(a);
  } catch {
    return String(a);
  }
}

function append(level: Level, args: unknown[]) {
  if (!sinks.size) return;
  const text = `[${new Date().toLocaleTimeString()}] ${args.map(stringifyArg).join(" ")}`;
  for (const sink of sinks) {
    const line = document.createElement("div");
    line.style.color = COLORS[level];
    line.textContent = text;
    sink.append(line);
    // Bounded, so a long session doesn't grow the panel forever
    while (sink.childNodes.length > MAX_LINES) sink.firstChild!.remove();
    sink.scrollTop = sink.scrollHeight;
  }
}

function emit(level: Level, args: unknown[]) {
  console[level](...args);
  // When the console is captured, the patched console already appended it
  if (!capturing) append(level, args);
}

export const logger = {
  log: (...args: unknown[]) => emit("log", args),
  warn: (...args: unknown[]) => emit("warn", args),
  error: (...args: unknown[]) => emit("error", args),
};

/** Register a diagnostics panel (`<pre>`); returns an unregister function. */
export function addLogSink(el: HTMLElement) {
  sinks.add(el);
  return () => sinks.delete(el);
}

export function clearLogSinks(message: string) {
  for (const sink of sinks) sink.textContent = message;
}

/** Mirror every console message (not just the app's) into the panels. Idempotent. */
export function captureConsole() {
  if (capturing) return;
  capturing = true;
  for (const level of ["log", "warn", "error"] as Level[]) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      original(...args);
      append(level, args);
    };
  }
}
