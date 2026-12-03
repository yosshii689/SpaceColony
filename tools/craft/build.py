# 母船アクアリス号の大型重採掘艦を Blender で作り、js/craft_data.js に書き出す
#   blender -b --factory-startup --python tools/craft/build.py
#   blender -b --factory-startup --python tools/craft/build.py -- --preview <出力先>
#
# 座標系（three.js と同じ、単位 m）:
#   +Z: 機首（前・採掘プロング側）, -Z: 船尾（エンジン側）
#   +Y: 上（着陸脚の底面が y = 0.000、全高 約 7.2 m）
#   +X / -X: 右舷 / 左舷（左右対称、全幅 約 34.0 m、全長 約 36.0 m）
import sys, os, math, array, base64, json, importlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'furniture'))
import lib
importlib.reload(lib)
import bpy, bmesh
from mathutils import Vector, Matrix
from lib import TAU

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
prev = argv[argv.index('--preview') + 1] if '--preview' in argv else None
OUT = os.path.join(HERE, '..', '..', 'js', 'craft_data.js')


# ---------------- 宇宙船用の造形ヘルパー ----------------
def loft_z(m, slot, stations, cap_back=True, cap_front=True, sharp=36, var=0):
    """z 方向の断面列 [(z, [(x, y), ...]), ...] を滑らかにロフトする（各断面は同じ点数・反時計回り）"""
    bm = bmesh.new()
    rings = []
    for (z, pts) in stations:
        rings.append([bm.verts.new((x, y, z)) for (x, y) in pts])
    n = len(rings[0])
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(n):
            k1 = (k + 1) % n
            bm.faces.new([A[k], A[k1], B[k1], B[k]])
    if cap_back:
        bm.faces.new(list(reversed(rings[0])))
    if cap_front:
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = lib._mesh_from_bm(bm, True)
    lib.auto_smooth(me, sharp)
    return m.obj(me, slot, var)


def loft_pts(m, slot, rings_3d, cap_a=True, cap_b=True, sharp=36, var=0):
    """任意の 3D 点列リング [[(x,y,z), ...], ...] をロフトする"""
    bm = bmesh.new()
    rings = [[bm.verts.new(p) for p in r] for r in rings_3d]
    n = len(rings[0])
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(n):
            k1 = (k + 1) % n
            bm.faces.new([A[k], A[k1], B[k1], B[k]])
    if cap_a:
        bm.faces.new(list(reversed(rings[0])))
    if cap_b:
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = lib._mesh_from_bm(bm, True)
    lib.auto_smooth(me, sharp)
    return m.obj(me, slot, var)


def sym_sec(half_pts):
    """右半分 (x >= 0, y) の上端→下端の点列から、左右対称の閉断面（反時計回り）を作る"""
    pts = list(half_pts)
    for (x, y) in reversed(half_pts):
        if abs(x) > 1e-5:
            pts.append((-x, y))
    return pts


def cyl_z(m, slot, c, r1, r2, length, seg=32, bev=0.0, var=0):
    """z 軸に沿った円柱・円すい台（c は中心、length は z 方向の長さ。r1 が -z 側、r2 が +z 側）"""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=length)
    me = lib._mesh_from_bm(bm, True)
    ob = m.obj(me, slot, var)
    lib.transform(ob, Matrix.Translation(Vector(c)))
    if bev > 0:
        lib.add_bevel(ob, min(bev, min(r1, r2, length) * 0.4), 2, True)
    else:
        lib.auto_smooth(ob.data, 38)
    return ob


def lathe_z(m, slot, c, prof_rz, seg=40, sharp=38, var=0, cap=False):
    """z 軸まわりの回転体。prof_rz: [(半径, z_offset), ...]"""
    return lib.lathe(m, slot, c, prof_rz, seg=seg, r=(math.pi / 2, 0, 0), sharp=sharp, var=var, cap=cap)


def mirror_x_pts(rings_3d):
    """3D リング列を x 反転（法線向きを保つよう各リングの順も反転）"""
    return [list(reversed([(-x, y, z) for (x, y, z) in r])) for r in rings_3d]


def strut(m, slot, p0, p1, r0, r1=None, seg=12, var=0):
    """2点 p0→p1 を結ぶ円柱ストラット"""
    r1 = r0 if r1 is None else r1
    v0, v1 = Vector(p0), Vector(p1)
    d = v1 - v0
    L = d.length
    if L < 1e-5:
        return None
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r0, radius2=r1, depth=L)
    me = lib._mesh_from_bm(bm, True)
    lib.auto_smooth(me, 40)
    ob = m.obj(me, slot, var)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    M = Matrix.Translation((v0 + v1) * 0.5) @ q.to_matrix().to_4x4()
    lib.transform(ob, M)
    return ob


def quad_plate(m, slot, a, b, c, d, thick, up_dir=(0, 1, 0), sharp=28):
    """4頂点 (a,b,c,d) の面を up_dir 方向に thick だけ厚みを付けた装甲プレート"""
    u = Vector(up_dir).normalized() * thick
    r0 = [tuple(Vector(p)) for p in (a, b, c, d)]
    r1 = [tuple(Vector(p) + u) for p in (a, b, c, d)]
    return loft_pts(m, slot, [r0, r1], cap_a=True, cap_b=True, sharp=sharp)


