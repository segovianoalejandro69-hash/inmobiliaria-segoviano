// Utilidad local: node scripts/stop-server.js <pid>
const pid = Number(process.argv[2]);
if (!Number.isInteger(pid)) {
  console.error('Uso: node scripts/stop-server.js <pid>');
  process.exitCode = 1;
} else {
  try {
    process.kill(pid, 'SIGTERM');
    console.log('Señal SIGTERM enviada a', pid);
  } catch (error) {
    console.error('No se pudo detener el proceso:', error);
    process.exitCode = 1;
  }
}
