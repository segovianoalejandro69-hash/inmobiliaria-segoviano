# Nexo Inbox — seguridad de APIs y credenciales

**Audiencia:**backend, frontend, widget y orquestador. **Fuentes de verdad:**`CONTRATO.md`, `.env.example` (raíz) y `docs/INTEGRACIONES.md`.

**Regla de oro:** ningún token real en código, documentación, `.env.example` ni en el historial de Git. Los secretos viven en `.env` (ignorado por Git), en variables de entorno del despliegue o enGitHub Secrets. Nunca en `NEXT_PUBLIC_*`: esas variables se incrustan en el bundle del navegador.

> Este documento está escrito para la clase: no contiene credenciales reales y la verificación no contactó servicios externos.

---

## 1. Dónde se guarda cada credencial, permisos y rotación

| Herramienta | Credencial(es) | Dónde se guarda | Permisos mínimos | Rotación | Verificación |
| --- | --- | --- | --- | --- | --- |
| **Supabase** | `DATABASE_URL` (pooler, puerto 6543) y `DIRECT_URL` (conexión directa, 5432) | `.env` local; Project Settings → Environment Variables del servicio que corre la API; GitHub Secrets si lo necesita CI. **Nunca** `NEXT_PUBLIC_*`. | Usuario de base de datos dedicado con `CONNECT` y permisos DML sobre el esquema de la app; `DIRECT_URL` solo para migraciones de Prisma. No usar la clave `service_role` desde el cliente. | Cambiar la contraseña del proyecto y actualizar **ambas** URLs; cerrar conexiones abiertas. Cada 90 días o ante cualquier sospecha. | `check-env` valida el prefijo `postgres…://`, usuario/contraseña y host; con `--strict` rechaza `localhost`. Prisma usa el pooler en producción/serverless. |
| **Vercel** | `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` (CLI/CI); `API_URL` y `NEXT_PUBLIC_API_URL` son **públicas** por diseño | Token y IDs: GitHub Secrets / entorno del pipeline, nunca en el bundle. `NEXT_PUBLIC_*`: Project Settings → Environment Variables (Development/Preview/Production); se inlinean en el build. | Token de Vercel con ámbito limitado al proyecto y solo para despliegue; variables públicas Solo URLs, sin claves. | Revocar el token en Vercel → Tokens, crear uno nuevo, actualizar el Secret y volver a desplegar. Cada 90 días. | `check-env --strict` valida que las URLs sean HTTP(S) y no `localhost`; revisar el bundle por si alguna clave se filtró en `NEXT_PUBLIC_*`. |
| **GitHub** | `GITHUB_TOKEN` (y `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_PRIVATE`) | **Solo GitHub Secrets** de la acción de publicación, o una variable de terminal en la sesión. No hay variables GitHub en `.env.example` y nunca se versionan. | PAT clásico con permiso `repo` (o fine-grained con *Contents* y *Metadata* sobre el repo); el ámbito mínimo y con caducidad corta. | Revocar el PAT en GitHub → Settings → Developer settings → Tokens, generar otro, actualizar el Secret. Inmediatamente si se filtra; si no, cada 90 días. | `check-env` valida el formato **si se inyecta** (`ghp_…` o `github_pat_…`) e imprime solo el nombre y `OK`/`FALTA`. |
| **Telegram** | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `PUBLIC_WEBHOOK_URL`, `TELEGRAM_REAL` | `.env` local y secretos del entorno de despliegue. `TELEGRAM_REAL=false` en modo clase: no se contacta a Telegram. | Bot creado con BotFather; sin permisos de administrador en grupos; `secret_token` de 16–256 caracteres `[A-Za-z0-9_-]`, distinto del token del bot. | Revocar el bot con `/revoke` en BotFather, generar uno nuevo y volver a llamar a `setWebhook` con el nuevo secreto; actualizar el entorno. Cada 90 días. | Cabecera `X-Telegram-Bot-Api-Secret-Token` comparada contra el secreto configurado (comparación en tiempo constante); `getWebhookInfo` muestra la URL. `check-env` valida el formato del token y del secreto. |
| **Meta / WhatsApp / Instagram / Messenger** | `WHATSAPP_ACCESS_TOKEN`, `META_APP_SECRET`, `META_PAGE_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN`, `META_APP_ID`, `WHATSAPP_WABA_ID`, `WHATSAPP_PHONE_NUMBER_ID`, `INSTAGRAM_ACCOUNT_ID` | `.env` / secretos del despliegue. `WHATSAPP_VERIFY_TOKEN` lo elegimos nosotros y se pega en el panel de Meta. Nada en `NEXT_PUBLIC_*`. | System User con solo los permisos necesarios (`whatsapp_business_messaging`, `pages_manage_metadata`, `pages_messaging`, `instagram_manage_messages`); `META_APP_SECRET` únicamente en servidor. | Pasar del token de prueba al token permanente de System User; rotar App Secret y tokens de página; cada 90 días o al cambiar de app. | `X-Hub-Signature-256`: HMAC-SHA-256 del **body crudo** con `META_APP_SECRET`; GET con `hub.mode=subscribe` y `hub.verify_token`. Ver `docs/INTEGRACIONES.md` §1–2. |
| **Email** | `EMAIL_IMAP_USER`, `EMAIL_IMAP_PASSWORD`, `EMAIL_SMTP_USER`, `EMAIL_SMTP_PASSWORD`, `EMAIL_FROM` (+ hosts/puertos/TLS) | `.env` / secretos del despliegue. Contraseña de aplicación dedicada al buzón u OAuth2; nunca la contraseña principal del correo. | IMAP: lectura de `INBOX` e `IDLE`; SMTP: envío. OAuth2 con scopes mínimos (p. ej. `gmail.modify`, `gmail.send`); identidad `EMAIL_FROM` verificada, SPF/DKIM del cliente. | Revocar la contraseña de aplicación o el consentimiento OAuth2 y generar uno nuevo; actualizar entorno y reiniciar el worker. Cada 90 días. | TLS/STARTTLS obligatorio; autenticación IMAP/SMTP(); `Message-ID` como `externalId` para idempotencia. No hay firma HTTP: el receptor es un worker IMAP IDLE. |
| **Twilio** | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | `.env` / secretos del despliegue; el Auth Token jamás se envía al navegador ni se loguea. | Cuenta con un número asignado, permisos de voz/SMS solo para lo usado; usar cuenta de prueba en clase. | Rotar el Auth Token desde la Console (primary/secondary), actualizar entorno **y** la configuración de firma de webhooks. Cada 90 días o al filtrarse. | `X-Twilio-Signature` validado con el **SDK oficial** y la URL exacta (incluidos query params); nunca validar por IP. |

