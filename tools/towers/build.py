# 光るリングの塔の部品を作って js/towers_data.js に書き出す（Blender で動かす）
#   blender -b --factory-startup --python tools/towers/build.py              … 全部作って書き出す
#   blender -b --factory-startup --python tools/towers/build.py -- --preview 出力先   … 確認用の絵も撮る
#  部品の大きさは「直径 1・高さ 1」（x, z は -0.5〜0.5、y は 0〜1）。街では幅・高さを掛けて置く（js/city.js）
#  uv.x: 壁に沿った長さを、街の丸い部品と同じ決まり（vUV.x = uv.x × π × 幅）で m になるようにした値
#        （窓の格子と、光が走る模様に使う）。管やリボンは、その長さに沿った値
import sys, os, math, importlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'furniture'))
import lib
importlib.reload(lib)
import bpy, bmesh
from mathutils import Vector
from lib import TAU

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
prev = argv[argv.index('--preview') + 1] if '--preview' in argv else None
OUT = os.path.join(HERE, '..', '..', 'js', 'towers_data.js')


# ---------------- 道具 ----------------
def loft(m, slot, shape, ny, nseg, cap=True, sharp=50):
    """断面を積み上げた形。shape(t, a) → (x, z): 高さの割合 t（0〜1）、角度 a での断面の点。上と下にふた"""
    bm = bmesh.new()
    rings = []
    for j in range(ny + 1):
        t = j / ny
        row = []
        for k in range(nseg):
            a = TAU * k / nseg
            x, z = shape(t, a)
            row.append(bm.verts.new((x, t, z)))
        rings.append(row)
    for j in range(ny):
        for k in range(nseg):
            k1 = (k + 1) % nseg
            bm.faces.new([rings[j][k], rings[j][k1], rings[j + 1][k1], rings[j + 1][k]])
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = lib._mesh_from_bm(bm, True)
    lib.auto_smooth(me, sharp)
    return m.obj(me, slot)


def along(ob, L):
    """管・リボンの頂点に「長さに沿った位置」を持たせる（光が走る模様のため）。L: 全長"""
    ob['along'] = L


