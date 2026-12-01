#!/bin/sh
# ゲームを開く（Linux・Mac）: このパソコンの中だけのサーバーを動かして、ブラウザで http://localhost:8765 を開く
#   ./start.sh       … 端末から。アイコン（make-icon.sh で作る）や、ファイルの右クリック「プログラムとして実行」からでもよい
#  - テレビでインターネットを見るときは、この開き方が必要（index.html を直接開くと、テレビのブラウザが使えない）
#  - ブラウザは Brave があれば Brave（広告が出ない）。無ければふつうのブラウザ
#  - 止め方: ゲームのタブを閉じると、しばらくして自動で止まる（端末から動かしたときは Ctrl+C でもすぐ止まる）
cd "$(dirname "$0")" || exit 1
PORT=8765
URL="http://localhost:$PORT/index.html"
say() {   # 端末が無い（アイコンから開いた）ときも見えるように、通知も出す
  echo "$1"
  if [ ! -t 1 ] && command -v notify-send >/dev/null 2>&1; then notify-send "スペースコロニー" "$1"; fi
}
if ! command -v python3 >/dev/null 2>&1; then
  say "Python 3 が見つかりません。入れてから、もう一度開いてください"
  exit 1
fi
SERVER=""
if python3 -c "import socket, sys; s = socket.socket(); s.settimeout(0.3); sys.exit(0 if s.connect_ex(('127.0.0.1', $PORT)) == 0 else 1)"; then
  echo "サーバーはもう動いています: $URL"
else
  python3 tools/serve.py "$PORT" --auto-stop &
  SERVER=$!
  sleep 0.7
fi
# ブラウザは、この台本から切り離して開く（端末の Ctrl+C でブラウザまで閉じないように）
detach() { if command -v setsid >/dev/null 2>&1; then setsid "$@" >/dev/null 2>&1 & else nohup "$@" >/dev/null 2>&1 & fi; }
OPENED=""
for b in brave-browser brave brave-browser-stable; do
  if command -v "$b" >/dev/null 2>&1; then detach "$b" "$URL"; OPENED=1; break; fi
done
if [ -z "$OPENED" ]; then
  if command -v xdg-open >/dev/null 2>&1; then detach xdg-open "$URL"
  elif command -v open >/dev/null 2>&1; then open -a "Brave Browser" "$URL" 2>/dev/null || open "$URL"
  else say "ブラウザで $URL を開いてください"; fi
fi
if [ -n "$SERVER" ]; then
  echo "ゲームを開きました。ゲームのタブを閉じると、しばらくして自動でサーバーが止まります（すぐ止めるときは Ctrl+C）"
  # 裏で動かしたサーバーは Ctrl+C（SIGINT）を受けない決まりなので、止める合図（SIGTERM）を送り直す
  trap 'kill -TERM "$SERVER" 2>/dev/null' INT TERM HUP
  wait "$SERVER"
  wait "$SERVER" 2>/dev/null
fi
