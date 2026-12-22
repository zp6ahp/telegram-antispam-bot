const fs = require('fs');
const path = require('path');
const parser = require('next/dist/compiled/babel/parser');
const traverseMod = require('next/dist/compiled/babel/traverse');
const traverse = traverseMod.default || traverseMod;
const GLOBALS = new Set(['window','document','navigator','localStorage','sessionStorage','fetch','console','process','setTimeout','clearTimeout','setInterval','clearInterval','requestAnimationFrame','cancelAnimationFrame','URL','URLSearchParams','Buffer','crypto','AbortSignal','Response','Request','Headers','FormData','TextEncoder','TextDecoder','structuredClone','globalThis','Intl','alert','confirm','prompt','matchMedia','Infinity','NaN','undefined','global','exports','module','require','__dirname','__filename','Math','JSON','Object','Array','String','Number','Boolean','Date','RegExp','Error','Promise','Map','Set','WeakMap','WeakSet','Symbol','BigInt','Proxy','Reflect','parseInt','parseFloat','isNaN','isFinite','encodeURI','encodeURIComponent','decodeURI','decodeURIComponent','navigator','location','history','screen','performance','customElements','Event','CustomEvent','MutationObserver','IntersectionObserver','ResizeObserver','AudioContext','Image','FileReader','Blob','File','atob','btoa','queueMicrotask','caches','indexedDB','Telegram','Intl','ReadableStream','WritableStream','TransformStream','crypto','Uint8Array','setImmediate','clearImmediate','AbortController','DOMException','EventTarget','TextEncoderStream','TextDecoderStream','Uint8ClampedArray','Int32Array']);
function walk(dir, out=[]) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.next' || e.name === '.git') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(js|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}
const roots = ['app', 'components', 'lib', 'scripts', 'tests'];
const files = roots.filter((dir) => fs.existsSync(dir)).flatMap((dir) => walk(dir));
let problems = 0, warnings = 0;
for (const file of files) {
  const code = fs.readFileSync(file, 'utf8');
  let ast;
  try {
    ast = parser.parse(code, { sourceType: 'module', plugins: ['jsx'], errorRecovery: false });
  } catch (e) { console.log(`PARSE ${file}: ${e.message}`); problems++; continue; }
  const undef = new Set();
  const unused = new Set();
  traverse(ast, {
    ReferencedIdentifier(p) {
      const name = p.node.name;
      if (GLOBALS.has(name)) return;
      if (p.scope.getBinding(name)) return;
      // JSX component names handled separately
      undef.add(`${name}@${p.node.loc?.start.line}`);
    },
    JSXOpeningElement(p) {
      const n = p.node.name;
      if (n.type === 'JSXIdentifier') {
        const name = n.name;
        if (/^[A-Z]/.test(name) && !GLOBALS.has(name) && !p.scope.getBinding(name)) undef.add(`${name}@${n.loc?.start.line}`);
      } else if (n.type === 'JSXMemberExpression') {
        let root = n; while (root.type === 'JSXMemberExpression') root = root.object;
        if (root.type === 'JSXIdentifier' && !GLOBALS.has(root.name) && !p.scope.getBinding(root.name)) undef.add(`${root.name}@${root.loc?.start.line}`);
      }
    },
    Program(p) {
      for (const [name, binding] of Object.entries(p.scope.bindings)) {
        if (!binding.referenced) {
          const exported = p.node.body.some(st => st.type === 'ExportNamedDeclaration' && (st.declaration === binding.path.node || (st.declaration && st.declaration.declarations?.some(d => d.id?.name === name)) || st.specifiers?.some(s => s.local?.name === name)));
          if (!exported) unused.add(`${name}@${binding.path.node.loc?.start.line}`);
        }
      }
    },
  });
  if (undef.size) { console.log(`UNDEF ${file}: ${[...undef].join(', ')}`); problems++; }
  if (unused.size) { console.log(`UNUSED ${file}: ${[...unused].join(', ')}`); warnings++; }
}
console.log(`checked ${files.length} files; undefined problems: ${problems}; unused warnings: ${warnings}`);
process.exitCode = problems || warnings ? 1 : 0;
