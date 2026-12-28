import fs from 'node:fs';
import path from 'node:path';

export function isTestRuntime() {
  return Boolean(process.env.NODE_TEST_CONTEXT);
}

export function watchSourcesDir(dir, onChange, debounceMs = 300) {
  if (isTestRuntime() || !dir || !fs.existsSync(dir)) {
    return () => {};
  }

  let timer = null;
  const watchers = [];
  const trigger = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      try {
        onChange();
      } catch {
        // ignore listener errors
      }
    }, debounceMs);
  };

  const candidates = [dir, path.join(dir, 'sources'), path.join(dir, '_archived'), path.join(dir, '_inbox')];
  for (const target of candidates) {
    if (!fs.existsSync(target)) continue;
    try {
      const watcher = fs.watch(target, { persistent: false }, () => {
        trigger();
      });
      watcher.on('error', () => {});
      watchers.push(watcher);
    } catch {
      // ignore unsupported watch targets
    }
  }

  return () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    for (const w of watchers) {
      try {
        w.close();
      } catch {
        // ignore
      }
    }
  };
}