# ---------------- 各部位の構築 ----------------
def build_fuselage(m):
    """中央の流線形チャイン胴体（ダーク装甲フレーム + 重層パールホワイト外板 + ゴールドトリム + 背面炉心）"""
    def core_sec(w, y_bot, y_mid, y_top, top_w=0.60, bot_w=0.64):
        return sym_sec([
            (0.0, y_top),
            (w * top_w, y_top - 0.14),
            (w * 0.90, y_mid + (y_top - y_mid) * 0.42),
            (w, y_mid),
            (w * 0.92, y_bot + (y_mid - y_bot) * 0.36),
            (w * bot_w, y_bot + 0.08),
            (0.0, y_bot),
        ])

    # 1) 内殻・ダークチタン構造胴体（パネルの隙間から覗くメカニカルな骨格）
    core_stations = [
        (-15.8, core_sec(3.75, 2.05, 3.25, 4.45, top_w=0.62, bot_w=0.68)),
        (-13.5, core_sec(4.40, 1.75, 3.30, 4.95, top_w=0.64, bot_w=0.68)),
        (-9.0,  core_sec(4.85, 1.60, 3.35, 5.42, top_w=0.64, bot_w=0.66)),
        (-2.5,  core_sec(4.95, 1.55, 3.35, 5.56, top_w=0.62, bot_w=0.65)),
        (4.0,   core_sec(4.65, 1.60, 3.25, 5.25, top_w=0.58, bot_w=0.62)),
        (9.5,   core_sec(3.75, 1.75, 3.05, 4.45, top_w=0.54, bot_w=0.58)),
        (13.8,  core_sec(2.48, 1.95, 2.85, 3.60, top_w=0.50, bot_w=0.52)),
        (16.4,  core_sec(1.18, 2.15, 2.60, 2.98, top_w=0.46, bot_w=0.46)),
    ]
    loft_z(m, 'armor', core_stations, sharp=34)

    # 2) 前部ノーズの上部パールホワイト装甲フード（z = 7.4 .. 16.7、コックピット前縁の下に滑らかに潜り込む）
    nose_hood = [
        (7.4,  sym_sec([(0.0, 4.78), (2.25, 4.62), (3.65, 4.05), (4.24, 3.32), (4.00, 2.95), (2.3, 3.45), (0.0, 3.65)])),
        (10.8, sym_sec([(0.0, 4.30), (1.72, 4.16), (2.98, 3.62), (3.48, 3.04), (3.26, 2.74), (1.8, 3.15), (0.0, 3.38)])),
        (13.9, sym_sec([(0.0, 3.74), (1.22, 3.60), (2.24, 3.20), (2.58, 2.84), (2.40, 2.58), (1.2, 2.90), (0.0, 3.08)])),
        (16.7, sym_sec([(0.0, 3.06), (0.58, 2.98), (1.06, 2.74), (1.20, 2.55), (1.04, 2.38), (0.5, 2.52), (0.0, 2.60)])),
    ]
    loft_z(m, 'hull', nose_hood, sharp=32)

    # ノーズ上面の中央インダストリアル装飾パネル（ダークスリット＋ゴールドVライン）
    lib.box(m, 'armor', (0, 3.86, 13.4), (0.92, 0.14, 4.2), bev=0.04, seg=2, r=(math.radians(12), 0, 0))
    lib.box(m, 'gold',  (0, 3.94, 13.6), (0.28, 0.08, 3.6), bev=0.02, seg=1, r=(math.radians(12), 0, 0))
    lib.box(m, 'glow_cyan', (0, 3.38, 15.85), (0.56, 0.10, 0.85), bev=0.02, seg=1, r=(math.radians(15), 0, 0))

    # 3) 胴体中央〜後部の重層パールホワイト背面装甲カウル（左右対称、中央の融合炉スパインを囲む）
    for sd in (-1, 1):
        sh_pts = [
            [(1.28, 5.02, -14.6), (3.32, 4.62, -14.6), (4.24, 3.84, -14.6), (4.06, 3.48, -14.6), (3.12, 4.28, -14.6), (1.28, 4.66, -14.6)],
            [(1.36, 5.56, -10.5), (3.66, 5.14, -10.5), (4.84, 4.14, -10.5), (4.62, 3.65, -10.5), (3.46, 4.76, -10.5), (1.36, 5.16, -10.5)],
            [(1.42, 5.74, -3.0),  (3.86, 5.30, -3.0),  (5.06, 4.24, -3.0),  (4.82, 3.72, -3.0),  (3.66, 4.90, -3.0),  (1.42, 5.30, -3.0)],
            [(1.55, 5.58, 2.5),   (3.72, 5.15, 2.5),   (4.88, 4.14, 2.5),   (4.65, 3.65, 2.5),   (3.52, 4.80, 2.5),   (1.55, 5.18, 2.5)],
            [(2.05, 5.02, 7.6),   (3.45, 4.64, 7.6),   (4.36, 3.82, 7.6),   (4.15, 3.42, 7.6),   (3.22, 4.35, 7.6),   (2.05, 4.72, 7.6)],
        ]
        loft_pts(m, 'hull', sh_pts if sd > 0 else mirror_x_pts(sh_pts), sharp=32)

        # 背面肩パネルの段付きメンテナンスハッチ＆排気スリット
        for z_sl in (-8.2, -5.0, -1.8, 1.4):
            lib.box(m, 'armor', (sd * 2.58, 5.50, z_sl), (1.15, 0.12, 1.25), bev=0.03, seg=2, r=(0, 0, -sd * 0.18))
            lib.box(m, 'dark',  (sd * 2.58, 5.55, z_sl), (0.85, 0.08, 0.35), bev=0.015, seg=1, r=(0, 0, -sd * 0.18))

        # 下チャインのパールホワイト腹面装甲スカート
        lo_pts = [
            [(4.56, 3.24, -12.2), (4.74, 2.54, -12.2), (3.30, 1.72, -12.2), (3.00, 1.98, -12.2), (4.35, 2.68, -12.2), (4.25, 3.24, -12.2)],
            [(4.94, 3.28, -4.0),  (5.14, 2.48, -4.0),  (3.52, 1.56, -4.0),  (3.20, 1.85, -4.0),  (4.70, 2.62, -4.0),  (4.62, 3.28, -4.0)],
            [(4.76, 3.22, 4.2),   (4.86, 2.48, 4.2),   (3.35, 1.62, 4.2),   (3.05, 1.90, 4.2),   (4.48, 2.60, 4.2),   (4.42, 3.22, 4.2)],
            [(3.66, 2.98, 10.6),  (3.70, 2.42, 10.6),  (2.45, 1.82, 10.6),  (2.22, 2.05, 10.6),  (3.36, 2.52, 10.6),  (3.34, 2.98, 10.6)],
        ]
        loft_pts(m, 'hull', lo_pts if sd > 0 else mirror_x_pts(lo_pts), sharp=34)

        # アクアリス号とお揃いのシャンパンゴールド縦トリムライン（肩のエッジ沿い）
        tr_pts = [
            [(3.28, 4.70, -14.2), (3.50, 4.60, -14.2), (3.44, 4.48, -14.2), (3.22, 4.58, -14.2)],
            [(3.64, 5.22, -10.0), (3.86, 5.12, -10.0), (3.80, 5.00, -10.0), (3.58, 5.10, -10.0)],
            [(3.84, 5.38, -3.0),  (4.06, 5.27, -3.0),  (4.00, 5.15, -3.0),  (3.78, 5.26, -3.0)],
            [(3.68, 5.22, 2.6),   (3.90, 5.12, 2.6),   (3.84, 5.00, 2.6),   (3.62, 5.10, 2.6)],
            [(3.32, 4.72, 7.8),   (3.52, 4.62, 7.8),   (3.46, 4.50, 7.8),   (3.26, 4.60, 7.8)],
            [(2.14, 3.68, 13.8),  (2.28, 3.58, 13.8),  (2.22, 3.48, 13.8),  (2.08, 3.58, 13.8)],
        ]
        loft_pts(m, 'gold', tr_pts if sd > 0 else mirror_x_pts(tr_pts), sharp=28)

        # 胴体両脇の光るシアンエネルギー導管
        gl_pts = [
            [(4.36, 3.74, -13.6), (4.50, 3.74, -13.6), (4.50, 3.56, -13.6), (4.36, 3.56, -13.6)],
            [(5.00, 3.98, -3.0),  (5.14, 3.98, -3.0),  (5.14, 3.80, -3.0),  (5.00, 3.80, -3.0)],
            [(4.80, 3.90, 3.2),   (4.94, 3.90, 3.2),   (4.94, 3.72, 3.2),   (4.80, 3.72, 3.2)],
            [(4.02, 3.48, 9.2),   (4.16, 3.48, 9.2),   (4.16, 3.30, 9.2),   (4.02, 3.30, 9.2)],
        ]
        loft_pts(m, 'glow_cyan', gl_pts if sd > 0 else mirror_x_pts(gl_pts), sharp=30)

    # 4) 背面の融合炉コアチャンネル + 放熱ルーバー + センサーマスト
    lib.box(m, 'dark', (0, 5.40, -6.2), (2.40, 0.36, 13.4), bev=0.05, seg=2)
    lib.box(m, 'glow_cyan', (0, 5.56, -6.2), (1.42, 0.14, 12.2), bev=0.03, seg=1)
    for k in range(9):
        z = -11.8 + k * 1.40
        lib.box(m, 'armor', (0, 5.68, z), (2.22, 0.14, 0.50), bev=0.03, seg=2, r=(math.radians(-16), 0, 0))
        if k % 2 == 0:
            lib.box(m, 'gold', (0, 5.75, z + 0.12), (1.72, 0.05, 0.10), bev=0.015, seg=1)

    # 背面センサーマスト＆スイープ通信フィン（y = 5.6 .. 7.15）
    fin_pts = [
        [(0.0, 5.55, -4.4), (0.34, 5.55, -3.8), (0.38, 5.55, -0.8), (0.0, 5.55, -0.1), (-0.38, 5.55, -0.8), (-0.34, 5.55, -3.8)],
        [(0.0, 6.45, -5.0), (0.24, 6.45, -4.5), (0.26, 6.45, -1.9), (0.0, 6.45, -1.3), (-0.26, 6.45, -1.9), (-0.24, 6.45, -4.5)],
        [(0.0, 7.15, -5.8), (0.12, 7.15, -5.5), (0.14, 7.15, -3.5), (0.0, 7.15, -3.0), (-0.14, 7.15, -3.5), (-0.12, 7.15, -5.5)],
    ]
    loft_pts(m, 'hull', fin_pts, sharp=30)
    lib.box(m, 'armor', (0, 6.90, -4.4), (0.14, 0.22, 2.3), bev=0.03, seg=1)
    lib.box(m, 'glow_cyan', (0, 7.14, -4.5), (0.16, 0.08, 1.8), bev=0.02, seg=1)
    # 前向き高精度鉱脈スキャナーポッド
    cyl_z(m, 'armor', (0, 6.55, -1.85), 0.36, 0.26, 1.5, seg=20, bev=0.04)
    cyl_z(m, 'gold', (0, 6.55, -1.08), 0.28, 0.28, 0.14, seg=20)
    cyl_z(m, 'glow_cyan', (0, 6.55, -0.99), 0.21, 0.16, 0.10, seg=20)

    # 腹部の装甲キール＆ドッキングリング
    lib.box(m, 'dark', (0, 1.48, -1.0), (3.8, 0.35, 18.0), bev=0.08, seg=2)
    lib.ring(m, 'gold', (0, 1.32, 0.5), 1.45, 0.12, seg=32, rseg=8)
    lib.cyl(m, 'dark', (0, 1.24, 0.5), 1.35, 0.18, seg=28, bev=0.03)
    lib.cyl(m, 'glow_cyan', (0, 1.21, 0.5), 0.65, 0.06, seg=24, bev=0.0)