**Notas de cableado para la próxima clase**

- `TELEGRAM_WEBHOOK_SECRET`, `PUBLIC_WEBHOOK_URL` y `TELEGRAM_REAL` están declarados en `.env.example`; el adaptador de Telegram debe leer el secreto dedicado en lugar de reutilizar el token del bot cuando aquél exista.
- `DIRECT_URL` y `VERCEL_*` son declaraciones nuevas; no sustituyen a `DATABASE_URL` ni a `NEXT_PUBLIC_API_URL`.
- El canal API/genérico no usa variable nueva: su bearer y su HMAC propio (`X-Nexo-Signature`, `X-Nexo-Timestamp`) se guardan cifrados en `credentials` de la conexión. Ver `docs/INTEGRACIONES.md` §7.

---

## 2. Verificación de webhooks entrantes

Toda petición a `POST /api/v1/webhooks/:channel` se verifica **antes** de parsear el cuerpo y antes de crear mensajes. Comparar siempre con tiempo constante. Si falla: `400`/`403` y sin efectos.

### Meta (WhatsApp, Instagram, Messenger) — HMAC SHA-256

- **GET (challenge):** responder `hub.challenge` solo si `hub.mode=subscribe` y `hub.verify_token === WHATSAPP_VERIFY_TOKEN`.
- **POST:** calcular `HMAC-SHA256(META_APP_SECRET, bodyCrudo)` y comparar en tiempo constante con `X-Hub-Signature-256` (tras quitar el prefijo `sha256=`).
- Conservar el **body crudo** en un hook de parseo; si el JSON se re-serializa, la firma nunca coincide.
- Código de referencia en `docs/INTEGRACIONES.md` §1 (`verifyMetaSignature`).

### Telegram — token secreto, no HMAC

- Configurar `setWebhook(url=PUBLIC_WEBHOOK_URL, secret_token=TELEGRAM_WEBHOOK_SECRET)`. Telegram exige HTTPS con certificado válido.
- En cada POST comparar la cabecera `X-Telegram-Bot-Api-Secret-Token` con `TELEGRAM_WEBHOOK_SECRET`. Bot API **no** envía firma HMAC.
- Ignorar `update_id` repetidos (idempotencia) y no loguear el token del bot.

### Twilio — firma del SDK

- Validar `X-Twilio-Signature` con `validateRequest` / `validateRequestWithBody` del SDK oficial, usando el Auth Token, la **URL exacta** y todos los parámetros del formulario (o el body crudo para JSON).
- No reimplementar el algoritmo a mano ni fiarse de rangos IP: Twilio no tiene rango fijo.

