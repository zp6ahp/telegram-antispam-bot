import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(ROOT + '/package.json');
const babel = require('next/dist/compiled/babel/core');
const presetReact = require('next/dist/compiled/babel/preset-react');
const presetTypescript = require('next/dist/compiled/babel/preset-typescript');

function tryFile(base) {
  const candidates = [base];
  if (base.endsWith('.js')) {
    candidates.push(base.slice(0, -3) + '.ts', base.slice(0, -3) + '.tsx');
  }
  candidates.push(
    base + '.js',
    base + '.mjs',
    base + '.ts',
    base + '.tsx',
    path.join(base, 'index.js'),
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx')
  );
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'next/server') {
    return { url: pathToFileURL(path.join(ROOT, 'tests/next-server-stub.mjs')).href, shortCircuit: true };
  }
  if (specifier.startsWith('@/')) {
    const file = tryFile(path.join(ROOT, specifier.slice(2)));
    if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
  }
  if (specifier.startsWith('.') && context.parentURL?.startsWith('file://')) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const file = tryFile(path.resolve(parentDir, specifier));
    if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
  }
  if (specifier.startsWith('file://')) {
    const file = tryFile(fileURLToPath(specifier));
    if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('file://')) {
    const file = fileURLToPath(url);
    if (file.endsWith('.tsx') || (file.includes('/components/') && file.endsWith('.js'))) {
      const code = fs.readFileSync(file, 'utf8');
      const out = babel.transformSync(code, {
        filename: file,
        presets: [
          [presetReact, { runtime: 'automatic' }],
          ...(file.endsWith('.tsx') ? [presetTypescript] : []),
        ],
        sourceType: 'module',
        babelrc: false,
        configFile: false,
      });
      return { format: 'module', source: out.code, shortCircuit: true };
    }
  }
  return nextLoad(url, context);
}
