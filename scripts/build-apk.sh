#!/bin/bash
# Compila el APK instalable en este Mac, sin usar la nube de Expo.
#
#   npm run apk              compila y deja el archivo en dist/fit-tracker.apk
#   npm run apk -- --clean   igual, pero regenera android/ desde cero (después de cambiar
#                            permisos, plugins o el ícono en app.json)
set -euo pipefail
cd "$(dirname "$0")/.."

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export JAVA_HOME="${JAVA_HOME:-$HOME/Library/Android/jdk-17/Contents/Home}"
export PATH="$JAVA_HOME/bin:$PATH"

# La firma identifica a la app. Android solo instala una versión nueva encima de la anterior
# (conservando los datos) si las dos están firmadas con la misma llave, así que vive fuera del
# repo y se crea una sola vez.
KEY_DIR="$HOME/.fit-tracker"
KEYSTORE="$KEY_DIR/release.keystore"
PASSWORD_FILE="$KEY_DIR/release.password"
KEY_ALIAS="fit-tracker"

if [ ! -f "$KEYSTORE" ]; then
  echo "› Creando la llave de firma en $KEYSTORE"
  mkdir -p "$KEY_DIR"
  chmod 700 "$KEY_DIR"
  (umask 077 && openssl rand -hex 16 > "$PASSWORD_FILE")
  KEY_PASSWORD="$(cat "$PASSWORD_FILE")" keytool -genkeypair -storetype PKCS12 \
    -keystore "$KEYSTORE" -alias "$KEY_ALIAS" -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Fit Tracker" -storepass:env KEY_PASSWORD
  chmod 600 "$KEYSTORE"
fi
KEY_PASSWORD="$(cat "$PASSWORD_FILE")"

# android/ se genera desde app.json y no se guarda en git. Al generarlo, Expo cambia un script de
# package.json que acá no sirve, así que se deja el archivo como estaba.
PACKAGE_BACKUP="$(mktemp)"
cp package.json "$PACKAGE_BACKUP"
trap 'cp "$PACKAGE_BACKUP" package.json; rm -f "$PACKAGE_BACKUP"' EXIT
echo "› Generando el proyecto de Android"
npx expo prebuild --platform android --no-install "$@"

# Solo arm64: es lo que usan los teléfonos actuales y el emulador de este Mac, y compilar las
# cuatro arquitecturas tarda varias veces más. Dos procesos como máximo por la memoria del equipo.
echo "› Compilando (la primera vez descarga herramientas y tarda bastante)"
(
  cd android
  ./gradlew assembleRelease --no-daemon --max-workers=2 --console=plain \
    -PreactNativeArchitectures=arm64-v8a \
    -Pandroid.injected.signing.store.file="$KEYSTORE" \
    -Pandroid.injected.signing.store.password="$KEY_PASSWORD" \
    -Pandroid.injected.signing.key.alias="$KEY_ALIAS" \
    -Pandroid.injected.signing.key.password="$KEY_PASSWORD"
)

mkdir -p dist
cp android/app/build/outputs/apk/release/app-release.apk dist/fit-tracker.apk
echo "› Listo: dist/fit-tracker.apk ($(du -h dist/fit-tracker.apk | cut -f1 | tr -d ' '))"
