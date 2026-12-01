# 台所・浴室・飾り・ピアノ・暖炉
import math, random
import lib
from lib import box, soft, cyl, sphere, lathe, tube, ring, prism, leaf, TAU, TM


def basin(m, slot, c, w, d, depth, t=0.012):
    """上の開いた箱（流しの鉢）。c は上の縁の中心"""
    x, y, z = c
    box(m, slot, (x, y - depth + t / 2, z), (w, t, d), 0.004)
    for sx in (-1, 1):
        box(m, slot, (x + sx * (w / 2 - t / 2), y - depth / 2, z), (t, depth, d), 0.004)
        box(m, slot, (x, y - depth / 2, z + sx * (d / 2 - t / 2)), (w, depth, t), 0.004)


def shaker(m, slot, c, w, h, handle='metal', hside=0, hy=None, horiz=False):
    """枠のある扉（+z を向く）。c は扉の中心。hside: 取っ手の側 (-1 左, 1 右, 0 上の真ん中)"""
    x, y, z = c
    box(m, slot, (x, y, z), (w, h, 0.018), 0.003)
    f = min(0.065, w * 0.18)
    for sx in (-1, 1):
        box(m, slot, (x + sx * (w / 2 - f / 2), y, z + 0.011), (f, h, 0.006), 0.002)
        box(m, slot, (x, y + sx * (h / 2 - f / 2), z + 0.011), (w - 2 * f, f, 0.006), 0.002)
    if handle:
        if horiz:
            hy2 = y + h / 2 - 0.05 if hy is None else hy
            tube(m, handle, [(x - 0.09, hy2, z + 0.012), (x - 0.09, hy2, z + 0.04), (x + 0.09, hy2, z + 0.04), (x + 0.09, hy2, z + 0.012)], 0.006, 8)
        else:
            hx = x + hside * (w / 2 - 0.045)
            hy2 = y if hy is None else hy
            tube(m, handle, [(hx, hy2 - 0.08, z + 0.012), (hx, hy2 - 0.08, z + 0.04), (hx, hy2 + 0.08, z + 0.04), (hx, hy2 + 0.08, z + 0.012)], 0.006, 8)