def build_cockpit(m):
    """多面体パノラマ装甲キャノピー（後部カウルとガラスを完全に分離し Z ファイティングゼロ！）"""
    def can_sec(w, y0, y1, y_mid):
        return sym_sec([
            (0.0, y1),
            (w * 0.55, y1 - 0.13),
            (w * 0.96, y_mid),
            (w, y0),
            (0.0, y0),
        ])

    # 1) 後部ブリッジ装甲カウル（z = -0.2 .. 4.18 で完結。ガラスと一切重ならない）
    cowl_st = [
        (-0.2, sym_sec([(0.0, 5.72), (1.70, 5.56), (2.72, 5.14), (2.92, 4.78), (0.0, 4.78)])),
        (2.0,  sym_sec([(0.0, 6.22), (1.68, 6.04), (2.66, 5.48), (2.82, 4.96), (0.0, 4.96)])),
        (4.18, can_sec(2.60, 4.96, 6.46, 5.88)),
    ]
    loft_z(m, 'hull', cowl_st, sharp=30)
    # カウル上面のダーク装甲スリット＆ゴールドアクセント
    lib.box(m, 'armor', (0, 6.18, 1.8), (1.45, 0.18, 2.8), bev=0.05, seg=2, r=(math.radians(-10), 0, 0))
    lib.box(m, 'gold',  (0, 6.32, 2.3), (0.24, 0.10, 2.2), bev=0.02, seg=1, r=(math.radians(-10), 0, 0))

    # 2) パノラマサファイアガラス（z = 4.22 .. 11.35 のみ。後部カウルと 4cm 離してアーチ枠で覆う！）
    glass_st = [
        (4.22, can_sec(2.54, 4.98, 6.42, 5.85)),
        (6.80, can_sec(2.36, 4.76, 6.16, 5.62)),
        (9.20, can_sec(1.88, 4.44, 5.52, 5.06)),
        (11.35, can_sec(1.18, 4.02, 4.62, 4.34)),
    ]
    loft_z(m, 'glass', glass_st, sharp=26)

    # 3) 装甲キャノピーフレーム（つなぎ目を完全に包む重厚なチタン＋ゴールドリブ）
    for (z, w, y0, y1, ym, rad) in [
        (4.20, 2.64, 4.95, 6.50, 5.90, 0.16),
        (6.80, 2.42, 4.74, 6.22, 5.65, 0.11),
        (9.20, 1.94, 4.42, 5.58, 5.08, 0.10),
    ]:
        pts = [
            (-w, y0, z), (-w * 0.96, ym, z), (-w * 0.55, y1 - 0.13, z),
            (0.0, y1, z),
            (w * 0.55, y1 - 0.13, z), (w * 0.96, ym, z), (w, y0, z),
        ]
        lib.tube(m, 'armor', pts, rad, seg=10, caps=True)
    # センターの縦フレーム（ゴールドの細縁つき）
    lib.tube(m, 'armor', [(0, 6.48, 4.18), (0, 6.20, 6.8), (0, 5.56, 9.2), (0, 4.64, 11.38)], 0.10, seg=8)
    lib.tube(m, 'gold',  [(0, 6.55, 4.22), (0, 6.27, 6.8), (0, 5.63, 9.2), (0, 4.71, 11.34)], 0.045, seg=6)
    # 側面シルフレーム＆前照灯
    for sd in (-1, 1):
        lib.tube(m, 'armor', [(sd * 2.68, 5.00, 3.9), (sd * 2.42, 4.74, 6.80), (sd * 1.94, 4.42, 9.2), (sd * 1.24, 4.00, 11.35)], 0.14, seg=8)
        lib.tube(m, 'gold',  [(sd * 2.74, 5.05, 4.0), (sd * 2.48, 4.79, 6.80), (sd * 2.00, 4.47, 9.2), (sd * 1.30, 4.05, 11.30)], 0.048, seg=6)
        # ブリッジ前照灯（ノーズ眉部分）
        lib.box(m, 'armor', (sd * 1.55, 3.86, 11.55), (0.68, 0.28, 0.55), bev=0.04, seg=2, r=(0, sd * 0.18, 0))
        lib.box(m, 'glow_cyan', (sd * 1.58, 3.86, 11.82), (0.52, 0.15, 0.08), bev=0.02, seg=1, r=(0, sd * 0.18, 0))
    # キャノピー前縁のHUD反射シアンストリップ
    lib.tube(m, 'glow_cyan', [(-1.12, 4.16, 11.18), (0.0, 4.45, 11.36), (1.12, 4.16, 11.18)], 0.055, seg=6)


