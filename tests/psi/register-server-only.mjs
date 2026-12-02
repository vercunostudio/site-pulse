// Standalone Node tests use the same marker as Next's server compiler.
import { registerHooks } from 'node:module';

const marker = import.meta.resolve('next/dist/compiled/server-only/empty.js');

registerHooks({
  resolve(specifier, context, nextResolve) {
    return specifier === 'server-only'
      ? { url: marker, shortCircuit: true }
      : nextResolve(specifier, context);
  },
});