# ---------------- 台所 ----------------
def kitchenRun(m):
    """壁ぎわの台所（長さ 3.6m。奥 -z が壁）: 下の戸棚・石の天板・流しと蛇口・IH・オーブン・換気扇・上の戸棚"""
    L, D = 3.6, 0.62
    zb = -D / 2
    ct = 0.92
    box(m, 'black', (0, 0.05, zb + 0.28), (L, 0.1, 0.5), 0.004)
    box(m, 'cabinet', (0, 0.5, zb + 0.29), (L, 0.8, 0.56), 0.006)
    # 天板（流しの穴をあける）
    sx0, sx1, sz0, sz1 = -0.95, -0.25, -0.2, 0.18
    box(m, 'marble', ((-L / 2 + sx0) / 2, ct - 0.015, 0), (sx0 + L / 2, 0.03, D + 0.02), 0.006, 3)
    box(m, 'marble', ((sx1 + L / 2) / 2, ct - 0.015, 0), (L / 2 - sx1, 0.03, D + 0.02), 0.006, 3)
    box(m, 'marble', ((sx0 + sx1) / 2, ct - 0.015, (sz1 + D / 2 + 0.01) / 2), (sx1 - sx0, 0.03, D / 2 + 0.01 - sz1), 0.004)
    box(m, 'marble', ((sx0 + sx1) / 2, ct - 0.015, (sz0 - D / 2 - 0.01) / 2), (sx1 - sx0, 0.03, sz0 + D / 2 + 0.01), 0.004)
    basin(m, 'steel', ((sx0 + sx1) / 2, ct - 0.03, (sz0 + sz1) / 2), sx1 - sx0, sz1 - sz0, 0.2)
    cyl(m, 'black', ((sx0 + sx1) / 2, ct - 0.225, (sz0 + sz1) / 2), 0.03, 0.006, 16, 0)
    # 蛇口（白鳥の首の形）
    fx = (sx0 + sx1) / 2
    cyl(m, 'chrome', (fx, ct, -0.25), 0.028, 0.04, 20, 0.004)
    tube(m, 'chrome', [(fx, ct + 0.03, -0.25), (fx, ct + 0.3, -0.25)] + [(fx, ct + 0.3 + 0.09 * math.sin(a), -0.25 + 0.09 - 0.09 * math.cos(a)) for a in [k / 8 * math.pi for k in range(1, 9)]] + [(fx, ct + 0.24, -0.07)], 0.013, 12)
    tube(m, 'chrome', [(fx + 0.02, ct + 0.12, -0.25), (fx + 0.09, ct + 0.14, -0.25)], 0.008, 8)
    # IH と、その下のオーブン
    cx = 0.75
    box(m, 'black', (cx, ct + 0.003, -0.02), (0.76, 0.006, 0.52), 0.003)
    for (dx, dz, r) in ((-0.2, -0.12, 0.1), (0.2, -0.12, 0.08), (-0.2, 0.13, 0.08), (0.2, 0.13, 0.1)):
        ring(m, 'steel', (cx + dx, ct + 0.0065, -0.02 + dz), r, 0.0018, 40, 4)
    box(m, 'black', (cx, 0.47, D / 2 - 0.02), (0.74, 0.58, 0.02), 0.004)
    box(m, 'glass', (cx, 0.45, D / 2 - 0.008), (0.6, 0.36, 0.004), 0.002)
    tube(m, 'steel', [(cx - 0.3, 0.71, D / 2 - 0.01), (cx - 0.3, 0.71, D / 2 + 0.03), (cx + 0.3, 0.71, D / 2 + 0.03), (cx + 0.3, 0.71, D / 2 - 0.01)], 0.009, 10)
    # 下の戸棚の扉（オーブンの所はあける）
    xs = [-1.8, -1.35, -0.9, -0.45, 0.0, 0.37]
    for i, x0 in enumerate(xs):
        x1 = xs[i + 1] if i + 1 < len(xs) else 0.37
        if x1 <= x0:
            continue
        shaker(m, 'cabinet', ((x0 + x1) / 2, 0.51, D / 2 - 0.02), x1 - x0 - 0.006, 0.76, 'metal', horiz=True, hy=0.82)
    for x0, x1 in ((1.13, 1.465), (1.465, 1.8)):
        for k, (yc, hh) in enumerate(((0.3, 0.37), (0.7, 0.37))):
            shaker(m, 'cabinet', ((x0 + x1) / 2, yc + 0.02, D / 2 - 0.02), x1 - x0 - 0.006, hh, 'metal', horiz=True, hy=yc + 0.15)
    # 壁の石と、上の戸棚、換気扇
    box(m, 'marble', (0, ct + 0.28, zb + 0.005), (L, 0.54, 0.01), 0.002)
    for x0, x1 in ((-1.8, -1.2), (-1.2, -0.6), (-0.6, 0.0), (0.0, 0.35), (1.15, 1.8)):
        box(m, 'cabinet', ((x0 + x1) / 2, 1.83, zb + 0.18), (x1 - x0, 0.74, 0.34), 0.004)
        shaker(m, 'cabinet', ((x0 + x1) / 2, 1.83, zb + 0.36), x1 - x0 - 0.008, 0.72, 'metal', hside=0, horiz=True, hy=1.5)
        box(m, 'bulb', ((x0 + x1) / 2, 1.455, zb + 0.28), (x1 - x0 - 0.06, 0.008, 0.03), 0.002)
    prism(m, 'steel', [(cx - 0.45, zb), (cx + 0.45, zb), (cx + 0.45, zb + 0.5), (cx - 0.45, zb + 0.5)], 1.6, 1.68, 0.006)
    prism(m, 'steel', [(cx - 0.45, zb), (cx + 0.45, zb), (cx + 0.15, zb + 0.28), (cx - 0.15, zb + 0.28)], 1.68, 1.8, 0.006)
    box(m, 'steel', (cx, 2.0, zb + 0.14), (0.3, 0.4, 0.28), 0.006)
    box(m, 'bulb', (cx, 1.598, zb + 0.3), (0.5, 0.004, 0.08), 0.001)
    # 小物: やかん・まな板・果物の鉢・瓶
    lathe(m, 'steel', (cx + 0.2, ct + 0.006, -0.14), [(0, 0), (0.09, 0), (0.1, 0.02), (0.1, 0.1), (0.08, 0.16), (0.03, 0.19), (0.02, 0.21), (0, 0.21)], 28)
    tube(m, 'black', [(cx + 0.2 - 0.07, ct + 0.17, -0.14), (cx + 0.2, ct + 0.26, -0.14), (cx + 0.2 + 0.07, ct + 0.17, -0.14)], 0.009, 8)
    box(m, 'wood2', (-1.35, ct + 0.012, -0.05), (0.42, 0.024, 0.28), 0.006, 3, r=(0, 0.15, 0))
    lathe(m, 'ceramic', (-0.1, ct, 0.02), [(0, 0), (0.06, 0), (0.12, 0.04), (0.16, 0.09), (0.155, 0.095), (0.1, 0.055), (0, 0.05)], 36)
    rnd = random.Random(4)
    for k in range(7):
        a = k / 7 * TAU
        rr = 0.05 if k < 6 else 0.0
        sphere(m, 'fruit', (-0.1 + math.cos(a) * rr * 1.4, ct + 0.1 + (0.05 if k == 6 else 0), 0.02 + math.sin(a) * rr * 1.4), 0.042, 14, 8, var=rnd.randrange(4))
    for k in range(3):
        lathe(m, 'glass', (1.25 + k * 0.13, ct, -0.24), [(0, 0), (0.05, 0), (0.05, 0.18 - k * 0.03), (0.03, 0.2 - k * 0.03), (0, 0.2 - k * 0.03)], 20)
        cyl(m, 'wood2', (1.25 + k * 0.13, ct + 0.2 - k * 0.03, -0.24), 0.032, 0.025, 16, 0.003)
    m.solid(-L / 2, L / 2, 0, ct, -D / 2, D / 2)
    m.solid(-L / 2, L / 2, 1.45, 2.2, -D / 2, -D / 2 + 0.36)
    m.ao_dist = 0.3


def island(m):
    """石を流したアイランド（2.4 × 1.0。+z の側は腰かけられるよう張り出す）"""
    L, D, H = 2.4, 1.0, 0.92
    box(m, 'marble', (0, H - 0.02, 0), (L, 0.04, D), 0.006, 3)
    for sx in (-1, 1):
        box(m, 'marble', (sx * (L / 2 - 0.02), (H - 0.04) / 2, 0), (0.04, H - 0.04, D), 0.006, 3)
    box(m, 'cabinet', (0, 0.48, -0.17), (L - 0.08, 0.8, 0.62), 0.006)
    box(m, 'black', (0, 0.05, -0.17), (L - 0.1, 0.1, 0.56), 0.004)
    n0 = len(m.parts)
    for k in range(4):
        x = -L / 2 + 0.04 + (L - 0.08) * (k + 0.5) / 4
        shaker(m, 'cabinet', (x, 0.5, 0.49), (L - 0.08) / 4 - 0.008, 0.76, 'metal', horiz=True, hy=0.8)
    _flip_last(m, len(m.parts) - n0)
    m.solid(-L / 2, L / 2, 0, H, -D / 2, D / 2)
    m.anchors['top'] = [0, H, 0]


def _flip_last(m, n):
    """直前に足した n 個の部品を y 軸まわりに半回転（-z を向かせる）"""
    for (ob, slot, var) in m.parts[-n:]:
        lib.transform(ob, TM(r=(0, math.pi, 0)))


