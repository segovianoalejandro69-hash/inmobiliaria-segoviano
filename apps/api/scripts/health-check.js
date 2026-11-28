// Pequeña comprobación manual: node scripts/health-check.js [url]
const url = process.argv[2] || 'http://localhost:3001/api/v1/health';
fetch(url)
  .then(async (response) => {
    console.log('HTTP', response.status);
    console.log(await response.text());
  })
  .catch((error) => {
    console.error('No se pudo contactar con la API:', error.message);
    process.exitCode = 1;
  });
