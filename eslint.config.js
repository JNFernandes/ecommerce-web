import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import boundaries from 'eslint-plugin-boundaries';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Principle II: no HTML injection, no browser storage, no token-less EventSource. */
const securitySyntax = [
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message: 'dangerouslySetInnerHTML is prohibited (constitution principle II).',
  },
  {
    selector:
      'MemberExpression[object.name=/^(localStorage|sessionStorage)$/], MemberExpression[property.name=/^(localStorage|sessionStorage)$/]',
    message: 'Browser storage is prohibited for session and personal data (principle II).',
  },
  {
    selector: "NewExpression[callee.name='EventSource']",
    message: 'EventSource cannot send the Authorization header; use the shared/api SSE client.',
  },
];

/** Research R2: every document title goes through the PageTitle primitive ("{page} | Parcel"). */
const titleSyntax = [
  {
    selector: "JSXOpeningElement[name.name='title']",
    message: 'Use PageTitle from shared/ui.',
  },
];

/** Principle VI: tokens only (colours, pixels, font families and styles), plus page titles. */
const designSyntax = [
  {
    selector:
      'Literal[value=/#[0-9a-fA-F]{3,8}\\b/], TemplateElement[value.raw=/#[0-9a-fA-F]{3,8}\\b/]',
    message: 'Ad-hoc hex colours are prohibited: use a design token (docs/design-system.md).',
  },
  {
    selector:
      'Literal[value=/\\[[^\\]]*(\\d+px|#|rgb|hsl|oklch)[^\\]]*\\]/], TemplateElement[value.raw=/\\[[^\\]]*(\\d+px|#|rgb|hsl|oklch)[^\\]]*\\]/]',
    message: 'Arbitrary Tailwind colour or pixel values are prohibited: use a design token.',
  },
  {
    selector: 'Literal[value=/\\bfont-\\[/], TemplateElement[value.raw=/\\bfont-\\[/]',
    message: 'Arbitrary font families are prohibited: use the font tokens (docs/design-system.md).',
  },
  {
    // Outside arbitrary brackets: `bg-[rgb(…)]` is already caught by the rule above.
    selector:
      'Literal[value=/(^|[^\\[\\w-])(rgba?|hsla?|oklch)\\(/], TemplateElement[value.raw=/(^|[^\\[\\w-])(rgba?|hsla?|oklch)\\(/]',
    message: 'Raw colour functions are prohibited: use a design token (docs/design-system.md).',
  },
  {
    selector: "JSXAttribute[name.name='style']",
    message: 'Inline styles are prohibited: use tokens and utilities.',
  },
  ...titleSyntax,
];

export default tseslint.config(
  {
    ignores: [
      'dist',
      'dist-demo',
      'coverage',
      'playwright-report',
      'test-results',
      'e2e/artifacts',
      '.specify',
      '.claude',
      'public/mockServiceWorker.js',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      ecmaVersion: 2023,
      globals: { ...globals.browser },
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      // Principle X: all logging goes through shared/lib/logger.
      'no-console': 'error',
      // Principle XIV: no bare disables, @ts-expect-error must carry a reason, never @ts-ignore.
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-expect-error': 'allow-with-description', 'ts-ignore': true, 'ts-nocheck': true },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      'no-empty': ['error', { allowEmptyCatch: false }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // Principle II: never inject HTML.
      'no-restricted-syntax': ['error', ...securitySyntax],
    },
  },
  {
    // Principle VI: features, primitives and the app shell (layouts, guards, pages, styleguide) use
    // tokens, never ad-hoc colours, pixels, font families or styles, and title pages through
    // PageTitle (research R20).
    files: ['src/features/**/*.{ts,tsx}', 'src/shared/ui/**/*.{ts,tsx}', 'src/app/**/*.tsx'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', ...securitySyntax, ...designSyntax] },
  },
  {
    // The one place a raw <title> is rendered.
    files: ['src/shared/ui/PageTitle.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...securitySyntax,
        ...designSyntax.filter((rule) => !titleSyntax.includes(rule)),
      ],
    },
  },
  {
    // Tests may read browser storage to assert that nothing was written there.
    files: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...securitySyntax.filter((rule) => !rule.selector.includes('Storage')),
        ...titleSyntax,
      ],
    },
  },
  {
    files: ['**/*.{js,mjs}'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: { projectService: false, project: null },
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
      'jsx-a11y': jsxA11y,
      boundaries,
    },
    settings: {
      'import/resolver': { typescript: { project: './tsconfig.json' } },
      'boundaries/elements': [
        { type: 'app', pattern: 'src/app' },
        { type: 'feature', pattern: 'src/features/*', capture: ['feature'] },
        { type: 'shared', pattern: 'src/shared' },
      ],
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.flatConfigs.strict.rules,
      // DOM `autoFocus` stays banned. Components may take the prop when moving focus is the
      // accessible behaviour (the `Alert` primitive focuses form-level errors, research R11).
      'jsx-a11y/no-autofocus': ['error', { ignoreNonDOM: true }],
      // Components such as `<RequireRole role="ADMIN" />` take a `role` prop that is not ARIA.
      'jsx-a11y/aria-role': ['error', { ignoreNonDOM: true }],
      'react-refresh/only-export-components': ['error', { allowConstantExport: true }],
      // Principle I: app -> features -> shared; no feature-to-feature imports.
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            {
              from: { element: { type: 'app' } },
              allow: { to: { element: { types: ['app', 'feature', 'shared'] } } },
            },
            {
              from: { element: { type: 'feature' } },
              allow: {
                to: {
                  element: {
                    type: 'feature',
                    captured: { feature: '{{ from.element.captured.feature }}' },
                  },
                },
              },
            },
            {
              from: { element: { type: 'feature' } },
              allow: { to: { element: { type: 'shared' } } },
            },
            {
              from: { element: { type: 'shared' } },
              allow: { to: { element: { type: 'shared' } } },
            },
          ],
        },
      ],
      'boundaries/no-unknown-files': 'error',
    },
  },
  {
    // Principle II, research R1: tokens never leave shared/api. Features and the app reach
    // credential flows only through @/shared/api/auth, which returns profiles, never tokens.
    files: ['src/features/**/*.{ts,tsx}', 'src/app/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@/shared/api/services/identity',
              importNames: ['login', 'refresh', 'logout'],
              message: 'Token-bearing Identity calls are internal: use @/shared/api/auth.',
            },
            {
              name: '@/shared/store/session',
              importNames: [
                'startSession',
                'replaceCredentials',
                'beginEnd',
                'finishEnd',
                'getAccessToken',
                'getRefreshToken',
                'getCredentialsClock',
                'getSessionSignal',
                'getEpoch',
              ],
              message:
                'Session credentials and transitions are internal to shared/api: use @/shared/api/auth.',
            },
          ],
        },
      ],
    },
  },
  {
    // The logger is the single place allowed to write to the console.
    files: ['src/shared/lib/logger.ts'],
    rules: { 'no-console': 'off' },
  },
  prettier,
);
