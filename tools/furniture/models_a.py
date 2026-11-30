# 家具（座る物・テーブル・寝室・灯り・テレビ）
import math
from lib import box, soft, cyl, sphere, lathe, tube, ring, prism, arc_pts, TAU


def welt(m, slot, c, w, d, rr=0.006, rc=0.04, n=4, r=(0, 0, 0)):
    """クッションの縁の玉縁（角の丸い四角の輪）。c: 中心, w × d: 大きさ（xz 面）"""
    import lib
    from mathutils import Vector
    pts = []
    hw, hd = w / 2 - rc, d / 2 - rc
    for (cx, cz, a0) in ((hw, hd, 0), (-hw, hd, math.pi / 2), (-hw, -hd, math.pi), (hw, -hd, 1.5 * math.pi)):
        for k in range(n + 1):
            a = a0 + (math.pi / 2) * k / n
            pts.append((cx + math.cos(a) * rc, 0, cz + math.sin(a) * rc))
    pts.append(pts[0])
    ob = tube(m, slot, pts, rr, 6, caps=False)
    lib.transform(ob, lib.TM(c, r))
    return ob


def tleg(m, slot, x, z, h, r0=0.018, r1=0.028, foot='metal', fh=0.03):
    """先の細い丸い脚（下 r0 上 r1）と、金の石突き"""
    cyl(m, slot, (x, fh, z), r0 + (r1 - r0) * fh / h, h - fh, 16, 0.002, rad2=r1)
    if foot:
        cyl(m, foot, (x, 0, z), r0 * 1.05, fh, 16, 0.002, rad2=r0 + (r1 - r0) * fh / h + 0.001)


def sqleg(m, slot, x, z, h, w0=0.03, w1=0.05):
    """先の細い四角の脚"""
    lathe(m, slot, (x, 0, z), [(0, 0), (w0 * 0.707, 0), (w1 * 0.707, h), (0, h)], seg=4, a0=math.pi / 4, a1=math.pi / 4 + TAU, sharp=30)


# ---------------- ソファ・ひじ掛け椅子 ----------------
def sofa_like(m, W, n, slot='fabric', arm=0.2, D=0.95, H=0.82, legh=0.12, pillows=2, armR=0.07, welts=True):
    seatTop = 0.47
    yb0, yb1 = legh, 0.32
    soft(m, slot, (0, (yb0 + yb1) / 2, 0.0), (W, yb1 - yb0, D), rnd=0.035, puff=0.004, step=0.2)
    for sx in (-1, 1):
        for sz in (-1, 1):
            tleg(m, 'wood', sx * (W / 2 - 0.08), sz * (D / 2 - 0.08), legh + 0.005, 0.016, 0.026)
        # ひじ掛け（丸い上面）
        soft(m, slot, (sx * (W / 2 - arm / 2), (yb0 + 0.66) / 2, 0.0), (arm, 0.66 - yb0, D), rnd=armR, puff=0.008, step=0.12, seed=3 + sx)
    # 背もたれの枠
    soft(m, slot, (0, (yb0 + H - 0.1) / 2, -D / 2 + 0.1), (W, H - 0.1 - yb0, 0.2), rnd=0.06, puff=0.006, step=0.15)
    iw = W - 2 * arm
    cw = iw / n
    for k in range(n):
        x = -iw / 2 + cw * (k + 0.5)
        soft(m, slot, (x, (yb1 + seatTop) / 2 + 0.005, 0.07), (cw - 0.012, seatTop - yb1, D - 0.24), rnd=0.05, puff=0.016, wr=0.002, wrf=7, step=0.12, seed=k)
        if welts:
            welt(m, slot, (x, seatTop + 0.012, 0.07), cw - 0.03, D - 0.26, 0.005, 0.045)
        soft(m, slot, (x, seatTop + 0.22, -D / 2 + 0.29), (cw - 0.012, 0.46, 0.2), rnd=0.06, puff=0.03, wr=0.003, wrf=6, step=0.1, r=(-0.17, 0, 0), seed=10 + k)
    for p in range(pillows):
        sx = -1 if p % 2 == 0 else 1
        soft(m, 'pillow', (sx * (iw / 2 - 0.26), seatTop + 0.2, -D / 2 + 0.45), (0.44, 0.44, 0.12), rnd=0.06, puff=0.045, wr=0.004, wrf=8, step=0.08,
             r=(-0.32, sx * 0.3, sx * 0.12), seed=20 + p)
    m.solid(-W / 2, W / 2, 0, seatTop, -D / 2, D / 2)
    m.solid(-W / 2, W / 2, 0, H, -D / 2, -D / 2 + 0.22)
    m.anchors['seat'] = [0, seatTop, 0.1]


def sofa(m):
    sofa_like(m, 2.3, 3)


def sofa2(m):
    sofa_like(m, 1.7, 2, pillows=2)


def armchair(m):
    sofa_like(m, 0.98, 1, arm=0.22, pillows=1, armR=0.09)


