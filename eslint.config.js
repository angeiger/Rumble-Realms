import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const ALLOWED_MATH = ['abs', 'min', 'max', 'sign', 'trunc', 'floor', 'ceil', 'imul', 'clz32'];
const WHY = 'Engine must be deterministic across devices (SPEC 6.1).';

const SYNTAX = [
  {
    selector: `MemberExpression[computed=false][object.name='Math']:not([property.name=/^(${ALLOWED_MATH.join('|')})$/])`,
    message: `Math.* is allow-listed (${ALLOWED_MATH.join(', ')}); other functions may differ in the last digit per device. ${WHY}`,
  },
  {
    selector: `MemberExpression[computed=true][object.name='Math']`,
    message: `Computed access Math[...] is not allowed; use an allow-listed Math.<name>. ${WHY}`,
  },
  {
    selector: `Identifier[name='Math']:not(MemberExpression > Identifier.object)`,
    message: `Math must not be used as a bare value; call allow-listed Math.<name> directly. ${WHY}`,
  },
  {
    selector: `MemberExpression[property.name=/^(toLocale.*|localeCompare)$/]`,
    message: `Locale functions depend on the device's language. ${WHY}`,
  },
];

/**
 * Determinism rules for packages/engine (D-005, SPEC 6.1): allow-list for Math.*,
 * plus forbidden globals. Also applies to the engine's test files.
 */
export const engineDeterminismConfig = {
  files: ['packages/engine/**/*.ts'],
  rules: {
    'no-restricted-syntax': ['error', ...SYNTAX],
    'no-restricted-globals': [
      'error',
      ...[
        'Date',
        'performance',
        'setTimeout',
        'setInterval',
        'setImmediate',
        'globalThis',
        'crypto',
        'Intl',
      ].map((name) => ({
        name,
        message: `${name} depends on the device, on chance or on the time; the engine counts in ticks. ${WHY}`,
      })),
    ],
  },
};

/** Only the sources: tests compute with powers of two, and one of them runs ESLint itself. */
export const engineSourceConfig = {
  files: ['packages/engine/**/*.ts'],
  ignores: ['**/*.test.ts'],
  rules: {
    'no-restricted-syntax': [
      'error',
      ...SYNTAX,
      {
        selector: `:matches(BinaryExpression[operator='**'], AssignmentExpression[operator='**='])`,
        message: `** is Math.pow and may differ in the last digit per device. ${WHY}`,
      },
    ],
    'no-restricted-imports': [
      'error',
      { patterns: [{ group: ['node:*'], message: `No Node modules in the engine. ${WHY}` }] },
    ],
  },
};

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/dist-server/**',
      '**/dist-account/**',
      '**/node_modules/**',
      '**/coverage/**',
      '**/dev-dist/**',
      '**/playwright-report/**',
      '**/playwright-report-server/**',
      '**/test-results/**',
      '**/test-results-server/**',
      '**/blob-report/**',
      // Git worktrees of the agents: copies of the repo with a config of their own.
      '.claude/**',
      // Generated, byte-identical copy of packages/engine and packages/shared (D-083); the
      // originals are linted. Checked by `pnpm check:functions`.
      'supabase/functions/_shared/**',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  engineDeterminismConfig,
  engineSourceConfig,
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: [
      'apps/web/*.ts',
      'apps/web/e2e/**/*.ts',
      'apps/web/scripts/**/*.mjs',
      'tools/**/*.{ts,mjs}',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
  },
  {
    // Edge Functions run on Deno (type-checked by `pnpm check:deno`, not by tsc).
    files: ['supabase/functions/**/*.ts'],
    languageOptions: { globals: { ...globals.browser, Deno: 'readonly' } },
  },
);
