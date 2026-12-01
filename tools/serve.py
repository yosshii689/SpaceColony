#!/usr/bin/env python3
# ゲームのサーバー: ゲームを http://localhost:8765 で配信して、テレビのブラウザ（見えない Brave）の世話をする
#   python3 tools/serve.py [ポート] [--auto-stop]     … ふつうは start.sh / start.bat / アイコンから動かす
#  - このパソコンの中からだけ開ける（127.0.0.1）
#  - テレビのブラウザ: ゲームのテレビに映すブラウザ。Brave（無ければ Chrome・Chromium・Edge）を、画面に窓を出さずに動かす
#      ゲームのページが /tv/start を呼ぶと起動して、操作する口（DevTools の WebSocket）の場所を返す。
#      ゲームのページはそこへ直接つないで、画面を受け取り（スクリーンキャスト）、マウスとキーを送る。
#      つなげるのはゲームのページ（http://localhost:8765）だけ（--remote-allow-origins）
#      ログインや履歴は、ふだんのブラウザとは別の置き場（下の profile_dir）に残る
#  - ゲームのページが全部閉じられたら、すぐにテレビのブラウザの動画と音を止めて、TV_IDLE 秒でテレビのブラウザも止める。
#    --auto-stop のときは、SERVER_IDLE 秒でサーバーも止める（アイコンから開いたとき。止める窓が無いので）
#  - file:// のページに埋め込んだ動画サイトは再生を断ることが多いので、ゲームはこのサーバーで開く
#  - 確かめる用: 環境変数 COLONY_TV_PROFILE（テレビのブラウザの置き場を変える）, COLONY_TV_MUTE=1（音を出さない）
import base64
import functools
import http.server
import json
import locale
import os
import shutil
import signal
import socket
import struct
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
PORT = int(ARGS[0]) if ARGS else 8765
AUTO_STOP = '--auto-stop' in sys.argv
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOSTS = {'localhost:%d' % PORT, '127.0.0.1:%d' % PORT}
ORIGINS = 'http://localhost:%d,http://127.0.0.1:%d' % (PORT, PORT)
TV_IDLE = 20          # ゲームのページが無くなってから、テレビのブラウザを止めるまで [秒]（読み込み直しでは止めない）
SERVER_IDLE = 600     # 同じく、サーバーを止めるまで [秒]（--auto-stop のとき。Brave がタブを休ませて一度切れても困らないよう長め）
WIN = sys.platform.startswith('win')
# ページの中の動画と音を止める（止めた物に印を付ける。ゲームがテレビをつけ直すと、印の付いた物だけ続きから再生する）
PAUSE_JS = "document.querySelectorAll('video,audio').forEach(function(m){if(!m.paused){m.__colOff=true;m.pause();}})"
MAC = sys.platform == 'darwin'


def log(*a):
    try:
        print(*a, flush=True)
    except Exception:
        pass


# ---------------- テレビのブラウザ ----------------
def find_browser():
    """テレビに使うブラウザ → (名前, 実行ファイル) か (None, None)。環境変数 COLONY_TV_BROWSER で指定もできる"""
    env = os.environ.get('COLONY_TV_BROWSER')
    if env and os.path.exists(env):
        return ('Browser', env)
    c = []
    if WIN:
        bases = [os.environ.get(k) for k in ('PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA')]
        for name, rel in (('Brave', r'BraveSoftware\Brave-Browser\Application\brave.exe'),
                          ('Chrome', r'Google\Chrome\Application\chrome.exe'),
                          ('Edge', r'Microsoft\Edge\Application\msedge.exe')):
            c += [(name, os.path.join(b, rel)) for b in bases if b]
    elif MAC:
        for name, app in (('Brave', 'Brave Browser'), ('Chrome', 'Google Chrome'), ('Chromium', 'Chromium'), ('Edge', 'Microsoft Edge')):
            for base in ('/Applications', os.path.expanduser('~/Applications')):
                c.append((name, '%s/%s.app/Contents/MacOS/%s' % (base, app, app)))
    else:
        c.append(('Brave', '/opt/brave.com/brave/brave'))               # ふつうの入れ方の本体（brave-browser はそれを呼ぶ台本）
        for name, cmds in (('Brave', ('brave-browser', 'brave', 'brave-browser-stable')),
                           ('Chrome', ('google-chrome', 'google-chrome-stable')),
                           ('Chromium', ('chromium', 'chromium-browser')),
                           ('Edge', ('microsoft-edge', 'microsoft-edge-stable'))):
            c += [(name, shutil.which(x)) for x in cmds]
    for name, path in c:
        if path and os.path.isfile(path):
            return (name, path)
    return (None, None)


