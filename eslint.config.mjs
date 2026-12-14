import tseslint from 'typescript-eslint';

export default [...tseslint.configs.recommended, {
  files: ['runner.cjs'],
  rules: { '@typescript-eslint/no-require-imports': 'off' },
}];