def chesterfield(m):
    W, D = 2.2, 0.95
    s = 'leather'
    soft(m, s, (0, 0.24, 0.02), (W, 0.22, 0.9), rnd=0.03, puff=0.004, step=0.2)
    soft(m, s, (0, 0.42, 0.08), (1.72, 0.14, 0.76), rnd=0.045, puff=0.012, wr=0.0015, step=0.12)
    tf = []
    for row, y in enumerate((-0.14, -0.02, 0.10)):
        for k in range(9 if row % 2 == 0 else 8):
            tf.append((-0.72 + 0.18 * k + (0.09 if row % 2 else 0), y, 0))
    soft(m, s, (0, 0.56, -0.36), (W, 0.46, 0.22), rnd=0.06, puff=0.01, step=0.05, tufts=tf, tdepth=0.016, trad=0.075, taxis=(0, 0, 1), sub=1)
    for sx in (-1, 1):
        soft(m, s, (sx * 0.98, 0.42, 0.02), (0.24, 0.40, 0.9), rnd=0.05, puff=0.006, step=0.1)
        cyl(m, s, (sx * 1.0, 0.64, -0.45), 0.13, 0.92, 32, 0.03, r=(math.pi / 2, 0, 0))
        for sz in (-1, 1):
            lathe(m, 'wood', (sx * (W / 2 - 0.1), 0, sz * 0.36), [(0, 0), (0.03, 0), (0.045, 0.03), (0.05, 0.06), (0.035, 0.09), (0.045, 0.13), (0, 0.13)], 20)
    m.solid(-W / 2, W / 2, 0, 0.49, -D / 2, D / 2)
    m.solid(-W / 2, W / 2, 0, 0.8, -D / 2, -0.25)
    m.anchors['seat'] = [0, 0.49, 0.1]


def loungeChair(m):
    """革と成型合板の安楽椅子（オットマンつき。前 +z にオットマン）"""
    tilt = 0.12
    # 座
    soft(m, 'wood', (0, 0.40, 0.04), (0.80, 0.04, 0.62), rnd=0.018, sub=1, step=0.2, r=(tilt, 0, 0))
    soft(m, 'leather', (0, 0.455, 0.05), (0.72, 0.09, 0.56), rnd=0.04, puff=0.012, step=0.06,
         tufts=[(x, 0, z) for x in (-0.18, 0, 0.18) for z in (-0.12, 0.1)], taxis=(0, 1, 0), tdepth=0.014, trad=0.08, r=(tilt, 0, 0))
    # 背と頭
    for (y, z, h, a) in ((0.72, -0.30, 0.44, -0.40), (1.06, -0.44, 0.26, -0.40)):
        soft(m, 'wood', (0, y, z - 0.035), (0.78, h, 0.035), rnd=0.015, sub=1, step=0.2, r=(a, 0, 0))
        soft(m, 'leather', (0, y + 0.01, z + 0.025), (0.70, h - 0.04, 0.085), rnd=0.035, puff=0.012, step=0.06,
             tufts=[(x, yy, 0) for x in (-0.18, 0, 0.18) for yy in ((-0.08, 0.08) if h > 0.3 else (0.0,))], taxis=(0, 0, 1), tdepth=0.012, trad=0.07, r=(a, 0, 0))
    for sx in (-1, 1):
        soft(m, 'leather', (sx * 0.40, 0.60, 0.0), (0.09, 0.055, 0.40), rnd=0.025, puff=0.006, step=0.08)
        box(m, 'chrome', (sx * 0.40, 0.52, -0.05), (0.03, 0.12, 0.05), 0.008)
    # 5本足の台（アルミ）と回る柱
    cyl(m, 'black', (0, 0.18, 0), 0.04, 0.24, 20, 0.004)
    cyl(m, 'chrome', (0, 0.12, 0), 0.06, 0.07, 24, 0.008)
    for k in range(5):
        a = k / 5 * TAU
        tube(m, 'chrome', [(0, 0.14, 0), (math.sin(a) * 0.2, 0.09, math.cos(a) * 0.2), (math.sin(a) * 0.36, 0.035, math.cos(a) * 0.36)], 0.018, 10)
        cyl(m, 'black', (math.sin(a) * 0.36, 0, math.cos(a) * 0.36), 0.022, 0.03, 12, 0.003)
    # オットマン
    oz = 0.82
    soft(m, 'wood', (0, 0.33, oz), (0.62, 0.035, 0.48), rnd=0.015, sub=1, step=0.2, r=(-0.08, 0, 0))
    soft(m, 'leather', (0, 0.38, oz), (0.56, 0.08, 0.42), rnd=0.035, puff=0.012, step=0.06,
         tufts=[(x, 0, 0) for x in (-0.14, 0.14)], taxis=(0, 1, 0), tdepth=0.012, trad=0.07, r=(-0.08, 0, 0))
    cyl(m, 'chrome', (0, 0.08, oz), 0.04, 0.24, 20, 0.004)
    for k in range(4):
        a = k / 4 * TAU + math.pi / 4
        tube(m, 'chrome', [(0, 0.1, oz), (math.sin(a) * 0.28, 0.03, oz + math.cos(a) * 0.28)], 0.015, 10)
    m.solid(-0.42, 0.42, 0, 0.5, -0.4, 0.36)
    m.solid(-0.42, 0.42, 0, 1.15, -0.5, -0.25)
    m.solid(-0.3, 0.3, 0, 0.42, oz - 0.25, oz + 0.25)
    m.anchors['seat'] = [0, 0.47, 0.05]


def diningChair(m):
    soft(m, 'fabric', (0, 0.475, 0.02), (0.47, 0.075, 0.47), rnd=0.025, puff=0.012, step=0.08)
    welt(m, 'fabric', (0, 0.513, 0.02), 0.44, 0.44, 0.004, 0.03)
    box(m, 'wood', (0, 0.405, 0.02), (0.44, 0.07, 0.44), 0.006)
    for sx in (-1, 1):
        tleg(m, 'wood', sx * 0.19, 0.2, 0.4, 0.014, 0.022, 'metal', 0.025)
        # 後ろの脚（反って背もたれへ）
        tube(m, 'wood', [(sx * 0.19, 0, -0.22), (sx * 0.19, 0.2, -0.2), (sx * 0.19, 0.4, -0.19), (sx * 0.195, 0.65, -0.215), (sx * 0.2, 0.92, -0.26)], 0.018, 12,
             rads=[0.013, 0.017, 0.02, 0.018, 0.016])
    soft(m, 'fabric', (0, 0.77, -0.225), (0.43, 0.36, 0.055), rnd=0.025, puff=0.01, step=0.07, r=(-0.13, 0, 0))
    soft(m, 'fabric', (0, 0.95, -0.255), (0.42, 0.05, 0.05), rnd=0.02, step=0.1, r=(-0.13, 0, 0))
    m.solid(-0.25, 0.25, 0, 0.52, -0.25, 0.25)
    m.anchors['seat'] = [0, 0.52, 0.02]