def build_mining_booms(m):
    """前方へ力強く突き出すツイン採掘プロング（マンディブル）＆中央重採掘プラズマドリル砲"""
    for sd in (-1, 1):
        # 1) メイン外装ブーム（パールホワイト、x = ±2.4 .. ±4.9, z = 7.2 .. 18.0）
        boom_rings = [
            [(2.40, 2.25, 7.2),  (4.65, 2.35, 7.2),  (4.95, 3.10, 7.2),  (4.45, 3.92, 7.2),  (2.55, 3.85, 7.2),  (2.25, 3.05, 7.2)],
            [(2.45, 2.15, 11.2), (4.45, 2.25, 11.2), (4.72, 2.95, 11.2), (4.22, 3.68, 11.2), (2.55, 3.62, 11.2), (2.28, 2.92, 11.2)],
            [(2.62, 2.18, 15.2), (4.10, 2.28, 15.2), (4.30, 2.86, 15.2), (3.92, 3.40, 15.2), (2.70, 3.35, 15.2), (2.48, 2.80, 15.2)],
            [(2.80, 2.32, 18.0), (3.72, 2.40, 18.0), (3.84, 2.78, 18.0), (3.62, 3.14, 18.0), (2.86, 3.12, 18.0), (2.72, 2.74, 18.0)],
        ]
        loft_pts(m, 'hull', boom_rings if sd > 0 else mirror_x_pts(boom_rings), sharp=32)

        # 外側のインダストリアル・アンバーオレンジ装甲プレート
        stripe_rings = [
            [(4.52, 2.55, 8.2),  (4.96, 2.65, 8.2),  (5.08, 3.15, 8.2),  (4.80, 3.64, 8.2),  (4.42, 3.52, 8.2)],
            [(4.28, 2.45, 12.6), (4.66, 2.55, 12.6), (4.76, 2.98, 12.6), (4.50, 3.40, 12.6), (4.18, 3.28, 12.6)],
            [(3.82, 2.46, 16.8), (4.08, 2.54, 16.8), (4.18, 2.86, 16.8), (3.98, 3.18, 16.8), (3.74, 3.08, 16.8)],
        ]
        loft_pts(m, 'accent', stripe_rings if sd > 0 else mirror_x_pts(stripe_rings), sharp=30)

        # プロング上面のダーク放熱スリット＆光るアンバーエネルギー導管（上からもカッコよく見える！）
        for k in range(3):
            zz = 10.6 + k * 2.5
            xx = sd * (3.42 - k * 0.08)
            yy = 3.65 - k * 0.22
            lib.box(m, 'armor', (xx, yy, zz), (0.88, 0.14, 1.55), bev=0.03, seg=2, r=(math.radians(5), -sd * 0.06, 0))
            lib.box(m, 'glow_amber', (xx, yy + 0.06, zz), (0.28, 0.08, 1.15), bev=0.02, seg=1, r=(math.radians(5), -sd * 0.06, 0))

        # ブーム内側のプラズマ収束レール（ダーク＋光るアンバーコイル 4対）
        lib.box(m, 'dark', (sd * 2.52, 2.76, 14.5), (0.35, 0.55, 6.2), bev=0.04, seg=2, r=(0, -sd * 0.06, 0))
        for k in range(4):
            zz = 12.2 + k * 1.55
            xx = sd * (2.36 + k * 0.13)
            lib.box(m, 'armor', (xx, 2.76, zz), (0.36, 0.72, 0.42), bev=0.03, seg=2)
            lib.box(m, 'glow_amber', (xx - sd * 0.16, 2.76, zz), (0.12, 0.52, 0.24), bev=0.02, seg=1)
            lib.box(m, 'gold', (xx + sd * 0.02, 3.16, zz), (0.42, 0.08, 0.30), bev=0.02, seg=1)

        # 先端の高出力レーザー放射ノズル（beamL / beamR: [±3.25, 2.75, 18.85]）
        lathe_z(m, 'dark', (sd * 3.25, 2.75, 17.85), [
            (0.0, 0.0), (0.52, 0.0), (0.56, 0.25), (0.48, 0.45), (0.50, 0.70), (0.36, 0.92), (0.28, 0.95), (0.28, 0.72), (0.0, 0.72)
        ], seg=24, sharp=35)
        lathe_z(m, 'chrome', (sd * 3.25, 2.75, 18.42), [(0.47, 0.0), (0.52, 0.05), (0.52, 0.22), (0.47, 0.27)], seg=24)
        cyl_z(m, 'glow_amber', (sd * 3.25, 2.75, 18.78), 0.30, 0.22, 0.18, seg=20)
        for j in range(3):
            a = j * TAU / 3 + (0.3 if sd > 0 else -0.3)
            fx = sd * 3.25 + math.cos(a) * 0.58
            fy = 2.75 + math.sin(a) * 0.58
            lib.box(m, 'gold', (fx, fy, 18.45), (0.10, 0.26, 0.85), bev=0.02, seg=1, r=(0, 0, a - math.pi / 2))

        strut(m, 'dark', (sd * 1.4, 2.55, 14.5), (sd * 2.55, 2.75, 14.8), 0.14)
        strut(m, 'chrome', (sd * 1.7, 2.45, 12.2), (sd * 2.55, 2.65, 13.0), 0.09)

    # 2) 中央あご下の重コア掘削レーザー砲（beamC: [0.0, 1.95, 17.55]）
    lib.box(m, 'dark', (0, 2.10, 12.8), (1.85, 0.88, 4.6), bev=0.08, seg=2)
    lathe_z(m, 'armor', (0, 1.95, 14.2), [
        (0.0, 0.0), (0.85, 0.0), (0.85, 0.7), (0.72, 0.9), (0.76, 1.4), (0.64, 1.8), (0.68, 2.3), (0.52, 2.9), (0.58, 3.25), (0.42, 3.35), (0.34, 3.0), (0.0, 3.0)
    ], seg=28, sharp=36)
    for zz in (15.1, 15.85, 16.6):
        lib.ring(m, 'gold', (0, 1.95, zz), 0.74, 0.075, seg=28, rseg=8, r=(math.pi / 2, 0, 0))
    cyl_z(m, 'glow_amber', (0, 1.95, 17.45), 0.42, 0.30, 0.24, seg=24)


def build_ore_pods(m):
    """両舷の大型鉱石コンテナ＆精製ポッド（上面メカディテール充実・大容量 20 個積載を象徴）"""
    for sd in (-1, 1):
        pod_rings = [
            [(5.4, 2.20, -10.6), (9.3, 2.25, -10.6), (9.9, 2.85, -10.6), (9.9, 3.95, -10.6), (9.2, 4.62, -10.6), (5.5, 4.68, -10.6), (5.0, 3.95, -10.6), (5.0, 2.85, -10.6)],
            [(5.1, 1.85, -7.8),  (9.5, 1.92, -7.8),  (10.2, 2.65, -7.8), (10.2, 4.15, -7.8), (9.4, 4.92, -7.8),  (5.2, 4.95, -7.8),  (4.7, 4.15, -7.8),  (4.7, 2.65, -7.8)],
            [(5.1, 1.82, 2.6),   (9.4, 1.90, 2.6),   (10.1, 2.65, 2.6),  (10.1, 4.10, 2.6),  (9.3, 4.86, 2.6),   (5.2, 4.90, 2.6),   (4.7, 4.10, 2.6),   (4.7, 2.65, 2.6)],
            [(5.4, 2.15, 6.4),   (8.9, 2.22, 6.4),   (9.5, 2.80, 6.4),   (9.5, 3.85, 6.4),   (8.8, 4.48, 6.4),   (5.5, 4.52, 6.4),   (5.1, 3.85, 6.4),   (5.1, 2.80, 6.4)],
        ]
        loft_pts(m, 'armor', pod_rings if sd > 0 else mirror_x_pts(pod_rings), sharp=32)

        # 上面パールホワイト装甲カバー
        top_cov = [
            [(5.55, 4.65, -9.8), (9.15, 4.62, -9.8), (9.55, 4.25, -9.8), (9.25, 4.95, -9.8), (5.65, 4.98, -9.8), (5.25, 4.35, -9.8)],
            [(5.35, 4.88, -3.0), (9.25, 4.84, -3.0), (9.75, 4.35, -3.0), (9.35, 5.14, -3.0), (5.45, 5.18, -3.0), (5.05, 4.45, -3.0)],
            [(5.45, 4.78, 3.5),  (9.05, 4.74, 3.5),  (9.52, 4.28, 3.5),  (9.15, 5.02, 3.5),  (5.55, 5.06, 3.5),  (5.15, 4.38, 3.5)],
            [(5.65, 4.42, 6.2),  (8.65, 4.38, 6.2),  (9.05, 4.02, 6.2),  (8.72, 4.64, 6.2),  (5.75, 4.66, 6.2),  (5.45, 4.12, 6.2)],
        ]
        loft_pts(m, 'hull', top_cov if sd > 0 else mirror_x_pts(top_cov), sharp=30)

        # ポッド上面の重工業ハッチ・放熱グリル・ゴールドロックレール・シアンライン（上面からの見栄えを劇的に向上！）
        for k in range(3):
            zc = -6.0 + k * 3.85
            # 大型上部ローディングハッチ（ダーク枠＋アンバー中央帯＋ゴールド留め具）
            lib.box(m, 'armor',  (sd * 7.40, 5.10, zc), (2.55, 0.16, 2.75), bev=0.05, seg=2)
            lib.box(m, 'dark',   (sd * 7.40, 5.18, zc), (1.95, 0.10, 2.15), bev=0.03, seg=1)
            lib.box(m, 'accent', (sd * 7.40, 5.21, zc), (1.75, 0.08, 0.72), bev=0.02, seg=1)
            lib.box(m, 'gold',   (sd * 7.40, 5.22, zc - 0.85), (1.85, 0.06, 0.14), bev=0.015, seg=1)
            lib.box(m, 'gold',   (sd * 7.40, 5.22, zc + 0.85), (1.85, 0.06, 0.14), bev=0.015, seg=1)
            # 側面3連大型鉱石サイロ・コンテナベイ
            lib.box(m, 'accent', (sd * 7.65, 3.35, zc), (5.15, 2.30, 3.15), bev=0.22, seg=3)
            for dz in (-1.15, 1.15):
                lib.box(m, 'dark', (sd * 7.65, 3.35, zc + dz), (5.32, 2.46, 0.34), bev=0.05, seg=2)
            lib.box(m, 'gold', (sd * 10.22, 3.82, zc), (0.14, 0.22, 2.40), bev=0.03, seg=1)
            lib.box(m, 'glow_cyan', (sd * 10.24, 3.35, zc), (0.10, 0.14, 2.15), bev=0.02, seg=1)
        # ポッド上面の外縁を走る光るシアンテレメトリライン＋ゴールドレール
        lib.box(m, 'gold',      (sd * 9.05, 5.08, -2.0), (0.16, 0.12, 12.2), bev=0.02, seg=1)
        lib.box(m, 'glow_cyan', (sd * 5.75, 5.14, -2.0), (0.14, 0.10, 11.4), bev=0.02, seg=1)

        # 前部ラムスクープ・インテーク（z = 6.2 .. 8.0）
        int_rings = [
            [(5.55, 2.22, 6.3), (8.85, 2.28, 6.3), (9.40, 2.82, 6.3), (9.40, 3.82, 6.3), (8.75, 4.42, 6.3), (5.60, 4.46, 6.3), (5.20, 3.82, 6.3), (5.20, 2.82, 6.3)],
            [(5.75, 2.38, 7.9), (8.55, 2.42, 7.9), (9.02, 2.88, 7.9), (9.02, 3.74, 7.9), (8.45, 4.24, 7.9), (5.82, 4.28, 7.9), (5.48, 3.74, 7.9), (5.48, 2.88, 7.9)],
        ]
        loft_pts(m, 'hull', int_rings if sd > 0 else mirror_x_pts(int_rings), cap_b=False, sharp=30)
        cyl_z(m, 'dark', (sd * 7.25, 3.34, 7.0), 1.48, 1.32, 1.4, seg=24)
        lib.ring(m, 'gold', (sd * 7.25, 3.34, 7.82), 1.32, 0.09, seg=28, rseg=8, r=(math.pi / 2, 0, 0))
        cyl_z(m, 'glow_cyan', (sd * 7.25, 3.34, 7.25), 0.92, 0.85, 0.14, seg=24)
        for j in range(3):
            lib.box(m, 'armor', (sd * (6.55 + j * 0.70), 3.34, 7.52), (0.10, 1.85, 0.65), bev=0.02, seg=1)

        # 胴体とポッドをつなぐ重構造パイロン
        lib.box(m, 'armor', (sd * 4.85, 3.35, -2.0), (1.9, 1.85, 13.8), bev=0.14, seg=2)
        lib.box(m, 'gold', (sd * 5.05, 4.30, -2.0), (1.1, 0.14, 12.6), bev=0.03, seg=1)


