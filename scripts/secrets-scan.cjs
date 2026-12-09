#!/usr/bin/env node
'use strict';

/**
 * Nexo Inbox — escáner local de posibles secretos versionados.
 *
 * Uso: node scripts/secrets-scan.cjs
 *
 * Imprime SOLO `archivo:línea [categoría]`: nunca muestra el valor detectado.
 * Nocontacta servicios externos. Sin dependencias.
 * Código de salida: 0 = limpio; 1 = hay hallazgos.
 *
 * Nota: los patrones se construyen por partes para que el propio script no
 * se detecte a sí mismo. Los placeholders de .env.example se ignoran.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const MAX_BYTES = 2 * 1024 * 1024;

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.next', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo',
]);

const SKIP_FILES = new Set([
  '.env', '.env.local',
  'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb',
  'npm-shrinkwrap.json', 'Cargo.lock', 'poetry.lock', 'Pipfile.lock', 'composer.lock',
  'Gemfile.lock', 'go.sum',
]);

const SKIP_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.pdf', '.zip', '.gz',
  '.7z', '.tar', '.woff', '.woff2', '.ttf', '.eot', '.otf', '.mp3', '.mp4', '.mov',
  '.db', '.sqlite', '.bin', '.exe', '.dll', '.so',
]);

const PLACEHOLDER = /cambia|changeme|placeholder|ejemplo|example|<[^>]+>|\*{2,}|x{4,}|replace[ _-]?me|nexo-dev-secret|tu[ _-]?token/i;

// Patrones construidos por fragmentos: ningún literal completo aparece en este archivo.
const GH_CLASSIC = 'gh' + 'p_';
const GH_FINE = 'github' + '_pat_';
const META_PREFIX = 'EA' + 'A';

const PATTERNS = [
  {
    label: 'github-pat',
    re: new RegExp('\\b(?:' + GH_CLASSIC + '[A-Za-z0-9]{20,}|' + GH_FINE + '[A-Za-z0-9_]{20,})\\b', 'g'),
  },
  { label: 'telegram-bot-token', re: /\b\d{8,12}:[A-Za-z0-9_-]{30,}\b/g },
  {
    label: 'private-key',
    re: new RegExp('-----BEGIN ' + '(?:RSA |EC |OPENSSH |DSA |PGP )?' + 'PRIVATE KEY-----', 'g'),
  },
  { label: 'meta-token', re: new RegExp('\\b' + META_PREFIX + '[A-Za-z0-9]{20,}\\b', 'g') },
  { label: 'twilio-sid', re: new RegExp('\\b' + 'A' + 'C[0-9a-fA-F]{32}\\b', 'g') },
];

// Asignaciones nombre=valor: detecta credenciales sin prefijo reconocible.
const SECRET_KEYS = [
  'TWILIO_AUTH_TOKEN', 'META_APP_SECRET', 'META_PAGE_ACCESS_TOKEN', 'WHATSAPP_ACCESS_TOKEN',
  'TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET', 'GITHUB_TOKEN', 'VERCEL_TOKEN',
  'OPENAI_API_KEY', 'JWT_SECRET', 'SLACK_WEBHOOK_URL', 'EMAIL_IMAP_PASSWORD',
  'EMAIL_SMTP_PASSWORD',
];
PATTERNS.push({
  label: 'asignacion-secreta',
  re: new RegExp('\\b(?:' + SECRET_KEYS.join('|') + ')\\s*[:=]\\s*["\']?([A-Za-z0-9_\\-+=]{20,})', 'g'),
});

const findings = [];
const seenLines = new Set();

function isPlaceholder(value) {
  return PLACEHOLDER.test(value || '');
}

function scanFile(fullPath, relPath) {
  let content;
  try {
    const stat = fs.statSync(fullPath);
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_BYTES) return;
    content = fs.readFileSync(fullPath, 'utf8');
  } catch {
    return; // archivo ilegible: se omite sin ruido
  }
  if (content.indexOf('\u0000') !== -1) return; // binario

  const lines = content.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const lineKey = relPath + ':' + (index + 1);
    if (seenLines.has(lineKey)) continue;
    for (const { re, label } of PATTERNS) {
      re.lastIndex = 0;
      let match = re.exec(line);
      while (match !== null) {
        const candidate = match[1] || match[0];
        if (!isPlaceholder(candidate)) {
          findings.push(lineKey + ' [' + label + ']');
          seenLines.add(lineKey);
          break;
        }
        if (match[0].length === 0) re.lastIndex += 1;
        match = re.exec(line);
      }
      if (seenLines.has(lineKey)) break;
    }
  }
}

function walk(dir, rel = '') {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = rel ? path.join(rel, entry.name) : entry.name;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(fullPath, relPath);
    } else if (entry.isFile()) {
      if (SKIP_FILES.has(entry.name)) continue;
      if (/^\.env\..*\.local$/.test(entry.name)) continue;
      if (SKIP_EXT.has(path.extname(entry.name).toLowerCase())) continue;
      scanFile(fullPath, relPath.split(path.sep).join('/'));
    }
  }
}

walk(ROOT);

if (findings.length === 0) {
  console.log('OK: no se detectaron posibles secretos.');
  process.exitCode = 0;
} else {
  for (const finding of findings) console.log(finding);
  console.log('FALTA: ' + findings.length + ' posible(s) secreto(s) detectado(s).');
  process.exitCode = 1;
}