def barStool(m):
    lathe(m, 'leather', (0, 0.72, 0), [(0, 0), (0.17, 0), (0.2, 0.012), (0.212, 0.04), (0.205, 0.07), (0.18, 0.088), (0.1, 0.098), (0, 0.1)], 40)
    ring(m, 'leather', (0, 0.765, 0), 0.208, 0.006, 48, 6)
    tube(m, 'chrome', [(-0.17, 0.80, -0.08)] + [(math.sin(a) * 0.19, 0.83 + 0.06 * math.cos(a) ** 2, -math.cos(a) * 0.19) for a in [(-1.1 + 2.2 * k / 10) for k in range(11)]] + [(0.17, 0.80, -0.08)], 0.009, 8)
    cyl(m, 'chrome', (0, 0.62, 0), 0.06, 0.1, 24, 0.006)
    cyl(m, 'chrome', (0, 0.05, 0), 0.028, 0.58, 20, 0.003)
    lathe(m, 'chrome', (0, 0, 0), [(0, 0), (0.22, 0), (0.225, 0.008), (0.2, 0.025), (0.05, 0.05), (0, 0.05)], 48)
    ring(m, 'chrome', (0, 0.3, 0), 0.17, 0.011, 48, 8)
    for k in range(3):
        a = k / 3 * TAU
        tube(m, 'chrome', [(0, 0.3, 0), (math.sin(a) * 0.17, 0.3, math.cos(a) * 0.17)], 0.008, 8)
    m.solid(-0.22, 0.22, 0, 0.82, -0.22, 0.22)
    m.anchors['seat'] = [0, 0.82, 0]


def officeChair(m):
    soft(m, 'leather', (0, 0.48, 0.03), (0.52, 0.09, 0.5), rnd=0.04, puff=0.015, step=0.07)
    soft(m, 'leather', (0, 0.88, -0.26), (0.5, 0.64, 0.08), rnd=0.05, puff=0.014, step=0.05, r=(-0.15, 0, 0),
         tufts=[(0, y, 0) for y in (-0.18, -0.06, 0.06, 0.18)], tdepth=0.008, trad=0.06)
    box(m, 'black', (0, 0.42, 0.0), (0.4, 0.04, 0.4), 0.008)
    for sx in (-1, 1):
        tube(m, 'chrome', [(sx * 0.2, 0.43, -0.15), (sx * 0.29, 0.5, -0.12), (sx * 0.29, 0.63, -0.05), (sx * 0.29, 0.64, 0.12)], 0.011, 8)
        soft(m, 'leather', (sx * 0.29, 0.66, 0.03), (0.06, 0.035, 0.26), rnd=0.015, step=0.1)
        tube(m, 'chrome', [(sx * 0.12, 0.45, -0.2), (sx * 0.14, 0.6, -0.27), (sx * 0.15, 0.7, -0.3)], 0.01, 8)
    cyl(m, 'chrome', (0, 0.14, 0), 0.025, 0.28, 20, 0.003)
    cyl(m, 'black', (0, 0.1, 0), 0.045, 0.12, 20, 0.004)
    for k in range(5):
        a = k / 5 * TAU
        tube(m, 'chrome', [(0, 0.11, 0), (math.sin(a) * 0.3, 0.07, math.cos(a) * 0.3)], 0.016, 8)
        cyl(m, 'rubber', (math.sin(a) * 0.31 - 0.015, 0.03, math.cos(a) * 0.31), 0.03, 0.03, 14, 0.004, r=(0, 0, math.pi / 2))
    m.solid(-0.3, 0.3, 0, 0.53, -0.3, 0.3)
    m.anchors['seat'] = [0, 0.53, 0.03]


def recliner(m):
    """映画を見る椅子（革・幅広・カップ置きつき）"""
    W = 0.95
    soft(m, 'leather', (0, 0.2, 0.02), (W, 0.28, 0.9), rnd=0.04, puff=0.004, step=0.2)
    soft(m, 'leather', (0, 0.42, 0.08), (0.62, 0.16, 0.72), rnd=0.05, puff=0.02, wr=0.002, step=0.08)
    soft(m, 'leather', (0, 0.80, -0.30), (0.62, 0.74, 0.22), rnd=0.06, puff=0.025, step=0.08, r=(-0.3, 0, 0),
         tufts=[(0, y, 0) for y in (-0.15, 0.1)], tdepth=0.012, trad=0.3)
    soft(m, 'leather', (0, 1.12, -0.44), (0.56, 0.18, 0.18), rnd=0.07, puff=0.03, step=0.08, r=(-0.3, 0, 0))
    for sx in (-1, 1):
        soft(m, 'leather', (sx * 0.4, 0.42, 0.0), (0.16, 0.5, 0.88), rnd=0.06, puff=0.01, step=0.1)
        cyl(m, 'chrome', (sx * 0.4, 0.665, 0.3), 0.045, 0.012, 24, 0.002)
        cyl(m, 'black', (sx * 0.4, 0.62, 0.3), 0.038, 0.05, 20, 0)
    box(m, 'black', (0, 0.03, 0.02), (W - 0.04, 0.06, 0.86), 0.01)
    m.solid(-W / 2, W / 2, 0, 0.5, -0.45, 0.45)
    m.solid(-W / 2, W / 2, 0, 1.2, -0.5, -0.3)
    m.anchors['seat'] = [0, 0.5, 0.08]


