# アクアリス号 ヒューマノイドロボット（Tesla Optimus Gen-2/3 流の超滑らかな有機曲面 × ハイSF）
# Blender 5.x Catmull-Clark サブディビジョン曲面 (SUBSURF) による完全ノンボックス造形 → js/humanoid_data.js
#   blender -b --factory-startup --python tools/humanoid/build.py
#
# 座標系（three.js と同じ、単位 m）:
#   +Z: 前面（顔・胸の向き）, +Y: 上, +X: ロボットから見て左（四肢パーツは +X を外側として造形し JS で反転複製）
#   8つの可動部位（head, torso, pelvis, upperArm, forearm, hand, thigh, shin）を各回転支点 (0,0,0) 基準で出力
#   マテリアルスロット: shell(パール白クリアコート外装), carbon(マット黒カーボン内骨格), visor(黒鏡面ガラスバイザー),
#                      accent(役職メタリックアクセント), metal(チタン駆動軸), trim(シャンパンゴールド縁), glow(SF発光)
import sys, os, math, array, base64, json, importlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'furniture'))
import lib
importlib.reload(lib)
import bpy, bmesh
from mathutils import Vector, Matrix
from lib import TAU

OUT = os.path.join(HERE, '..', '..', 'js', 'humanoid_data.js')


# ---------------- Class-A 自動車曲面 / Catmull-Clark 有機造形ヘルパー（箱ゼロ！） ----------------
def _super_xy(a, rx, rzf, rzb, sq=0.0, pinch_f=0.0, pinch_b=0.0):
    """滑らかなスーパー楕円＋解剖学的な胸骨/背骨くぼみプロファイル"""
    ca, sa = math.cos(a), math.sin(a)
    exp = max(0.68, 1.0 - sq * 0.32)
    x = math.copysign(abs(ca) ** exp, ca) * rx
    rz = rzf if sa >= 0.0 else rzb
    z = math.copysign(abs(sa) ** exp, sa) * rz
    if pinch_f > 0.0 and sa > 0.0:
        z -= pinch_f * (sa ** 5)
    if pinch_b > 0.0 and sa < 0.0:
        z += pinch_b * ((-sa) ** 5)
    return x, z


