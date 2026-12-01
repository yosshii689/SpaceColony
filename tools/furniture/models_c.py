# 植木と、遊び・運動の設備
import math, random
import lib
from lib import box, soft, cyl, sphere, lathe, tube, ring, prism, leaf, TAU, TM


def pot(m, r, h, slot='pot'):
    lathe(m, slot, (0, 0, 0), [(0, 0), (r * 0.72, 0), (r * 0.8, 0.02), (r * 0.98, h * 0.85), (r, h), (r * 0.93, h), (r * 0.9, h * 0.9), (0, h * 0.9)], 40)
    cyl(m, 'soil', (0, h * 0.86, 0), r * 0.9, 0.02, 32, 0)


def plantFig(m):
    """カシワバゴムノキ（背の高い鉢植え 1.8m）"""
    rnd = random.Random(21)
    pot(m, 0.24, 0.42)
    tube(m, 'bark', [(0, 0.38, 0), (0.02, 0.8, 0.01), (-0.01, 1.2, 0.02), (0.01, 1.62, -0.01)], 0.022, 8, rads=[0.026, 0.022, 0.018, 0.012])
    for k in range(46):
        t = rnd.uniform(0.0, 1.0)
        y = 0.62 + t * 1.05
        a = rnd.uniform(0, TAU)
        out = (math.sin(a), rnd.uniform(-0.1, 0.5) + 0.3 * t, math.cos(a))
        L = rnd.uniform(0.2, 0.3) * (1.1 - 0.35 * t)
        leaf(m, 'plant', (math.sin(a) * 0.02, y, math.cos(a) * 0.02), out, L, L * 0.62, curl=0.35, droop=0.25, twist=rnd.uniform(-0.4, 0.4), nl=6, nw=4)
    m.solid(-0.25, 0.25, 0, 1.8, -0.25, 0.25)
    m.ao_dist = 0.3


def plantPalm(m):
    """ケンチャヤシ（羽の形の葉を広げる 1.9m）"""
    rnd = random.Random(5)
    pot(m, 0.26, 0.45)
    for f in range(10):
        a = f / 10 * TAU + rnd.uniform(-0.2, 0.2)
        tilt = rnd.uniform(0.35, 0.9)
        L = rnd.uniform(1.0, 1.35)
        d = (math.sin(a), 0, math.cos(a))
        pts = []
        for k in range(9):
            t = k / 8
            ang = tilt + t * 1.1
            pts.append((d[0] * L * 0.6 * math.sin(ang) * t, 0.42 + L * (0.9 * t - 0.45 * t * t) * (1.0 - 0.3 * tilt), d[2] * L * 0.6 * math.sin(ang) * t))
        tube(m, 'plant2', pts, 0.008, 5, caps=False, rads=[0.012 * (1 - 0.8 * k / 8) for k in range(9)])
        for k in range(2, 9):
            p = pts[k]
            q = pts[k - 1]
            tv = (p[0] - q[0], p[1] - q[1], p[2] - q[2])
            side = (math.cos(a), 0, -math.sin(a))
            ll = 0.26 * (1 - 0.6 * ((k - 2) / 6) ** 2)
            for sd in (-1, 1):
                dirv = (side[0] * sd + tv[0] * 2.0, -0.35, side[2] * sd + tv[2] * 2.0)
                leaf(m, 'plant', p, dirv, ll, 0.035, curl=0.2, droop=0.35, nl=4, nw=1)
    m.solid(-0.26, 0.26, 0, 1.6, -0.26, 0.26)
    m.ao_dist = 0.3


def plantSmall(m):
    """卓上の鉢（胡蝶蘭）"""
    lathe(m, 'pot', (0, 0, 0), [(0, 0), (0.06, 0), (0.08, 0.12), (0.075, 0.12), (0, 0.11)], 28)
    cyl(m, 'soil', (0, 0.1, 0), 0.07, 0.015, 20, 0)
    for k in range(5):
        a = k / 5 * TAU
        leaf(m, 'plant', (0, 0.11, 0), (math.sin(a), 0.15, math.cos(a)), 0.16, 0.06, curl=0.2, droop=0.3, nl=5, nw=2)
    pts = [(0, 0.11, 0), (0.01, 0.3, 0.0), (0.04, 0.42, 0.02), (0.1, 0.46, 0.04), (0.16, 0.44, 0.05)]
    tube(m, 'plant2', pts, 0.003, 5, caps=False)
    for k, p in enumerate(pts[2:] + [(0.2, 0.41, 0.05)]):
        for j in range(5):
            a = j / 5 * TAU
            leaf(m, 'flower', p, (math.sin(a) * 0.6, math.cos(a), 0.5), 0.035, 0.03, curl=-0.1, droop=0.0, nl=2, nw=2, var=1)
    m.solid(-0.08, 0.08, 0, 0.45, -0.08, 0.08)


