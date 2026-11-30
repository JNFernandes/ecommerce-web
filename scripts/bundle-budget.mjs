// Budget arithmetic for scripts/check-bundle-size.mjs (constitution principle IX).
export const KB = 1024;
export const INITIAL_BUDGET = 200 * KB;
export const LAZY_BUDGET = 100 * KB;

/** Returns the gzipped size of every JS chunk, split into the initial set and the lazy entries. */
export function measure(manifest, sizeOf) {
  const entries = Object.values(manifest);
  const initial = new Set();
  const visit = (key) => {
    const chunk = manifest[key];
    if (!chunk || initial.has(chunk.file)) return;
    initial.add(chunk.file);
    for (const dep of chunk.imports ?? []) visit(dep);
  };
  for (const [key, chunk] of Object.entries(manifest)) if (chunk.isEntry) visit(key);

  const lazy = [];
  for (const chunk of entries) {
    if (!chunk.isDynamicEntry || !chunk.file.endsWith('.js')) continue;
    const own = new Set();
    const collect = (c) => {
      if (!c || own.has(c.file) || initial.has(c.file)) return;
      own.add(c.file);
      for (const dep of c.imports ?? []) collect(manifest[dep]);
    };
    collect(chunk);
    lazy.push({ name: chunk.src ?? chunk.file, size: [...own].reduce((s, f) => s + sizeOf(f), 0) });
  }
  const initialSize = [...initial]
    .filter((f) => f.endsWith('.js'))
    .reduce((s, f) => s + sizeOf(f), 0);
  return { initialSize, lazy };
}