def _make_smooth_mesh(m, bm, slot, sub=2, var=0, clamp_y_min=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = lib._mesh_from_bm(bm, True)
    ob = m.obj(me, slot, var)
    if sub > 0:
        lib.add_subsurf(ob, sub)
    if clamp_y_min is not None:
        lib.bake(ob)
        for v in ob.data.vertices:
            if v.co.y < clamp_y_min:
                v.co.y = clamp_y_min
        ob.data.update()
        for p in ob.data.polygons:
            p.use_smooth = True
    return ob


def organic_loft_y(m, slot, stations, seg=12, sub=2, cap_bot=True, cap_top=True, var=0):
    """Y 軸断面列を全クワッド＋滑らかドーム端面でロフトし、Catmull-Clark Subsurf で完全に滑らかな有機曲面にする。"""
    bm = bmesh.new()
    rings = []

    def add_ring(y, rx, rzf, rzb, ox, oz, sq, pf, pb):
        ring = []
        for k in range(seg):
            a = k / seg * TAU
            sx, sz = _super_xy(a, rx, rzf, rzb, sq, pf, pb)
            ring.append(bm.verts.new((ox + sx, y, oz + sz)))
        rings.append(ring)

    def unpack(st):
        y, rx, rzf, rzb = st[0], st[1], st[2], st[3]
        ox = st[4] if len(st) > 4 else 0.0
        oz = st[5] if len(st) > 5 else 0.0
        sq = st[6] if len(st) > 6 else 0.0
        pf = st[7] if len(st) > 7 else 0.0
        pb = st[8] if len(st) > 8 else 0.0
        return y, rx, rzf, rzb, ox, oz, sq, pf, pb

    if cap_bot:
        y0, rx, rzf, rzb, ox, oz, sq, pf, pb = unpack(stations[0])
        dy = (stations[1][0] - y0) * 0.14 if len(stations) > 1 else 0.006
        add_ring(y0 - dy * 0.45, rx * 0.28, rzf * 0.28, rzb * 0.28, ox, oz, sq * 0.5, 0, 0)
        add_ring(y0 - dy * 0.15, rx * 0.68, rzf * 0.68, rzb * 0.68, ox, oz, sq * 0.8, pf * 0.5, pb * 0.5)

    for st in stations:
        add_ring(*unpack(st))

    if cap_top:
        y1, rx, rzf, rzb, ox, oz, sq, pf, pb = unpack(stations[-1])
        dy = (y1 - stations[-2][0]) * 0.14 if len(stations) > 1 else 0.006
        add_ring(y1 + dy * 0.15, rx * 0.68, rzf * 0.68, rzb * 0.68, ox, oz, sq * 0.8, pf * 0.5, pb * 0.5)
        add_ring(y1 + dy * 0.45, rx * 0.28, rzf * 0.28, rzb * 0.28, ox, oz, sq * 0.5, 0, 0)

    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(seg):
            k1 = (k + 1) % seg
            bm.faces.new([A[k], B[k], B[k1], A[k1]])

    if cap_bot:
        bm.faces.new(rings[0])
    if cap_top:
        bm.faces.new(list(reversed(rings[-1])))

    return _make_smooth_mesh(m, bm, slot, sub=sub, var=var)


def organic_loft_z(m, slot, stations, seg=12, sub=2, var=0, clamp_y_min=None):
    """Z 軸（かかと→つま先など）に沿って全クワッド＋Subsurf で流線型の曲面造形を作る。"""
    bm = bmesh.new()
    rings = []

    def add_ring(z, rx, ryt, ryb, ox, oy, sq):
        ring = []
        exp = max(0.68, 1.0 - sq * 0.30)
        for k in range(seg):
            a = k / seg * TAU
            ca, sa = math.cos(a), math.sin(a)
            sx = math.copysign(abs(ca) ** exp, ca) * rx
            ry = ryt if sa >= 0.0 else ryb
            sy = math.copysign(abs(sa) ** exp, sa) * ry
            ring.append(bm.verts.new((ox + sx, oy + sy, z)))
        rings.append(ring)

    def unpack(st):
        return st[0], st[1], st[2], st[3], st[4], st[5], (st[6] if len(st) > 6 else 0.0)

    z0, rx, ryt, ryb, ox, oy, sq = unpack(stations[0])
    dz0 = (stations[1][0] - z0) * 0.16 if len(stations) > 1 else 0.008
    add_ring(z0 - dz0 * 0.55, rx * 0.26, ryt * 0.30, ryb * 0.30, ox, oy, sq * 0.4)
    add_ring(z0 - dz0 * 0.18, rx * 0.70, ryt * 0.72, ryb * 0.72, ox, oy, sq * 0.7)

    for st in stations:
        add_ring(*unpack(st))

    z1, rx, ryt, ryb, ox, oy, sq = unpack(stations[-1])
    dz1 = (z1 - stations[-2][0]) * 0.16 if len(stations) > 1 else 0.008
    add_ring(z1 + dz1 * 0.18, rx * 0.70, ryt * 0.72, ryb * 0.72, ox, oy, sq * 0.7)
    add_ring(z1 + dz1 * 0.55, rx * 0.26, ryt * 0.30, ryb * 0.30, ox, oy, sq * 0.4)

    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(seg):
            k1 = (k + 1) % seg
            bm.faces.new([A[k], A[k1], B[k1], B[k]])

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return _make_smooth_mesh(m, bm, slot, sub=sub, var=var, clamp_y_min=clamp_y_min)


def organic_shell_arc(m, slot, stations, seg=10, thick=0.008, sub=2, var=0):
    """
    ★ Tesla Optimus 自動車ボディ品質の曲面シェル装甲パネル（全クワッド閉多様体＋Catmull-Clark Subsurf）
    縁がカクッと切れず、実車の外装パネルのように丸く内側に巻き込む超滑らかエッジになる。
    station: (y, rx, rzf, rzb, ox, oz, a0_deg, a1_deg[, sq, pinch_f, pinch_b])
    """
    bm = bmesh.new()
    outer, inner = [], []
    nr = len(stations)
    for i, st in enumerate(stations):
        y, rx, rzf, rzb, ox, oz = st[0], st[1], st[2], st[3], st[4], st[5]
        a0, a1 = math.radians(st[6]), math.radians(st[7])
        sq = st[8] if len(st) > 8 else 0.10
        pf = st[9] if len(st) > 9 else 0.0
        pb = st[10] if len(st) > 10 else 0.0
        v_end = 0.60 if (i == 0 or i == nr - 1) else 1.0
        ro, ri = [], []
        for k in range(seg + 1):
            u = k / seg
            a = a0 + (a1 - a0) * u
            u_end = 0.62 if (k == 0 or k == seg) else 1.0
            th = thick * v_end * u_end
            sx, sz = _super_xy(a, rx, rzf, rzb, sq, pf, pb)
            ix, iz = _super_xy(a, max(0.004, rx - th), max(0.004, rzf - th), max(0.004, rzb - th), sq, pf * 0.7, pb * 0.7)
            ro.append(bm.verts.new((ox + sx, y, oz + sz)))
            ri.append(bm.verts.new((ox + ix, y, oz + iz)))
        outer.append(ro)
        inner.append(ri)

    for i in range(nr - 1):
        for k in range(seg):
            bm.faces.new([outer[i][k], outer[i + 1][k], outer[i + 1][k + 1], outer[i][k + 1]])
            bm.faces.new([inner[i][k], inner[i][k + 1], inner[i + 1][k + 1], inner[i + 1][k]])
    for i in range(nr - 1):
        bm.faces.new([outer[i][0], inner[i][0], inner[i + 1][0], outer[i + 1][0]])
        bm.faces.new([outer[i][seg], outer[i + 1][seg], inner[i + 1][seg], inner[i][seg]])
    for k in range(seg):
        bm.faces.new([outer[0][k], outer[0][k + 1], inner[0][k + 1], inner[0][k]])
        bm.faces.new([outer[nr - 1][k], inner[nr - 1][k], inner[nr - 1][k + 1], outer[nr - 1][k + 1]])

    return _make_smooth_mesh(m, bm, slot, sub=sub, var=var)


def curved_tube(m, slot, pts, radii, seg=7, sub=1, var=0):
    """3D曲線（制御点列 pts）に沿って捻れゼロの平行移動フレームで滑らかな曲面チューブを掃引（Subsurf付き）。"""
    V = [Vector(p) for p in pts]
    n = len(V)
    if n < 2:
        return None
    R = [float(radii)] * n if isinstance(radii, (int, float)) else [float(r) for r in radii]

    T = []
    for i in range(n):
        t = (V[1] - V[0]) if i == 0 else ((V[-1] - V[-2]) if i == n - 1 else (V[i + 1] - V[i - 1]))
        T.append(t.normalized() if t.length > 1e-7 else Vector((0, 1, 0)))

    ref = Vector((1, 0, 0)) if abs(T[0].x) < 0.85 else Vector((0, 0, 1))
    N0 = T[0].cross(ref).normalized()
    B0 = T[0].cross(N0).normalized()
    frames = [(N0, B0)]
    for i in range(1, n):
        q = T[i - 1].rotation_difference(T[i])
        Ni = (q @ frames[-1][0]).normalized()
        Bi = T[i].cross(Ni).normalized()
        Ni = Bi.cross(T[i]).normalized()
        frames.append((Ni, Bi))

    bm = bmesh.new()
    rings = []

    def add_c_ring(center, Nv, Bv, rad):
        ring = []
        for k in range(seg):
            a = k / seg * TAU
            ring.append(bm.verts.new(center + (Nv * math.cos(a) + Bv * math.sin(a)) * rad))
        rings.append(ring)

    add_c_ring(V[0] - T[0] * (R[0] * 0.70), frames[0][0], frames[0][1], R[0] * 0.32)
    add_c_ring(V[0] - T[0] * (R[0] * 0.24), frames[0][0], frames[0][1], R[0] * 0.82)
    for i in range(n):
        add_c_ring(V[i], frames[i][0], frames[i][1], R[i])
    add_c_ring(V[-1] + T[-1] * (R[-1] * 0.24), frames[-1][0], frames[-1][1], R[-1] * 0.82)
    add_c_ring(V[-1] + T[-1] * (R[-1] * 0.70), frames[-1][0], frames[-1][1], R[-1] * 0.32)

    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(seg):
            k1 = (k + 1) % seg
            bm.faces.new([A[k], B[k], B[k1], A[k1]])
    bm.faces.new(rings[0])
    bm.faces.new(list(reversed(rings[-1])))

    return _make_smooth_mesh(m, bm, slot, sub=sub, var=var)


def sphere(m, slot, c, s, seg=16, rings=10, var=0):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    me = lib._mesh_from_bm(bm, True)
    ob = m.obj(me, slot, var)
    lib.transform(ob, Matrix.Translation(Vector(c)) @ Matrix.Diagonal((s[0], s[1], s[2], 1.0)))
    return ob


def torus(m, slot, c, R, r, rot=(0, 0, 0), seg=20, tube=8, var=0):
    bm = bmesh.new()
    rings = []
    for i in range(seg):
        a = i / seg * TAU
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(tube):
            b = j / tube * TAU
            rr = R + r * math.cos(b)
            ring.append(bm.verts.new((rr * ca, rr * sa, r * math.sin(b))))
        rings.append(ring)
    for i in range(seg):
        A, B = rings[i], rings[(i + 1) % seg]
        for j in range(tube):
            j1 = (j + 1) % tube
            bm.faces.new([A[j], B[j], B[j1], A[j1]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = lib._mesh_from_bm(bm, True)
    ob = m.obj(me, slot, var)
    lib.transform(ob, lib.TM(c, rot))
    return ob


def smooth_drum_x(m, slot, c, r, w, seg=14, var=0):
    """X軸に沿った角のない丸みロータリー関節ドラム（Subsurf で滑らか面取り）"""
    bm = bmesh.new()
    hw = w * 0.5
    xs = [
        (-hw,        r * 0.38),
        (-hw * 0.92, r * 0.80),
        (-hw * 0.74, r),
        ( hw * 0.74, r),
        ( hw * 0.92, r * 0.80),
        ( hw,        r * 0.38),
    ]
    rings = []
    for x, rad in xs:
        ring = []
        for k in range(seg):
            a = k / seg * TAU
            ring.append(bm.verts.new((c[0] + x, c[1] + math.cos(a) * rad, c[2] + math.sin(a) * rad)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(seg):
            k1 = (k + 1) % seg
            bm.faces.new([A[k], A[k1], B[k1], B[k]])
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return _make_smooth_mesh(m, bm, slot, sub=1, var=var)


# ================= 1. HEAD（Tesla Optimus Gen-2/3 流の引き締まった首＆シームレス全面黒鏡面バイザー） =================
def build_head():
    m = lib.Model('head')
    m.ao_dist = 0.14
    m.ao_floor = False

    # 自然な人間プロポーションのスリムな首（長すぎず鎖骨〜顎へ綺麗に連続！）
    organic_loft_y(m, 'carbon', [
        (-0.018, 0.052, 0.050, 0.052, 0, -0.003, 0.06),
        ( 0.020, 0.041, 0.042, 0.044, 0, -0.007, 0.05),
        ( 0.058, 0.039, 0.040, 0.043, 0, -0.006, 0.05),
        ( 0.092, 0.044, 0.046, 0.046, 0, -0.002, 0.05),
    ], seg=12, sub=2)
    for y in (0.022, 0.048):
        torus(m, 'metal', (0, y, -0.006), 0.042, 0.0028, (math.pi / 2 + 0.06, 0, 0), seg=20, tube=8)
    for sd in (-1, 1):
        curved_tube(m, 'metal', [
            (sd * 0.052, -0.008,  0.016),
            (sd * 0.043,  0.036,  0.020),
            (sd * 0.033,  0.084,  0.018),
        ], [0.0072, 0.0064, 0.0056], seg=7, sub=1)
        curved_tube(m, 'metal', [
            (sd * 0.040, -0.006, -0.028),
            (sd * 0.035,  0.040, -0.027),
            (sd * 0.028,  0.084, -0.022),
        ], [0.0060, 0.0054, 0.0048], seg=7, sub=1)

    # 頭蓋コア（y = 0.072..0.296: 繊細な顎 → 優雅な頬 → 滑らかな額 → 流麗な後頭部）
    organic_loft_y(m, 'carbon', [
        (0.072, 0.037, 0.065, 0.046, 0,  0.009, 0.08),
        (0.104, 0.060, 0.086, 0.072, 0,  0.006, 0.06),
        (0.146, 0.076, 0.096, 0.094, 0,  0.000, 0.04),
        (0.194, 0.080, 0.096, 0.106, 0, -0.005, 0.02),
        (0.242, 0.072, 0.084, 0.100, 0, -0.009, 0.00),
        (0.278, 0.049, 0.057, 0.070, 0, -0.011, 0.00),
        (0.296, 0.022, 0.026, 0.030, 0, -0.011, 0.00),
    ], seg=12, sub=2)

    # ★ パール白の連続流線型ヘルメットカウル（側頭部〜後頭部〜頭頂を切れ目なく包み込む！）
    organic_shell_arc(m, 'shell', [
        (0.092, 0.060, 0.078, 0.076, 0,  0.003, 162, 378, 0.05),
        (0.134, 0.080, 0.095, 0.098, 0, -0.001, 152, 388, 0.04),
        (0.184, 0.086, 0.099, 0.112, 0, -0.005, 148, 392, 0.02),
        (0.230, 0.082, 0.095, 0.111, 0, -0.008, 144, 396, 0.00),
        (0.268, 0.065, 0.075, 0.092, 0, -0.010, 136, 404, 0.00),
        (0.290, 0.038, 0.044, 0.054, 0, -0.011, 126, 414, 0.00),
    ], seg=12, thick=0.008, sub=2)

    # 頭頂〜額の流麗な一体クラウンドーム
    organic_loft_y(m, 'shell', [
        (0.228, 0.082, 0.094, 0.111, 0, -0.008, 0.02),
        (0.260, 0.070, 0.081, 0.098, 0, -0.010, 0.00),
        (0.285, 0.047, 0.055, 0.066, 0, -0.011, 0.00),
        (0.300, 0.020, 0.024, 0.028, 0, -0.011, 0.00),
    ], seg=12, sub=2)

    # 頭頂センターにフラッシュ密着する極細SF発光ライン
    curved_tube(m, 'glow', [
        (0, 0.274,  0.055),
        (0, 0.301,  0.016),
        (0, 0.303, -0.024),
        (0, 0.285, -0.068),
    ], [0.0020, 0.0028, 0.0026, 0.0018], seg=6, sub=1)

    # ★ シグネチャー: フルフェイス黒鏡面ガラスバイザー（顎から額へ完全にシームレスに湾曲！）
    organic_shell_arc(m, 'visor', [
        (0.072, 0.039, 0.072, 0.042, 0,  0.010, 26, 154, 0.06),
        (0.106, 0.064, 0.092, 0.062, 0,  0.007, 16, 164, 0.05),
        (0.150, 0.080, 0.102, 0.080, 0,  0.002, 12, 168, 0.03),
        (0.194, 0.083, 0.102, 0.084, 0, -0.002, 14, 166, 0.02),
        (0.231, 0.076, 0.093, 0.078, 0, -0.005, 22, 158, 0.00),
    ], seg=12, thick=0.0065, sub=2)

    # ★ バイザー曲面へ100%フラッシュ密着させたSFサイバーオプティクス（横顔でも一切出っ張らない！）
    # バイザーの y=0.174 付近の曲面に完全に沿った極薄シェル光帯＋繊細なアーモンド双眸
    organic_shell_arc(m, 'glow', [
        (0.172, 0.0825, 0.1016, 0.082, 0, 0.000, 56, 124, 0.025),
        (0.175, 0.0830, 0.1022, 0.082, 0, 0.000, 52, 128, 0.025),
        (0.178, 0.0825, 0.1016, 0.082, 0, 0.000, 56, 124, 0.025),
    ], seg=10, thick=0.003, sub=1)
    for sd in (-1, 1):
        a0_e = 62 if sd > 0 else 101
        a1_e = 79 if sd > 0 else 118
        organic_shell_arc(m, 'glow', [
            (0.170, 0.0830, 0.1018, 0.082, 0, 0.000, a0_e + 3, a1_e - 3, 0.025),
            (0.175, 0.0838, 0.1028, 0.082, 0, 0.000, a0_e,     a1_e,     0.025),
            (0.180, 0.0830, 0.1018, 0.082, 0, 0.000, a0_e + 3, a1_e - 3, 0.025),
        ], seg=6, thick=0.003, sub=1)
        # こめかみのフラッシュ・ティアドロップ音響ポッド
        smooth_drum_x(m, 'carbon', (sd * 0.083, 0.174, -0.008), 0.025, 0.011, seg=14)
        smooth_drum_x(m, 'metal',  (sd * 0.086, 0.174, -0.008), 0.018, 0.007, seg=14)
        torus(m, 'trim', (sd * 0.089, 0.174, -0.008), 0.019, 0.0024, (0, math.pi / 2, 0), seg=18, tube=7)
        sphere(m, 'glow', (sd * 0.091, 0.174, -0.008), (0.003, 0.007, 0.007), seg=10, rings=8)
        curved_tube(m, 'accent', [
            (sd * 0.085, 0.194,  0.006),
            (sd * 0.087, 0.198, -0.032),
            (sd * 0.074, 0.190, -0.078),
        ], [0.0036, 0.0046, 0.0024], seg=6, sub=1)
    return m


# ================= 2. TORSO（Tesla Optimus 流のシームレス一体曲面チェスト＋優雅な肩〜鎖骨ライン） =================
def build_torso():
    m = lib.Model('torso')
    m.ao_dist = 0.18
    m.ao_floor = False

    # 黒カーボン体幹コア（人間と同じ滑らかS字カーブ: スリムな腰 → 引き締まった肋骨 → 肩〜僧帽筋へ連続！）
    organic_loft_y(m, 'carbon', [
        (-0.012, 0.114, 0.080, 0.084, 0, -0.002, 0.10, 0.000, 0.004),
        ( 0.070, 0.107, 0.078, 0.082, 0, -0.003, 0.12, 0.000, 0.006),
        ( 0.158, 0.124, 0.090, 0.090, 0,  0.002, 0.14, 0.002, 0.007),
        ( 0.260, 0.160, 0.110, 0.104, 0,  0.007, 0.15, 0.004, 0.008),
        ( 0.372, 0.188, 0.118, 0.112, 0,  0.005, 0.15, 0.006, 0.009),
        ( 0.458, 0.172, 0.096, 0.100, 0, -0.002, 0.12, 0.003, 0.005),
        ( 0.514, 0.074, 0.062, 0.066, 0, -0.005, 0.06, 0.000, 0.000),
    ], seg=14, sub=2)

    # 腹部のフラッシュ曲面フレックスライン（横から見ても出っ張らない上品なエラストマー肋カーブ！）
    for idx, y in enumerate((0.078, 0.132, 0.186)):
        rx = 0.111 + idx * 0.012
        rzf = 0.081 + idx * 0.009
        oz = -0.002 + idx * 0.004
        organic_shell_arc(m, 'carbon', [
            (y - 0.016, rx, rzf,        0.078, 0, oz, 38, 142, 0.12),
            (y,         rx + 0.002, rzf + 0.004, 0.080, 0, oz, 34, 146, 0.12),
            (y + 0.016, rx, rzf,        0.078, 0, oz, 38, 142, 0.12),
        ], seg=8, thick=0.0045, sub=1)
        tpts = []
        for k in range(7):
            a = math.radians(52 + k * (76 / 6))
            sx, sz = _super_xy(a, rx + 0.0025, rzf + 0.0048, 0.08, 0.12)
            tpts.append((sx, y, oz + sz))
        curved_tube(m, 'trim', tpts, 0.0018, seg=6, sub=1)

    # わき腹の優美な曲面チタン油圧ピストン
    for sd in (-1, 1):
        curved_tube(m, 'metal', [
            (sd * 0.096, 0.015,  0.044),
            (sd * 0.106, 0.115,  0.056),
            (sd * 0.126, 0.222,  0.062),
        ], [0.0078, 0.0072, 0.0066], seg=7, sub=1)
        curved_tube(m, 'metal', [
            (sd * 0.090, 0.018, -0.052),
            (sd * 0.102, 0.120, -0.058),
            (sd * 0.122, 0.228, -0.062),
        ], [0.0074, 0.0068, 0.0062], seg=7, sub=1)

    # ★★★ シグネチャー: 一体造形パール白「Tesla Optimus」流麗ブレストプレート（肩口まで滑らかに連続！） ★★★
    organic_shell_arc(m, 'shell', [
        (0.214, 0.148, 0.112, 0.100, 0,  0.005, 58, 122, 0.14, 0.003, 0),
        (0.268, 0.178, 0.128, 0.110, 0,  0.008, 24, 156, 0.15, 0.005, 0),
        (0.348, 0.200, 0.136, 0.116, 0,  0.009, 10, 170, 0.16, 0.007, 0),
        (0.428, 0.198, 0.124, 0.110, 0,  0.004, 10, 170, 0.14, 0.005, 0),
        (0.474, 0.168, 0.102, 0.096, 0, -0.001, 18, 162, 0.10, 0.002, 0),
        (0.504, 0.102, 0.076, 0.080, 0, -0.005, 32, 148, 0.06, 0.000, 0),
    ], seg=14, thick=0.0105, sub=2)

    # 背面: 肩甲骨〜背中を流麗に包む一体パール白カウル
    organic_shell_arc(m, 'shell', [
        (0.210, 0.146, 0.102, 0.112, 0,  0.000, 232, 308, 0.12, 0, 0.005),
        (0.298, 0.184, 0.114, 0.126, 0, -0.002, 202, 338, 0.14, 0, 0.009),
        (0.402, 0.198, 0.116, 0.128, 0, -0.004, 194, 346, 0.14, 0, 0.010),
        (0.476, 0.162, 0.092, 0.108, 0, -0.006, 204, 336, 0.10, 0, 0.005),
    ], seg=14, thick=0.0105, sub=2)

    # 背骨の滑らか流線型チタン脊椎ノード
    for idx, y in enumerate((0.12, 0.18, 0.24, 0.30, 0.36, 0.42)):
        z_sp = -0.090 - 0.026 * math.sin(idx / 5 * math.pi)
        sphere(m, 'metal', (0, y, z_sp), (0.016, 0.020, 0.013), seg=12, rings=8)

    # ★ 胸部曲面へ厳密にフラッシュ密着させたSF発光Vシェブロン＆流麗ティアドロップ・プラズマコア！
    sphere(m, 'carbon', (0, 0.354, 0.127), (0.028, 0.036, 0.014), seg=16, rings=10)
    sphere(m, 'glow',   (0, 0.355, 0.135), (0.015, 0.022, 0.008), seg=14, rings=10)
    torus(m,  'trim',   (0, 0.355, 0.133), 0.023, 0.0030, (-0.12, 0, 0), seg=20, tube=8)

    # 胸板の exact 表面座標に沿う曲線関数（浮き・突き出しゼロ！）
    chest_profile = [
        (0.268, 0.178, 0.128, 0.008, 0.15, 0.005),
        (0.348, 0.200, 0.136, 0.009, 0.16, 0.007),
        (0.428, 0.198, 0.124, 0.004, 0.14, 0.005),
        (0.474, 0.168, 0.102, -0.001, 0.10, 0.002),
    ]
    def chest_pt(y, a_deg, dr=0.0012):
        # chest_profile を線形補間して胸板の正確な曲面上の点を返す
        for j in range(len(chest_profile) - 1):
            p0, p1 = chest_profile[j], chest_profile[j + 1]
            if p0[0] <= y <= p1[0] or j == len(chest_profile) - 2:
                t = max(0.0, min(1.0, (y - p0[0]) / max(1e-5, p1[0] - p0[0])))
                rx  = p0[1] + (p1[1] - p0[1]) * t + dr
                rzf = p0[2] + (p1[2] - p0[2]) * t + dr
                oz  = p0[3] + (p1[3] - p0[3]) * t
                sq  = p0[4] + (p1[4] - p0[4]) * t
                pf  = p0[5] + (p1[5] - p0[5]) * t
                sx, sz = _super_xy(math.radians(a_deg), rx, rzf, rzf, sq, pf, 0)
                return (sx, y, oz + sz)
        return (0, y, 0.13)

    for sd in (-1, 1):
        # 胸部曲面を寸分違わず滑らかに這うSF発光Vアーク
        v_pts = [
            chest_pt(0.312, 90 - sd * 10, 0.0008),
            chest_pt(0.354, 90 - sd * 24, 0.0010),
            chest_pt(0.398, 90 - sd * 42, 0.0008),
            chest_pt(0.436, 90 - sd * 58, 0.0004),
        ]
        curved_tube(m, 'glow', v_pts, [0.0026, 0.0038, 0.0034, 0.0022], seg=6, sub=1)

        # 鎖骨の縁に沿う極細・流線型の役職アクセント翼（絆創膏のような丸塊ではなく洗練されたライン！）
        a0_ac = 24 if sd > 0 else 128
        a1_ac = 52 if sd > 0 else 156
        organic_shell_arc(m, 'accent', [
            (0.440, 0.194, 0.121, 0.106, 0,  0.003, a0_ac + 6, a1_ac - 6, 0.13),
            (0.464, 0.178, 0.109, 0.100, 0,  0.000, a0_ac,     a1_ac,     0.11),
            (0.484, 0.148, 0.094, 0.090, 0, -0.003, a0_ac + 8, a1_ac - 8, 0.09),
        ], seg=8, thick=0.0045, sub=1)

        # わき腹の流線型役職アクセント
        a0_fl = -16 if sd > 0 else 164
        a1_fl =  16 if sd > 0 else 196
        organic_shell_arc(m, 'accent', [
            (0.248, 0.165, 0.110, 0.105, 0, 0.003, a0_fl + 5, a1_fl - 5, 0.12),
            (0.314, 0.188, 0.120, 0.114, 0, 0.004, a0_fl,     a1_fl,     0.14),
            (0.378, 0.190, 0.120, 0.114, 0, 0.002, a0_fl + 5, a1_fl - 5, 0.12),
        ], seg=6, thick=0.005, sub=1)

        # 背中の繊細な曲面発光ライン
        curved_tube(m, 'glow', [
            (sd * 0.032, 0.242, -0.115),
            (sd * 0.052, 0.340, -0.130),
            (sd * 0.064, 0.432, -0.118),
        ], [0.0026, 0.0036, 0.0024], seg=6, sub=1)

    # 襟元の流麗なロープロファイル曲面カラー（首へ美しく連続）
    organic_shell_arc(m, 'accent', [
        (0.486, 0.090, 0.076, 0.084, 0, -0.005, 178, 362, 0.06),
        (0.506, 0.084, 0.072, 0.086, 0, -0.008, 172, 368, 0.05),
        (0.522, 0.078, 0.068, 0.084, 0, -0.011, 182, 358, 0.04),
    ], seg=10, thick=0.006, sub=1)
    torus(m, 'trim', (0, 0.503, -0.004), 0.077, 0.0038, (math.pi / 2 + 0.14, 0, 0), seg=20, tube=8)

    # 左右のシームレス肩ソケット（x = ±0.215, y = 0.435）
    for sd in (-1, 1):
        smooth_drum_x(m, 'carbon', (sd * 0.194, 0.435, 0), 0.054, 0.048, seg=14)
        sphere(m, 'metal', (sd * 0.212, 0.435, 0), (0.045, 0.045, 0.045), seg=16, rings=10)
        torus(m,  'trim',  (sd * 0.199, 0.435, 0), 0.051, 0.0032, (0, math.pi / 2, 0), seg=18, tube=7)
    return m


# ================= 3. PELVIS（滑らか流線型の骨盤・シームレス股関節ソケット） =================
def build_pelvis():
    m = lib.Model('pelvis')
    m.ao_dist = 0.14
    m.ao_floor = False

    organic_loft_y(m, 'carbon', [
        (-0.112, 0.054, 0.068, 0.074, 0,  0.000, 0.10),
        (-0.060, 0.130, 0.092, 0.100, 0, -0.002, 0.12),
        ( 0.008, 0.142, 0.095, 0.101, 0, -0.002, 0.12),
        ( 0.054, 0.118, 0.082, 0.086, 0, -0.003, 0.10),
    ], seg=12, sub=2)

    organic_shell_arc(m, 'shell', [
        (-0.100, 0.064, 0.077, 0.077, 0,  0.002, 54, 126, 0.10),
        (-0.032, 0.140, 0.103, 0.101, 0,  0.002, 24, 156, 0.12),
        ( 0.034, 0.134, 0.096, 0.095, 0,  0.000, 30, 150, 0.10),
    ], seg=12, thick=0.009, sub=2)
    organic_shell_arc(m, 'shell', [
        (-0.094, 0.074, 0.080, 0.086, 0, -0.002, 234, 306, 0.10),
        (-0.026, 0.142, 0.100, 0.110, 0, -0.004, 204, 336, 0.12, 0, 0.006),
        ( 0.036, 0.132, 0.092, 0.100, 0, -0.002, 212, 328, 0.10, 0, 0.004),
    ], seg=12, thick=0.009, sub=2)

    organic_loft_y(m, 'accent', [
        (0.026, 0.136, 0.097, 0.100, 0, -0.002, 0.12),
        (0.040, 0.138, 0.099, 0.102, 0, -0.002, 0.12),
        (0.052, 0.126, 0.090, 0.093, 0, -0.002, 0.10),
    ], seg=14, sub=1)
    sphere(m, 'trim', (0, 0.038, 0.098), (0.030, 0.013, 0.010), seg=14, rings=8)
    sphere(m, 'glow', (0, 0.038, 0.105), (0.016, 0.006, 0.0045), seg=12, rings=8)

    # 股関節を黒カーボン＋控えめチタンで滑らかに接続（球が浮き出ないように一体化！）
    for sd in (-1, 1):
        sphere(m, 'carbon', (sd * 0.108, -0.055, 0), (0.054, 0.054, 0.054), seg=16, rings=10)
        torus(m,  'metal',  (sd * 0.092, -0.055, 0), 0.048, 0.006, (0, math.pi / 2, 0), seg=16, tube=8)
    return m


# ================= 4. UPPER ARM（+X が外側。胸〜肩〜上腕へ吸い付くような流麗デルトイド） =================
def build_upper_arm():
    m = lib.Model('upperArm')
    m.ao_dist = 0.14
    m.ao_floor = False

    sphere(m, 'carbon', (0, 0, 0), (0.052, 0.052, 0.052), seg=16, rings=10)

    # ★ 肩上面まで優雅に回り込む Tesla Optimus デルトイドシェル（肩の隙間を綺麗にカバー！）
    organic_shell_arc(m, 'shell', [
        (-0.118, 0.050, 0.048, 0.048,  0.005, 0, -56, 56, 0.06),
        (-0.062, 0.063, 0.060, 0.060,  0.006, 0, -82, 82, 0.08),
        ( 0.002, 0.066, 0.062, 0.062,  0.003, 0, -90, 90, 0.06),
        ( 0.048, 0.054, 0.050, 0.050, -0.010, 0, -82, 82, 0.04),
        ( 0.064, 0.030, 0.028, 0.028, -0.024, 0, -60, 60, 0.00),
    ], seg=10, thick=0.008, sub=2)

    # 肩の極細・流線型役職アクセント＆曲線発光スリット
    organic_shell_arc(m, 'accent', [
        (-0.054, 0.066, 0.061, 0.061, 0.006, 0, -40, 40, 0.06),
        (-0.024, 0.068, 0.063, 0.063, 0.005, 0, -48, 48, 0.06),
        ( 0.002, 0.066, 0.061, 0.061, 0.004, 0, -38, 38, 0.06),
    ], seg=8, thick=0.004, sub=1)
    curved_tube(m, 'glow', [
        (0.062,  0.014, 0.020),
        (0.068, -0.036, 0.020),
        (0.056, -0.094, 0.014),
    ], [0.0020, 0.0032, 0.0018], seg=6, sub=1)

    # 上腕の有機的カーボン骨格＋滑らかバイセップカウル
    organic_loft_y(m, 'carbon', [
        (-0.268, 0.034, 0.035, 0.034, 0,  0.000, 0.06),
        (-0.205, 0.039, 0.042, 0.040, 0,  0.002, 0.08),
        (-0.135, 0.043, 0.047, 0.044, 0,  0.002, 0.08),
        (-0.055, 0.042, 0.044, 0.042, 0,  0.000, 0.06),
    ], seg=12, sub=2)
    organic_shell_arc(m, 'shell', [
        (-0.244, 0.040, 0.043, 0.041, 0.002, 0.001, -96,  96, 0.08),
        (-0.180, 0.050, 0.054, 0.050, 0.003, 0.002, -118, 118, 0.08),
        (-0.125, 0.048, 0.052, 0.048, 0.003, 0.002, -112, 112, 0.08),
        (-0.094, 0.042, 0.044, 0.042, 0.002, 0.001, -86,  86, 0.06),
    ], seg=10, thick=0.0075, sub=2)

    curved_tube(m, 'metal', [
        (-0.036, -0.082, 0.012),
        (-0.039, -0.170, 0.012),
        (-0.032, -0.256, 0.008),
    ], [0.0058, 0.0054, 0.0048], seg=6, sub=1)
    smooth_drum_x(m, 'carbon', (0, -0.275, 0), 0.038, 0.062, seg=14)
    smooth_drum_x(m, 'metal',  (0, -0.275, 0), 0.026, 0.072, seg=14)
    torus(m, 'trim', (0.034, -0.275, 0), 0.026, 0.0028, (0, math.pi / 2, 0), seg=18, tube=7)
    return m


# ================= 5. FOREARM（優美に絞り込まれる前腕カウル＋繊細発光リストリング） =================
def build_forearm():
    m = lib.Model('forearm')
    m.ao_dist = 0.12
    m.ao_floor = False

    organic_loft_y(m, 'carbon', [
        (-0.250, 0.023, 0.022, 0.022, 0,  0.000, 0.08),
        (-0.185, 0.029, 0.030, 0.030, 0,  0.001, 0.08),
        (-0.105, 0.036, 0.039, 0.038, 0,  0.002, 0.08),
        (-0.028, 0.036, 0.038, 0.038, 0,  0.000, 0.06),
    ], seg=12, sub=2)

    organic_shell_arc(m, 'shell', [
        (-0.228, 0.030, 0.029, 0.029, 0.001, 0.000, -108, 108, 0.08),
        (-0.165, 0.039, 0.041, 0.040, 0.002, 0.001, -126, 126, 0.08),
        (-0.088, 0.046, 0.049, 0.048, 0.002, 0.002, -128, 128, 0.08),
        (-0.036, 0.042, 0.045, 0.044, 0.002, 0.001, -102, 102, 0.06),
    ], seg=10, thick=0.0075, sub=2)

    curved_tube(m, 'accent', [
        (0.043, -0.054, 0.007),
        (0.043, -0.125, 0.007),
        (0.031, -0.212, 0.005),
    ], [0.0040, 0.0054, 0.0034], seg=6, sub=1)
    curved_tube(m, 'glow', [
        (0.045, -0.064, 0.010),
        (0.046, -0.128, 0.010),
        (0.033, -0.206, 0.008),
    ], [0.0018, 0.0028, 0.0018], seg=6, sub=1)

    for sz in (-1, 1):
        curved_tube(m, 'metal', [
            (-0.028, -0.048, sz * 0.013),
            (-0.028, -0.140, sz * 0.012),
            (-0.020, -0.242, sz * 0.009),
        ], [0.0044, 0.0042, 0.0038], seg=6, sub=1)

    torus(m, 'glow', (0, -0.234, 0), 0.030, 0.0030, (math.pi / 2, 0, 0), seg=20, tube=7)
    torus(m, 'trim', (0, -0.244, 0), 0.028, 0.0025, (math.pi / 2, 0, 0), seg=20, tube=7)
    return m


# ================= 6. HAND（箱ゼロ！ Tesla Optimus Gen-2 流の有機曲面5本指ハンド） =================
def build_hand():
    m = lib.Model('hand')
    m.ao_dist = 0.08
    m.ao_floor = False

    sphere(m, 'metal', (0, 0, 0), (0.022, 0.022, 0.022), seg=12, rings=8)

    organic_loft_y(m, 'carbon', [
        (-0.084, 0.013, 0.035, 0.034, -0.001, 0.002, 0.14),
        (-0.056, 0.016, 0.038, 0.036,  0.000, 0.002, 0.14),
        (-0.026, 0.015, 0.032, 0.030,  0.000, 0.001, 0.10),
        (-0.008, 0.014, 0.022, 0.022,  0.000, 0.000, 0.06),
    ], seg=10, sub=2)

    organic_shell_arc(m, 'shell', [
        (-0.080, 0.018, 0.034, 0.033, 0.002, 0.002, -72, 72, 0.10),
        (-0.052, 0.021, 0.038, 0.036, 0.003, 0.002, -80, 80, 0.10),
        (-0.022, 0.019, 0.030, 0.028, 0.002, 0.001, -68, 68, 0.08),
    ], seg=8, thick=0.005, sub=1)
    sphere(m, 'glow', (0.021, -0.048, 0.002), (0.0032, 0.010, 0.0085), seg=10, rings=8)

    for fz, fl in ((0.025, 0.062), (0.008, 0.068), (-0.009, 0.064), (-0.025, 0.052)):
        curved_tube(m, 'shell', [
            ( 0.005, -0.080, fz),
            ( 0.003, -0.080 - fl * 0.42, fz),
            (-0.004, -0.080 - fl * 0.72, fz),
        ], [0.0064, 0.0058, 0.0052], seg=6, sub=1)
        curved_tube(m, 'carbon', [
            (-0.003, -0.080 - fl * 0.66, fz),
            (-0.012, -0.080 - fl * 0.96, fz),
        ], [0.0052, 0.0042], seg=6, sub=1)
    curved_tube(m, 'shell', [
        (-0.003, -0.040, 0.034),
        (-0.009, -0.062, 0.048),
        (-0.015, -0.078, 0.051),
    ], [0.0074, 0.0068, 0.0060], seg=6, sub=1)
    curved_tube(m, 'carbon', [
        (-0.014, -0.074, 0.050),
        (-0.021, -0.095, 0.044),
    ], [0.0058, 0.0046], seg=6, sub=1)
    return m


# ================= 7. THIGH（腰から切れ目なく流れるアスリート有機曲線太もも＋丸み膝パテラ） =================
def build_thigh():
    m = lib.Model('thigh')
    m.ao_dist = 0.16
    m.ao_floor = False

    organic_loft_y(m, 'carbon', [
        (-0.405, 0.044, 0.048, 0.046, 0.000, -0.003, 0.08),
        (-0.310, 0.055, 0.063, 0.059, 0.002,  0.002, 0.10),
        (-0.185, 0.066, 0.075, 0.069, 0.003,  0.005, 0.10),
        (-0.055, 0.069, 0.076, 0.073, 0.002,  0.002, 0.10),
        (-0.005, 0.058, 0.062, 0.062, 0.000,  0.000, 0.06),
    ], seg=12, sub=2)

    # 股関節外側の隙間をなくすよう上部まで優雅にカーブさせたパール白太ももカウル！
    organic_shell_arc(m, 'shell', [
        (-0.376, 0.052, 0.058, 0.052, 0.003, 0.002, -92,  104, 0.08),
        (-0.280, 0.065, 0.074, 0.066, 0.005, 0.005, -118, 128, 0.10),
        (-0.160, 0.076, 0.086, 0.076, 0.006, 0.007, -124, 134, 0.10),
        (-0.042, 0.076, 0.084, 0.076, 0.004, 0.004, -110, 120, 0.08),
        (-0.006, 0.062, 0.066, 0.062, 0.001, 0.001, -76,  86,  0.06),
    ], seg=12, thick=0.0095, sub=2)

    # 外側の流線型スピアアクセント曲面＆脚カーブに沿う発光エネルギーライン
    organic_shell_arc(m, 'accent', [
        (-0.315, 0.064, 0.068, 0.064, 0.005, 0.004, -10, 14, 0.08),
        (-0.190, 0.078, 0.082, 0.076, 0.007, 0.006, -20, 26, 0.08),
        (-0.082, 0.077, 0.081, 0.075, 0.006, 0.005, -10, 14, 0.08),
    ], seg=6, thick=0.0045, sub=1)
    curved_tube(m, 'glow', [
        (0.080, -0.095, 0.017),
        (0.084, -0.190, 0.019),
        (0.073, -0.300, 0.014),
        (0.059, -0.365, 0.010),
    ], [0.0022, 0.0034, 0.0030, 0.0018], seg=6, sub=1)

    curved_tube(m, 'metal', [
        (-0.046, -0.076, 0.018),
        (-0.050, -0.220, 0.018),
        (-0.040, -0.368, 0.012),
    ], [0.0076, 0.0070, 0.0064], seg=6, sub=1)

    smooth_drum_x(m, 'carbon', (0, -0.415, -0.004), 0.048, 0.082, seg=14)
    smooth_drum_x(m, 'metal',  (0, -0.415, -0.004), 0.032, 0.092, seg=14)
    torus(m, 'trim', (0.044, -0.415, -0.004), 0.032, 0.0034, (0, math.pi / 2, 0), seg=18, tube=7)
    organic_shell_arc(m, 'shell', [
        (-0.448, 0.036, 0.056, 0.040, 0,  0.006, 56, 124, 0.08),
        (-0.412, 0.048, 0.068, 0.044, 0,  0.008, 42, 138, 0.08),
        (-0.372, 0.042, 0.062, 0.042, 0,  0.006, 52, 128, 0.08),
    ], seg=8, thick=0.009, sub=2)
    return m


# ================= 8. SHIN（オプティマス流の優美なふくらはぎSカーブ＋箱ゼロ流線型未来ブーツ） =================
def build_shin():
    m = lib.Model('shin')
    m.ao_dist = 0.16
    m.ao_floor = True

    organic_loft_y(m, 'carbon', [
        (-0.414, 0.030, 0.034, 0.036, 0.000, -0.004, 0.06),
        (-0.320, 0.038, 0.044, 0.048, 0.001, -0.006, 0.08),
        (-0.205, 0.048, 0.054, 0.064, 0.002, -0.008, 0.10),
        (-0.115, 0.051, 0.056, 0.068, 0.002, -0.006, 0.10),
        (-0.035, 0.044, 0.048, 0.050, 0.000, -0.002, 0.08),
    ], seg=12, sub=2)

    organic_shell_arc(m, 'shell', [
        (-0.376, 0.038, 0.044, 0.042, 0.002,  0.001, -84,  126, 0.08),
        (-0.275, 0.050, 0.058, 0.062, 0.003, -0.004, -106, 148, 0.10),
        (-0.155, 0.060, 0.067, 0.078, 0.003, -0.006, -112, 154, 0.10),
        (-0.072, 0.058, 0.064, 0.068, 0.002, -0.003, -104, 144, 0.08),
        (-0.034, 0.048, 0.054, 0.050, 0.001,  0.000, -76,  112, 0.06),
    ], seg=12, thick=0.009, sub=2)

    # すね前面の細身スピア型アクセント（スマートに先細り！）
    organic_shell_arc(m, 'accent', [
        (-0.295, 0.047, 0.059, 0.049, 0.002, 0.000, 82,  98, 0.08),
        (-0.180, 0.058, 0.069, 0.056, 0.003, 0.000, 72, 108, 0.08),
        (-0.082, 0.056, 0.065, 0.054, 0.002, 0.000, 82,  98, 0.08),
    ], seg=6, thick=0.0042, sub=1)
    curved_tube(m, 'glow', [
        (0.056, -0.085, 0.012),
        (0.061, -0.175, 0.010),
        (0.050, -0.285, 0.009),
        (0.040, -0.362, 0.008),
    ], [0.0020, 0.0032, 0.0028, 0.0018], seg=6, sub=1)

    for sd in (-1, 1):
        curved_tube(m, 'metal', [
            (sd * 0.022, -0.175, -0.058),
            (sd * 0.021, -0.295, -0.052),
            (sd * 0.019, -0.410, -0.040),
        ], [0.0066, 0.0062, 0.0056], seg=6, sub=1)

    smooth_drum_x(m, 'metal', (0, -0.415, -0.004), 0.030, 0.070, seg=14)

    # ★ 箱ゼロ！ Tesla Optimus Gen-2 流の完全有機・流線型未来ブーツ（底面 y = -0.470 厳密接地！）
    organic_loft_z(m, 'carbon', [
        (-0.078, 0.034, 0.020, 0.015, 0, -0.455, 0.14),
        (-0.042, 0.043, 0.025, 0.016, 0, -0.454, 0.18),
        ( 0.012, 0.040, 0.024, 0.013, 0, -0.452, 0.16),
        ( 0.066, 0.046, 0.022, 0.016, 0, -0.454, 0.18),
        ( 0.118, 0.045, 0.017, 0.015, 0, -0.455, 0.14),
        ( 0.146, 0.030, 0.011, 0.011, 0, -0.458, 0.08),
    ], seg=12, sub=2, clamp_y_min=-0.470)

    organic_loft_z(m, 'shell', [
        (-0.066, 0.038, 0.024, 0.012, 0, -0.436, 0.14),
        (-0.020, 0.044, 0.032, 0.014, 0, -0.430, 0.16),
        ( 0.034, 0.044, 0.026, 0.014, 0, -0.434, 0.16),
        ( 0.082, 0.045, 0.020, 0.012, 0, -0.440, 0.16),
        ( 0.128, 0.038, 0.013, 0.010, 0, -0.447, 0.12),
        ( 0.148, 0.024, 0.008, 0.008, 0, -0.454, 0.06),
    ], seg=12, sub=2, clamp_y_min=-0.468)

    curved_tube(m, 'trim', [
        (-0.045, -0.446, 0.064),
        (-0.024, -0.427, 0.072),
        ( 0.000, -0.422, 0.076),
        ( 0.024, -0.427, 0.072),
        ( 0.045, -0.446, 0.064),
    ], 0.0030, seg=6, sub=1)
    curved_tube(m, 'glow', [
        (-0.024, -0.442, -0.074),
        ( 0.000, -0.440, -0.082),
        ( 0.024, -0.442, -0.074),
    ], [0.0020, 0.0030, 0.0020], seg=6, sub=1)
    return m


# ================= エクスポート（js/humanoid_data.js） =================
def export_humanoid(models, path, K=16):
    data = {}
    stats = []
    for m in models:
        P, N, S, Vr, I, slots = lib.gather(m)
        if not P:
            continue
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
        data[m.name] = {
            'b': [round(v, 5) for v in mn + mx], 'sc': [float('%.9g' % v) for v in sc], 'slots': slots,
            'p': b64(qp), 'n': b64(qn), 's': b64(qs), 'o': b64(qa), 'i': b64(qi), 'i32': 1 if big else 0,
        }
        stats.append((m.name, len(P), len(I)))
    with open(path, 'w') as f:
        f.write('// 自動生成: Tesla Optimus Gen-2/3 流 超滑らか有機曲面×ハイSF ヒューマノイド（Blender Subsurf 生成）\n')
        f.write('window.COL_HUMANOID_DATA = ')
        f.write(json.dumps(data, separators=(',', ':'), ensure_ascii=False))
        f.write(';\n')
    return stats


def main():
    lib.clear_scene()
    models = [
        build_head(),
        build_torso(),
        build_pelvis(),
        build_upper_arm(),
        build_forearm(),
        build_hand(),
        build_thigh(),
        build_shin(),
    ]
    stats = export_humanoid(models, OUT, K=16)
    tot_v = sum(s[1] for s in stats)
    tot_t = sum(s[2] for s in stats)
    sz = os.path.getsize(OUT)
    for nm, nv, nt in stats:
        print(f'  {nm:10s}: {nv:5d} verts / {nt:5d} tris')
    print(f'EXPORTED {OUT}: {tot_v} verts, {tot_t} tris ({sz/1024:.1f} KB)')


if __name__ == '__main__':
    main()