def build_wings_and_cannons(m):
    """大きく後退したガルウィング主翼（全幅 34m）＋立体パネルライン＋跳ね上げウィングレット＋両翼の連装重プラズマ機関砲"""
    # 翼の基本ジオメトリ関数（x ∈ [9.2, 16.45] での中心高さ y_c, 前縁 z_le, 後縁 z_te, 厚み th）
    def wing_params(x):
        t = (x - 9.2) / (16.45 - 9.2)
        y_c = 3.40 - 0.65 * t
        z_le = 4.4 - 8.0 * t
        z_te = -10.2 - 2.3 * t
        th = 1.05 * (1.0 - 0.68 * t)
        return y_c, z_le, z_te, th

    def wing_top_y(x, u):
        """翼の前後割合 u (0=前縁 .. 1=後縁) における上面の正確な高さ"""
        y_c, _, _, th = wing_params(x)
        # 上面の翼型プロファイル近似
        h = 0.50 * math.sin(math.pi * max(0.0, min(1.0, u ** 0.75)))
        return y_c + h * th

    def airfoil_ring(x):
        y_c, z_le, z_te, th = wing_params(x)
        c = z_le - z_te
        prof = [
            (0.0, 0.0), (0.18, 0.48), (0.45, 0.50), (0.76, 0.30), (1.0, 0.05),
            (1.0, -0.05), (0.70, -0.24), (0.36, -0.34), (0.14, -0.28),
        ]
        return [(x, y_c + v * th, z_le - u * c) for (u, v) in prof]

    def wing_strip(sd, slot, x0, x1, u0, u1, lift=0.03, thick=0.07):
        """翼の上面に沿った立体インレイ帯（沈まず美しく浮き上がる！）"""
        _, zle0, zte0, _ = wing_params(x0)
        _, zle1, zte1, _ = wing_params(x1)
        z00, z01 = zle0 - u0 * (zle0 - zte0), zle0 - u1 * (zle0 - zte0)
        z10, z11 = zle1 - u0 * (zle1 - zte1), zle1 - u1 * (zle1 - zte1)
        y00, y01 = wing_top_y(x0, u0) + lift, wing_top_y(x0, u1) + lift
        y10, y11 = wing_top_y(x1, u0) + lift, wing_top_y(x1, u1) + lift
        r0 = [(x0, y00, z00), (x0, y01, z01), (x0, y01 + thick, z01), (x0, y00 + thick, z00)]
        r1 = [(x1, y10, z10), (x1, y11, z11), (x1, y11 + thick, z11), (x1, y10 + thick, z10)]
        loft_pts(m, slot, [r0, r1] if sd > 0 else mirror_x_pts([r0, r1]), sharp=28)

    for sd in (-1, 1):
        # 1) メイン後退翼（x = 9.2 → 16.45）
        wing_rings = [airfoil_ring(x) for x in (9.2, 11.6, 14.0, 16.45)]
        loft_pts(m, 'hull', wing_rings if sd > 0 else mirror_x_pts(wing_rings), sharp=32)

        # 前縁のダークチタン耐熱エッジパネル
        le_rings = [
            [(9.3,  3.54,  4.54), (9.3,  3.82,  2.40), (9.3,  3.08,  2.40), (9.3,  3.22,  4.54)],
            [(11.7, 3.40,  2.34), (11.7, 3.62,  0.45), (11.7, 3.04,  0.45), (11.7, 3.14,  2.34)],
            [(14.1, 3.12, -0.26), (14.1, 3.28, -1.95), (14.1, 2.84, -1.95), (14.1, 2.92, -0.26)],
            [(16.4, 2.82, -3.48), (16.4, 2.92, -4.75), (16.4, 2.64, -4.75), (16.4, 2.68, -3.48)],
        ]
        loft_pts(m, 'armor', le_rings if sd > 0 else mirror_x_pts(le_rings), sharp=30)

        # 翼上面の立体パネル帯（ダーク整備パネル + 鮮やかなアンバー工業帯 + ゴールドトリム + 光るシアンエネルギー導管！）
        wing_strip(sd, 'armor',     10.2, 15.8, 0.22, 0.36, lift=0.02, thick=0.06)
        wing_strip(sd, 'accent',    10.4, 15.6, 0.38, 0.56, lift=0.02, thick=0.07)
        wing_strip(sd, 'gold',      10.3, 15.7, 0.57, 0.62, lift=0.02, thick=0.07)
        wing_strip(sd, 'glow_cyan', 10.5, 15.5, 0.65, 0.70, lift=0.02, thick=0.06)

        # 翼後縁の可動エルロン・フラップ（ダーク金属）
        fl_rings = [
            [(10.4, 3.40, -10.35), (10.4, 3.55, -9.1),  (10.4, 3.22, -9.1),  (10.4, 3.28, -10.35)],
            [(15.6, 2.82, -12.35), (15.6, 2.94, -11.3), (15.6, 2.70, -11.3), (15.6, 2.74, -12.35)],
        ]
        loft_pts(m, 'dark', fl_rings if sd > 0 else mirror_x_pts(fl_rings), sharp=30)

        # 2) 翼端の跳ね上げウィングレット（上翼端 y=2.65..5.55 + 下ストレーキ y=1.92..2.72）
        wl_up = [
            [(16.25, 2.65, -3.6),  (16.65, 2.65, -3.8),  (16.65, 2.65, -12.4), (16.25, 2.65, -12.4)],
            [(16.58, 4.10, -5.8),  (16.92, 4.10, -6.0),  (16.92, 4.10, -12.8), (16.58, 4.10, -12.8)],
            [(16.78, 5.55, -8.6),  (17.00, 5.55, -8.8),  (17.00, 5.55, -13.1), (16.78, 5.55, -13.1)],
        ]
        loft_pts(m, 'hull', wl_up if sd > 0 else mirror_x_pts(wl_up), sharp=28)
        # ウィングレット前縁ダーク装甲＆外側ゴールド帯
        wl_le = [
            [(16.24, 2.70, -3.55), (16.68, 2.70, -3.78), (16.68, 2.70, -5.0), (16.24, 2.70, -4.8)],
            [(16.77, 5.52, -8.55), (17.02, 5.52, -8.78), (17.02, 5.52, -9.6), (16.77, 5.52, -9.4)],
        ]
        loft_pts(m, 'armor', wl_le if sd > 0 else mirror_x_pts(wl_le), sharp=28)
        wl_dn = [
            [(16.28, 2.72, -4.6), (16.62, 2.72, -4.8), (16.62, 2.72, -12.0), (16.28, 2.72, -12.0)],
            [(16.45, 1.92, -6.8), (16.70, 1.92, -7.0), (16.70, 1.92, -12.2), (16.45, 1.92, -12.2)],
        ]
        loft_pts(m, 'armor', wl_dn if sd > 0 else mirror_x_pts(wl_dn), sharp=28)
        # 航行灯（左舷 赤 / 右舷 緑）
        nav_slot = 'glow_red' if sd < 0 else 'glow_green'
        lib.box(m, 'armor', (sd * 16.75, 3.05, -3.9), (0.42, 0.45, 1.10), bev=0.06, seg=2)
        lib.box(m, nav_slot, (sd * 16.92, 3.05, -3.72), (0.18, 0.24, 0.65), bev=0.04, seg=1)
        lib.box(m, nav_slot, (sd * 16.94, 5.38, -10.8), (0.14, 0.16, 1.35), bev=0.03, seg=1)

        # 3) 両翼の連装重プラズマ機関砲ポッド（x = ±13.95, y = 2.50, 砲口 z = +7.2 / +6.8）
        gx, gy = sd * 13.95, 2.50
        lib.box(m, 'armor', (gx, gy + 0.42, -3.5), (0.85, 0.65, 6.2), bev=0.08, seg=2)
        lathe_z(m, 'armor', (gx, gy, -5.8), [
            (0.0, 0.0), (0.55, 0.35), (0.85, 1.4), (0.92, 3.4), (0.88, 6.2), (0.72, 7.6), (0.0, 7.6)
        ], seg=20, sharp=36)
        lib.box(m, 'hull', (gx, gy + 0.52, -1.6), (1.35, 0.48, 5.8), bev=0.10, seg=2)
        lib.box(m, 'gold', (gx, gy + 0.15, 0.6), (1.58, 0.24, 0.45), bev=0.04, seg=2)
        for (bx, bz) in [(sd * 13.55, 7.2), (sd * 14.35, 6.8)]:
            cyl_z(m, 'dark', (bx, gy, (1.0 + bz - 0.5) * 0.5), 0.23, 0.19, (bz - 0.5) - 1.0, seg=16, bev=0.02)
            for rz in (2.2, 3.4, 4.6):
                lib.ring(m, 'armor', (bx, gy, rz), 0.25, 0.05, seg=16, rseg=6, r=(math.pi / 2, 0, 0))
            cyl_z(m, 'chrome', (bx, gy, bz - 0.32), 0.24, 0.22, 0.55, seg=16, bev=0.02)
            cyl_z(m, 'glow_cyan', (bx, gy, bz - 0.02), 0.14, 0.14, 0.12, seg=14)
        lib.box(m, 'glow_cyan', (gx + sd * 0.88, gy, -1.5), (0.08, 0.14, 4.8), bev=0.02, seg=1)


