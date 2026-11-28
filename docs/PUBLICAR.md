# Publicar en GitHub

El repositorio no necesita tener `git` ni `gh` instalados: se usa **isomorphic-git** (Git implementado en JavaScript) y la API de GitHub.

## 1. Crear un Personal Access Token (PAT)

1. En GitHub: **Settings → Developer settings → Personal access tokens → Tokens (classic)**.
2. **Generate new token (classic)**.
3. Marca el permiso **`repo`** (necesario para crear repositorios privados y hacer push).
   - Si el repo será público, basta `public_repo`, pero `repo` es más simple.
4. Copia el token (solo se muestra una vez).

> Alternativa: Fine-grained token con acceso de lectura/escritura a **Contents** y **Metadata** y permiso para crear repositorios.

## 2. Ejecutar la publicación

```bash
# desde la raíz del proyecto
set GITHUB_TOKEN=tu_token_aqui
set GITHUB_OWNER=tu_usuario        # opcional; si se omite se detecta con /user
set GITHUB_REPO=nexo-inbox         # opcional; valor por defecto
set GITHUB_PRIVATE=true            # opcional; por defecto público

npm run publish:github
```

En PowerShell usa `$env:GITHUB_TOKEN="tu_token"` en vez de `set`.

El script:
- crea el repositorio si no existe (público o privado según `GITHUB_PRIVATE`);
- inicializa Git en la carpeta actual con rama `main`;
- añade todos los archivos **excepto** `node_modules`, `.next`, `dist`, `build`, `.env` yLogs;
- crea un commit y hace push a `origin/main`.

Resultado: `https://github.com/<owner>/<repo>`.

## 3. Verificación posterior

```bash
git clone https://github.com/<owner>/<repo>.git
cd nexo-inbox
npm run install:all
```

## Seguridad

- **Nunca** subas tu `.env`: está en `.gitignore` y el script lo excluye explícitamente.
- Si publicas el repo, cámbialo a privado desde GitHub o usa `GITHUB_PRIVATE=true`.
- El token solo se usa en memoria durante la ejecución; no se guarda en ningún archivo.
