const git = require('isomorphic-git');
const http = require('isomorphic-git/http/node');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.resolve(__dirname, '..');
const token = process.env.GITHUB_TOKEN;
const owner = process.env.GITHUB_OWNER || 'segovianoalejandro69-hash';
const repo = process.env.GITHUB_REPO || 'nexo-inbox';
const url = `https://github.com/${owner}/${repo}.git`;

async function attempt(label, auth) {
  try {
    await git.push({ fs, http, dir: ROOT, remote: 'debug', ref: 'refs/heads/main', auth });
    console.log(label, 'OK');
    return true;
  } catch (e) {
    let body = '';
    try { body = Buffer.from(e.data || []).toString('utf8').slice(0, 500); } catch {}
    console.log(label, 'FAIL', e.name, e.message, '| status:', e.status, '| body:', body);
    return false;
  }
}

(async () => {
  await git.addRemote({ fs, dir: ROOT, remote: 'debug', url, force: true });
  console.log('remote:', url, 'token len:', (token || '').length);
  await attempt('x-access-token/password', { username: 'x-access-token', password: token });
  await attempt('token/as-password', { username: token, password: 'x-oauth-basic' });
  await attempt('token/empty', { username: token, password: '' });
  await git.deleteRemote({ fs, dir: ROOT, remote: 'debug' });
})();
