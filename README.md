# Calisteniapp

Aplicación web progresiva, mobile-first y sin dependencias frontend para consultar un plan semanal de entrenamiento y tres comidas diarias, marcar ejercicios, registrar agua y guardar medidas de progreso. Incluye registro e inicio de sesión contra la API independiente de Calisteniapp. El calendario de la pantalla principal permite pulsar cualquier día de la semana para consultar y registrar su entrenamiento, comidas e hidratación sin abandonar la vista.

## Requisitos

- Un navegador moderno con soporte para service workers.
- Node.js 22+ para el servidor local recomendado. No hay instalación de paquetes ni proceso de compilación.
- HTTPS en producción para que Chrome permita instalar la PWA. `localhost` y `127.0.0.1` son contextos seguros durante el desarrollo.

## Ejecución local

Desde la raíz del proyecto:

```powershell
node dev-server.js
```

Abrir [http://127.0.0.1:8080](http://127.0.0.1:8080). No abrir `index.html` mediante `file://`, porque así no se puede validar el service worker ni el comportamiento PWA.

El servidor de desarrollo sirve el frontend y reenvía `/api/*` a la API de
`http://127.0.0.1:3000`, por lo que debe arrancarse antes el backend siguiendo
su `README.md`. En producción el frontend también usa `/api/v1` en el mismo
origen. Se puede sobrescribir antes de cargar `app.js` mediante
`window.CALISTENIAPP_API_BASE`.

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

## Cuenta y persistencia

La sesión de usuario se conserva en una cookie segura `HttpOnly`: JavaScript no
puede leerla y ninguna contraseña o token se guarda en `localStorage`. Las
respuestas de `/api/` se excluyen expresamente de la caché del service worker.
La aplicación permanece bloqueada hasta que `/api/v1/auth/me` confirma una
sesión válida. Un `401`, el cierre manual o 30 minutos de inactividad vuelven a
mostrar el acceso mediante `fetch`, sin recargar la página.

Los checks de entrenamiento, vasos de agua y medidas se guardan por usuario en
la base de datos del backend y se sincronizan al iniciar sesión, al recuperar la
conexión y después de cada cambio. Una cola local en `localStorage`
(`calistheniaApp:v1`) permite seguir marcando datos sin conexión; las
operaciones pendientes se envían cuando vuelve la red.

La primera sincronización importa de forma segura el progreso local anterior:
los ejercicios completados y el máximo de agua se combinan sin borrar datos ya
guardados en el servidor. Después, el servidor es la fuente compartida que
permite ver el mismo progreso en móvil y ordenador.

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
