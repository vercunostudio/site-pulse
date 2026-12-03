/**
 * Loader for tests/store/redis-live.mjs ONLY (loaded via --import).
 * Maps `server-only` like tests/bootstrap.mjs does, but WITHOUT the offline
 * network guard: the live script intentionally connects to a local disposable
 * Redis over TCP. Never use this loader for `npm test`.
 */
import { registerHooks } from 'node:module';

const serverOnlyMarker = import.meta.resolve('next/dist/compiled/server-only/empty.js');

registerHooks({
  resolve(specifier, context, nextResolve) {
    return specifier === 'server-only'
      ? { url: serverOnlyMarker, shortCircuit: true }
      : nextResolve(specifier, context);
  },
});