def poolTable(m):
    """ビリヤード台（2.7 × 1.5）。玉は並べてある"""
    L, W, H = 2.74, 1.52, 0.8
    pl, pw = 2.54, 1.27
    box(m, 'felt', (0, H - 0.03, 0), (pl, 0.04, pw), 0.002)
    for sx in (-1, 1):
        box(m, 'wood', (0, H - 0.02, sx * (W / 2 - 0.06)), (L, 0.07, 0.12), 0.012, 3)
        box(m, 'wood', (sx * (L / 2 - 0.06), H - 0.02, 0), (0.12, 0.07, W), 0.012, 3)
        for half in (-1, 1):
            prism(m, 'felt', [(half * 0.06, sx * pw / 2), (half * (pl / 2 - 0.08), sx * pw / 2), (half * (pl / 2 - 0.11), sx * (pw / 2 - 0.04)), (half * 0.1, sx * (pw / 2 - 0.04))][::(1 if sx * half > 0 else -1)], H - 0.012, H + 0.02, 0.008)
        prism(m, 'felt', [(sx * pl / 2, -pw / 2 + 0.08), (sx * pl / 2, pw / 2 - 0.08), (sx * (pl / 2 - 0.04), pw / 2 - 0.11), (sx * (pl / 2 - 0.04), -pw / 2 + 0.11)][::(1 if sx < 0 else -1)], H - 0.012, H + 0.02, 0.008)
        for k in range(3):
            sphere(m, 'ceramic', ((k - 1) * pl / 4, H + 0.016, sx * (W / 2 - 0.04)), (0.012, 0.003, 0.006), 8, 4)
    box(m, 'wood', (0, H - 0.17, 0), (L - 0.06, 0.2, W - 0.06), 0.01, 3)
    for (x, z) in ((-pl / 2, -pw / 2), (pl / 2, -pw / 2), (-pl / 2, pw / 2), (pl / 2, pw / 2), (0, -pw / 2 - 0.01), (0, pw / 2 + 0.01)):
        cyl(m, 'black', (x, H - 0.012, z), 0.06, 0.035, 20, 0)
        lathe(m, 'leather', (x, H - 0.2, z), [(0, 0), (0.04, 0.0), (0.065, 0.08), (0.07, 0.16), (0, 0.16)], 16)
    for (x, z) in ((-1.15, -0.6), (1.15, -0.6), (-1.15, 0.6), (1.15, 0.6), (0, -0.6), (0, 0.6)):
        lathe(m, 'wood', (x, 0, z), [(0, 0), (0.09, 0), (0.1, 0.04), (0.07, 0.1), (0.06, 0.25), (0.09, 0.4), (0.08, 0.5), (0.06, 0.58), (0.09, 0.6), (0, 0.6)], 20)
    rr = 0.0286
    yb = H - 0.01 + rr
    sphere(m, 'ball', (-0.64, yb, 0), rr, 16, 10, var=0)
    n = 1
    for row in range(5):
        for k in range(row + 1):
            sphere(m, 'ball', (0.64 + row * rr * 1.75, yb, (k - row / 2) * rr * 2.02), rr, 16, 10, var=n)
            n += 1
    for sz in (-1, 1):
        tube(m, 'wood2', [(-1.0, H + 0.025, sz * 0.3), (0.4, H + 0.016, sz * 0.36)], 0.009, 8, rads=[0.012, 0.006])
    m.solid(-L / 2, L / 2, 0, H + 0.03, -W / 2, W / 2)