def build_engines_and_tail(m):
    """4基の大型ベクタースラスト推進エンジン＋フローティング・パルスドライブ加速リング＋シャープな外傾ツイン尾翼"""
    for sd in (-1, 1):
        # 1) 内側大型メイン融合エンジン（x = ±3.15, y = 3.25, 排気口 z = -16.85）
        ex, ey = sd * 3.15, 3.25
        lathe_z(m, 'hull', (ex, ey, -15.6), [
            (1.62, 0.0), (1.88, 0.5), (2.02, 1.8), (2.05, 4.2), (1.80, 5.8), (0.0, 5.8)
        ], seg=32, sharp=36)
        lathe_z(m, 'gold', (ex, ey, -15.65), [(1.60, 0.0), (1.74, 0.15), (1.78, 0.42), (1.66, 0.48)], seg=32)
        # エンジン上部フェアリング（胴体後部へ自然につなぐ装甲カバー）
        lib.box(m, 'armor', (ex, ey + 1.55, -13.2), (2.4, 0.65, 4.2), bev=0.14, seg=2, r=(math.radians(10), 0, 0))
        lathe_z(m, 'dark', (ex, ey, -16.95), [
            (1.36, 0.0), (1.58, 0.25), (1.68, 1.10), (1.52, 1.45), (1.30, 1.45), (1.18, 0.45), (1.15, 0.05)
        ], seg=32, sharp=36)
        for k in range(12):
            a = k * TAU / 12
            px = ex + math.cos(a) * 1.54
            py = ey + math.sin(a) * 1.54
            lib.box(m, 'armor' if k % 2 == 0 else 'dark', (px, py, -16.32), (0.44, 0.14, 1.30), bev=0.025, seg=1,
                    r=(math.radians(8) * math.sin(a), -math.radians(8) * math.cos(a), a + math.pi / 2))
        cyl_z(m, 'glow_cyan', (ex, ey, -16.25), 1.18, 1.05, 0.26, seg=28)
        lib.ring(m, 'glow_cyan', (ex, ey, -16.78), 1.24, 0.09, seg=32, rseg=8, r=(math.pi / 2, 0, 0))
        lib.sphere(m, 'glow_cyan', (ex, ey, -16.10), (0.68, 0.68, 0.45), seg=18, ring=10)

        # 2) 外側ナセル・ブースト／パルスエンジン（x = ±9.65, y = 3.35, 排気口 z = -14.70）
        ox, oy = sd * 9.65, 3.35
        lathe_z(m, 'armor', (ox, oy, -13.6), [
            (1.22, 0.0), (1.46, 0.45), (1.62, 1.8), (1.68, 4.2), (1.40, 5.2), (0.0, 5.2)
        ], seg=28, sharp=36)
        lathe_z(m, 'dark', (ox, oy, -14.75), [
            (0.98, 0.0), (1.18, 0.22), (1.26, 0.95), (1.05, 1.20), (0.90, 0.35), (0.86, 0.04)
        ], seg=28, sharp=36)
        for k in range(10):
            a = k * TAU / 10
            lib.box(m, 'armor', (ox + math.cos(a) * 1.14, oy + math.sin(a) * 1.14, -14.22), (0.34, 0.11, 1.02), bev=0.02, seg=1,
                    r=(math.radians(7) * math.sin(a), -math.radians(7) * math.cos(a), a + math.pi / 2))
        cyl_z(m, 'glow_cyan', (ox, oy, -14.22), 0.88, 0.80, 0.20, seg=24)
        lib.ring(m, 'glow_cyan', (ox, oy, -14.62), 0.92, 0.075, seg=28, rseg=8, r=(math.pi / 2, 0, 0))

        # パルスドライブ象徴リング（ナセルを囲む2連フローティング加速リング＋4本の支持パイロン）
        for rz in (-12.95, -11.45):
            lib.ring(m, 'gold', (ox, oy, rz), 2.02, 0.11, seg=36, rseg=8, r=(math.pi / 2, 0, 0))
            lib.ring(m, 'glow_cyan', (ox, oy, rz), 1.88, 0.07, seg=36, rseg=8, r=(math.pi / 2, 0, 0))
            for k in range(4):
                a = k * math.pi / 2 + math.pi / 4
                strut(m, 'dark', (ox + math.cos(a) * 1.50, oy + math.sin(a) * 1.50, rz),
                      (ox + math.cos(a) * 1.98, oy + math.sin(a) * 1.98, rz), 0.08)

        # 3) シャープな外傾ツイン垂直尾翼（断面を鋭い翼型に！x = ±4.5 → ±7.2, y = 4.65 → 7.15）
        def tail_ring(x, y, z0, z1, th):
            return [
                (x, y, z0),
                (x + th * 0.5, y, z0 - (z0 - z1) * 0.22),
                (x + th * 0.42, y, z1),
                (x - th * 0.42, y, z1),
                (x - th * 0.5, y, z0 - (z0 - z1) * 0.22),
            ]
        tail_rings = [
            tail_ring(4.55, 4.62, -7.8,  -14.6, 0.52),
            tail_ring(5.85, 5.95, -10.4, -15.2, 0.34),
            tail_ring(7.15, 7.15, -13.0, -15.6, 0.18),
        ]
        loft_pts(m, 'hull', tail_rings if sd > 0 else mirror_x_pts(tail_rings), sharp=28)
        # 尾翼前縁ダークエッジ＆後縁シアン光ライン＆外側アンバーストライプ
        tle = [
            [(4.26, 4.68, -8.8), (4.55, 4.68, -7.70), (4.84, 4.68, -8.8), (4.55, 4.68, -9.3)],
            [(7.02, 7.12, -13.5), (7.15, 7.12, -12.92), (7.28, 7.12, -13.5), (7.15, 7.12, -13.8)],
        ]
        loft_pts(m, 'armor', tle if sd > 0 else mirror_x_pts(tle), sharp=28)
        tgl = [
            [(4.42, 4.70, -14.58), (4.68, 4.70, -14.58), (4.68, 4.70, -14.76), (4.42, 4.70, -14.76)],
            [(7.06, 7.10, -15.56), (7.24, 7.10, -15.56), (7.24, 7.10, -15.72), (7.06, 7.10, -15.72)],
        ]
        loft_pts(m, 'glow_cyan', tgl if sd > 0 else mirror_x_pts(tgl), sharp=28)
        # 尾翼チップのゴールドアクセント
        lib.box(m, 'gold', (sd * 6.80, 6.76, -14.35), (0.34, 0.12, 2.3), bev=0.02, seg=1, r=(0, 0, -sd * 0.78))


