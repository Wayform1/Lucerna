#!/usr/bin/env bash
# Instala Lucerna en /opt/lucerna con icono y acceso en el menú de aplicaciones.
#   Instalar o actualizar:  ./instalar.sh
#   Desinstalar:            ./instalar.sh --desinstalar
set -euo pipefail

DEST="${DESTDIR:-}" # solo para pruebas
APP="$DEST/opt/lucerna"
BIN="$DEST/usr/local/bin"
APPS="$DEST/usr/share/applications"
ICONS="$DEST/usr/share/icons/hicolor/512x512/apps"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ -z "$DEST" ] && [ "$(id -u)" -ne 0 ]; then
  exec sudo bash "${BASH_SOURCE[0]}" "$@"
fi

refresh() {
  [ -n "$DEST" ] && return 0
  command -v update-desktop-database >/dev/null && update-desktop-database "$APPS" 2>/dev/null || true
  command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -q /usr/share/icons/hicolor 2>/dev/null || true
}

if [ "${1:-}" = "--desinstalar" ]; then
  rm -rf "$APP" "$BIN/lucerna" "$APPS/lucerna.desktop" "$ICONS/lucerna.png" "$DEST/usr/share/pixmaps/lucerna.png"
  refresh
  echo "Lucerna desinstalado. Tus proyectos .lmr no se han tocado."
  exit 0
fi

[ -x "$HERE/lucerna" ] || { echo "Ejecuta este script desde la carpeta de Lucerna ya descomprimida." >&2; exit 1; }

if [ -z "$DEST" ] && command -v apt-get >/dev/null; then
  echo "Instalando dependencias…"
  apt-get update -qq || true
  apt-get install -y libgtk-3-0 libnss3 libgbm1 libxss1 libxtst6 libatspi2.0-0 xdg-utils libgtk-3-bin desktop-file-utils || true
  apt-get install -y libasound2t64 2>/dev/null || apt-get install -y libasound2 || true
fi

rm -rf "$APP"
mkdir -p "$APP" "$BIN" "$APPS" "$ICONS" "$DEST/usr/share/pixmaps"
cp -a "$HERE/." "$APP/"
if [ -z "$DEST" ]; then
  chown root:root "$APP/chrome-sandbox"
fi
chmod 4755 "$APP/chrome-sandbox"
ln -sf /opt/lucerna/lucerna "$BIN/lucerna"
if [ -f "$HERE/lucerna.png" ]; then
  install -Dm644 "$HERE/lucerna.png" "$ICONS/lucerna.png"
  install -Dm644 "$HERE/lucerna.png" "$DEST/usr/share/pixmaps/lucerna.png" # alternativa si falla la caché de iconos
fi

cat > "$APPS/lucerna.desktop" <<DESKTOP
[Desktop Entry]
Name=Lucerna
Comment=Diseño y control de iluminación escénica
Exec=/opt/lucerna/lucerna %U
Icon=lucerna
Terminal=false
Type=Application
Categories=Graphics;AudioVideo;
StartupWMClass=Lucerna
DESKTOP
refresh

# Para la salida DMX USB hace falta acceso al puerto serie.
if [ -z "$DEST" ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != root ]; then
  usermod -aG dialout "$SUDO_USER" || true
  echo "Para usar DMX USB, cierra la sesión y vuelve a entrar (se te ha añadido al grupo dialout)."
fi
echo "Lucerna instalado. Búscalo en el menú de aplicaciones o ejecuta: lucerna"
