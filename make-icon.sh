#!/bin/sh
# Linux: デスクトップとアプリの一覧に、ゲームを開くアイコンを作る（このフォルダを置いた場所で一度だけ。フォルダを動かしたら作り直す）
#   ./make-icon.sh        … ファイル（GNOME の Nautilus）なら、このファイルを右クリック →「プログラムとして実行」
#  GNOME のファイルは、フォルダの中のアイコン（SpaceColony.desktop）をダブルクリックで動かさないので、
#  動かせる場所（デスクトップとアプリの一覧）に、このフォルダの場所を書き込んだアイコンを置く
cd "$(dirname "$0")" || exit 1
DIR="$(pwd)"
chmod +x start.sh 2>/dev/null
write() {   # $1 = 作るアイコンのファイル
  cat > "$1" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=スペースコロニー
Name[en]=Space Colony
Comment=実際に散策できるスペースコロニー（ダブルクリックでゲームを開く）
Exec="$DIR/start.sh"
Path=$DIR
Icon=$DIR/tools/icon.svg
Terminal=false
Categories=Game;
EOF
  chmod +x "$1"
}
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$APPS" && write "$APPS/spacecolony.desktop"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS" 2>/dev/null
DESK="$(xdg-user-dir DESKTOP 2>/dev/null)"
[ -n "$DESK" ] && [ -d "$DESK" ] || DESK="$HOME/Desktop"
DONE="アプリの一覧"
if [ -d "$DESK" ]; then
  write "$DESK/SpaceColony.desktop"
  # GNOME のデスクトップは、この印が無いアイコンを「信頼されていない」として動かさない（右クリックの「起動を許可」と同じ）
  command -v gio >/dev/null 2>&1 && gio set "$DESK/SpaceColony.desktop" metadata::trusted true 2>/dev/null
  DONE="デスクトップと$DONE"
fi
MSG="${DONE}に「スペースコロニー」のアイコンを作りました。ダブルクリックでゲームが開きます"
echo "$MSG"
[ ! -t 1 ] && command -v notify-send >/dev/null 2>&1 && notify-send "スペースコロニー" "$MSG"
exit 0