def build_landing_gear_and_ramp(m):
    """4基の重油圧着陸脚（底面 y = 0.000 ちょうどに接地）＋後部乗降タラップ＆エアロック"""
    def gear_pad(x, z, w, l):
        hw, hl = w * 0.5, l * 0.5
        ch = min(hw, hl) * 0.32
        outline = [
            (x - hw + ch, z - hl), (x + hw - ch, z - hl),
            (x + hw, z - hl + ch), (x + hw, z + hl - ch),
            (x + hw - ch, z + hl), (x - hw + ch, z + hl),
            (x - hw, z + hl - ch), (x - hw, z - hl + ch),
        ]
        lib.prism(m, 'dark', outline, 0.0, 0.22, bev=0.04, seg=2)
        lib.box(m, 'armor', (x, 0.30, z), (w * 0.74, 0.18, l * 0.74), bev=0.04, seg=2)
        lib.box(m, 'accent', (x, 0.34, z), (w * 0.78, 0.08, l * 0.28), bev=0.02, seg=1)

    for sd in (-1, 1):
        fx, fz = sd * 3.8, 7.4
        gear_pad(fx, fz, 1.75, 2.85)
        strut(m, 'dark', (fx, 0.32, fz), (sd * 3.1, 2.15, fz - 0.5), 0.28, 0.34, seg=14)
        strut(m, 'chrome', (fx, 0.35, fz + 0.45), (sd * 3.25, 1.95, fz + 0.15), 0.12, 0.12, seg=12)
        strut(m, 'armor', (fx - sd * 0.35, 0.35, fz - 0.6), (sd * 2.3, 1.85, fz - 1.6), 0.13, 0.15, seg=10)
        lib.box(m, 'hull', (sd * 4.45, 1.45, fz - 0.3), (0.14, 1.25, 2.6), bev=0.03, seg=1, r=(0, 0, -sd * 0.35))

        rx, rz = sd * 7.4, -8.6
        gear_pad(rx, rz, 2.35, 3.60)
        strut(m, 'dark', (rx, 0.32, rz), (sd * 7.1, 2.25, rz + 0.4), 0.36, 0.44, seg=16)
        strut(m, 'chrome', (rx + sd * 0.45, 0.35, rz - 0.55), (sd * 7.55, 2.05, rz - 0.15), 0.15, 0.15, seg=12)
        strut(m, 'chrome', (rx - sd * 0.45, 0.35, rz - 0.55), (sd * 6.55, 2.05, rz - 0.15), 0.15, 0.15, seg=12)
        strut(m, 'armor', (rx, 0.38, rz + 0.9), (sd * 7.1, 2.05, rz + 2.2), 0.16, 0.18, seg=10)

    # 後部中央 乗降タラップ＆エアロックハッチ（z = -16.2 .. -12.8, y = 0.000 .. 2.15）
    ramp_pts = [
        [(-1.85, 0.00, -16.2), (1.85, 0.00, -16.2), (1.85, 0.14, -16.2), (-1.85, 0.14, -16.2)],
        [(-1.75, 1.72, -12.8), (1.75, 1.72, -12.8), (1.75, 1.94, -12.8), (-1.75, 1.94, -12.8)],
    ]
    loft_pts(m, 'armor', ramp_pts, sharp=28)
    for k in range(7):
        t = (k + 0.5) / 7
        zz = -16.0 + t * 3.0
        yy = 0.14 + t * 1.65
        lib.box(m, 'dark', (0, yy + 0.04, zz), (3.1, 0.06, 0.20), bev=0.015, seg=1, r=(math.radians(-26), 0, 0))
    for sd in (-1, 1):
        strut(m, 'gold', (sd * 1.80, 0.24, -16.0), (sd * 1.72, 1.96, -12.9), 0.07)
        strut(m, 'glow_amber', (sd * 1.66, 0.18, -15.95), (sd * 1.58, 1.86, -12.95), 0.045)
    lib.box(m, 'dark', (0, 2.55, -13.1), (3.8, 1.65, 0.6), bev=0.06, seg=2)
    lib.box(m, 'glow_amber', (0, 2.50, -13.38), (2.7, 1.10, 0.08), bev=0.02, seg=1)


def build_mining_craft(m):
    m.ao_dist = 2.8
    m.ao_floor = True
    build_fuselage(m)
    build_cockpit(m)
    build_mining_booms(m)
    build_ore_pods(m)
    build_wings_and_cannons(m)
    build_engines_and_tail(m)
    build_landing_gear_and_ramp(m)
    m.anchors = {
        'beamL': [-3.25, 2.75, 18.85],
        'beamR': [3.25, 2.75, 18.85],
        'beamC': [0.0, 1.95, 17.55],
        'gunL1': [-13.55, 2.50, 7.20],
        'gunL2': [-14.35, 2.50, 6.80],
        'gunR1': [13.55, 2.50, 7.20],
        'gunR2': [14.35, 2.50, 6.80],
        'engInL': [-3.15, 3.25, -16.85],
        'engInR': [3.15, 3.25, -16.85],
        'engOutL': [-9.65, 3.35, -14.70],
        'engOutR': [9.65, 3.35, -14.70],
    }


