import next from 'eslint-config-next';
import ts from 'eslint-config-next/typescript';

const config = [
  { ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts', 'evidence/**', 'docs/**', 'brief/**', 'art/**'] },
  ...next,
  ...ts,
  { files: ['tests/**', 'tools/**'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
];
export default config;
