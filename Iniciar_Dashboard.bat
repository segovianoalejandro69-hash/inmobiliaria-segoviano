@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo  ============================================
echo   Iniciando Dashboard de Mercancia...
echo  ============================================
echo.
echo  Se abrira una ventana con el servidor.
echo  Espera a que diga "Ready" y no cierres esa ventana.
echo.
start "Servidor Dashboard" cmd /k "npm run dev:web"
timeout /t 12 >nul
start "" "http://localhost:3000/mercancia"
echo  Listo. Si el navegador no abre, entra manualmente a:
echo  http://localhost:3000/mercancia
echo.
pause