def fridge(m):
    W, D, H = 0.91, 0.72, 1.82
    box(m, 'steel', (0, H / 2, -0.02), (W, H, D - 0.04), 0.01)
    box(m, 'black', (0, H - 0.015, D / 2 - 0.04), (W - 0.02, 0.03, 0.02), 0.002)
    for sx in (-1, 1):
        box(m, 'steel', (sx * W / 4, 1.2, D / 2 - 0.02), (W / 2 - 0.006, 1.18, 0.04), 0.008, 3)
        hx = sx * 0.025
        tube(m, 'chrome', [(hx, 0.75, D / 2), (hx, 0.75, D / 2 + 0.05), (hx, 1.55, D / 2 + 0.05), (hx, 1.55, D / 2)], 0.012, 10)
    box(m, 'steel', (0, 0.32, D / 2 - 0.02), (W - 0.006, 0.6, 0.04), 0.008, 3)
    tube(m, 'chrome', [(-0.3, 0.55, D / 2), (-0.3, 0.55, D / 2 + 0.05), (0.3, 0.55, D / 2 + 0.05), (0.3, 0.55, D / 2)], 0.012, 10)
    box(m, 'black', (-W / 4, 1.12, D / 2 + 0.002), (0.18, 0.3, 0.004), 0.003)
    box(m, 'screen', (-W / 4, 1.22, D / 2 + 0.0045), (0.08, 0.04, 0.001), 0)
    box(m, 'black', (0, 0.012, D / 2 - 0.05), (W - 0.04, 0.024, 0.04), 0.002)
    m.solid(-W / 2, W / 2, 0, H, -D / 2, D / 2)


def espresso(m):
    box(m, 'steel', (0, 0.17, -0.04), (0.32, 0.34, 0.3), 0.012, 3)
    box(m, 'black', (0, 0.012, 0.06), (0.32, 0.024, 0.18), 0.004)
    box(m, 'steel', (0, 0.03, 0.08), (0.24, 0.008, 0.12), 0.002)
    cyl(m, 'chrome', (0, 0.2, 0.12), 0.035, 0.05, 20, 0.004)
    tube(m, 'black', [(0, 0.2, 0.12), (0, 0.19, 0.24)], 0.01, 8)
    for sx in (-1, 1):
        lathe(m, 'ceramic', (sx * 0.05, 0.034, 0.08), [(0, 0), (0.022, 0), (0.03, 0.04), (0.028, 0.045), (0, 0.04)], 16)
    sphere(m, 'chrome', (0.11, 0.26, 0.11), 0.018, 12, 8)
    box(m, 'screen', (-0.06, 0.28, 0.111), (0.08, 0.03, 0.002), 0)
    lathe(m, 'glass', (0, 0.34, -0.06), [(0, 0), (0.07, 0), (0.08, 0.1), (0, 0.1)], 20)


# ---------------- 浴室 ----------------
def bathtub(m):
    """置き型の楕円の浴槽（1.7 × 0.82）。お湯つき。蛇口は足の側（+x）の床から"""
    prof = [(0, 0.0), (0.86, 0.0), (0.9, 0.03), (0.97, 0.25), (1.0, 0.5), (1.0, 0.58), (0.985, 0.6), (0.935, 0.6), (0.92, 0.57), (0.88, 0.3), (0.8, 0.12), (0.6, 0.07), (0, 0.07)]
    ob = lathe(m, 'ceramic', (0, 0, 0), prof, 64)
    lib.transform(ob, TM(s=(0.85, 1, 0.41)))
    w = lathe(m, 'water', (0, 0.44, 0), [(0, 0), (0.91, 0)], 64)
    lib.transform(w, TM(s=(0.85, 1, 0.41)))
    tube(m, 'chrome', [(1.0, 0, 0), (1.0, 0.95, 0)] + [(1.0 - 0.12 + 0.12 * math.cos(a), 0.95 + 0.12 * math.sin(a), 0) for a in [k / 8 * math.pi for k in range(1, 9)]] + [(0.76, 0.86, 0)], 0.016, 12)
    cyl(m, 'chrome', (1.0, 0, 0), 0.05, 0.02, 24, 0.005)
    for sz in (-1, 1):
        tube(m, 'chrome', [(1.0, 0.75, 0), (1.0, 0.75, sz * 0.07)], 0.007, 8)
        cyl(m, 'chrome', (1.0, 0.73, sz * 0.08), 0.02, 0.04, 14, 0.004)
    # 浴槽の上の板（タオルと石けん）
    box(m, 'wood2', (0, 0.615, 0), (0.18, 0.02, 0.88), 0.004)
    soft(m, 'linen', (0.0, 0.64, 0.22), (0.15, 0.04, 0.26), rnd=0.015, puff=0.005, step=0.1)
    m.solid(-0.86, 0.86, 0, 0.6, -0.42, 0.42)
    m.anchors['water'] = [0, 0.44, 0]


def vanity(m):
    """2つの鉢の洗面台（1.6m）と、鏡2枚・壁の灯り"""
    W, D, H = 1.6, 0.55, 0.82
    box(m, 'wood', (0, H / 2 + 0.06, 0), (W, H - 0.12, D), 0.006)
    box(m, 'marble', (0, H + 0.015, 0), (W + 0.02, 0.03, D + 0.02), 0.006, 3)
    for c in range(4):
        x = -W / 2 + W * (c + 0.5) / 4
        box(m, 'wood', (x, 0.42, D / 2 + 0.008), (W / 4 - 0.01, 0.6, 0.016), 0.004)
        box(m, 'metal', (x, 0.66, D / 2 + 0.022), (0.16, 0.012, 0.012), 0.004)
    for sx in (-1, 1):
        x = sx * 0.4
        lathe(m, 'ceramic', (x, H + 0.03, 0.04), [(0, 0), (0.08, 0), (0.17, 0.04), (0.2, 0.1), (0.2, 0.13), (0.19, 0.13), (0.185, 0.105), (0.15, 0.05), (0.07, 0.025), (0, 0.025)], 40)
        cyl(m, 'chrome', (x, H + 0.03, -0.2), 0.02, 0.03, 16, 0.003)
        tube(m, 'chrome', [(x, H + 0.05, -0.2), (x, H + 0.34, -0.2), (x, H + 0.36, -0.17), (x, H + 0.32, -0.08)], 0.009, 10)
        tube(m, 'chrome', [(x + 0.06, H + 0.07, -0.2), (x + 0.06, H + 0.14, -0.2)], 0.006, 8)
        # 鏡
        box(m, 'metal', (x, 1.55, -D / 2 + 0.015), (0.62, 0.86, 0.02), 0.006, 3)
        box(m, 'mirror', (x, 1.55, -D / 2 + 0.026), (0.56, 0.8, 0.004), 0.002)
    for sx in (-1, 0, 1):
        x = sx * 0.78 if sx else 0
        cyl(m, 'metal', (x, 1.6, -D / 2 + 0.01), 0.05, 0.03, 20, 0.004, r=(math.pi / 2, 0, 0))
        cyl(m, 'bulb', (x, 1.45, -D / 2 + 0.06), 0.03, 0.3, 20, 0.006)
        tube(m, 'metal', [(x, 1.6, -D / 2 + 0.03), (x, 1.6, -D / 2 + 0.06)], 0.008, 8)
    soft(m, 'linen', (0.68, H + 0.05, 0.12), (0.22, 0.04, 0.16), rnd=0.015, puff=0.006, step=0.1)
    soft(m, 'linen', (0.68, H + 0.09, 0.12), (0.2, 0.04, 0.15), rnd=0.015, puff=0.006, step=0.1)
    m.solid(-W / 2, W / 2, 0, H + 0.04, -D / 2, D / 2)