def chaise(m):
    """寝椅子（チークの板と白いクッション。頭は -z の側で起きている）"""
    L, W = 2.0, 0.74
    for sx in (-1, 1):
        box(m, 'wood2', (sx * (W / 2 - 0.03), 0.27, 0.0), (0.05, 0.07, L), 0.008)
        for z in (-0.85, 0.85):
            box(m, 'wood2', (sx * (W / 2 - 0.03), 0.12, z), (0.05, 0.24, 0.06), 0.006)
    for k in range(13):
        z = -0.18 + k * 0.088
        box(m, 'wood2', (0, 0.3, z), (W - 0.1, 0.02, 0.065), 0.004)
    a = 0.75
    for k in range(9):
        t = 0.04 + k * 0.088
        box(m, 'wood2', (0, 0.3 + math.sin(a) * t, -0.24 - math.cos(a) * t), (W - 0.1, 0.02, 0.065), 0.004, r=(a, 0, 0))
    soft(m, 'linen', (0, 0.355, 0.4), (W - 0.06, 0.07, 1.24), rnd=0.03, puff=0.01, step=0.1)
    soft(m, 'linen', (0, 0.3 + math.sin(a) * 0.4 + 0.05, -0.24 - math.cos(a) * 0.4 + 0.035), (W - 0.06, 0.07, 0.8), rnd=0.03, puff=0.01, step=0.1, r=(a, 0, 0))
    soft(m, 'pillow', (0, 0.3 + math.sin(a) * 0.62 + 0.12, -0.24 - math.cos(a) * 0.62 + 0.1), (0.42, 0.12, 0.25), rnd=0.05, puff=0.03, step=0.08, r=(a - 0.3, 0, 0))
    m.solid(-W / 2, W / 2, 0, 0.42, -L / 2, L / 2)
    m.anchors['seat'] = [0, 0.42, 0.3]


def ottoman(m):
    prof = [(0, 0)] + [(0.33, 0.0), (0.355, 0.03), (0.37, 0.1), (0.372, 0.2), (0.365, 0.3), (0.34, 0.36)] + [(0.34 - 0.34 * k / 8, 0.36 + 0.035 * math.sin(math.pi * 0.5 * k / 8)) for k in range(1, 9)]
    ob = lathe(m, 'velvet', (0, 0.06, 0), prof, 48, sharp=80)
    import lib
    lib.tuft(ob, [(0, 0.455, 0)], (0, 1, 0), 0.22, 0.03)
    sphere(m, 'button', (0, 0.43, 0), 0.016, 12, 8)
    ring(m, 'velvet', (0, 0.42, 0), 0.34, 0.012, 48, 8)
    for k in range(4):
        a = k / 4 * TAU + math.pi / 4
        cyl(m, 'metal', (math.sin(a) * 0.25, 0, math.cos(a) * 0.25), 0.02, 0.06, 14, 0.003)
    m.solid(-0.37, 0.37, 0, 0.42, -0.37, 0.37)
    m.anchors['seat'] = [0, 0.42, 0]


# ---------------- テーブル ----------------
def diningTable(m):
    L, W, H = 2.4, 1.0, 0.76
    box(m, 'wood', (0, H - 0.025, 0), (L, 0.05, W), 0.012, 3)
    for sx in (-1, 1):
        box(m, 'wood', (sx * (L / 2 - 0.12), H - 0.09, 0), (0.04, 0.08, W - 0.2), 0.004)
        box(m, 'wood', (0, H - 0.09, sx * (W / 2 - 0.08)), (L - 0.2, 0.08, 0.04), 0.004)
        for sz in (-1, 1):
            sqleg(m, 'wood', sx * (L / 2 - 0.12), sz * (W / 2 - 0.1), H - 0.05, 0.035, 0.06)
            cyl(m, 'metal', (sx * (L / 2 - 0.12), 0, sz * (W / 2 - 0.1)), 0.02, 0.035, 4, 0.002, r=(0, math.pi / 4, 0), rad2=0.024)
    m.solid(-L / 2, L / 2, 0, H, -W / 2, W / 2)
    m.anchors['top'] = [0, H, 0]


def roundDining(m):
    R, H = 0.7, 0.76
    lathe(m, 'wood', (0, H - 0.045, 0), [(0, 0), (R - 0.01, 0), (R, 0.012), (R, 0.033), (R - 0.01, 0.045), (0, 0.045)], 64)
    lathe(m, 'wood', (0, 0, 0), [(0, 0), (0.36, 0), (0.37, 0.02), (0.34, 0.04), (0.12, 0.1), (0.07, 0.25), (0.06, 0.45), (0.08, 0.62), (0.16, 0.7), (0.2, 0.715), (0, 0.715)], 48)
    ring(m, 'metal', (0, 0.025, 0), 0.355, 0.008, 64, 6)
    m.solid(-R, R, 0, H, -R, R)
    m.anchors['top'] = [0, H, 0]