def treadmill(m):
    L, W = 1.9, 0.85
    box(m, 'black', (0, 0.1, 0.1), (W, 0.2, L), 0.02, 3)
    box(m, 'rubber', (0, 0.205, 0.15), (W - 0.2, 0.012, L - 0.35), 0.004)
    box(m, 'steel', (0, 0.2, -0.78), (W, 0.2, 0.3), 0.04, 3)
    for sx in (-1, 1):
        box(m, 'steel', (sx * (W / 2 - 0.05), 0.215, 0.15), (0.1, 0.02, L - 0.35), 0.006)
        tube(m, 'steel', [(sx * 0.37, 0.25, -0.75), (sx * 0.37, 1.1, -0.68), (sx * 0.35, 1.3, -0.62)], 0.03, 10)
        tube(m, 'chrome', [(sx * 0.35, 1.05, -0.62), (sx * 0.36, 1.05, -0.2), (sx * 0.36, 1.0, -0.1)], 0.016, 10)
        soft(m, 'rubber', (sx * 0.36, 1.05, -0.38), (0.05, 0.05, 0.3), rnd=0.024, sub=1, step=0.1)
    box(m, 'black', (0, 1.32, -0.6), (0.78, 0.36, 0.08), 0.03, 3, r=(-0.5, 0, 0))
    box(m, 'screen', (0, 1.335, -0.555), (0.5, 0.24, 0.002), 0, r=(-0.5, 0, 0))
    m.solid(-W / 2, W / 2, 0, 0.22, -L / 2 + 0.1, L / 2 + 0.1)
    m.solid(-W / 2, W / 2, 0, 1.4, -0.95, -0.55)


def exerciseBike(m):
    tube(m, 'steel', [(0, 0.02, -0.5), (0, 0.02, 0.5)], 0.035, 10)
    tube(m, 'steel', [(0, 0.02, -0.35), (0, 0.45, -0.25), (0, 0.85, -0.18)], 0.04, 10)
    tube(m, 'steel', [(0, 0.02, 0.35), (0, 0.5, 0.25), (0, 1.0, 0.32)], 0.04, 10)
    for sz in (-1, 1):
        box(m, 'black', (0, 0.02, sz * 0.5), (0.55, 0.05, 0.07), 0.02)
    lathe(m, 'chrome', (0.0, 0.42, 0.28), [(0, -0.03), (0.2, -0.03), (0.23, -0.02), (0.23, 0.02), (0.2, 0.03), (0, 0.03)], 48, r=(0, 0, math.pi / 2))
    soft(m, 'black', (0, 0.42, 0.18), (0.12, 0.42, 0.34), rnd=0.05, sub=1, step=0.1)
    cyl(m, 'chrome', (0, 0.4, 0.0), 0.05, 0.04, 20, 0.004, r=(0, 0, math.pi / 2))
    for sx in (-1, 1):
        tube(m, 'chrome', [(0, 0.4, 0.0), (sx * 0.09, 0.4, 0.0), (sx * 0.09, 0.4 - 0.17 * sx, 0.0)], 0.012, 8)
        box(m, 'black', (sx * 0.15, 0.4 - 0.17 * sx, 0.0), (0.1, 0.025, 0.06), 0.008)
    soft(m, 'leather', (0, 0.9, -0.2), (0.17, 0.07, 0.28), rnd=0.035, puff=0.01, sub=1, step=0.08)
    tube(m, 'chrome', [(-0.25, 1.06, 0.42), (-0.2, 1.02, 0.34), (0, 1.0, 0.32), (0.2, 1.02, 0.34), (0.25, 1.06, 0.42)], 0.014, 10)
    for sx in (-1, 1):
        tube(m, 'rubber', [(sx * 0.2, 1.03, 0.355), (sx * 0.25, 1.06, 0.42)], 0.018, 10)
    box(m, 'black', (0, 1.1, 0.33), (0.2, 0.12, 0.05), 0.015, 3, r=(-0.6, 0, 0))
    box(m, 'screen', (0, 1.112, 0.352), (0.15, 0.07, 0.002), 0, r=(-0.6, 0, 0))
    m.solid(-0.3, 0.3, 0, 1.1, -0.55, 0.55)