def profile_dir(name):
    """テレビのブラウザのログイン・履歴の置き場（ふだんのブラウザとは別）"""
    if os.environ.get('COLONY_TV_PROFILE'):
        return os.environ['COLONY_TV_PROFILE']
    if WIN:
        base = os.environ.get('LOCALAPPDATA') or os.path.expanduser('~')
    elif MAC:
        base = os.path.expanduser('~/Library/Application Support')
    else:
        base = os.environ.get('XDG_CONFIG_HOME') or os.path.expanduser('~/.config')
    return os.path.join(base, 'SpaceColony', 'tv-' + name.lower())


def ui_lang():
    """ページの言葉（'ja' など）。分からなければ ''"""
    code = ''
    try:
        if WIN:
            import ctypes
            code = locale.windows_locale.get(ctypes.windll.kernel32.GetUserDefaultUILanguage(), '')
        else:
            code = os.environ.get('LC_ALL') or os.environ.get('LC_MESSAGES') or os.environ.get('LANG') or ''
            if MAC and not code:
                code = subprocess.run(['defaults', 'read', '-g', 'AppleLocale'], capture_output=True, text=True, timeout=3).stdout.strip()
    except Exception:
        pass
    code = code.split('.')[0].split('_')[0].split('-')[0].lower()
    return code if code.isalpha() and code not in ('c', 'posix') else ''


def http_json(url, timeout=1.0):
    with urllib.request.urlopen(url, timeout=timeout) as r:
        return json.loads(r.read().decode('utf-8'))


def cdp_send(ws_url, method, params=None, timeout=3.0):
    """DevTools の WebSocket に命令を1つ送る（返事は待たない。Python の標準だけで書いた小さな WebSocket）"""
    u = urllib.parse.urlparse(ws_url)
    s = socket.create_connection((u.hostname, u.port), timeout=timeout)
    try:
        key = base64.b64encode(os.urandom(16)).decode()
        s.sendall(('GET %s HTTP/1.1\r\nHost: %s:%d\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
                   'Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n' % (u.path, u.hostname, u.port, key)).encode())
        resp = b''
        while b'\r\n\r\n' not in resp:
            chunk = s.recv(4096)
            if not chunk:
                raise OSError('closed')
            resp += chunk
        if b' 101 ' not in resp.split(b'\r\n')[0]:
            raise OSError('refused')
        data = json.dumps({'id': 1, 'method': method, 'params': params or {}}).encode()
        n = len(data)
        head = bytes([0x81]) + (bytes([0x80 | n]) if n < 126 else bytes([0x80 | 126]) + struct.pack('>H', n))
        mask = os.urandom(4)
        s.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))
        try:
            s.recv(1024)
        except OSError:
            pass
    finally:
        s.close()