def coffeeTable(m):
    L, W, H = 1.3, 0.72, 0.4
    box(m, 'marble', (0, H - 0.025, 0), (L, 0.05, W), 0.014, 3)
    t = 0.022
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(m, 'metal', (sx * (L / 2 - 0.06), (H - 0.05) / 2, sz * (W / 2 - 0.06)), (t, H - 0.05, t), 0.003)
        box(m, 'metal', (sx * (L / 2 - 0.06), 0.08, 0), (t, t, W - 0.12), 0.003)
        box(m, 'metal', (0, 0.08, sx * (W / 2 - 0.06)), (L - 0.12, t, t), 0.003)
        box(m, 'metal', (sx * (L / 2 - 0.06), H - 0.06, 0), (t, t, W - 0.12), 0.003)
        box(m, 'metal', (0, H - 0.06, sx * (W / 2 - 0.06)), (L - 0.12, t, t), 0.003)
    box(m, 'glass', (0, 0.096, 0), (L - 0.13, 0.01, W - 0.13), 0.003)
    # 上に置いた本と小物
    box(m, 'book', (-0.3, H + 0.02, 0.05), (0.32, 0.04, 0.24), 0.003, r=(0, 0.2, 0), var=1)
    box(m, 'book', (-0.31, H + 0.055, 0.04), (0.28, 0.03, 0.22), 0.003, r=(0, 0.05, 0), var=4)
    lathe(m, 'ceramic', (0.32, H, -0.05), [(0, 0), (0.05, 0), (0.09, 0.05), (0.12, 0.08), (0.115, 0.09), (0.08, 0.06), (0, 0.05)], 36)
    m.solid(-L / 2, L / 2, 0, H, -W / 2, W / 2)


def sideTable(m):
    lathe(m, 'marble', (0, 0.53, 0), [(0, 0), (0.25, 0), (0.26, 0.012), (0.26, 0.025), (0.25, 0.035), (0, 0.035)], 48)
    lathe(m, 'metal', (0, 0, 0), [(0, 0), (0.18, 0), (0.185, 0.012), (0.16, 0.02), (0.03, 0.04), (0.018, 0.2), (0.02, 0.48), (0.07, 0.52), (0.08, 0.53), (0, 0.53)], 36)
    m.solid(-0.26, 0.26, 0, 0.57, -0.26, 0.26)


def desk(m):
    L, W, H = 1.7, 0.8, 0.76
    box(m, 'wood', (0, H - 0.02, 0), (L, 0.04, W), 0.01, 3)
    box(m, 'leather', (0, H + 0.002, 0.04), (1.0, 0.004, 0.5), 0.002, 2)
    for sx in (-1, 1):
        x = sx * (L / 2 - 0.25)
        box(m, 'wood', (x, (H - 0.04) / 2 + 0.03, 0), (0.46, H - 0.07, W - 0.06), 0.006)
        box(m, 'wood', (x, 0.015, 0), (0.44, 0.03, W - 0.1), 0.004)
        for k in range(3):
            y = 0.14 + k * 0.21
            box(m, 'wood', (x, y, W / 2 - 0.025), (0.42, 0.19, 0.02), 0.004)
            tube(m, 'metal', [(x - 0.06, y + 0.02, W / 2 - 0.014), (x - 0.06, y + 0.02, W / 2 + 0.01), (x + 0.06, y + 0.02, W / 2 + 0.01), (x + 0.06, y + 0.02, W / 2 - 0.014)], 0.005, 8)
    box(m, 'wood', (0, 0.45, -W / 2 + 0.05), (L - 0.95, 0.5, 0.02), 0.004)
    box(m, 'wood', (0, H - 0.08, 0.32), (0.7, 0.07, 0.02), 0.004)
    m.solid(-L / 2, L / 2, 0, H, -W / 2, W / 2)
    m.anchors['top'] = [0, H, 0]


def nightstand(m):
    W, D = 0.56, 0.44
    box(m, 'wood', (0, 0.4, 0), (W, 0.42, D), 0.008)
    box(m, 'marble', (0, 0.625, 0), (W + 0.02, 0.03, D + 0.02), 0.008, 3)
    for k in range(2):
        y = 0.29 + k * 0.205
        box(m, 'wood', (0, y, D / 2 + 0.008), (W - 0.04, 0.18, 0.02), 0.004)
        cyl(m, 'metal', (0, y, D / 2 + 0.018), 0.012, 0.02, 16, 0.003, r=(math.pi / 2, 0, 0))
        sphere(m, 'metal', (0, y, D / 2 + 0.042), 0.016, 14, 8)
    for sx in (-1, 1):
        for sz in (-1, 1):
            tleg(m, 'wood', sx * (W / 2 - 0.05), sz * (D / 2 - 0.05), 0.2, 0.012, 0.02, 'metal', 0.025)
    m.solid(-W / 2, W / 2, 0, 0.64, -D / 2, D / 2)
    m.anchors['top'] = [0, 0.64, 0]


def tvConsole(m):
    L, D, H = 2.0, 0.45, 0.52
    box(m, 'wood', (0, H / 2 + 0.06, 0), (L, H - 0.12, D), 0.01)
    box(m, 'wood', (0, H - 0.015, 0), (L + 0.02, 0.03, D + 0.02), 0.008, 3)
    box(m, 'black', (0, 0.04, -0.02), (L - 0.1, 0.08, D - 0.1), 0.004)
    for d in range(4):
        x0 = -L / 2 + 0.02 + d * (L - 0.04) / 4
        w = (L - 0.04) / 4 - 0.008
        box(m, 'wood', (x0 + w / 2 + 0.004, H / 2 + 0.05, D / 2 + 0.006), (w, H - 0.16, 0.012), 0.003)
        nf = 11
        for k in range(nf):
            x = x0 + 0.004 + w * (k + 0.5) / nf
            cyl(m, 'wood', (x, 0.13, D / 2 + 0.012), w / nf * 0.5, H - 0.18, 10, 0, r=(0, 0, 0))
        hx = x0 + (w - 0.02 if d % 2 == 0 else 0.03)
        box(m, 'metal', (hx, H / 2 + 0.05, D / 2 + 0.035), (0.012, 0.2, 0.012), 0.004)
    m.solid(-L / 2, L / 2, 0, H, -D / 2, D / 2)
    m.anchors['top'] = [0, H, 0]


