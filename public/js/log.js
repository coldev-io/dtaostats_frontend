// Console logging with de-duplication: a refresh every minute must not repeat
// the same schema warning forever. A message is printed when it is new or when
// its text changed for the same key; `clear(key)` re-arms it (e.g. a source
// that failed, recovered, and fails again is reported each time).

const PREFIX = 'dtaostats:';

export function createLogger(sink = console) {
  const seen = new Map();
  const emit = (level, key, msg) => {
    if (seen.get(key) === msg) return;
    seen.set(key, msg);
    sink[level](PREFIX, msg);
  };
  return {
    info: (key, msg) => emit('info', key, msg),
    warn: (key, msg) => emit('warn', key, msg),
    error: (key, msg) => emit('error', key, msg),
    clear(key) {
      const had = seen.delete(key);
      return had;
    },
    has: (key) => seen.has(key),
  };
}