def win_job(proc):
    """Windows: サーバーが（窓を閉じるなどで）いきなり終わっても、テレビのブラウザが道連れで終わるようにする"""
    import ctypes
    from ctypes import wintypes
    k32 = ctypes.WinDLL('kernel32', use_last_error=True)
    k32.CreateJobObjectW.restype = wintypes.HANDLE

    class IO(ctypes.Structure):
        _fields_ = [(n, ctypes.c_ulonglong) for n in ('a', 'b', 'c', 'd', 'e', 'f')]

    class BASIC(ctypes.Structure):
        _fields_ = [('PerProcessUserTimeLimit', ctypes.c_int64), ('PerJobUserTimeLimit', ctypes.c_int64), ('LimitFlags', wintypes.DWORD),
                    ('MinimumWorkingSetSize', ctypes.c_size_t), ('MaximumWorkingSetSize', ctypes.c_size_t), ('ActiveProcessLimit', wintypes.DWORD),
                    ('Affinity', ctypes.c_size_t), ('PriorityClass', wintypes.DWORD), ('SchedulingClass', wintypes.DWORD)]

    class EXT(ctypes.Structure):
        _fields_ = [('Basic', BASIC), ('Io', IO), ('ProcessMemoryLimit', ctypes.c_size_t), ('JobMemoryLimit', ctypes.c_size_t),
                    ('PeakProcessMemoryUsed', ctypes.c_size_t), ('PeakJobMemoryUsed', ctypes.c_size_t)]
    job = k32.CreateJobObjectW(None, None)
    info = EXT()
    info.Basic.LimitFlags = 0x2000                                  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    k32.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info))
    k32.AssignProcessToJobObject(job, wintypes.HANDLE(proc._handle))
    return job