# ---------------- 寝室 ----------------
def bed(m):
    W, L = 2.0, 2.15
    soft(m, 'fabric', (0, 0.2, 0.02), (W + 0.1, 0.24, L + 0.08), rnd=0.03, puff=0.003, step=0.25)
    for sx in (-1, 1):
        for sz in (-1, 1):
            cyl(m, 'metal', (sx * (W / 2 - 0.05), 0, sz * (L / 2 - 0.05)), 0.03, 0.08, 16, 0.003, rad2=0.035)
    soft(m, 'linen', (0, 0.43, 0.04), (W - 0.04, 0.22, L - 0.04), rnd=0.06, puff=0.006, step=0.25)
    # 掛け布団（しわ）と、頭の側の折り返し
    soft(m, 'linen', (0, 0.47, 0.36), (W + 0.06, 0.2, L - 0.62), rnd=0.08, puff=0.025, wr=0.007, wrf=5.0, step=0.1, seed=3)
    soft(m, 'linen', (0, 0.585, -0.56), (W + 0.04, 0.045, 0.3), rnd=0.02, puff=0.01, wr=0.004, wrf=7.0, step=0.08, seed=5)
    # ひざ掛け（足もと）
    soft(m, 'fabric2', (0, 0.6, 0.78), (W + 0.1, 0.025, 0.42), rnd=0.012, wr=0.004, wrf=6.0, step=0.07, seed=7)
    for sx in (-1, 1):
        soft(m, 'fabric2', (sx * (W / 2 + 0.06), 0.47, 0.78), (0.02, 0.24, 0.42), rnd=0.01, wr=0.004, wrf=6.0, step=0.07, seed=8)
    # 枕
    for sx in (-1, 1):
        soft(m, 'linen', (sx * 0.45, 0.62, -0.86), (0.78, 0.17, 0.5), rnd=0.07, puff=0.05, wr=0.004, wrf=8, step=0.08, r=(-0.15, 0, 0), seed=11 + sx)
        soft(m, 'pillow', (sx * 0.42, 0.78, -0.95), (0.62, 0.55, 0.14), rnd=0.06, puff=0.05, wr=0.003, wrf=8, step=0.08, r=(-0.35, 0, 0), seed=13 + sx)
    soft(m, 'fabric2', (0, 0.7, -0.72), (0.5, 0.3, 0.12), rnd=0.06, puff=0.04, wr=0.003, step=0.08, r=(-0.25, 0, 0), seed=15)
    # 頭板（ボタン留め）
    tf = []
    for row, y in enumerate((-0.4, -0.2, 0.0, 0.2, 0.4)):
        for k in range(11 if row % 2 == 0 else 10):
            tf.append((-1.0 + 0.2 * k + (0.1 if row % 2 else 0), y, 0))
    soft(m, 'fabric', (0, 0.85, -L / 2 - 0.08), (W + 0.3, 1.2, 0.13), rnd=0.05, puff=0.01, tufts=tf, tdepth=0.018, trad=0.1, sub=1, step=0.07)
    m.solid(-W / 2 - 0.05, W / 2 + 0.05, 0, 0.62, -L / 2, L / 2 + 0.06)
    m.solid(-W / 2 - 0.15, W / 2 + 0.15, 0, 1.45, -L / 2 - 0.15, -L / 2)
    m.anchors['sleep'] = [0, 0.6, 0]


def wardrobe(m):
    W, D, H = 2.0, 0.6, 2.4
    box(m, 'wood', (0, H / 2, 0), (W, H - 0.02, D), 0.01)
    box(m, 'wood', (0, H - 0.03, 0.01), (W + 0.06, 0.06, D + 0.04), 0.012, 3)
    box(m, 'black', (0, 0.04, -0.01), (W - 0.04, 0.08, D - 0.06), 0.004)
    nd = 4
    dw = (W - 0.04) / nd
    for k in range(nd):
        x = -W / 2 + 0.02 + dw * (k + 0.5)
        box(m, 'wood', (x, H / 2 + 0.02, D / 2 + 0.01), (dw - 0.006, H - 0.18, 0.02), 0.004)
        for (yc, hh) in ((0.62, 0.78), (1.62, 1.0)):
            box(m, 'wood', (x, yc, D / 2 + 0.024), (dw - 0.12, hh, 0.012), 0.012, 3)
        hx = x + (dw / 2 - 0.05) * (1 if k % 2 == 0 else -1)
        tube(m, 'metal', [(hx, 1.0, D / 2 + 0.02), (hx, 1.0, D / 2 + 0.05), (hx, 1.35, D / 2 + 0.05), (hx, 1.35, D / 2 + 0.02)], 0.007, 8)
    m.solid(-W / 2, W / 2, 0, H, -D / 2, D / 2)


