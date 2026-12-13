@echo off
title Kit Korean Translation
cd /d "%~dp0"
if not exist "node_modules" (
    echo Instalando dependencias...
    call npm install || goto :error
)
call npm run dev
goto :eof

:error
echo No se pudieron instalar las dependencias.
pause