class TVBrowser:
    def __init__(self):
        self.lock = threading.Lock()
        self.proc = None
        self.job = None
        self.port = 0
        self.ws = ''
        self.name = ''
        self.prof = ''

    def alive(self):
        if not self.port:
            return False
        try:
            http_json('http://127.0.0.1:%d/json/version' % self.port, 0.8)
            return True
        except Exception:
            return False

    def read_port(self):
        """ブラウザが書き出す DevToolsActivePort（1行目 ポート、2行目 操作する口の道）"""
        try:
            with open(os.path.join(self.prof, 'DevToolsActivePort'), encoding='utf-8') as f:
                lines = f.read().split('\n')
            return int(lines[0]), lines[1].strip()
        except Exception:
            return 0, ''

    def fix_prefs(self):
        """前に開いていたタブを開き直さない（音の出るページが勝手に動き出さないように）"""
        path = os.path.join(self.prof, 'Default', 'Preferences')
        try:
            with open(path, encoding='utf-8') as f:
                p = json.load(f)
        except Exception:
            p = {}
        p.setdefault('session', {})['restore_on_startup'] = 5          # 5 = 新しいタブを開く
        pr = p.setdefault('profile', {})
        pr['exit_type'] = 'Normal'
        pr['exited_cleanly'] = True
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(p, f)

    def spawn(self, exe, ua):
        try:
            os.remove(os.path.join(self.prof, 'DevToolsActivePort'))
        except OSError:
            pass
        args = [exe, '--headless=new', '--remote-debugging-port=0', '--remote-allow-origins=' + ORIGINS,
                '--user-data-dir=' + self.prof, '--no-first-run', '--no-default-browser-check',
                '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required', '--use-angle=default',
                '--hide-crash-restore-bubble',
                # 窓を出さないブラウザは、ページに「自動で操作されている」（navigator.webdriver）と知らせる。
                # YouTube はそれを見て、再生して 50 秒ほどで「エラーが発生しました」で止めるので、知らせないようにする
                '--disable-blink-features=AutomationControlled']
        lang = ui_lang()
        if lang:
            args += ['--lang=' + lang, '--accept-lang=' + lang + (',en' if lang != 'en' else '')]
        if ua:
            args.append('--user-agent=' + ua)
        if os.environ.get('COLONY_TV_MUTE') == '1':
            args.append('--mute-audio')
        args.append('about:blank')
        kw = {'stdin': subprocess.DEVNULL, 'stdout': subprocess.DEVNULL, 'stderr': subprocess.DEVNULL}
        if WIN:
            kw['creationflags'] = 0x00000200                           # CREATE_NEW_PROCESS_GROUP（Ctrl+C を受けない）
        else:
            kw['start_new_session'] = True                             # 端末の Ctrl+C を受けない。止めるときは丸ごと
        self.proc = subprocess.Popen(args, **kw)
        if WIN:
            try:
                self.job = win_job(self.proc)
            except Exception:
                self.job = None
        for _ in range(100):                                           # 起きるまで最大 20 秒
            time.sleep(0.2)
            self.port, path = self.read_port()
            if self.port and self.alive():
                self.ws = 'ws://127.0.0.1:%d%s' % (self.port, path)
                return http_json('http://127.0.0.1:%d/json/version' % self.port)
            if self.proc.poll() is not None and not self.read_port()[0]:
                break
        raise RuntimeError('%s が起動しませんでした' % self.name)

    def start(self):
        """起動していなければ起動する → ゲームのページへ返す内容"""
        with self.lock:
            if self.alive():
                return {'ok': True, 'ws': self.ws, 'name': self.name, 'fresh': False}
            name, exe = find_browser()
            if not exe:
                return {'ok': False, 'reason': 'テレビに使うブラウザ（Brave・Chrome・Chromium・Edge のどれか）が見つかりません。Brave を入れてください（https://brave.com/ja/）'}
            self.name, self.prof = name, profile_dir(name)
            os.makedirs(self.prof, exist_ok=True)
            # 前のサーバーが残したテレビのブラウザが動いていたら、それを使う
            self.port, path = self.read_port()
            if self.port and self.alive():
                self.ws = 'ws://127.0.0.1:%d%s' % (self.port, path)
                log('テレビのブラウザ: 動いていたものを使います')
                return {'ok': True, 'ws': self.ws, 'name': self.name, 'fresh': False}
            self.fix_prefs()
            # 窓を出さないブラウザは、名乗り（User-Agent）に「HeadlessChrome」と入る。入っていると、ページによって見え方が変わるので、
            # ふつうの名乗りに直して起動し直す（直した名乗りは覚えておき、次からは1回で起動する）
            ua_file = os.path.join(self.prof, 'colony-ua.txt')
            try:
                with open(ua_file, encoding='utf-8') as f:
                    ua = f.read().strip()
            except OSError:
                ua = ''
            try:
                ver = self.spawn(exe, ua)
                got = ver.get('User-Agent', '')
                if 'HeadlessChrome' in got:
                    ua = got.replace('HeadlessChrome', 'Chrome')
                    with open(ua_file, 'w', encoding='utf-8') as f:
                        f.write(ua)
                    self.stop_locked()
                    self.spawn(exe, ua)
            except Exception as e:
                self.stop_locked()
                return {'ok': False, 'reason': 'テレビのブラウザを起動できませんでした（%s）' % e}
            log('テレビのブラウザ: %s を起動しました' % name)
            return {'ok': True, 'ws': self.ws, 'name': self.name, 'fresh': True}

    def stop_locked(self):
        if self.ws:
            try:
                cdp_send(self.ws, 'Browser.close')                    # 行儀よく閉じる（次に開くとき「復元」にならない）
            except Exception:
                pass
        p = self.proc
        if p:
            try:
                p.wait(5)
            except Exception:
                try:
                    if WIN:
                        subprocess.run(['taskkill', '/T', '/F', '/PID', str(p.pid)], capture_output=True)
                    else:
                        os.killpg(p.pid, signal.SIGKILL)
                except Exception:
                    pass
        self.proc = None
        self.job = None
        self.port = 0
        self.ws = ''

    def pause(self):
        """開いているタブの動画と音を、全部止める"""
        if not self.port:
            return
        try:
            for t in http_json('http://127.0.0.1:%d/json/list' % self.port):
                if t.get('type') == 'page' and t.get('webSocketDebuggerUrl'):
                    try:
                        cdp_send(t['webSocketDebuggerUrl'], 'Runtime.evaluate', {'expression': PAUSE_JS})
                    except Exception:
                        pass
        except Exception:
            pass

    def stop(self):
        with self.lock:
            was = bool(self.port)
            self.stop_locked()
            if was:
                log('テレビのブラウザを止めました')