def weightRack(m):
    """ダンベルの台（2段）と、ダンベル10組"""
    L = 1.4
    for sx in (-1, 1):
        box(m, 'black', (sx * (L / 2 - 0.03), 0.42, 0), (0.05, 0.84, 0.05), 0.006)
        box(m, 'black', (sx * (L / 2 - 0.03), 0.02, 0), (0.06, 0.04, 0.5), 0.006)
    for (y, z, a) in ((0.5, -0.05, -0.25), (0.82, -0.1, -0.35)):
        box(m, 'black', (0, y, z), (L, 0.03, 0.3), 0.006, r=(a, 0, 0))
    for row, (y, z) in enumerate(((0.58, -0.04), (0.9, -0.1))):
        for k in range(5):
            x = -L / 2 + 0.17 + k * 0.265
            s = 0.6 + 0.12 * k + 0.1 * row
            for sd in (-1, 1):
                cyl(m, 'rubber', (x + sd * 0.08 * s - 0.03 * s, y, z), 0.05 * s, 0.06 * s, 6, 0.004, r=(0, 0, math.pi / 2))
            tube(m, 'chrome', [(x - 0.08 * s, y, z), (x + 0.08 * s, y, z)], 0.014, 10)
    m.solid(-L / 2, L / 2, 0, 1.0, -0.25, 0.25)


def weightBench(m):
    soft(m, 'leather', (0, 0.45, 0.2), (0.28, 0.07, 0.75), rnd=0.03, puff=0.01, sub=1, step=0.1)
    soft(m, 'leather', (0, 0.58, -0.4), (0.28, 0.07, 0.6), rnd=0.03, puff=0.01, sub=1, step=0.1, r=(-0.45, 0, 0))
    tube(m, 'black', [(0, 0.4, -0.2), (0, 0.5, -0.45)], 0.025, 8)
    tube(m, 'black', [(0, 0.4, 0.55), (0, 0.4, -0.3)], 0.03, 8)
    for z in (0.5, -0.45):
        tube(m, 'black', [(0, 0.4, z), (0, 0.03, z)], 0.03, 8)
        box(m, 'black', (0, 0.02, z), (0.5, 0.04, 0.06), 0.01)
    m.solid(-0.25, 0.25, 0, 0.5, -0.7, 0.6)


def wineRack(m):
    """壁の酒の棚（1.2 × 2.2）。寝かせた瓶が並ぶ"""
    W, D, H = 1.2, 0.4, 2.2
    rnd = random.Random(9)
    # 背板・天板・底板は左右の側板の間に入れる（側板の外の面と同じ平面に重なると、画面でちらつく）
    box(m, 'wood', (0, H / 2, -D / 2 + 0.01), (W - 0.08, H, 0.02), 0.003)
    for sx in (-1, 1):
        box(m, 'wood', (sx * (W / 2 - 0.02), H / 2, 0), (0.04, H, D), 0.005)
    box(m, 'wood', (0, H - 0.02, 0), (W - 0.08, 0.04, D), 0.006)
    box(m, 'wood', (0, 0.05, 0), (W - 0.08, 0.1, D), 0.004)
    nr, nc = 11, 6
    for r in range(nr):
        y = 0.18 + r * 0.18
        box(m, 'wood', (0, y - 0.06, 0), (W - 0.08, 0.018, D - 0.02), 0.002)
        for c in range(nc):
            x = -W / 2 + 0.08 + c * (W - 0.16) / (nc - 1)
            if rnd.random() < 0.12:
                continue
            v = rnd.randrange(4)
            ob = lathe(m, 'bottle', (0, 0, 0), [(0, 0), (0.037, 0), (0.038, 0.2), (0.03, 0.24), (0.013, 0.27), (0.013, 0.33), (0, 0.33)], 12, var=v)
            lib.transform(ob, TM(t=(x, y, D / 2 - 0.02), r=(-math.pi / 2, 0, 0)))
            cap = cyl(m, 'foil', (0, 0.29, 0), 0.0145, 0.045, 10, 0, var=v)
            lib.transform(cap, TM(t=(x, y, D / 2 - 0.02), r=(-math.pi / 2, 0, 0)))
    m.solid(-W / 2, W / 2, 0, H, -D / 2, D / 2)
    m.ao_dist = 0.2


