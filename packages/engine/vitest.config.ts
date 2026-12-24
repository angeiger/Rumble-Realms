import { defineConfig } from 'vitest/config';

// Many tests play whole matches. They take a few seconds on a busy machine, which says nothing
// about the engine, so the default limit of 5 s is too tight.
export default defineConfig({ test: { testTimeout: 30_000 } });