def _loft(m, slot, rings, bottom=True, top=True, sharp=50):
    """輪の列をつないだ形（輪はどれも同じ数の点。下から順に）。bottom / top: 下・上の端をふさぐ"""
    import bmesh
    bm = bmesh.new()
    R = [[bm.verts.new(p) for p in rg] for rg in rings]
    n = len(rings[0])
    for i in range(len(R) - 1):
        A, B = R[i], R[i + 1]
        for k in range(n):
            k1 = (k + 1) % n
            bm.faces.new([A[k], A[k1], B[k1], B[k]])
    for (rg, on) in ((R[0], bottom), (R[-1], top)):
        if not on:
            continue
        c = bm.verts.new((sum(v.co.x for v in rg) / n, sum(v.co.y for v in rg) / n, sum(v.co.z for v in rg) / n))
        for k in range(n):
            bm.faces.new([rg[k], rg[(k + 1) % n], c])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = lib._mesh_from_bm(bm, True)
    lib.auto_smooth(me, sharp)
    return m.obj(me, slot)


def _bowl_outline(a, zf, zb, n=64, pf=2.6, pb=7.0, taper=0.14):
    """上から見た便器の輪郭: 前（+z）は卵のように丸く、後ろ（壁の側）は角の丸い平ら。a: 半分の幅, zf: 前の端, zb: 後ろの端"""
    zc, b = (zf + zb) / 2, (zf - zb) / 2
    out = []
    for k in range(n):
        th = TAU * k / n
        c, s = math.cos(th), math.sin(th)
        p = pf if s > 0 else pb
        x = a * math.copysign(abs(c) ** (2 / p), c)
        z = zc + b * math.copysign(abs(s) ** (2 / p), s)
        f = max(0.0, (z - zc) / b)
        out.append((x * (1 - taper * f * f), z))
    return out


