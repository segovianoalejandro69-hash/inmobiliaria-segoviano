#!/usr/bin/env node
/**
 * Publica/actualiza Nexo Inbox en GitHub con la Contents API usando Bearer token.
 * No necesita git local ni autenticación Basic.
 *
 * Variables: GITHUB_TOKEN (obligatoria), GITHUB_OWNER (opcional), GITHUB_REPO (nexo-inbox),
 *            GITHUB_PRIVATE (true), GIT_BRANCH (main).
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
let owner = process.env.GITHUB_OWNER;
const REPO = process.env.GITHUB_REPO || 'nexo-inbox';
const BRANCH = process.env.GIT_BRANCH || 'main';
const TOKEN = process.env.GITHUB_TOKEN;
const IGNORED_DIRS = new Set(['.git', 'node_modules', '.next', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo']);
const IGNORED_FILES = new Set(['.env', '.env.local']);

function shouldIgnore(rel) {
  if (rel.split(path.sep).some((p) => IGNORED_DIRS.has(p))) return true;
  const base = path.basename(rel);
  return IGNORED_FILES.has(base) || (base.startsWith('_') && base.endsWith('.cjs'));
}

function walk(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(base, full);
    if (shouldIgnore(rel)) continue;
    if (entry.isDirectory()) walk(full, base, out);
    else out.push(rel.split(path.sep).join('/'));
  }
  return out;
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${TOKEN}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'nexo-inbox-publisher',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) {
    const err = new Error(`GitHub ${res.status}: ${typeof body === 'string' ? body.slice(0, 250) : JSON.stringify(body).slice(0, 250)}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

async function main() {
  if (!TOKEN) throw new Error('Falta GITHUB_TOKEN.');
  if (!owner) owner = (await api('https://api.github.com/user')).login;
  const base = `https://api.github.com/repos/${owner}/${REPO}`;

  try {
    await api(base);
    console.log(`→ Repo ${owner}/${REPO}: existe.`);
  } catch (err) {
    if (err.status !== 404) throw err;
    await api('https://api.github.com/user/repos', {
      method: 'POST',
      body: JSON.stringify({
        name: REPO,
        private: process.env.GITHUB_PRIVATE === 'true',
        description: 'CRM conversacional propio, un solo inbox unificado. Implementación original.',
        auto_init: false,
      }),
    });
    console.log('→ Repo creado.');
  }

  // SHAs actuales para no duplicar commits innecesarios.
  const shas = new Map();
  try {
    const tree = await api(`${base}/git/trees/${BRANCH}?recursive=1`);
    for (const item of tree.tree || []) if (item.type === 'blob') shas.set(item.path, item.sha);
  } catch { /* repo vacío: sin SHAs previos */ }

  // GitHub exige el scope "workflow" para escribir en .github/workflows/.
  const userRes = await fetch('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${TOKEN}`, 'User-Agent': 'nexo-inbox-publisher', Accept: 'application/vnd.github+json' },
  });
  const scopes = userRes.headers.get('x-oauth-scopes') || '';
  const canWriteWorkflows = scopes.includes('workflow');
  let files = walk(ROOT);
  if (!canWriteWorkflows) {
    const before = files.length;
    files = files.filter((f) => !f.startsWith('.github/workflows/'));
    console.log(`⚠ El token no tiene scope "workflow": se omiten ${before - files.length} archivos de .github/workflows/.`);
    console.log('  Genera un PAT con ese permiso y vuelve a ejecutar para incluirlos.');
  }
  console.log(`→ Publicando/actualizando ${files.length} archivos en ${BRANCH}...`);
  const queue = [...files];
  let done = 0;
  await Promise.all(Array.from({ length: 1 }, async () => {
    while (queue.length) {
      const file = queue.shift();
      const content = fs.readFileSync(path.join(ROOT, file)).toString('base64');
      const payload = {
        message: `chore: publicar ${file}`,
        content,
        branch: BRANCH,
      };
      const url = `${base}/contents/${file.split('/').map(encodeURIComponent).join('/')}`;
      // Obtener el SHA justo antes de escribir evita conflictos 409.
      let fresh = null;
      try { fresh = await api(`${url}?ref=${BRANCH}`); } catch { /* no existe todavía */ }
      if (fresh?.sha) payload.sha = fresh.sha;
      try {
        await api(url, { method: 'PUT', body: JSON.stringify(payload) });
      } catch (err) {
        if (err.status !== 409 && err.status !== 422) {
          err.message = `${file} -> ${err.message}`;
          throw err;
        }
        let current = null;
        try { current = await api(`${url}?ref=${BRANCH}`); } catch { /* no existe */ }
        await api(url, {
          method: 'PUT',
          body: JSON.stringify({ ...payload, ...(current?.sha ? { sha: current.sha } : {}) }),
        });
      }
      done += 1;
      if (done % 25 === 0 || done === files.length) console.log(`   ${done}/${files.length}`);
    }
  }));

  console.log(`\n✓ ${done} archivos sincronizados: https://github.com/${owner}/${REPO}`);
}

main().catch((err) => { console.error('\n✗ Error:', err.message); process.exit(1); });