### Canal API / genérico

- Entrante: `Authorization: Bearer <token>` guardado en la conexión. Saliente: HMAC propio de Nexo con `X-Nexo-Timestamp` y `X-Nexo-Signature`; rechazar desviaciones > 5 minutos y reintentos repetidos. Es un esquema del producto, no un estándar oficial.

---

## 3. Si se filtra un token

1. **Revocar de inmediato** en el proveedor (BotFather `/revoke`, rotación de Auth Token en Twilio, revocar PAT en GitHub, regenerar App Secret/token de Meta, revocar app password OAuth2 de email, cambiar contraseña de Supabase). No esperar a "terminar la clase".
2. **Emitir uno nuevo** con permisos mínimos y guardarlo solo en el gestor de secretos / `.env` local; actualizar también GitHub Secrets y Vercel si aplica.
3. **Invalidar efectos:** volver a registrar `setWebhook` con el nuevo secreto (Telegram), actualizar la configuración de firma (Twilio), cerrar sesiones bearer si se expuso `JWT_SECRET`.
4. **Limpiar el repo:** ejecutar el escáner, borrar el valor del archivo y del historial (`git filter-repo`/BFG si llegó a un commit), y recrear el secreto de nuevo porque la rotación ya se hizo.
5. **Revisar logs y accesos** del periodo de exposición; documentar el incidente con horas, alcance y rotación realizada.
6. **Verificar** con ambos scripts y con las pruebas de cada canal antes de seguir.

**Nunca:** pegar tokens en chats, capturas o README; imprimirlos en consola/logs; usar credenciales de producción en una demostración; subir `.env`; poner secretos en `NEXT_PUBLIC_*`.

---

## 4. Checklist antes de cada clase

- [ ] Copiar `.env.example` a `.env` **si hace falta** y rellenar solo valores locales/de prueba; confirmar que `.env` está en `.gitignore`.
- [ ] Confirmar que no hay tokens reales en archivos versionados: `node scripts/secrets-scan.cjs`.
- [ ] Verificar entorno crítico: `node scripts/check-env.cjs`.
- [ ] Verificar entorno completo de despliegue: `node scripts/check-env.cjs --strict`.
- [ ] Si algún canal va a estar activo, comprobar sus formatos con los comandos anteriores (el script valida grupos completos cuando detecta una credencial parcial).
- [ ] Revisar que `TELEGRAM_REAL=false` si la clase no debe contactar Telegram.
- [ ] Revisar que ninguna variable `NEXT_PUBLIC_*` contenga una clave.
- [ ] Confirmar que las firmas de webhooks se validan con body crudo y comparación en tiempo constante antes de procesar.
- [ ] Confirmar que las respuestas de `/integrations` devuelven credenciales enmascaradas (`****abcd`).
- [ ] Revisar el resultado de los scripts: `0` = correcto, `1` = hay `FALTA` o hallazgos; no continuar hasta corregirlo.

### Comandos

```bash
node scripts/check-env.cjs
node scripts/check-env.cjs --strict
node scripts/secrets-scan.cjs
```

`check-env` imprime únicamente `NOMBRE: OK` o `NOMBRE: FALTA` (nunca valores). `secrets-scan` imprime `archivo:línea [categoría]` (nunca el secreto). Ambos salen con código `1` cuando encuentran problemas.

---

## 5. Resultado de la verificación inicial (2026-11-27)

Ejecutados desde la raíz del repo:

| Comando | Salida | Código |
| --- | --- | --- |
| `node scripts/check-env.cjs` | `DATABASE_URL: FALTA`, `JWT_SECRET: FALTA`, `TELEGRAM_WEBHOOK_SECRET: FALTA` | `1` |
| `node scripts/secrets-scan.cjs` | `OK: no se detectaron posibles secretos.` | `0` |

`check-env` reporta las tres variables críticas como `FALTA` porque en esta copia de trabajo no existe `.env` y el proceso no las define: es el resultado esperado y **no** indica un fallo del script. Con valores sintéticos inyectados solo en el proceso, el modo normal marcó `OK` para `DATABASE_URL`, `JWT_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `PUBLIC_WEBHOOK_URL`, `TELEGRAM_REAL` y el formato de GitHub; `--strict` marcó `FALTA` para el resto de grupos, como está diseñado. El escáner detectó una línea de prueba sintética plantada y salió con `1`; la línea fue eliminada y la ejecución final quedó limpia. No se usaron tokens reales ni se contactaron servicios externos.