def export_craft(m, path, K=20):
    P, N, S, Vr, I, slots = lib.gather(m)
    ao = lib.bake_ao(m, P, N, I, K)
    mn = [min(p[k] for p in P) for k in range(3)]
    mx = [max(p[k] for p in P) for k in range(3)]
    sc = [max(1e-6, (mx[k] - mn[k]) / 65534.0) for k in range(3)]
    qp = array.array('h', [int(round((p[k] - mn[k]) / sc[k])) - 32767 for p in P for k in range(3)])
    qn = array.array('b', [max(-127, min(127, int(round(n[k] * 127)))) for n in N for k in range(3)])
    qs = array.array('B', S)
    qa = array.array('B', [max(0, min(255, int(round(a * 255)))) for a in ao])
    big = len(P) > 65535
    qi = array.array('I' if big else 'H', [i for t in I for i in t])
    b64 = lambda a: base64.b64encode(a.tobytes()).decode('ascii')
    data = {
        'b': [round(v, 5) for v in mn + mx],
        'sc': [float('%.9g' % v) for v in sc],
        'slots': slots,
        'p': b64(qp), 'n': b64(qn), 's': b64(qs), 'o': b64(qa),
        'i': b64(qi), 'i32': 1 if big else 0,
        'a': m.anchors,
    }
    with open(path, 'w', encoding='utf-8') as f:
        f.write('// 自動で作ったファイル（手で直さない）: 母船の大型採掘艦の形。tools/craft/build.py を Blender で動かして作る\n')
        f.write('//  blender -b --factory-startup --python tools/craft/build.py\n')
        f.write('window.COL_CRAFT_DATA = ' + json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ';\n')
    return len(P), len(I), mn, mx, slots


def look_y_up(pos, tgt, up=(0, 1, 0)):
    """Y-up 座標系で、pos から tgt を見るカメラの 4x4 ワールド行列（Blender カメラは -Z が前・+Y が上）"""
    p, t, u = Vector(pos), Vector(tgt), Vector(up).normalized()
    f = (t - p).normalized()
    r = f.cross(u)
    if r.length < 1e-5:
        r = Vector((1, 0, 0))
    r.normalize()
    u2 = r.cross(f).normalized()
    M = Matrix((
        (r.x, u2.x, -f.x, p.x),
        (r.y, u2.y, -f.y, p.y),
        (r.z, u2.z, -f.z, p.z),
        (0.0,  0.0,  0.0, 1.0),
    ))
    return M


def render_previews(m, outdir):
    os.makedirs(outdir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 20
    sc.cycles.device = 'CPU'
    try:
        sc.cycles.use_denoising = True
    except Exception:
        pass
    sc.render.resolution_x, sc.render.resolution_y = 960, 560
    world = bpy.data.worlds.new('craft_w')
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.03, 0.05, 0.10, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.9
    sc.world = world

    PAL = {
        'hull':       (0.92, 0.94, 0.97, 0.18, 0.15, 0.0),
        'armor':      (0.18, 0.21, 0.27, 0.28, 0.72, 0.0),
        'dark':       (0.06, 0.07, 0.09, 0.35, 0.65, 0.0),
        'accent':     (0.95, 0.44, 0.06, 0.22, 0.30, 0.0),
        'gold':       (0.92, 0.72, 0.34, 0.18, 0.92, 0.0),
        'chrome':     (0.88, 0.90, 0.94, 0.08, 0.98, 0.0),
        'glass':      (0.03, 0.11, 0.24, 0.04, 0.40, 0.0),
        'glow_cyan':  (0.25, 0.92, 1.00, 0.15, 0.0,  6.0),
        'glow_amber': (1.00, 0.60, 0.12, 0.15, 0.0,  6.0),
        'glow_red':   (1.00, 0.12, 0.10, 0.15, 0.0,  5.0),
        'glow_green': (0.12, 1.00, 0.32, 0.15, 0.0,  5.0),
    }
    mats = {}
    for k, (r, g, b, rough, met, em) in PAL.items():
        mt = bpy.data.materials.new(k)
        bs = mt.node_tree.nodes['Principled BSDF']
        bs.inputs['Base Color'].default_value = (r, g, b, 1)
        bs.inputs['Roughness'].default_value = rough
        bs.inputs['Metallic'].default_value = met
        if em > 0:
            bs.inputs['Emission Color'].default_value = (r, g, b, 1)
            bs.inputs['Emission Strength'].default_value = em
        mats[k] = mt
    for (ob, slot, var) in m.parts:
        ob.data.materials.clear()
        ob.data.materials.append(mats.get(slot, mats['hull']))

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=80)
    for v in bm.verts:
        x, y, z = v.co
        v.co = Vector((x, 0.0, -y))
    floor = bpy.data.objects.new('floor', lib._mesh_from_bm(bm, False, 'floor'))
    sc.collection.objects.link(floor)
    fm = bpy.data.materials.new('floor')
    fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.12, 0.14, 0.18, 1)
    fm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.25
    floor.data.materials.append(fm)

    # 大きさ比較用の人（身長 1.75m）
    hb = bmesh.new()
    bmesh.ops.create_cone(hb, cap_ends=True, segments=12, radius1=0.28, radius2=0.24, depth=1.45, matrix=Matrix.Translation((0, 0, 0.725)))
    bmesh.ops.create_uvsphere(hb, u_segments=12, v_segments=8, radius=0.15, matrix=Matrix.Translation((0, 0, 1.60)))
    for v in hb.verts:
        x, y, z = v.co
        v.co = Vector((x + 6.5, z, -y + 16.5))
    human = bpy.data.objects.new('human_ref', lib._mesh_from_bm(hb, True, 'human_ref'))
    sc.collection.objects.link(human)
    hm = bpy.data.materials.new('human_ref')
    hm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (1.0, 0.85, 0.2, 1)
    hm.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (1.0, 0.85, 0.2, 1)
    hm.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 0.8
    human.data.materials.append(hm)

    def add_light(name, pos, energy, color, size=18):
        ld = bpy.data.lights.new(name, 'AREA')
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        sc.collection.objects.link(lo)
        lo.matrix_world = look_y_up(pos, (0, 3.0, 1.0))
        return lo

    add_light('key',  (32, 32, 34),  90000, (1.0, 0.96, 0.90), 20)
    add_light('fill', (-34, 18, -24), 38000, (0.65, 0.82, 1.0), 24)
    add_light('rim',  (0, 24, -38),  48000, (0.80, 0.92, 1.0), 18)

    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.clip_end = 500
    sc.collection.objects.link(cam)
    sc.camera = cam

    views = [
        ('front_3q',    (30, 14, 34),    (0, 3.0, 1.5),  (0, 1, 0), 32),
        ('rear_3q',     (-30, 14, -34),  (0, 3.2, -1.0), (0, 1, 0), 32),
        ('top',         (0, 56, 0.5),    (0, 3.0, 0.5),  (0, 0, 1), 30),
        ('side',        (46, 7.0, 1.0),  (0, 3.2, 1.0),  (0, 1, 0), 36),
        ('human_scale', (14.5, 1.8, 28.5), (0, 3.4, 3.0), (0, 1, 0), 26),
    ]
    for name, pos, tgt, up, lens in views:
        human.hide_render = (name != 'human_scale')
        cam.data.lens = lens
        cam.matrix_world = look_y_up(pos, tgt, up)
        sc.render.filepath = os.path.join(outdir, name + '.png')
        bpy.ops.render.render(write_still=True)


lib.clear_scene()
craft = lib.Model('mining_corvette')
build_mining_craft(craft)
nv, nt, mn, mx, slots = export_craft(craft, OUT, K=20)
sz = [mx[k] - mn[k] for k in range(3)]
print('CRAFT verts=%d tris=%d file=%d bytes' % (nv, nt, os.path.getsize(OUT)))
print('BOUNDS x=[%.2f, %.2f] (%.2fm) y=[%.2f, %.2f] (%.2fm) z=[%.2f, %.2f] (%.2fm)' % (mn[0], mx[0], sz[0], mn[1], mx[1], sz[1], mn[2], mx[2], sz[2]))
print('SLOTS:', slots)
if prev:
    render_previews(craft, prev)
    print('PREVIEW:', prev)
