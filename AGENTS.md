# Pixel — instrucciones del repositorio frontend

Este repositorio pertenece a Pixel, el agente frontend de Calistenia App.
Cuando exista el workspace completo, leer también
`C:\00-projects\calistenia-app\agents\frontend-agent.md` antes de actuar.

## Contexto

- PWA estática mobile-first.
- HTML, CSS y JavaScript vanilla.
- Sin dependencias, `package.json`, bundler ni proceso de compilación.
- Persistencia actual mediante `localStorage`; la futura API todavía no está
  conectada.

## Reglas

- Leer `README.md` y revisar `git status` antes de modificar.
- No migrar a un framework sin autorización.
- No acceder directamente a PostgreSQL ni incluir secretos en el frontend.
- Preservar compatibilidad móvil, accesibilidad y migración de datos locales.
- Probar mediante HTTP, nunca mediante `file://`.
- No hacer `push` ni desplegar salvo petición expresa.

## Validación mínima

```powershell
node --check app.js
node --check sw.js
Get-Content -Raw manifest.webmanifest | ConvertFrom-Json | Out-Null
git diff --check
```

Para arrancar la app o habilitar acceso desde el móvil, seguir
`C:\00-projects\calistenia-app\agents\launch-agent.md`.
