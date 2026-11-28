// Smoke test básico sin dependencias: node scripts/smoke-test.js [baseUrl]
const base = process.argv[2] || 'http://localhost:3101/api/v1';

async function check(label, path, init) {
  try {
    const response = await fetch(base + path, init);
    const text = await response.text();
    console.log(`${label}: HTTP ${response.status} ${text.slice(0, 220)}`);
  } catch (error) {
    console.log(`${label}: ERROR ${error.message}`);
  }
}

(async () => {
  await check('health', '/health');
  await check('sin autenticación', '/conversations');
  await check('webhook sin firma', '/webhooks/API', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: 'hola', contactExternalId: 'test' }),
  });
  await check('canal inexistente', '/webhooks/FAKE', { method: 'POST', body: '{}' });
  await check('widget config', '/public/widget/config/nexo-default');
  await check('ia sin configurar', '/ai/status');
})();