def washer(m):
    W, D, H = 0.6, 0.62, 0.86
    box(m, 'ceramic', (0, H / 2, 0), (W, H, D), 0.012, 3)
    box(m, 'steel', (0, H - 0.06, D / 2 + 0.002), (W - 0.03, 0.09, 0.006), 0.003)
    cyl(m, 'chrome', (0.18, H - 0.06, D / 2 + 0.005), 0.025, 0.02, 20, 0.004, r=(math.pi / 2, 0, 0))
    box(m, 'screen', (-0.08, H - 0.06, D / 2 + 0.0055), (0.14, 0.04, 0.001), 0)
    ring(m, 'chrome', (0, 0.42, D / 2 + 0.02), 0.2, 0.025, 48, 10, r=(math.pi / 2, 0, 0))
    lathe(m, 'glass', (0, 0.42, D / 2 + 0.01), [(0, 0.03), (0.17, 0.02), (0.19, 0.0)], 40, r=(math.pi / 2, 0, 0))
    m.solid(-W / 2, W / 2, 0, H, -D / 2, D / 2)


def clock(m):
    """柱時計（2.1m。振り子つき）"""
    box(m, 'wood', (0, 0.12, 0), (0.56, 0.24, 0.34), 0.008)
    box(m, 'wood', (0, 0.95, 0), (0.44, 1.42, 0.26), 0.006)
    box(m, 'wood', (0, 1.88, 0), (0.56, 0.46, 0.32), 0.01)
    box(m, 'wood', (0, 2.13, 0), (0.6, 0.06, 0.36), 0.012, 3)
    box(m, 'glass', (0, 0.95, 0.135), (0.3, 1.1, 0.006), 0.002)
    cyl(m, 'ceramic', (0, 1.88, 0.16), 0.17, 0.008, 48, 0.002, r=(math.pi / 2, 0, 0))
    ring(m, 'metal', (0, 1.88, 0.17), 0.175, 0.008, 48, 6, r=(math.pi / 2, 0, 0))
    for k in range(12):
        a = k / 12 * TAU
        box(m, 'black', (math.sin(a) * 0.145, 1.88 + math.cos(a) * 0.145, 0.169), (0.01, 0.025, 0.002), 0, r=(0, 0, -a))
    box(m, 'black', (0.03, 1.92, 0.172), (0.008, 0.09, 0.002), 0, r=(0, 0, -0.6))
    box(m, 'black', (-0.02, 1.85, 0.173), (0.006, 0.13, 0.002), 0, r=(0, 0, 2.6))
    tube(m, 'metal', [(0, 1.6, 0.05), (0, 0.75, 0.05)], 0.004, 6)
    cyl(m, 'metal', (0, 0.72, 0.05), 0.08, 0.012, 32, 0.003, r=(math.pi / 2, 0, 0))
    m.solid(-0.3, 0.3, 0, 2.16, -0.18, 0.18)


def massageChair(m):
    soft(m, 'leather', (0, 0.3, 0.05), (0.8, 0.4, 0.9), rnd=0.08, puff=0.01, sub=1, step=0.1)
    soft(m, 'leather', (0, 0.55, 0.08), (0.56, 0.12, 0.62), rnd=0.05, puff=0.02, sub=1, step=0.08)
    soft(m, 'leather', (0, 0.95, -0.35), (0.6, 0.85, 0.24), rnd=0.08, puff=0.03, sub=1, step=0.08, r=(-0.45, 0, 0))
    for sx in (-1, 1):
        soft(m, 'leather', (sx * 0.37, 0.6, 0.05), (0.18, 0.4, 0.8), rnd=0.08, puff=0.01, sub=1, step=0.1)
        box(m, 'chrome', (sx * 0.37, 0.8, 0.05), (0.19, 0.012, 0.6), 0.005)
    soft(m, 'leather', (0, 0.25, 0.62), (0.5, 0.45, 0.24), rnd=0.06, puff=0.01, sub=1, step=0.1, r=(0.6, 0, 0))
    box(m, 'screen', (0.37, 0.81, 0.22), (0.1, 0.002, 0.08), 0)
    m.solid(-0.47, 0.47, 0, 0.62, -0.5, 0.75)
    m.solid(-0.47, 0.47, 0, 1.3, -0.65, -0.3)
    m.anchors['seat'] = [0, 0.62, 0.08]


MAKERS = {
    'plantFig': plantFig, 'plantPalm': plantPalm, 'plantSmall': plantSmall,
    'poolTable': poolTable, 'treadmill': treadmill, 'exerciseBike': exerciseBike, 'weightRack': weightRack, 'weightBench': weightBench,
    'wineRack': wineRack, 'washer': washer, 'clock': clock, 'massageChair': massageChair,
}
