#!/usr/bin/env node
/**
 * Publica Nexo Inbox en GitHub usando isomorphic-git (Git puro en JS).
 * No necesita git ni gh instalados.
 *
 * Variables de entorno requeridas:
 *   GITHUB_TOKEN   -> Personal Access Token con permiso "repo" (y "workflow" si hace falta)
 * Opcionales:
 *   GITHUB_OWNER   -> usuario/organización (si se omite se obtiene con /user)
 *   GITHUB_REPO    -> nombre del repo (por defecto nexo-inbox)
 *   GITHUB_PRIVATE -> "true" para crear el repo privado (por defecto público)
 *   GIT_AUTHOR_NAME / GIT_AUTHOR_EMAIL -> autor del commit
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const IGNORED_DIRS = new Set([
  '.git', 'node_modules', '.next', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo', 'scripts-tmp',
]);
const IGNORED_FILES = new Set(['.env', '.env.local', '.env.*.local', '*.log', 'dev.db']);

function shouldIgnore(rel) {
  const parts = rel.split(path.sep);
  if (parts.some((p) => IGNORED_DIRS.has(p))) return true;
  const base = path.basename(rel);
  if (base.startsWith('_') && base.endsWith('.cjs')) return true; // scripts de depuración temporal
  if (IGNORED_FILES.has(base)) return true;
  if (base.startsWith('.env.') && base.endsWith('.local')) return true;
  return false;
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

async function githubApi(url, token, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'nexo-inbox-publisher',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) {
    const err = new Error(`GitHub API ${res.status}: ${typeof body === 'string' ? body.slice(0, 400) : JSON.stringify(body).slice(0, 400)}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

async function main() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('Falta GITHUB_TOKEN (PAT con permiso repo).');

  let owner = process.env.GITHUB_OWNER;
  if (!owner) {
    const user = await githubApi('https://api.github.com/user', token);
    owner = user.login;
  }
  const repo = process.env.GITHUB_REPO || 'nexo-inbox';
  const isPrivate = process.env.GITHUB_PRIVATE === 'true';

  console.log(`→ Repo destino: ${owner}/${repo}`);

  // Crear el repo si no existe.
  try {
    await githubApi(`https://api.github.com/repos/${owner}/${repo}`, token);
    console.log('  El repo ya existe; se actualizará.');
  } catch (err) {
    if (err.status !== 404) throw err;
    await githubApi('https://api.github.com/user/repos', token, {
      method: 'POST',
      body: JSON.stringify({
        name: repo,
        private: isPrivate,
        description: 'CRM conversacional propio, un solo inbox unificado. Implementación original.',
        auto_init: false,
      }),
    });
    console.log('  Repo creado.');
  }

  const git = require('isomorphic-git');
  const http = require('isomorphic-git/http/node');

  await git.init({ fs, dir: ROOT, defaultBranch: 'main' });
  await git.setConfig({ fs, dir: ROOT, path: 'user.name', value: process.env.GIT_AUTHOR_NAME || 'Nexo Inbox' });
  await git.setConfig({ fs, dir: ROOT, path: 'user.email', value: process.env.GIT_AUTHOR_EMAIL || 'nexo@inbox.local' });

  const files = walk(ROOT);
  console.log(`→ Añadiendo ${files.length} archivos (se excluyen node_modules, .next, dist y .env)...`);
  for (const filepath of files) {
    await git.add({ fs, dir: ROOT, filepath });
  }

  const oid = await git.commit({
    fs,
    dir: ROOT,
    message: 'feat: Nexo Inbox — CRM conversacional de un solo inbox',
    author: {
      name: process.env.GIT_AUTHOR_NAME || 'Nexo Inbox',
      email: process.env.GIT_AUTHOR_EMAIL || 'nexo@inbox.local',
    },
  });
  console.log(`→ Commit ${oid.slice(0, 8)} creado.`);

  const remoteUrl = `https://github.com/${owner}/${repo}.git`;
  const remotes = await git.listRemotes({ fs, dir: ROOT });
  if (remotes.some((r) => r.remote === 'origin')) {
    await git.deleteRemote({ fs, dir: ROOT, remote: 'origin' });
  }
  await git.addRemote({ fs, dir: ROOT, remote: 'origin', url: remoteUrl });

  const credentials = () => ({ username: 'x-access-token', password: token });
  await git.push({
    fs,
    http,
    dir: ROOT,
    remote: 'origin',
    ref: 'refs/heads/main',
    force: true,
    // isomorphic-git aplica `auth` sólo después del handshake; el GET /info/refs
    // inicial necesita el callback onAuth (o credenciales incrustadas en la URL).
    onAuth: credentials,
    // Si las credenciales fallan, cortar en vez de reintentar en bucle.
    onAuthFailure: () => ({ cancel: true }),
    auth: credentials(),
  });

  console.log(`\n✓ Publicado: https://github.com/${owner}/${repo}`);
}

main().catch((err) => {
  console.error('\n✗ Error al publicar:', err.message);
  process.exit(1);
});