def dresser(m):
    W, D, H = 1.6, 0.5, 0.86
    box(m, 'wood', (0, H / 2 + 0.05, 0), (W, H - 0.1, D), 0.008)
    box(m, 'marble', (0, H + 0.015, 0), (W + 0.02, 0.03, D + 0.02), 0.008, 3)
    for c in range(2):
        for r in range(3):
            x = (c - 0.5) * (W / 2 - 0.01)
            y = 0.2 + r * 0.23
            box(m, 'wood', (x, y, D / 2 + 0.008), (W / 2 - 0.03, 0.21, 0.016), 0.004)
            tube(m, 'metal', [(x - 0.08, y, D / 2 + 0.014), (x - 0.08, y, D / 2 + 0.035), (x + 0.08, y, D / 2 + 0.035), (x + 0.08, y, D / 2 + 0.014)], 0.006, 8)
    for sx in (-1, 1):
        for sz in (-1, 1):
            tleg(m, 'wood', sx * (W / 2 - 0.05), sz * (D / 2 - 0.05), 0.1, 0.014, 0.022, 'metal', 0.02)
    # 丸い鏡（壁に掛ける）
    ring(m, 'metal', (0, 1.55, -D / 2 + 0.03), 0.45, 0.022, 72, 10, r=(math.pi / 2, 0, 0))
    cyl(m, 'mirror', (0, 1.55, -D / 2 + 0.015), 0.44, 0.012, 64, 0.002, r=(math.pi / 2, 0, 0))
    m.solid(-W / 2, W / 2, 0, H + 0.03, -D / 2, D / 2)


# ---------------- 灯り ----------------
def shade(m, c, r0, r1, h, slot='shade', seg=40):
    ob = lathe(m, slot, c, [(r0, 0), (r1, h)], seg)
    so = ob.modifiers.new('sol', 'SOLIDIFY')
    so.thickness = 0.004
    ring(m, 'metal', (c[0], c[1], c[2]), r0, 0.004, seg, 6)
    ring(m, 'metal', (c[0], c[1] + h, c[2]), r1, 0.004, seg, 6)
    return ob


def tableLamp(m):
    lathe(m, 'ceramic', (0, 0, 0), [(0, 0), (0.07, 0), (0.085, 0.01), (0.11, 0.05), (0.135, 0.13), (0.13, 0.2), (0.105, 0.27), (0.06, 0.33), (0.035, 0.36), (0.032, 0.38), (0, 0.38)], 40)
    cyl(m, 'metal', (0, 0.38, 0), 0.02, 0.06, 16, 0.003)
    cyl(m, 'metal', (0, 0.44, 0), 0.008, 0.16, 10, 0)
    sphere(m, 'bulb', (0, 0.55, 0), 0.045, 14, 8)
    shade(m, (0, 0.44, 0), 0.21, 0.16, 0.27)
    m.ao_floor = True
    m.solid(-0.2, 0.2, 0, 0.72, -0.2, 0.2)
    m.anchors['light'] = [0, 0.56, 0]


def floorLamp(m):
    """弧を描く床置きの灯り（大理石の台・クロムの弧・笠は +z の先 1.3m）"""
    box(m, 'marble', (0, 0.06, -0.05), (0.32, 0.12, 0.32), 0.012, 3)
    pts = [(0, 0.12, -0.05), (0, 0.6, -0.05)] + [(0, 0.6 + 1.4 * math.sin(a), -0.05 + 0.7 - 0.7 * math.cos(a) + 0.65 * (a / (math.pi / 2)) ** 2) for a in [k / 12 * math.pi / 2 for k in range(1, 13)]]
    pts += [(0, 2.0 - 0.25 * k / 5 - 0.05 * (k / 5) ** 2, 1.32 + 0.05 * k / 5) for k in range(1, 6)]
    tube(m, 'chrome', pts, 0.013, 12)
    lathe(m, 'chrome', (0, 1.5, 1.4), [(0.24, 0), (0.235, 0.02), (0.2, 0.1), (0.12, 0.16), (0.04, 0.19), (0, 0.2)], 40)
    lathe(m, 'bulb', (0, 1.5, 1.4), [(0.22, 0.005), (0.18, 0.09), (0.1, 0.14), (0, 0.16)], 32)
    m.solid(-0.17, 0.17, 0, 2.0, -0.22, 0.12)
    m.anchors['light'] = [0, 1.5, 1.4]


def standLamp(m):
    """柱の床置きの灯り（1.7m。金の柱と布の笠）"""
    lathe(m, 'metal', (0, 0, 0), [(0, 0), (0.17, 0), (0.18, 0.012), (0.16, 0.03), (0.03, 0.05), (0, 0.05)], 40)
    cyl(m, 'metal', (0, 0.05, 0), 0.013, 1.3, 14, 0)
    lathe(m, 'metal', (0, 0.6, 0), [(0, 0), (0.025, 0.0), (0.035, 0.04), (0.025, 0.08), (0, 0.08)], 16)
    sphere(m, 'bulb', (0, 1.42, 0), 0.05, 14, 8)
    shade(m, (0, 1.3, 0), 0.24, 0.2, 0.32)
    m.solid(-0.18, 0.18, 0, 1.65, -0.18, 0.18)
    m.anchors['light'] = [0, 1.45, 0]


def pendant(m):
    """天井から下げる灯り（原点は天井の取り付け点。下へ下がる）"""
    cyl(m, 'metal', (0, -0.03, 0), 0.06, 0.03, 24, 0.004)
    cyl(m, 'black', (0, -0.8, 0), 0.003, 0.78, 6, 0)
    lathe(m, 'metal', (0, -1.0, 0), [(0.2, 0), (0.205, 0.01), (0.19, 0.06), (0.14, 0.13), (0.06, 0.19), (0.03, 0.2), (0, 0.2)], 40)
    lathe(m, 'bulb', (0, -1.0, 0), [(0.19, 0.005), (0.16, 0.07), (0.08, 0.14), (0, 0.16)], 32)
    m.ao_floor = False
    m.anchors['light'] = [0, -0.95, 0]


