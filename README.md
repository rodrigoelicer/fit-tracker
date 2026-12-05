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

Se compila en este Mac, sin subir nada a ningún servicio:

```bash
npm run apk
```

Deja el archivo en `dist/fit-tracker.apk` (unos 36 MB). Tarda entre 6 y 10 minutos y usa bastante
memoria mientras corre, así que conviene tener cerrado el emulador.

- **Llave de firma**: se crea sola la primera vez en `~/.fit-tracker/` (la llave y su contraseña).
  Android solo instala una versión nueva encima de la anterior, conservando los datos, si las dos
  llevan la misma firma. Si esa carpeta se pierde, hay que exportar un respaldo desde la app,
  desinstalarla, instalar la versión nueva y restaurar el respaldo.
- **Sin permiso de internet**: `app.json` lo bloquea (`blockedPermissions`), así que la app
  instalada no puede conectarse a nada. Por lo mismo, este APK no sirve para desarrollar con
  recarga en vivo; para eso está Expo Go.
- **Solo arm64**: es la arquitectura de los teléfonos actuales y del emulador de este Mac.
- `npm run apk -- --clean` regenera la carpeta `android/` desde cero. Úsalo después de cambiar
  permisos, plugins o el ícono en `app.json`.
- **Íconos**: `python3 scripts/make-icons.py` dibuja el logo (el disco naranja) y genera todos los
  PNG de `assets/images`: ícono, ícono adaptativo, monocromo, arranque, notificación y favicon. Para
  cambiar el color o la forma se edita el script, se vuelve a correr y se compila con `--clean`.

### Pasarlo al teléfono

Por wifi, con el teléfono y el Mac en la misma red:

```bash
ipconfig getifaddr en0                     # la dirección del Mac en la red
cd dist && python3 -m http.server 8000     # Ctrl+C para cerrarlo al terminar
```

En el navegador del teléfono abre `http://<dirección del Mac>:8000/fit-tracker.apk`, descarga el
archivo y ábrelo. Android pide permitir la instalación desde el navegador y puede advertir que la
app es desconocida.

Por cable, con la depuración USB activada en el teléfono:

```bash
~/Library/Android/sdk/platform-tools/adb install -r dist/fit-tracker.apk
```

### Alternativa: compilar en la nube de Expo

`npx eas-cli@latest build --platform android --profile preview` (con cuenta gratuita de expo.dev y
`npx eas-cli@latest init` la primera vez) compila sin usar este Mac. A cambio sube el código del
proyecto a Expo y firma con otra llave: un APK de la nube no se instala encima de uno compilado acá.

## Probarla en el emulador de Android

El emulador y las herramientas de compilación están en `~/Library/Android` (Java 17, SDK, NDK y una
imagen de Android 16, unos 7 GB, sin tocar el sistema). Sirve para probar sin el teléfono; usa cerca
de 3 GB de memoria mientras corre.

```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
export JAVA_HOME="$HOME/Library/Android/jdk-17/Contents/Home"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"

emulator -avd fit_tracker &      # abre el teléfono virtual
npx expo start --android         # instala Expo Go ahí y abre la app
```

Para probar ahí el APK en vez de Expo Go: `adb install -r dist/fit-tracker.apk` y abrir Fit Tracker
desde el menú de apps.

Para apagarlo: `adb emu kill`. Para desinstalarlo todo: borrar `~/Library/Android`, `~/.android/avd`
y `~/.gradle` (lo que descarga la compilación, unos 3 GB).

Lo que en Expo Go se comporta distinto que en el APK (todo comprobado en el emulador):

- El aviso de fin de descanso llega, pero puede retrasarse hasta un par de minutos: Expo Go no
  tiene el permiso de alarmas exactas. En el APK se programa como alarma exacta y llegó con menos
  de una décima de segundo de atraso, también con la pantalla bloqueada.
- No se puede crear el canal de notificaciones propio ("Rest"); el aviso sale por el canal por
  defecto. En el APK el canal existe.
- Tocar la notificación no trae la app al frente. En el APK sí.
- No aparece la notificación con la cuenta regresiva del descanso: es código nativo propio
  (`modules/rest-countdown`) y Expo Go solo trae sus módulos. Para probarla hay que compilar el APK.

## Comandos

```bash
npm test            # pruebas de la lógica (vitest, máximo 2 procesos)
npm run typecheck   # revisión de tipos de la app y de las pruebas
npm run lint
npm run web         # versión web, solo para revisar pantallas en el navegador
```

## Cómo está organizado

- `src/app/`: pantallas (Expo Router). `(tabs)/` son las tres pestañas: Train, History y
  Progress, en ese orden (la lista de ejercicios vive dentro de Progress). Todo el texto de la
  app está en inglés.
- `src/db/`: esquema, acceso a datos, sesión en curso, estadísticas y respaldo. Depende solo de la
  interfaz `Db` (`database.ts`), por eso se prueba en Node con `node:sqlite`.