def toilet(m):
    """立派なトイレ（壁は z = -0.30、使う人は +z を向く）。幅 1.84m・壁から 1.36m
       - 便器: ふつうの2倍の大きさの壁かけ（卵の形・ふたを閉じた便座・クロムのちょうつがい）
       - 両わきの袖壁（黒い漆・金の縁・足もとの水色の灯り）: 使う人の右（-x）に温水洗浄のリモコンと紙巻き器、
         左（+x）に洗浄ボタンと替えの紙の棚
       - 奥: タンクを隠した黒い漆の台（金の線・足もとの水色の灯り）、白い大理石の棚（胡蝶蘭・金の盆のろうそく・タオル・香りの瓶）、
         くるみの壁に金の枠の黒いガラスの板（うしろから暖かい光がもれる）と、その両わきの壁の灯り
       - anchor 'holo': トイレの真ん中の前の床の点（この上の天井の下に、ホログラムのクラゲが浮かぶ。js/holojelly.js）"""
    ZW, ZP = -0.295, -0.095                          # 壁の面・台の前の面
    XI, XO, ZF, HW = 0.82, 0.92, 0.855, 2.2           # 袖壁: 内側の面・外側の面・前の端・高さ
    HP, HS, HB, W = 1.05, 1.08, 2.06, 1.10            # 台の高さ・棚の上の面・黒いガラスの板の上の端と幅
    K, Y0 = 2.0, 0.158                                # 便器の大きさ（ふつうの何倍か）と、大きくするときの基準の高さ（便器の下の壁ぎわ）
    # ---- 台（タンクを隠す）: 金の線・足もとの水色の灯り ----
    box(m, 'black', (0, HP / 2, (ZW + ZP) / 2), (2 * XI, HP, ZP - ZW), 0.006, 3)
    for y in (0.10, HP - 0.035):
        box(m, 'metal', (0, y, ZP + 0.0015), (2 * XI - 0.03, 0.01, 0.004), 0.0015)
    box(m, 'led', (0, 0.012, ZP + 0.002), (2 * XI - 0.04, 0.01, 0.005), 0.002)
    # ---- 袖壁（上と前に金の縁、内側の足もとに水色の灯り） ----
    for sx in (-1, 1):
        xc, zc = sx * (XI + XO) / 2, (ZW + ZF) / 2
        box(m, 'black', (xc, HW / 2, zc), (XO - XI, HW, ZF - ZW), 0.006, 3)
        box(m, 'metal', (xc, HW + 0.012, zc + 0.006), (XO - XI + 0.02, 0.024, ZF - ZW + 0.012), 0.003)
        box(m, 'metal', (xc, HW / 2, ZF + 0.004), (XO - XI + 0.004, HW, 0.008), 0.002)
        box(m, 'led', (sx * (XI - 0.0025), 0.012, (ZP + ZF) / 2), (0.005, 0.01, ZF - ZP - 0.03), 0.002)
    # ---- 便器（ふつうの大きさで作ってから、便器の下の壁ぎわの点を中心に K 倍にする） ----
    n0 = len(m.parts)
    zb = ZP - 0.012                                   # 後ろの端は台の中へ少し入れる（面が重ならないように）
    rings = []
    for (y, s) in [(0.158, 0.80), (0.162, 0.90), (0.170, 0.955), (0.182, 0.985), (0.198, 1.0), (0.23, 1.0), (0.27, 1.0), (0.31, 1.0),
                   (0.35, 1.0), (0.38, 1.0), (0.392, 0.996), (0.399, 0.988), (0.402, 0.975)]:
        tt = min(1.0, max(0.0, (y - 0.16) / 0.24))
        e = 1 - (1 - tt) ** 2
        ol = _bowl_outline(0.150 + 0.042 * e, 0.30 + 0.175 * e, zb)
        rings.append([(x * s, y, (z - zb) * s + zb) for (x, z) in ol])
    _loft(m, 'ceramic', rings)
    sol = _bowl_outline(0.194, 0.482, -0.045)          # 便座とふた（閉じている）。後ろはちょうつがいの所まで
    seat = [(0.401, 0.97), (0.405, 1.0), (0.418, 1.0), (0.422, 0.975)]
    _loft(m, 'ceramic', [[(x * s, y, (z - 0.2185) * s + 0.2185) for (x, z) in sol] for (y, s) in seat])
    lid = [(0.4245, 0.965), (0.428, 0.995), (0.444, 0.992), (0.452, 0.97), (0.457, 0.90), (0.461, 0.72), (0.463, 0.45)]
    _loft(m, 'ceramic', [[(x * s, y, (z - 0.2185) * s + 0.2185) for (x, z) in sol] for (y, s) in lid])
    for sx in (-1, 1):
        cyl(m, 'chrome', (sx * 0.135, 0.423, -0.066), 0.017, 0.05, 20, 0.004, r=(0, 0, -math.pi / 2 if sx < 0 else math.pi / 2))
    box(m, 'chrome', (0, 0.426, -0.066), (0.22, 0.012, 0.024), 0.004)
    Ms = TM(t=(0, Y0, ZP)) @ TM(s=(K, K, K)) @ TM(t=(0, -Y0, -ZP))
    for (ob, slot, var) in m.parts[n0:]:
        lib.transform(ob, Ms)
    # ---- 使う人の右（-x）の袖壁: 温水洗浄のリモコン（白い板・小さな画面・クロムのボタン・水色の灯り）と紙巻き器（金）と紙 ----
    xw = -XI
    rz, ry_ = 0.52, 1.18
    box(m, 'ceramic', (xw + 0.008, ry_, rz), (0.016, 0.2, 0.078), 0.006, 3)
    box(m, 'screen', (xw + 0.0165, ry_ + 0.07, rz), (0.002, 0.024, 0.052), 0.001)
    for k in range(4):
        cyl(m, 'chrome', (xw + 0.015, ry_ + 0.03 - k * 0.032, rz), 0.0095, 0.006, 16, 0.002, r=(0, 0, -math.pi / 2))
    cyl(m, 'led', (xw + 0.016, ry_ + 0.07, rz + 0.026), 0.0035, 0.003, 10, 0, r=(0, 0, -math.pi / 2))
    pz_, py = 0.66, 0.93
    cyl(m, 'metal', (xw, py, pz_ - 0.07), 0.024, 0.012, 24, 0.003, r=(0, 0, -math.pi / 2))
    tube(m, 'metal', [(xw + 0.01, py, pz_ - 0.07), (xw + 0.07, py, pz_ - 0.07), (xw + 0.07, py, pz_ + 0.075)], 0.007, 10)
    cyl(m, 'linen', (xw + 0.07, py, pz_ - 0.055), 0.056, 0.11, 32, 0.006, r=(math.pi / 2, 0, 0))
    box(m, 'metal', (xw + 0.045, py + 0.075, pz_), (0.09, 0.006, 0.17), 0.002)
    # ---- 使う人の左（+x）の袖壁: 洗浄ボタン（金の板・2つのボタン）と、替えの紙を立てた金の棚 ----
    xe = XI
    box(m, 'metal', (xe - 0.004, 1.15, 0.30), (0.008, 0.16, 0.25), 0.003, 3)
    for sz in (-1, 1):
        box(m, 'metal', (xe - 0.0095, 1.15, 0.30 + sz * 0.058), (0.006, 0.13, 0.104), 0.003, 3)
    box(m, 'metal', (xe - 0.07, 0.86, 0.62), (0.14, 0.012, 0.26), 0.003)
    for sz in (-1, 1):
        cyl(m, 'linen', (xe - 0.07, 0.866, 0.62 + sz * 0.062), 0.055, 0.11, 32, 0.006)
    # ---- 棚（白い大理石。下の前の縁に水色の灯り） ----
    zs0, zs1 = ZW + 0.005, ZP + 0.045
    box(m, 'marble', (0, (HP + HS) / 2, (zs0 + zs1) / 2), (2 * XI, HS - HP, zs1 - zs0), 0.004, 2)
    box(m, 'led', (0, HP - 0.003, zs1 - 0.012), (2 * XI - 0.04, 0.005, 0.008), 0.002)
    # ---- 棚の上: くるみの壁・うしろからもれる暖かい光・黒いガラスの板と金の枠・両わきの壁の灯り ----
    box(m, 'wood', (0, (HS + HW) / 2, ZW + 0.006), (2 * XI, HW - HS, 0.012), 0.002)
    box(m, 'bulb', (0, (HS + HB) / 2 + 0.01, ZW + 0.0145), (W + 0.075, HB - HS + 0.05, 0.003), 0)
    box(m, 'black', (0, (HS + HB) / 2, ZW + 0.025), (W, HB - HS, 0.016), 0.002)
    box(m, 'metal', (0, HB, ZW + 0.029), (W + 0.04, 0.02, 0.026), 0.003)
    for sx in (-1, 1):
        box(m, 'metal', (sx * (W / 2 + 0.01), (HS + HB) / 2 + 0.005, ZW + 0.029), (0.02, HB - HS + 0.01, 0.026), 0.003)
    for sx in (-1, 1):
        x, y, z = sx * 0.70, 1.62, ZW + 0.012
        box(m, 'metal', (x, y, z + 0.01), (0.1, 0.22, 0.02), 0.004)
        tube(m, 'metal', [(x, y - 0.03, z + 0.02), (x, y - 0.03, z + 0.1), (x, y + 0.04, z + 0.16)], 0.009, 8)
        cyl(m, 'shade', (x, y, z + 0.16), 0.08, 0.16, 28, 0.003, rad2=0.06)
        cyl(m, 'bulb', (x, y + 0.02, z + 0.16), 0.02, 0.06, 12, 0)
    # ---- 棚の飾り: 左に胡蝶蘭（花は外の側へ弓なり）、真ん中に金の盆のろうそく3本、右にタオルと香りの瓶 ----
    ox, oz = -0.45, -0.16
    lathe(m, 'ceramic', (ox, HS, oz), [(0, 0), (0.05, 0), (0.066, 0.1), (0.07, 0.115), (0.064, 0.115), (0, 0.105)], 28)
    cyl(m, 'soil', (ox, HS + 0.1, oz), 0.062, 0.012, 20, 0)
    for k in range(6):
        a = k / 6 * TAU + 0.3
        leaf(m, 'plant', (ox, HS + 0.11, oz), (math.sin(a), 0.12, math.cos(a) * 0.35), 0.15, 0.055, curl=0.2, droop=0.3, nl=5, nw=2)
    for (dz, top) in ((0.02, 0.44), (-0.03, 0.36)):
        st = [(ox, HS + 0.11, oz + dz), (ox - 0.01, HS + top * 0.7, oz + dz), (ox - 0.05, HS + top, oz + dz * 1.5), (ox - 0.12, HS + top + 0.03, oz + dz * 2), (ox - 0.18, HS + top, oz + dz * 2)]
        tube(m, 'plant2', st, 0.003, 5, caps=False)
        for p in st[2:] + [(ox - 0.21, HS + top - 0.03, oz + dz * 2)]:
            for j in range(5):
                a = j / 5 * TAU
                leaf(m, 'flower', p, (math.sin(a) * 0.6 - 0.3, math.cos(a), 0.5), 0.034, 0.03, curl=-0.1, droop=0.0, nl=2, nw=2, var=1)
    box(m, 'metal', (0, HS + 0.004, -0.17), (0.32, 0.008, 0.15), 0.003)
    for (cx, cz, h) in ((-0.09, -0.155, 0.10), (0.0, -0.185, 0.15), (0.09, -0.155, 0.075)):
        cyl(m, 'ceramic', (cx, HS + 0.008, cz), 0.034, h, 28, 0.004)
        lathe(m, 'fire', (cx, HS + 0.01 + h, cz), [(0, 0), (0.007, 0.006), (0.008, 0.013), (0.0045, 0.024), (0, 0.032)], 12)
    for k in range(2):
        lib.soft(m, 'linen', (0.32, HS + 0.022 + k * 0.042, -0.16), (0.2, 0.04, 0.15), rnd=0.014, puff=0.004, step=0.1)
    bx_, bz_ = 0.60, -0.18
    lathe(m, 'glass', (bx_, HS, bz_), [(0, 0), (0.038, 0), (0.042, 0.01), (0.042, 0.1), (0.03, 0.125), (0.014, 0.135), (0.014, 0.15), (0, 0.15)], 24)
    cyl(m, 'metal', (bx_, HS + 0.136, bz_), 0.017, 0.016, 16, 0.002)
    for k in range(7):
        a = k / 7 * TAU
        tube(m, 'wood2', [(bx_, HS + 0.13, bz_), (bx_ + 0.06 * math.sin(a) * abs(math.sin(a)) - 0.01, HS + 0.40 - 0.04 * (k % 3), bz_ + 0.05 * math.cos(a) + 0.01)], 0.0022, 5, caps=False)
    m.anchors['holo'] = [0, 0, 0.5]
    # 当たり判定: 台と棚・袖壁・便器
    m.solid(-XI, XI, 0, HS, ZW, ZP)
    for sx in (-1, 1):
        m.solid(sx * XI, sx * XO, 0, HW, ZW, ZF)
    m.solid(-0.4, 0.4, 0.15, 0.78, ZP, 1.07)
    m.ao_dist = 0.3