def chandelierS(m):
    """小さなシャンデリア（原点は天井。腕6本とろうそく形の灯り、下がるクリスタル）"""
    cyl(m, 'metal', (0, -0.04, 0), 0.08, 0.04, 24, 0.004)
    cyl(m, 'metal', (0, -0.5, 0), 0.008, 0.46, 8, 0)
    lathe(m, 'metal', (0, -0.9, 0), [(0, 0), (0.05, 0.02), (0.07, 0.08), (0.05, 0.16), (0.03, 0.3), (0.04, 0.38), (0, 0.4)], 24)
    for k in range(6):
        a = k / 6 * TAU
        ca, sa = math.sin(a), math.cos(a)
        tube(m, 'metal', [(ca * 0.04, -0.78, sa * 0.04), (ca * 0.2, -0.86, sa * 0.2), (ca * 0.36, -0.8, sa * 0.36), (ca * 0.4, -0.7, sa * 0.4)], 0.008, 8)
        cyl(m, 'metal', (ca * 0.4, -0.7, sa * 0.4), 0.03, 0.02, 14, 0.003)
        cyl(m, 'ceramic', (ca * 0.4, -0.68, sa * 0.4), 0.012, 0.09, 10, 0.002)
        sphere(m, 'bulb', (ca * 0.4, -0.56, sa * 0.4), (0.016, 0.03, 0.016), 10, 6)
        for d in range(3):
            sphere(m, 'crystal', (ca * (0.25 + d * 0.05), -0.9 - d * 0.04, sa * (0.25 + d * 0.05)), (0.012, 0.03, 0.012), 6, 4)
    m.ao_floor = False
    m.anchors['light'] = [0, -0.65, 0]


# ---------------- テレビ・音・机の上 ----------------
def tv(m):
    """壁掛けのテレビ（原点は画面の中心。+z を向く）。画面 1.42 × 0.80"""
    box(m, 'black', (0, 0, 0), (1.452, 0.832, 0.012), 0.003)
    box(m, 'black', (0, -0.02, -0.028), (1.2, 0.6, 0.04), 0.02, 3)
    box(m, 'screen', (0, 0.004, 0.0062), (1.42, 0.80, 0.001), 0)
    box(m, 'steel', (0, -0.418, 0.0), (0.1, 0.004, 0.008), 0.001)
    m.ao_floor = False
    m.anchors['screen'] = [0, 0.004, 0.0075, 1.42, 0.80]


def speaker(m):
    W, D, H = 0.24, 0.32, 1.02
    box(m, 'wood', (0, 0.06 + H / 2, 0), (W, H, D), 0.012, 3)
    box(m, 'black', (0, 0.06 + H / 2, D / 2 + 0.002), (W - 0.02, H - 0.02, 0.006), 0.003)
    for (y, r) in ((0.28, 0.08), (0.5, 0.08), (0.84, 0.035)):
        ring(m, 'chrome', (0, 0.06 + y, D / 2 + 0.006), r + 0.008, 0.004, 40, 6, r=(math.pi / 2, 0, 0))
        if r > 0.05:
            lathe(m, 'rubber', (0, 0.06 + y, D / 2 + 0.005), [(r + 0.004, 0), (r, -0.006), (r - 0.012, -0.012), (0.03, -0.035), (0.03, -0.03), (0, -0.02)], 32, r=(math.pi / 2, 0, 0))
        else:
            sphere(m, 'steel', (0, 0.06 + y, D / 2 + 0.004), (r * 0.8, r * 0.8, 0.012), 16, 8)
    box(m, 'black', (0, 0.03, 0), (W + 0.04, 0.02, D + 0.04), 0.004)
    for sx in (-1, 1):
        for sz in (-1, 1):
            cyl(m, 'chrome', (sx * 0.12, 0, sz * 0.16), 0.012, 0.02, 12, 0, rad2=0.003)
    m.solid(-W / 2, W / 2, 0, H + 0.06, -D / 2, D / 2)


def computer(m):
    """机の上: 画面・キーボード・マウス（原点は机の上面）"""
    box(m, 'black', (0, 0.36, -0.12), (0.62, 0.36, 0.012), 0.004)
    box(m, 'screen', (0, 0.365, -0.1135), (0.6, 0.335, 0.001), 0)
    box(m, 'steel', (0, 0.14, -0.15), (0.04, 0.26, 0.018), 0.005)
    box(m, 'steel', (0, 0.004, -0.13), (0.22, 0.008, 0.16), 0.004, 3)
    box(m, 'steel', (0, 0.008, 0.12), (0.42, 0.012, 0.13), 0.004)
    for row in range(5):
        for k in range(14):
            box(m, 'black', (-0.195 + k * 0.03, 0.017, 0.07 + row * 0.024), (0.026, 0.008, 0.02), 0.002, 2)
    soft(m, 'black', (0.3, 0.012, 0.12), (0.06, 0.03, 0.1), rnd=0.025, sub=2, step=0.1)
    m.ao_floor = True


MAKERS = {
    'sofa': sofa, 'sofa2': sofa2, 'armchair': armchair, 'chesterfield': chesterfield, 'loungeChair': loungeChair, 'diningChair': diningChair,
    'barStool': barStool, 'officeChair': officeChair, 'recliner': recliner, 'chaise': chaise, 'ottoman': ottoman,
    'diningTable': diningTable, 'roundDining': roundDining, 'coffeeTable': coffeeTable, 'sideTable': sideTable, 'desk': desk,
    'nightstand': nightstand, 'tvConsole': tvConsole, 'bed': bed, 'wardrobe': wardrobe, 'dresser': dresser,
    'tableLamp': tableLamp, 'floorLamp': floorLamp, 'standLamp': standLamp, 'pendant': pendant, 'chandelierS': chandelierS,
    'tv': tv, 'speaker': speaker, 'computer': computer,
}
