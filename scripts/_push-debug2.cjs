const git = require('isomorphic-git');
const baseHttp = require('isomorphic-git/http/node');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const token = process.env.GITHUB_TOKEN;

const loggedHttp = {
  async request(req) {
    console.log('REQ', req.method, req.url, 'authHeader=', (req.headers.Authorization || '').slice(0, 25) + '...');
    const res = await baseHttp.request(req);
    console.log('RES', res.statusCode, JSON.stringify(res.headers).slice(0, 200));
    return res;
  },
};

(async () => {
  try {
    await git.push({
      fs,
      http: loggedHttp,
      dir: ROOT,
      remote: 'origin',
      ref: 'refs/heads/main',
      force: true,
      auth: { username: 'x-access-token', password: token },
    });
    console.log('PUSH OK');
  } catch (e) {
    console.log('PUSH FAIL', e.name, e.message, Object.keys(e));
  }
})();