# ---------------- 飾り ----------------
def bookshelf(m):
    W, D, H = 1.2, 0.36, 2.2
    rnd = random.Random(11)
    # 天板・底板は左右の側板の間に入れる（側板の外の面と同じ平面に重なると、画面でちらつく）
    box(m, 'wood', (0, H - 0.02, 0), (W - 0.06, 0.04, D), 0.005)
    box(m, 'wood', (0, 0.05, 0), (W - 0.06, 0.1, D), 0.005)
    for sx in (-1, 1):
        box(m, 'wood', (sx * (W / 2 - 0.015), H / 2, 0), (0.03, H, D), 0.005)
    box(m, 'wood', (0, H / 2, -D / 2 + 0.008), (W - 0.04, H - 0.1, 0.016), 0.002)
    shelves = [0.1, 0.5, 0.9, 1.3, 1.7]
    for y in shelves[1:]:
        box(m, 'wood', (0, y - 0.012, 0), (W - 0.05, 0.024, D - 0.02), 0.003)
    for si, y in enumerate(shelves):
        x = -W / 2 + 0.04
        xe = W / 2 - 0.04
        deco = rnd.random() < 0.5
        dx0 = rnd.uniform(-0.3, 0.2) if deco else 9
        while x < xe - 0.03:
            if deco and abs(x - dx0) < 0.12:
                # 飾り（器と、寝かせた本の山）
                if si % 2:
                    lathe(m, 'ceramic', (x + 0.08, y, 0.0), [(0, 0), (0.04, 0), (0.07, 0.08), (0.05, 0.18), (0.025, 0.22), (0.03, 0.24), (0, 0.24)], 24)
                else:
                    for k in range(3):
                        box(m, 'book', (x + 0.08, y + 0.02 + k * 0.035, 0.02), (0.2 - k * 0.02, 0.032, 0.22 - k * 0.02), 0.003, var=rnd.randrange(8), r=(0, rnd.uniform(-0.15, 0.15), 0))
                x += 0.2
                deco = False
                continue
            bw = rnd.uniform(0.022, 0.055)
            bh = rnd.uniform(0.22, 0.33)
            bd = rnd.uniform(0.17, 0.24)
            lean = 0.0
            if rnd.random() < 0.06 and x > -W / 2 + 0.2:
                lean = -0.25
            box(m, 'book', (x + bw / 2 + (math.sin(-lean) * bh / 2 if lean else 0), y + bh / 2 * math.cos(lean), D / 2 - 0.02 - bd / 2), (bw, bh, bd), 0.003, 1, r=(0, 0, lean), var=rnd.randrange(8))
            x += bw + 0.002 + (math.sin(-lean) * bh if lean else 0)
    m.solid(-W / 2, W / 2, 0, H, -D / 2, D / 2)
    m.ao_dist = 0.25