- `src/domain/`: lógica sin pantallas: catálogo de ejercicios, archivo de importación, lector de
  las notas en texto libre, fechas y formato.
- `src/services/`: lo que toca el teléfono: temporizador con notificación y archivos de respaldo.
- `src/components/`: componentes compartidos (`ui/`) y los de cada pantalla.
- `modules/rest-countdown/`: módulo nativo propio (Kotlin, solo Android) con la notificación que
  muestra la cuenta regresiva del descanso fuera de la app. Mientras dura el descanso, un servicio en
  primer plano la vuelve a publicar cada segundo con el tiempo en el título ("1:52 · Dumbbell curl"),
  porque la isla de HyperOS muestra el título y no el cronómetro del sistema; al llegar a cero se
  detiene solo. Pide mostrarse como "actualización en vivo" (isla de HyperOS, pastilla de la barra de
  estado en Android 16.1+); donde no existe, el sistema lo ignora. Si Android no deja iniciar el
  servicio, queda una notificación con el cronómetro del sistema. Expo lo enlaza solo al compilar; en
  Expo Go y en web sus funciones no hacen nada.

## Datos

Todo queda en el teléfono. Settings tiene dos acciones: **Export backup**, que guarda una copia
completa en JSON, e **Import from a file**, que recibe cualquiera de los dos tipos de archivo y
reconoce cuál es. Un respaldo reemplaza todo lo que hay en la app (pide confirmación antes); un
archivo de entrenamientos solo agrega las fechas que faltan.

### Importar entrenamientos desde un archivo

Settings → Import from a file. Antes de guardar muestra qué trae el archivo, y omite las
fechas que ya tienen una sesión en la app. El archivo se valida completo: si algo no calza no se
importa nada y se listan todos los problemas con su ubicación.

```json
{
  "app": "fit-tracker",
  "type": "import",
  "version": 1,
  "workouts": [
    {
      "date": "2026-11-27",
      "exercises": [
        { "name": "Dumbbell curl", "sets": [{ "weightKg": 10, "reps": 10 }, { "weightKg": 10, "reps": 8 }] },
        { "name": "Pull ups", "sets": [{ "reps": 9, "bandReps": 1 }] },
        { "name": "Running", "label": "cerro", "sets": [{ "distanceKm": 5, "durationS": 1500 }] }
      ]
    },
    { "date": "2026-08-30", "title": "Gym - legs", "exercises": [] }
  ],
  "dayNotes": [{ "date": "2026-08-10", "text": "Sore knee" }]
}
```

- **Sesión** (`workouts`): `date` en formato AAAA-MM-DD y `exercises`; opcionales `title` y `notes`
  (lista de textos). Puede ir sin ejercicios si tiene `title` o `notes`.
- **Ejercicio**: `name` y `sets`; opcionales `label`, un texto libre para esa sesión, y
  `difficulty`, la dificultad percibida (más de 0 y hasta 10, admite decimales). Valen los
  nombres y alias del catálogo ("Triceps" es "Overhead triceps extension"); los nombres
  anteriores en español siguen valiendo como alias ("Trote" es "Running", "Bici" es "Indoor
  cycling"). Un nombre que no exista se crea.
- **Serie**: al menos uno de `weightKg` (peso por mancuerna; en ejercicios con el peso del cuerpo,
  como pull ups, es el peso agregado), `reps`, `bandReps` (repeticiones con banda; las dos pueden
  terminar en .5), `durationS` (segundos) y `distanceKm`.
- **Notas sueltas** (`dayNotes`): `date` y `text`, para días sin sesión.
- **Definiciones** (`exerciseDefinitions`, opcional, antes de `workouts`): cómo crear los ejercicios
  que todavía no existen, por ejemplo
  `{ "name": "Plank", "kind": "timed", "category": "calisthenics" }`. `kind` es `strength`, `timed`
  o `cardio`; `category` es `strength`, `calisthenics` o `cardio`; opcionales `usesWeight` (el peso es
  la carga principal: mancuernas, barra, máquina), `usesBand` y `restSeconds`. Un ejercicio que ya
  existe no se modifica. Sin definición, el tipo se deduce de las series de la primera sesión que
  lo trae, y puede quedar mal.

Las notas antiguas en texto libre se pasan a este formato con `parseNotes` y `toImportFile`
(`src/domain/`); la prueba `import-file.test.ts` comprueba que importar ese archivo da lo mismo que
importar las notas.

### Respaldo

El respaldo es otra cosa: una copia completa de la base, que al restaurarse reemplaza todo lo que
hay en la app. Sirve para cambiar de teléfono o reinstalar. Un respaldo exportado antes de que los
ejercicios pasaran al inglés se restaura con los nombres nuevos ("Trote" queda como "Running").
