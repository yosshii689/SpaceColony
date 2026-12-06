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


# ---------------- 追加の多彩な高層ビル本体（Blender 造形 10種） ----------------
def _gherkin_r(t):
    """ガーキン型（砲弾・流線ドーム）の半径プロファイル"""
    return 0.5 * (0.76 + 0.24 * math.sin(math.pi * min(1.0, t * 1.12))) * math.sqrt(max(0.02, 1.0 - max(0.0, (t - 0.84) / 0.165) ** 2.2))


def twOcta(m):
    """アール・デコ調の八角セットバック高層塔（くっきりした4段の段差棚＋縦の付け柱リブ）"""
    # 4段のくっきりしたセットバック高さと倍率（平らな段差棚をつくる）
    tiers = [(0.0, 1.00), (0.47, 1.00), (0.48, 0.88), (0.71, 0.88), (0.72, 0.74), (0.87, 0.74), (0.88, 0.58), (1.00, 0.54)]
    nseg = 48
    bm = bmesh.new()
    rings = []
    for (t, sc) in tiers:
        row = []
        for k in range(nseg):
            a = TAU * k / nseg
            octa = 1.0 / max(abs(math.cos(a)), abs(math.sin(a)), (abs(math.cos(a)) + abs(math.sin(a))) * 0.72)
            flute = 1.0 + 0.055 * math.cos(8 * a)
            r = 0.47 * octa * flute * sc
            row.append(bm.verts.new((math.sin(a) * r, t, math.cos(a) * r)))
        rings.append(row)
    for j in range(len(rings) - 1):
        for k in range(nseg):
            k1 = (k + 1) % nseg
            bm.faces.new([rings[j][k], rings[j][k1], rings[j + 1][k1], rings[j + 1][k]])
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = lib._mesh_from_bm(bm, True)
    lib.auto_smooth(me, 36)
    m.obj(me, 'body')


def twSail(m):
    """帆船の帆のように優雅に張り出す曲面高層タワー（ブルジュ・アル・アラブ風）"""
    def shape(t, a):
        # 後ろは平らに近い緩やかな弧、前は高く膨らむ帆のカーブ
        belly = 0.72 + 0.28 * math.sin(math.pi * (t ** 0.78))
        taper = 1.0 - 0.42 * (t ** 1.65)
        c, s = math.cos(a), math.sin(a)
        rx = 0.48 * taper * (0.88 + 0.12 * belly)
        if c >= 0:
            z = c * 0.50 * belly * (1.0 - 0.28 * t * t)
            x = s * rx * (1.0 - 0.35 * c)
        else:
            z = c * 0.28 * (1.0 - 0.20 * t)
            x = s * rx
        return x, z - 0.08 * t
    loft(m, 'body', shape, 14, 24, sharp=48)


def twDiamond(m):
    """カットダイヤモンドのような多面体クリスタル高層ビル（層ごとに切子面が反転）"""
    def shape(t, a):
        # 6層のダイヤモンド多面体ファセット
        seg_t = t * 5.0
        k = int(min(4, seg_t))
        f = seg_t - k
        phase = (math.pi / 8.0) * (f if k % 2 == 0 else (1.0 - f))
        aa = a + phase
        # 8角形ファセット
        s8 = math.cos(math.pi / 8.0) / max(0.2, math.cos(((aa % (TAU / 8.0)) - math.pi / 8.0)))
        bulge = 1.0 + 0.06 * math.sin(math.pi * f)
        taper = 1.0 - 0.24 * (t ** 1.3)
        r = 0.46 * s8 * bulge * taper
        return math.sin(a) * r, math.cos(a) * r
    loft(m, 'body', shape, 15, 16, sharp=22)


def twSpiral(m):
    """上海タワー風・二重外皮スパイラル三角タワー（120°ねじれ＋縦の空中アトリウム溝）"""
    def shape(t, a):
        tw = math.radians(120) * t
        aa = (a - tw) % TAU
        # 角丸三角形＋1辺に深いV字スカイアトリウムの切れ込み
        tri = 0.84 + 0.16 * math.cos(3 * aa)
        notch = 0.22 * math.exp(-((aa - math.pi) / 0.26) ** 2)
        taper = 1.0 - 0.30 * t
        r = 0.50 * (tri - notch) * taper
        return math.sin(a) * r, math.cos(a) * r
    loft(m, 'body', shape, 15, 28, sharp=42)