def piano(m):
    """グランドピアノ（鍵盤は +z の側。弾く人は +z から -z を向く）。椅子つき"""
    # 胴の輪郭（上から見た形）
    pts = [(-0.74, 0.38), (0.74, 0.38), (0.74, -0.1)]
    for k in range(1, 17):
        t = k / 16
        pts.append((0.74 - 0.62 * (0.5 - 0.5 * math.cos(math.pi * t)), -0.1 - 0.95 * t))
    for k in range(1, 15):
        a = k / 14 * math.pi
        pts.append((0.12 - 0.43 * (1 - math.cos(a)), -1.05 - 0.62 * math.sin(a) * (1 - 0.2 * k / 14)))
    pts.append((-0.74, -1.25))
    y0, y1 = 0.62, 0.92
    prism(m, 'black', pts, y0, y1, 0.012, 3)
    prism(m, 'metal', [(x * 0.96, z * 0.97 - 0.02) for (x, z) in pts if z < 0.2], y1 - 0.05, y1 - 0.03, 0.004, 2)
    for k in range(48):
        x = -0.68 + k * 0.026
        L = 1.3 - 0.6 * (k / 48) ** 1.2
        box(m, 'steel', (x, y1 - 0.025, 0.05 - L / 2), (0.0025, 0.003, L), 0)
    box(m, 'felt', (0, y1 - 0.02, 0.1), (1.4, 0.01, 0.03), 0.002)
    # ふた（左の長い辺で開く）と支え棒
    lid = prism(m, 'black', [(x + 0.74, z) for (x, z) in pts], 0.0, 0.022, 0.006, 2)
    lib.transform(lid, TM(t=(-0.74, y1 + 0.002, 0), r=(0, 0, 0.55)))
    tube(m, 'black', [(0.62, y1, -0.6), (0.6, y1 + 0.66, -0.6)], 0.01, 8)
    # 鍵盤
    box(m, 'black', (0, y0 + 0.04, 0.47), (1.5, 0.08, 0.2), 0.01)
    for sx in (-1, 1):
        box(m, 'black', (sx * 0.72, y0 + 0.13, 0.46), (0.06, 0.1, 0.2), 0.01)
    nk = 52
    kw = 1.36 / nk
    for k in range(nk):
        box(m, 'keys', (-0.68 + kw * (k + 0.5), y0 + 0.095, 0.48), (kw - 0.0015, 0.022, 0.15), 0.0015, 1)
    pat = [1, 1, 0, 1, 1, 1, 0]
    for k in range(nk - 1):
        if pat[(k + 5) % 7]:
            box(m, 'ebony', (-0.68 + kw * (k + 1), y0 + 0.115, 0.44), (kw * 0.55, 0.02, 0.09), 0.002, 1)
    box(m, 'black', (0, y0 + 0.16, 0.36), (1.44, 0.1, 0.05), 0.006)
    box(m, 'black', (0, y1 + 0.13, 0.28), (0.8, 0.26, 0.015), 0.004, r=(-0.25, 0, 0))
    # 脚・キャスター・ペダル
    for (x, z) in ((-0.62, 0.25), (0.62, 0.25), (-0.4, -1.1)):
        lathe(m, 'black', (x, 0.05, z), [(0, 0), (0.05, 0), (0.06, 0.05), (0.05, 0.3), (0.07, 0.5), (0.09, y0 - 0.06), (0, y0 - 0.06)], 24)
        cyl(m, 'metal', (x, 0.0, z), 0.04, 0.05, 16, 0.006)
    box(m, 'black', (0, 0.32, 0.2), (0.12, 0.6, 0.05), 0.01)
    box(m, 'black', (0, 0.05, 0.25), (0.3, 0.05, 0.12), 0.01)
    for k in range(3):
        box(m, 'metal', (-0.07 + k * 0.07, 0.075, 0.33), (0.035, 0.012, 0.1), 0.004)
    # 椅子
    bz = 0.95
    box(m, 'black', (0, 0.36, bz), (0.78, 0.08, 0.36), 0.01)
    soft(m, 'leather', (0, 0.43, bz), (0.76, 0.07, 0.34), rnd=0.03, puff=0.008, step=0.05,
         tufts=[(x, 0, z) for x in (-0.25, 0, 0.25) for z in (-0.07, 0.07)], taxis=(0, 1, 0), tdepth=0.01, trad=0.06)
    for sx in (-1, 1):
        for sz in (-1, 1):
            lathe(m, 'black', (sx * 0.33, 0, bz + sz * 0.13), [(0, 0), (0.018, 0), (0.025, 0.15), (0.022, 0.32), (0, 0.32)], 12)
    m.solid(-0.78, 0.78, 0, 1.0, -1.3, 0.58)
    m.solid(-0.4, 0.4, 0, 0.47, bz - 0.2, bz + 0.2)
    m.anchors['seat'] = [0, 0.47, bz]


