# Banco de pruebas de Telegram

Pruebas unitarias sin red del payload simulado del canal Telegram, más el helper compartido con el smoke test.

## Archivos

- `helpers.mjs` — construcción/validación del `Update` simulado, cabeceras, máscara de secretos y normalización de URL. No lee `process.env` ni hace red.
- `payload.test.mjs` — tests `node:test` de los helpers anteriores.
- `README.md` — este archivo.

Relacionado (fuera de esta carpeta): `scripts/telegram-smoke.mjs` y `docs/PRUEBA-TELEGRAM.md`.

## Ejecutar

Desde la raíz del repositorio:

```bash
node --test tests/telegram/*.test.mjs
node scripts/telegram-smoke.mjs --mock
```

El modo `--mock` no contacta a la API ni a Telegram: valida el payload localmente y termina con código `0`. Para la guía completa de la prueba en vivo, ver `docs/PRUEBA-TELEGRAM.md`.
