# Calistenia App

Aplicación web progresiva, mobile-first y sin dependencias externas para consultar un plan semanal de entrenamiento y tres comidas diarias, marcar ejercicios, registrar agua y guardar medidas de progreso.

## Requisitos

- Un navegador moderno con soporte para service workers.
- Python 3 para el servidor local recomendado. No hay instalación de paquetes ni proceso de compilación.
- HTTPS en producción para que Chrome permita instalar la PWA. `localhost` y `127.0.0.1` son contextos seguros durante el desarrollo.

## Ejecución local

Desde la raíz del proyecto:

```powershell
python -m http.server 8080 --bind 127.0.0.1
```

Abrir [http://127.0.0.1:8080](http://127.0.0.1:8080). No abrir `index.html` mediante `file://`, porque así no se puede validar el service worker ni el comportamiento PWA.

## Estructura

```text
calistenia-app/
├── index.html              # Estructura de las cinco pantallas
├── styles.css              # Diseño mobile-first y responsive
├── app.js                  # Plan, renderizado, interacción y almacenamiento
├── manifest.webmanifest    # Metadatos de instalación PWA
├── sw.js                   # Caché y funcionamiento offline básico
└── icons/                  # Iconos PNG de 192 y 512 px
```

Las notas internas del proyecto y los respaldos originales se conservan sólo
en el entorno local y están excluidos del repositorio público.

## Persistencia

Los datos se guardan en una única entrada de `localStorage` llamada `calistheniaApp:v1`. Contiene la versión del esquema, checks por fecha, agua por fecha e historial de progreso. `app.js` incluye un adaptador de almacenamiento para poder reemplazar esta implementación por una API en el futuro.

La primera carga migra las claves antiguas `fit_workout_*`, `fit_water_*` y `fit_progress` al esquema centralizado.

## PWA

`manifest.webmanifest` configura nombre, ámbito, inicio, colores, orientación, modo `standalone` e iconos. `sw.js` precachea los archivos esenciales, elimina cachés anteriores y ofrece la aplicación desde caché cuando no hay red.

Para comprobar una actualización del service worker, usar una ventana nueva o recargar después de que el nuevo worker se active. En Android, una vez desplegada mediante HTTPS, abrir la URL con Chrome y elegir **Instalar aplicación**.

## Desarrollo

No existe `package.json`, framework ni bundler. Las comprobaciones estáticas mínimas son:

```powershell
node --check app.js
node --check sw.js
Get-Content -Raw manifest.webmanifest | ConvertFrom-Json | Out-Null
git diff --check
```

Validar los cambios funcionales mediante HTTP en tamaños móvil, tablet y escritorio. Si cambia una funcionalidad, decisión técnica o parte de la arquitectura, actualizar también `PROJECT_CONTEXT.md`.

## Despliegue previsto

El flujo previsto es GitHub → Cloudflare Pages → PWA. Para este proyecto estático no se necesita comando de build; Cloudflare Pages puede publicar la raíz del repositorio como directorio de salida. El frontend vive en este repositorio y su backend independiente se mantiene en `calistenia-app-backend`. El remoto `origin` apunta a `https://github.com/Ronniee06/calistenia-app.git`. Cloudflare Pages todavía no está configurado.

No incluir secretos, credenciales ni datos personales adicionales en el repositorio. Usar variables de entorno del proveedor si en el futuro se añade un backend.