def fireplace(m):
    """壁の暖炉（幅 1.8。原点は床・壁の面。+z が部屋）"""
    W, H = 1.8, 1.15
    box(m, 'marble', (0, H / 2, 0.12), (W, H, 0.24), 0.01, 3)
    box(m, 'marble', (0, H + 0.03, 0.15), (W + 0.12, 0.06, 0.3), 0.012, 3)
    box(m, 'marble', (0, 0.03, 0.32), (W + 0.1, 0.06, 0.24), 0.01, 3)
    # 火の入る所
    box(m, 'black', (0, 0.48, 0.245), (1.1, 0.56, 0.01), 0.002)
    box(m, 'metal', (0, 0.48, 0.25), (1.16, 0.62, 0.006), 0.003)
    box(m, 'black', (0, 0.48, 0.254), (1.1, 0.56, 0.004), 0)
    for k in range(3):
        tube(m, 'log', [(-0.35 + k * 0.08, 0.24 + 0.05 * (k % 2), 0.27 + 0.02 * k), (0.35 - k * 0.07, 0.24 + 0.05 * ((k + 1) % 2), 0.29)], 0.04, 10)
    rnd = random.Random(3)
    for k in range(9):
        x = -0.32 + k * 0.08
        hh = rnd.uniform(0.14, 0.3)
        leaf(m, 'fire', (x, 0.26, 0.285), (rnd.uniform(-0.1, 0.1), 1, 0), hh, 0.11, curl=0.0, droop=-0.05, nl=5, nw=2, thick=0.002)
    m.ao_floor = True
    m.solid(-W / 2, W / 2, 0, H, 0, 0.44)


def artFrame(m):
    """額縁と絵（1.0 × 0.7。原点は絵の中心。+z を向く）"""
    W, H, f = 1.0, 0.7, 0.06
    for sx in (-1, 1):
        box(m, 'metal', (sx * (W / 2 - f / 2), 0, 0.02), (f, H, 0.04), 0.012, 3)
        box(m, 'metal', (0, sx * (H / 2 - f / 2), 0.02), (W - 2 * f + 0.01, f, 0.04), 0.012, 3)
    box(m, 'canvas', (0, 0, 0.012), (W - 2 * f + 0.01, H - 2 * f + 0.01, 0.01), 0.001)
    m.ao_floor = False
    m.anchors['canvas'] = [0, 0, 0.018, W - 2 * f, H - 2 * f]


def globe(m):
    lathe(m, 'wood', (0, 0, 0), [(0, 0), (0.22, 0), (0.23, 0.02), (0.2, 0.04), (0.05, 0.08), (0.035, 0.3), (0.05, 0.5), (0.03, 0.58), (0, 0.58)], 32)
    for k in range(3):
        a = k / 3 * TAU
        tube(m, 'wood', [(0, 0.1, 0), (math.sin(a) * 0.2, 0.04, math.cos(a) * 0.2), (math.sin(a) * 0.28, 0.0, math.cos(a) * 0.28)], 0.02, 8)
    sphere(m, 'globe', (0, 0.92, 0), 0.3, 40, 24, r=(0, 0, 0.41))
    ring(m, 'metal', (0, 0.92, 0), 0.325, 0.01, 64, 8, r=(math.pi / 2, 0.4, 0.41))
    ring(m, 'wood', (0, 0.92, 0), 0.33, 0.02, 64, 8)
    tube(m, 'metal', [(0, 0.58, 0), (0, 0.6, 0)], 0.01, 8)
    m.solid(-0.33, 0.33, 0, 1.25, -0.33, 0.33)


def telescope(m):
    """真ちゅうの屈折望遠鏡と木の三脚"""
    for k in range(3):
        a = k / 3 * TAU
        tube(m, 'wood', [(0, 1.1, 0), (math.sin(a) * 0.45, 0, math.cos(a) * 0.45)], 0.02, 8)
    cyl(m, 'metal', (0, 1.1, 0), 0.06, 0.1, 20, 0.006)
    tb = lathe(m, 'metal', (0, 0, 0), [(0, -0.75), (0.035, -0.75), (0.04, -0.7), (0.042, 0.0), (0.06, 0.3), (0.065, 0.55), (0.07, 0.6), (0.07, 0.62), (0.06, 0.62), (0, 0.6)], 32)
    lib.transform(tb, TM(t=(0, 1.3, 0), r=(1.0, 0.3, 0)))
    cyl(m, 'black', (0, 1.2, 0), 0.02, 0.12, 12, 0.002)
    m.solid(-0.4, 0.4, 0, 1.6, -0.4, 0.4)


def vaseFlowers(m):
    rnd = random.Random(8)
    lathe(m, 'ceramic', (0, 0, 0), [(0, 0), (0.07, 0), (0.1, 0.06), (0.11, 0.16), (0.07, 0.28), (0.045, 0.34), (0.06, 0.38), (0.055, 0.385), (0.04, 0.35), (0, 0.33)], 32)
    for k in range(11):
        a = k / 11 * TAU + rnd.uniform(-0.2, 0.2)
        sp = rnd.uniform(0.05, 0.22)
        top = (math.sin(a) * sp, 0.62 + rnd.uniform(-0.06, 0.1), math.cos(a) * sp)
        tube(m, 'plant', [(0, 0.3, 0), (top[0] * 0.4, 0.45, top[2] * 0.4), top], 0.004, 5, caps=False)
        v = rnd.randrange(4)
        lathe(m, 'flower', top, [(0, -0.01), (0.03, 0.0), (0.045, 0.025), (0.04, 0.05), (0.02, 0.04), (0, 0.035)], 14, var=v, r=(rnd.uniform(-0.3, 0.3), 0, rnd.uniform(-0.3, 0.3)))
        if k % 2:
            leaf(m, 'plant', (top[0] * 0.5, 0.48, top[2] * 0.5), (math.sin(a), 0.4, math.cos(a)), 0.1, 0.035, nl=4, nw=2)
    m.solid(-0.11, 0.11, 0, 0.4, -0.11, 0.11)


MAKERS = {
    'kitchenRun': kitchenRun, 'island': island, 'fridge': fridge, 'espresso': espresso,
    'bathtub': bathtub, 'vanity': vanity, 'toilet': toilet,
    'bookshelf': bookshelf, 'piano': piano, 'fireplace': fireplace, 'artFrame': artFrame, 'globe': globe, 'telescope': telescope, 'vaseFlowers': vaseFlowers,
}
