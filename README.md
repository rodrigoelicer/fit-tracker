# Fit Tracker

App personal de Android para registrar entrenamientos serie por serie, con temporizador de
descanso y estadísticas. Hecha con Expo (React Native) y una base SQLite que vive en el teléfono;
no hay servidor ni cuentas.

## Probarla en el teléfono mientras se desarrolla

1. Instala **Expo Go** en el teléfono desde Play Store.
2. Con el teléfono y el computador en la misma red wifi:

   ```bash
   npx expo start
   ```

3. Escanea el código QR con Expo Go. Los cambios en el código se ven al instante.

En Expo Go no rigen los permisos de `app.json`, así que el aviso de fin de descanso puede llegar
con algo de retraso. La hora exacta solo se puede comprobar en el APK.

## Generar el APK instalable

Se compila en la nube de Expo (no hace falta Android Studio). La primera vez:

```bash
npx eas-cli@latest login      # cuenta gratuita de expo.dev
npx eas-cli@latest init       # enlaza el proyecto con la cuenta
```

Y cada vez que quieras una versión nueva:

```bash
npx eas-cli@latest build --platform android --profile preview
```

Al terminar entrega un enlace y un código QR para descargar e instalar el APK. El plan gratuito
permite 15 compilaciones de Android al mes, en cola de baja prioridad.

## Comandos

```bash
npm test            # pruebas de la lógica (vitest, máximo 2 procesos)
npm run typecheck   # revisión de tipos de la app y de las pruebas
npm run lint
npm run web         # versión web, solo para revisar pantallas en el navegador
```

## Cómo está organizado

- `src/app/`: pantallas (Expo Router). `(tabs)/` son las tres pestañas: Entrenar, Historial y
  Progreso.
- `src/db/`: esquema, acceso a datos, sesión en curso, estadísticas y respaldo. Depende solo de la
  interfaz `Db` (`database.ts`), por eso se prueba en Node con `node:sqlite`.
- `src/domain/`: lógica sin base de datos: catálogo de ejercicios, lector de las notas en texto
  libre, fechas y formato.
- `src/services/`: lo que toca el teléfono: temporizador con notificación y archivos de respaldo.
- `src/components/`: componentes compartidos (`ui/`) y los de cada pantalla.

## Datos

Todo queda en el teléfono. Desde Ajustes se puede exportar un respaldo en JSON (por ejemplo a
Drive) y restaurarlo. Desde ahí también se importa el historial pegando las notas antiguas.