def tube_u(m, slot, pts, rad, seg=8, rads=None):
    ob = lib.tube(m, slot, pts, rad, seg, caps=False, rads=rads)
    P = [Vector(p) for p in pts]
    L = sum((P[i + 1] - P[i]).length for i in range(len(P) - 1))
    # 管の頂点は、輪ごとに seg 個ずつ順に並んでいる
    acc = [0.0]
    for i in range(len(P) - 1):
        acc.append(acc[-1] + (P[i + 1] - P[i]).length)
    a = ob.data.attributes.new('u', 'FLOAT', 'POINT')
    for vi in range(len(ob.data.vertices)):
        a.data[vi].value = acc[min(len(acc) - 1, vi // seg)]
    ob['along'] = L
    return ob


def ribbon(m, slot, pts, outs, w, thick=0.004):
    """点の列に沿った帯（幅 w は上下方向。outs: 各点の外向き）。表と裏と縁のある薄い板"""
    bm = bmesh.new()
    rows = []
    acc = [0.0]
    for i in range(1, len(pts)):
        acc.append(acc[-1] + (Vector(pts[i]) - Vector(pts[i - 1])).length)
    for i, p in enumerate(pts):
        p = Vector(p)
        o = Vector(outs[i]).normalized()
        up = Vector((0, 1, 0))
        rows.append([bm.verts.new(p + up * (w / 2) + o * thick), bm.verts.new(p - up * (w / 2) + o * thick),
                     bm.verts.new(p - up * (w / 2) - o * thick), bm.verts.new(p + up * (w / 2) - o * thick)])
    for i in range(len(rows) - 1):
        for k in range(4):
            k1 = (k + 1) % 4
            bm.faces.new([rows[i][k], rows[i][k1], rows[i + 1][k1], rows[i + 1][k]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = lib._mesh_from_bm(bm, True)
    lib.auto_smooth(me, 40)
    ob = m.obj(me, slot)
    a = ob.data.attributes.new('u', 'FLOAT', 'POINT')
    for vi in range(len(ob.data.vertices)):
        a.data[vi].value = acc[vi // 4]
    ob['along'] = acc[-1]
    return ob


def sq(a, n):
    """角の丸い四角（超楕円）の、角度 a での半径（1 が辺の中央）"""
    c, s = abs(math.cos(a)), abs(math.sin(a))
    return (c ** n + s ** n) ** (-1.0 / n)


# ---------------- 塔の本体（暗いガラス。窓の格子と光の線はシェーダーで描く） ----------------
def twTwist(m):
    """ねじれた角の丸い四角の塔（下から上へ 100° ねじれ、上が少し細い）"""
    def shape(t, a):
        tw = math.radians(100) * t
        r = 0.5 * sq(a - tw, 4.0) / sq(math.pi / 4, 4.0) * 0.707 * (1.0 - 0.18 * t)
        return math.sin(a) * r, math.cos(a) * r
    loft(m, 'body', shape, 22, 56)


def twPod(m):
    """ふくらんだ階が6つ積み重なった塔（くびれに光の帯を巻く）"""
    prof = []
    N = 6
    for j in range(N * 8 + 1):
        t = j / (N * 8)
        f = abs(math.sin(math.pi * N * t)) ** 0.55
        prof.append((0.5 * (0.80 + 0.20 * f) * (1.0 - 0.10 * t), t))
    prof = [(0, 0)] + prof + [(0, 1)]
    lib.lathe(m, 'body', (0, 0, 0), prof, 40, sharp=70)


def twFlare(m):
    """くびれた砂時計の形の塔（真ん中が細く、上と下が広がる）"""
    prof = [(0, 0)]
    for j in range(25):
        t = j / 24
        prof.append((0.5 * math.sqrt(0.42 + 0.58 * ((t - 0.58) / 0.58) ** 2) / math.sqrt(0.42 + 0.58 * 1.0), t))
    prof.append((0, 1))
    lib.lathe(m, 'body', (0, 0, 0), prof, 44, sharp=70)


def twTri(m):
    """3枚の花びらの形の断面が、60° ねじれる塔"""
    def shape(t, a):
        tw = math.radians(60) * t
        r = 0.5 * (0.78 + 0.22 * math.cos(3 * (a - tw))) / 1.0 * (1.0 - 0.22 * t)
        return math.sin(a) * r, math.cos(a) * r
    loft(m, 'body', shape, 20, 60)


def twBlade(m):
    """とがったレンズ形の断面の、刃のように薄くなっていく塔（40° ねじれる）"""
    def shape(t, a):
        tw = math.radians(40) * t
        aa = a - tw
        c, s = math.cos(aa), math.sin(aa)
        n = 1.5
        k = 1.0 - 0.55 * t * t
        rx, rz = 0.5, 0.5 * 0.52 * k
        r = (abs(c / rx) ** n + abs(s / rz) ** n) ** (-1.0 / n)
        x, z = s * r * (1.0 - 0.25 * t), c * r * (1.0 - 0.25 * t)
        return z, x
    loft(m, 'body', shape, 20, 56)


# ---------------- 飾り ----------------
def halo(m):
    """太い輪（外の帯と、塔を抱く内の輪をスポーク8本でつなぐ）。内の輪の半径 0.275（塔の太さ ÷ 0.55 の直径で置くと、ちょうど塔に付く）"""
    lib.lathe(m, 'frame', (0, 0, 0), [(0.42, -0.018), (0.49, -0.018), (0.5, -0.009), (0.5, 0.009), (0.49, 0.018), (0.42, 0.018), (0.414, 0.0), (0.42, -0.018)], 64, sharp=40)
    lib.lathe(m, 'frame', (0, 0, 0), [(0.272, -0.034), (0.292, -0.034), (0.298, 0.0), (0.292, 0.034), (0.272, 0.034), (0.272, -0.034)], 40, sharp=40)
    for k in range(8):
        a = k / 8 * TAU + TAU / 16
        lib.box(m, 'frame', (math.sin(a) * 0.356, 0, math.cos(a) * 0.356), (0.016, 0.014, 0.13), 0.003, 1, r=(0, a, 0))


def haloG(m):
    """太い輪の光る所: 外の縁の帯、上と下の面の細い線、内の輪の帯"""
    lib.lathe(m, 'glow', (0, 0, 0), [(0.5025, -0.006), (0.5025, 0.006)], 72)
    for y in (0.0185, -0.0185):
        lib.lathe(m, 'glow', (0, 0, 0), [(0.445, y), (0.458, y)], 72)
    lib.lathe(m, 'glow', (0, 0, 0), [(0.2995, -0.008), (0.2995, 0.008)], 48)


def lattice(m):
    """ダイアグリッドの外骨格（斜めに交わる管の籠と、水平の輪）"""
    n, turns = 12, 0.5
    for d in (-1, 1):
        for k in range(n):
            pts = []
            for j in range(17):
                t = j / 16
                a = TAU * k / n + d * TAU * turns * t
                pts.append((math.sin(a) * 0.5, t, math.cos(a) * 0.5))
            lib.tube(m, 'frame', pts, 0.006, 4, caps=False)
    for j in range(9):
        lib.ring(m, 'frame', (0, j / 8, 0), 0.5, 0.007, 48, 4)


def latticeG(m):
    """外骨格の水平の輪の外側の、光る細い線"""
    for j in range(1, 8):
        lib.lathe(m, 'glow', (0, 0, 0), [(0.508, j / 8 - 0.0025), (0.508, j / 8 + 0.0025)], 48)


def helixG(m):
    """塔に巻きつく、光る二重らせんの帯（2.5回り）"""
    for d in range(2):
        pts, outs = [], []
        for j in range(161):
            t = j / 160
            a = TAU * 2.5 * t + d * math.pi
            pts.append((math.sin(a) * 0.512, t, math.cos(a) * 0.512))
            outs.append((math.sin(a), 0, math.cos(a)))
        ribbon(m, 'glow', pts, outs, 0.022, 0.003)


def crown(m):
    """頂上の冠: 8本の反った角が、上で細くすぼまる"""
    for k in range(8):
        a = k / 8 * TAU
        pts = []
        for j in range(17):
            t = j / 16
            r = 0.5 * (1 - t) ** 0.8 + 0.06 * t + 0.08 * math.sin(math.pi * t)
            pts.append((math.sin(a) * r, t, math.cos(a) * r))
        lib.tube(m, 'frame', pts, 0.02, 6, caps=True, rads=[0.026 * (1 - 0.85 * (j / 16)) for j in range(17)])
    lib.lathe(m, 'frame', (0, 0, 0), [(0.48, 0.0), (0.52, 0.0), (0.52, 0.03), (0.48, 0.03), (0.48, 0.0)], 64, sharp=40)


def crownG(m):
    """冠の角の外側を走る、光る線"""
    for k in range(8):
        a = k / 8 * TAU
        pts = []
        for j in range(17):
            t = j / 16
            r = 0.5 * (1 - t) ** 0.8 + 0.06 * t + 0.08 * math.sin(math.pi * t) + 0.026 * (1 - 0.85 * t)
            pts.append((math.sin(a) * r, t, math.cos(a) * r))
        tube_u(m, 'glow', pts, 0.007, 4, rads=[0.008 * (1 - 0.7 * (j / 16)) for j in range(17)])


def saucer(m):
    """円盤の展望階（直径 1・高さ 1。高さはうすくして置く）"""
    lib.lathe(m, 'body', (0, 0, 0), [(0, 0), (0.18, 0.0), (0.36, 0.12), (0.48, 0.34), (0.5, 0.46), (0.5, 0.54), (0.47, 0.66), (0.34, 0.86), (0.16, 1.0), (0, 1.0)], 56, sharp=30)


def saucerG(m):
    lib.lathe(m, 'glow', (0, 0, 0), [(0.503, 0.47), (0.503, 0.53)], 64)
    lib.lathe(m, 'glow', (0, 0, 0), [(0.36, 0.115), (0.375, 0.14)], 48)


def ringTilt(m):
    """傾いた光る輪（18° 傾けて、塔のまわりを斜めに巻く）"""
    ob = lib.ring(m, 'glow', (0, 0, 0), 0.5, 0.012, 64, 5, r=(math.radians(18), 0, 0))


MAKERS = {'twTwist': twTwist, 'twPod': twPod, 'twFlare': twFlare, 'twTri': twTri, 'twBlade': twBlade,
          'halo': halo, 'haloG': haloG, 'lattice': lattice, 'latticeG': latticeG, 'helixG': helixG,
          'crown': crown, 'crownG': crownG, 'saucer': saucer, 'saucerG': saucerG, 'ringTilt': ringTilt}


# ---------------- 書き出し ----------------
def gather_u(m):
    dg = bpy.context.evaluated_depsgraph_get()
    P, N, U, I = [], [], [], []
    for (ob, slot, var) in m.parts:
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        cn = me.corner_normals
        ua = me.attributes.get('u')
        alongL = ob.get('along')
        key = {}
        for lt in me.loop_triangles:
            if lt.area < 1e-12:
                continue
            cs = []
            for li in lt.loops:
                vi = me.loops[li].vertex_index
                co = me.vertices[vi].co
                if ua is not None:
                    u = ua.data[vi].value / math.pi           # 長さに沿った値（m で、幅 1 のとき）
                else:
                    f = (math.atan2(co.x, co.z) / TAU) % 1.0
                    cs.append((li, vi, f))
                    continue
                cs.append((li, vi, u))
            if ua is None:
                fs = [c[2] for c in cs]
                if max(fs) - min(fs) > 0.5:
                    cs = [(li, vi, f + 1.0 if f < 0.5 else f) for (li, vi, f) in cs]
                # 周りの割合 → 周りの長さ（半径 ρ のとき、幅 1 で 2πρ × f。π で割って uv.x に）
                cs = [(li, vi, f * 2.0 * max(0.05, math.hypot(me.vertices[vi].co.x, me.vertices[vi].co.z))) for (li, vi, f) in cs]
            tri = []
            for (li, vi, u) in cs:
                n = cn[li].vector
                k = (vi, round(n.x * 100), round(n.y * 100), round(n.z * 100), round(u * 2000))
                idx = key.get(k)
                if idx is None:
                    idx = len(P)
                    key[k] = idx
                    co = me.vertices[vi].co
                    P.append((co.x, co.y, co.z))
                    N.append((n.x, n.y, n.z))
                    U.append(u)
                tri.append(idx)
            I.append(tri)
        ev.to_mesh_clear()
    return P, N, U, I


def export(models, path):
    import array, base64, json
    data, stats = {}, []
    for m in models:
        P, N, U, I = gather_u(m)
        mn = [min(p[k] for p in P) for k in range(3)]
        mx = [max(p[k] for p in P) for k in range(3)]
        sc = [max(1e-6, (mx[k] - mn[k]) / 65534.0) for k in range(3)]
        umax = max(1e-6, max(U))
        b64 = lambda a: base64.b64encode(a.tobytes()).decode('ascii')
        big = len(P) > 65535
        data[m.name] = {
            'b': [round(v, 6) for v in mn + mx], 'sc': [float('%.9g' % v) for v in sc], 'um': float('%.7g' % umax),
            'p': b64(array.array('h', [int(round((p[k] - mn[k]) / sc[k])) - 32767 for p in P for k in range(3)])),
            'n': b64(array.array('b', [max(-127, min(127, int(round(n[k] * 127)))) for n in N for k in range(3)])),
            'u': b64(array.array('H', [int(round(u / umax * 65535)) for u in U])),
            'i': b64(array.array('I' if big else 'H', [i for t in I for i in t])), 'i32': 1 if big else 0,
        }
        stats.append((m.name, len(P), len(I)))
    with open(path, 'w') as f:
        f.write('// 自動で作ったファイル（手で直さない）: 光るリングの塔の部品の形。tools/towers/build.py を Blender で動かして作る\n')
        f.write('//  blender -b --factory-startup --python tools/towers/build.py\n')
        f.write('window.COL_TOWER_DATA = ' + json.dumps(data, separators=(',', ':')) + ';\n')
    return stats


lib.clear_scene()
models = []
for n, fn in MAKERS.items():
    mm = lib.Model(n)
    fn(mm)
    models.append(mm)
stats = export(models, OUT)
tv = tt = 0
for (n, v, t) in stats:
    print('UNIT %-10s verts %6d tris %6d' % (n, v, t))
    tv += v; tt += t
print('TOTAL verts', tv, 'tris', tt, 'file', os.path.getsize(OUT))
if prev:
    lib.PREVIEW_COL['body'] = (0.05, 0.08, 0.12, 0.08, 0)
    lib.PREVIEW_COL['frame'] = (0.75, 0.77, 0.8, 0.3, 1)
    lib.PREVIEW_COL['glow'] = (0.3, 0.9, 1.0, 0.3, 0)
    lib.preview(models, prev)
