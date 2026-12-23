import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(ROOT + '/package.json');
const babel = require('next/dist/compiled/babel/core');
const presetReact = require('next/dist/compiled/babel/preset-react');

function tryFile(base) {
  for (const candidate of [base, base + '.js', base + '.mjs', path.join(base, 'index.js')]) {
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
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('file://') && url.includes('/components/') && url.endsWith('.js')) {
    const file = fileURLToPath(url);
    const code = fs.readFileSync(file, 'utf8');
    const out = babel.transformSync(code, {
      filename: file,
      presets: [[presetReact, { runtime: 'automatic' }]],
      sourceType: 'module',
      babelrc: false,
      configFile: false,
    });
    return { format: 'module', source: out.code, shortCircuit: true };
  }
  return nextLoad(url, context);
}
