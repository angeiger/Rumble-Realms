import { defineConfig } from 'vitest/config';

// Like packages/engine: tests that play whole matches need more than 5 s on a busy machine.
export default defineConfig({ test: { testTimeout: 30_000 } });