def twBamboo(m):
    """台北101風・8段の逆台形がリズミカルに重なるバンブー／パゴダ超高層塔"""
    N = 7
    prof = [(0, 0)]
    for k in range(N):
        t0 = k / N
        t1 = (k + 1) / N
        base_s = 1.0 - 0.26 * t0
        r_bot = 0.40 * base_s
        r_top = 0.49 * base_s
        prof.append((r_bot, t0 + 0.004))
        prof.append((r_top, t1 - 0.012))
        prof.append((r_top * 0.88, t1 - 0.003))
    prof.append((0.26, 1.0))
    prof.append((0, 1.0))
    # 八角形（角を面取りした四角）で押し出す
    bm = bmesh.new()
    rings = []
    nseg = 16
    for (rr, yy) in prof:
        if rr <= 1e-6:
            rings.append([bm.verts.new((0, yy, 0))])
        else:
            row = []
            for k in range(nseg):
                a = TAU * k / nseg + math.pi / 16.0
                # 角丸四角断面に寄せる
                sc = sq(a, 5.0) * 0.84
                row.append(bm.verts.new((math.sin(a) * rr * sc, yy, math.cos(a) * rr * sc)))
            rings.append(row)
    for j in range(len(rings) - 1):
        A, Bv = rings[j], rings[j + 1]
        for k in range(nseg):
            k1 = (k + 1) % nseg
            if len(A) == 1 and len(Bv) == 1:
                continue
            elif len(A) == 1:
                bm.faces.new([A[0], Bv[k1], Bv[k]])
            elif len(Bv) == 1:
                bm.faces.new([A[k], A[k1], Bv[0]])
            else:
                bm.faces.new([A[k], A[k1], Bv[k1], Bv[k]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = lib._mesh_from_bm(bm, True)
    lib.auto_smooth(me, 32)
    m.obj(me, 'body')


def twArch(m):
    """凱旋門／巨大スカイゲート型アーチ超高層（2本の脚＋上部の空中ブリッジ＋中央の巨大な吹き抜け窓）"""
    # 2本の外向きテーパー脚 + 上部スカイブリッジを正確な周長UV（シーム重複頂点）付きで作成
    def add_prism(cx, cz, wx0, wz0, wx1, wz1, y0, y1):
        bm = bmesh.new()
        lo = [(-wx0, -wz0), (wx0, -wz0), (wx0, wz0), (-wx0, wz0), (-wx0, -wz0)]
        hi = [(-wx1, -wz1), (wx1, -wz1), (wx1, wz1), (-wx1, wz1), (-wx1, -wz1)]
        per = [0.0, 2.0 * wx0, 2.0 * (wx0 + wz0), 2.0 * (2.0 * wx0 + wz0), 4.0 * (wx0 + wz0)]
        vl = [bm.verts.new((cx + x, y0, cz + z)) for (x, z) in lo]
        vh = [bm.verts.new((cx + x, y1, cz + z)) for (x, z) in hi]
        for k in range(4):
            bm.faces.new([vl[k], vl[k + 1], vh[k + 1], vh[k]])
        bm.faces.new([vl[3], vl[2], vl[1], vl[0]])
        bm.faces.new([vh[0], vh[1], vh[2], vh[3]])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        me = lib._mesh_from_bm(bm, True)
        lib.auto_smooth(me, 30)
        ob = m.obj(me, 'body')
        ua = ob.data.attributes.new('u', 'FLOAT', 'POINT')
        for vi in range(len(ob.data.vertices)):
            ua.data[vi].value = per[vi % 5]
    # 左脚・右脚（y = 0..0.72）
    add_prism(-0.31, 0.0, 0.17, 0.34, 0.145, 0.30, 0.0, 0.72)
    add_prism(0.31, 0.0, 0.17, 0.34, 0.145, 0.30, 0.0, 0.72)
    # 貫通する上部スカイブリッジ（y = 0.72..0.96）＋頂部段差クラウン（0.96..1.0）
    add_prism(0.0, 0.0, 0.46, 0.31, 0.42, 0.28, 0.72, 0.96)
    add_prism(0.0, 0.0, 0.30, 0.20, 0.24, 0.16, 0.96, 1.00)
    # 中間層の細いガラス連絡ブリッジ（y = 0.40..0.46）
    add_prism(0.0, 0.0, 0.20, 0.14, 0.20, 0.14, 0.40, 0.46)


def twLotus(m):
    """6枚花弁の蓮華バイオタワー（くびれた胴体から頂部に向かって優雅に花開く）"""
    def shape(t, a):
        petal = 0.80 + 0.20 * abs(math.cos(3 * a))
        waist = 0.76 + 0.24 * ((t - 0.45) / 0.55) ** 2
        bloom = 1.0 + 0.16 * (max(0.0, t - 0.65) / 0.35) ** 1.4 * (1.0 - max(0.0, t - 0.92) / 0.08 * 0.45)
        r = 0.46 * petal * waist * bloom
        return math.sin(a) * r, math.cos(a) * r
    loft(m, 'body', shape, 14, 30, sharp=48)


def twGherkin(m):
    """ガーキン（30セントメリー・アクス）風の流線形砲弾ドーム高層塔"""
    prof = [(0, 0)]
    for j in range(15):
        t = j / 14.0
        prof.append((_gherkin_r(t), t))
    prof.append((0, 1.0))
    lib.lathe(m, 'body', (0, 0, 0), prof, 24, sharp=60)


def twSlant(m):
    """斜めに鋭くカットされた超高層オベリスク（シャード／リーデンホール風・真っ直ぐな斜め屋根）"""
    bm = bmesh.new()
    ny, nseg = 8, 20
    rings = []
    for j in range(ny + 1):
        t = j / ny
        row = []
        for k in range(nseg):
            a = TAU * k / nseg
            sc = sq(a, 6.0) * 0.85
            tap = 1.0 - 0.18 * t
            x = math.sin(a) * 0.46 * sc * tap
            z = math.cos(a) * 0.42 * sc * tap
            # +Z 側が 0.68、-Z 側が 1.00 まで真っ直ぐ滑らかに斜めカット
            zn = math.cos(a) * sc
            y_top = 0.84 - 0.16 * zn
            y = t * y_top
            row.append(bm.verts.new((x, y, z)))
        rings.append(row)
    for j in range(ny):
        for k in range(nseg):
            k1 = (k + 1) % nseg
            bm.faces.new([rings[j][k], rings[j][k1], rings[j + 1][k1], rings[j + 1][k]])
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = lib._mesh_from_bm(bm, True)
    lib.auto_smooth(me, 35)
    m.obj(me, 'body')


def twTwinTwist(m):
    """DNA二重らせんのように2本の細い塔が絡み合いながら昇る超高層ツインコア"""
    ny, nseg = 14, 12
    for side in (0, 1):
        bm = bmesh.new()
        rings, uvals = [], []
        for j in range(ny + 1):
            t = j / ny
            ang = math.pi * t + side * math.pi
            cx = math.sin(ang) * 0.24 * (1.0 - 0.22 * t)
            cz = math.cos(ang) * 0.24 * (1.0 - 0.22 * t)
            rad = 0.22 * (1.0 - 0.25 * t)
            row = []
            for k in range(nseg + 1):
                a = TAU * (k % nseg) / nseg
                row.append(bm.verts.new((cx + math.sin(a) * rad, t, cz + math.cos(a) * rad)))
                uvals.append((k / nseg) * TAU * rad)
            rings.append(row)
        for j in range(ny):
            for k in range(nseg):
                bm.faces.new([rings[j][k], rings[j][k + 1], rings[j + 1][k + 1], rings[j + 1][k]])
        bm.faces.new([rings[0][k] for k in range(nseg - 1, -1, -1)])
        bm.faces.new([rings[-1][k] for k in range(nseg)])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        me = lib._mesh_from_bm(bm, True)
        lib.auto_smooth(me, 50)
        ob = m.obj(me, 'body')
        ua = ob.data.attributes.new('u', 'FLOAT', 'POINT')
        for vi in range(len(ob.data.vertices)):
            ua.data[vi].value = uvals[vi]
    # 2本のらせんを繋ぐ3層の空中連絡デッキ
    for ty in (0.30, 0.58, 0.84):
        lib.cyl(m, 'body', (0, ty, 0), 0.36 * (1.0 - 0.20 * ty), 0.025, seg=14, bev=0.0)


# ---------------- 追加の凝った外骨格・クラウン・尖塔（8種） ----------------
def exoCage(m):
    """矩形高層ビルを包む巨大X字ダイアゴナル鋼鉄外骨格（ジョン・ハンコック／中国銀行風）"""
    S = 0.510
    for sx in (-S, S):
        for sz in (-S, S):
            lib.box(m, 'frame', (sx, 0.5, sz), (0.038, 1.0, 0.038), bev=0.0, seg=1)
    nb = 4
    for b in range(nb):
        y0, y1 = b / nb, (b + 1) / nb
        for face in range(4):
            if face == 0:
                p00, p10, p01, p11 = (-S, y0, S), (S, y0, S), (-S, y1, S), (S, y1, S)
            elif face == 1:
                p00, p10, p01, p11 = (-S, y0, -S), (S, y0, -S), (-S, y1, -S), (S, y1, -S)
            elif face == 2:
                p00, p10, p01, p11 = (S, y0, -S), (S, y0, S), (S, y1, -S), (S, y1, S)
            else:
                p00, p10, p01, p11 = (-S, y0, -S), (-S, y0, S), (-S, y1, -S), (-S, y1, S)
            lib.tube(m, 'frame', [p00, p11], 0.0115, 3, caps=False)
            lib.tube(m, 'frame', [p10, p01], 0.0115, 3, caps=False)
        # 水平ベルトトラス（縦方向に引き伸ばされてもスリムな断面）
        if b > 0:
            lib.box(m, 'frame', (0, y0, S), (2 * S + 0.02, 0.0055, 0.028), bev=0.0, seg=1)
            lib.box(m, 'frame', (0, y0, -S), (2 * S + 0.02, 0.0055, 0.028), bev=0.0, seg=1)
            lib.box(m, 'frame', (S, y0, 0), (0.028, 0.0055, 2 * S + 0.02), bev=0.0, seg=1)
            lib.box(m, 'frame', (-S, y0, 0), (0.028, 0.0055, 2 * S + 0.02), bev=0.0, seg=1)


def exoCageG(m):
    """X字外骨格の水平ベルトに沿って走る光のライン"""
    S = 0.518
    for b in (1, 2, 3, 4):
        y = b / 4.0
        pts = [(-S, y, -S), (S, y, -S), (S, y, S), (-S, y, S), (-S, y, -S)]
        tube_u(m, 'glow', pts, 0.0028, 3)


def spireDeco(m):
    """アール・デコ調の階段状サンバースト王冠＆尖塔（クライスラー／エンパイア風）"""
    # 4段のセットバック八角冠＋8本の湾曲金属リブ＋細長い尖塔
    tiers = [(0.48, 0.0, 0.16), (0.36, 0.16, 0.34), (0.24, 0.34, 0.50), (0.13, 0.50, 0.64)]
    for (r, y0, y1) in tiers:
        lib.cyl(m, 'frame', (0, y0, 0), r, y1 - y0, seg=8, bev=0.0, rad2=r * 0.88)
    for k in range(8):
        a = k * TAU / 8.0
        pts = [(math.sin(a) * (0.49 * (1 - t) + 0.04 * t), t * 0.66, math.cos(a) * (0.49 * (1 - t) + 0.04 * t)) for t in (0.0, 0.33, 0.66, 1.0)]
        lib.tube(m, 'frame', pts, 0.018, 3, caps=True, rads=[0.022, 0.016, 0.011, 0.006])
    lib.cyl(m, 'frame', (0, 0.62, 0), 0.055, 0.38, seg=6, bev=0.0, rad2=0.008)


def spireDecoG(m):
    """アール・デコ王冠の段ごとに輝くシャンパンゴールドの光輪と頂点ビーコン"""
    for (r, y) in ((0.485, 0.15), (0.365, 0.33), (0.245, 0.49), (0.135, 0.63)):
        lib.lathe(m, 'glow', (0, 0, 0), [(r, y - 0.012), (r, y + 0.012)], 12)
    lib.cyl(m, 'glow', (0, 0.90, 0), 0.024, 0.11, seg=6, bev=0.0, rad2=0.006)


def skyFin(m):
    """現代高層ビルの頂部を飾る2枚の優雅な曲面帆フィン（クレスト翼）＋連結ビーム"""
    for sd in (-1, 1):
        pts = []
        for j in range(9):
            t = j / 8.0
            z = -0.46 + 0.92 * t
            y = math.sin(math.pi * (t ** 0.75)) * 0.96
            pts.append((sd * 0.38, y, z))
        # 下辺から上弧へ曲面フィン板を構成
        bm = bmesh.new()
        bot = [bm.verts.new((sd * 0.38, 0.0, p[2])) for p in pts]
        top = [bm.verts.new(p) for p in pts]
        for j in range(len(pts) - 1):
            bm.faces.new([bot[j], bot[j + 1], top[j + 1], top[j]])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        me = lib._mesh_from_bm(bm, True)
        ob = m.obj(me, 'frame')
        so = ob.modifiers.new('sol', 'SOLIDIFY')
        so.thickness = 0.045
        so.offset = 0.0
        lib.bake(ob)
    for z in (-0.22, 0.0, 0.22):
        lib.tube(m, 'frame', [(-0.38, 0.55, z), (0.38, 0.55, z)], 0.016, 3, caps=False)


def skyFinG(m):
    """頂部クレスト翼の上縁に沿って流れる光ライン"""
    for sd in (-1, 1):
        pts = [(sd * 0.38, math.sin(math.pi * ((j / 8.0) ** 0.75)) * 0.985, -0.46 + 0.92 * j / 8.0) for j in range(9)]
        tube_u(m, 'glow', pts, 0.012, 3)


def diagrid(m):
    """ガーキン型ドームタワーに密着する曲線ダイアグリッド鋼鉄外骨格"""
    n, turns = 10, 0.55
    for d in (-1, 1):
        for k in range(n):
            pts = []
            for j in range(10):
                t = j / 9.0
                r = _gherkin_r(t) + 0.008
                a = TAU * k / n + d * TAU * turns * t
                pts.append((math.sin(a) * r, t, math.cos(a) * r))
            lib.tube(m, 'frame', pts, 0.0068, 3, caps=False)
    for j in (2, 5, 7):
        t = j / 9.0
        lib.ring(m, 'frame', (0, t, 0), _gherkin_r(t) + 0.008, 0.007, 20, 3)


def skyGardenRing(m):
    """高層ビルの中腹を囲む片持ち展望スカイデッキリング（ガラス手すり＋テーパー軒下）"""
    lib.lathe(m, 'frame', (0, 0, 0), [
        (0.32, -0.05), (0.48, -0.02), (0.50, 0.0), (0.50, 0.024),
        (0.47, 0.024), (0.47, 0.01), (0.32, 0.01), (0.32, -0.05)
    ], 24, sharp=35)
    for k in range(8):
        a = k * TAU / 8.0
        lib.tube(m, 'frame', [(math.sin(a) * 0.31, -0.05, math.cos(a) * 0.31),
                              (math.sin(a) * 0.48, 0.0, math.cos(a) * 0.48)], 0.010, 3, caps=False)


MAKERS = {'twTwist': twTwist, 'twPod': twPod, 'twFlare': twFlare, 'twTri': twTri, 'twBlade': twBlade,
          'twOcta': twOcta, 'twSail': twSail, 'twDiamond': twDiamond, 'twSpiral': twSpiral, 'twBamboo': twBamboo,
          'twArch': twArch, 'twLotus': twLotus, 'twGherkin': twGherkin, 'twSlant': twSlant, 'twTwinTwist': twTwinTwist,
          'halo': halo, 'haloG': haloG, 'lattice': lattice, 'latticeG': latticeG, 'helixG': helixG,
          'crown': crown, 'crownG': crownG, 'saucer': saucer, 'saucerG': saucerG, 'ringTilt': ringTilt,
          'exoCage': exoCage, 'exoCageG': exoCageG, 'spireDeco': spireDeco, 'spireDecoG': spireDecoG,
          'skyFin': skyFin, 'skyFinG': skyFinG, 'diagrid': diagrid, 'skyGardenRing': skyGardenRing}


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