TV = TVBrowser()


# ---------------- ゲームのページが開いているか ----------------
class Pages:
    def __init__(self):
        self.lock = threading.Lock()
        self.count = 0
        self.gone = time.time()          # ページが無くなった時刻
        self.stopping = False

    def enter(self):
        with self.lock:
            self.count += 1

    def leave(self):
        with self.lock:
            self.count -= 1
            if self.count <= 0:
                self.count = 0
                self.gone = time.time()

    def idle(self):
        with self.lock:
            return 0 if self.count else time.time() - self.gone


PAGES = Pages()


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')   # 直したファイルが、次に開いたときにすぐ反映されるように
        super().end_headers()

    def log_message(self, *args):                        # 1つ読むたびに画面に出さない
        pass

    def host_ok(self):
        # ほかのサイトが名前の付け替え（DNS リバインディング）でこのサーバーを使えないように、宛先の名前を確かめる
        if self.headers.get('Host', '') in HOSTS:
            return True
        self.send_error(403)
        return False

    def do_GET(self):
        if not self.host_ok():
            return
        if self.path.split('?')[0] == '/tv/alive':
            return self.alive()
        super().do_GET()

    def do_HEAD(self):
        if self.host_ok():
            super().do_HEAD()

    def do_POST(self):
        if not self.host_ok():
            return
        # 自前の見出しを付けた頼みだけ受ける（ほかのサイトのページからは、この見出しを付けて送れない）
        if self.path not in ('/tv/start', '/tv/pause') or self.headers.get('X-Colony') != '1':
            self.send_error(404)
            return
        if self.path == '/tv/pause':
            TV.pause()
            res = {'ok': True}
        else:
            res = TV.start()
        body = json.dumps(res, ensure_ascii=False).encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def alive(self):
        """ゲームのページがつないでいる間ずっと続く知らせ（Server-Sent Events）。切れたらページが閉じられた"""
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.end_headers()
        PAGES.enter()
        try:
            while not PAGES.stopping:
                self.wfile.write(b': ping\n\n')
                self.wfile.flush()
                time.sleep(5)
        except OSError:
            pass
        finally:
            PAGES.leave()


def watchdog(server):
    paused = True
    while not PAGES.stopping:
        time.sleep(2)
        idle = PAGES.idle()
        if not idle:
            paused = False
        elif idle > 3 and not paused:                                 # ゲームのページが無くなった → まず音を止める
            paused = True
            TV.pause()
        if idle > TV_IDLE and TV.port:
            TV.stop()
        if AUTO_STOP and idle > SERVER_IDLE:
            log('ゲームのページが閉じられたので、サーバーを止めます')
            PAGES.stopping = True
            server.shutdown()


def main():
    try:
        server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Handler, directory=ROOT))
    except OSError:
        log('ポート %d は使われています（ゲームのサーバーがもう動いているかもしれません）' % PORT)
        return
    server.daemon_threads = True

    def quit_signal(*_):
        raise KeyboardInterrupt
    # 止める合図。SIGINT（Ctrl+C）は、裏で動かされたときは受けない設定で始まるので、自分で受け直す
    for s in ('SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'):
        if hasattr(signal, s):
            try:
                signal.signal(getattr(signal, s), quit_signal)
            except (ValueError, OSError):
                pass
    threading.Thread(target=watchdog, args=(server,), daemon=True).start()
    log('ゲームのサーバー: http://localhost:%d/index.html （止めるときは Ctrl+C%s）' % (PORT, '。ゲームのタブを閉じると、しばらくして自動で止まります' if AUTO_STOP else ''))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        PAGES.stopping = True
        TV.stop()
        server.server_close()


if __name__ == '__main__':
    main()
