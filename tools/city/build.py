# 街の立体部品（街灯・信号機・バス停・ベンチ・噴水・パーゴラ・カフェ席・自販機・屋上設備・橋のアーチ等）を
# Blender で生成し、js/city_props_data.js に書き出す。
#   blender -b --factory-startup --python tools/city/build.py
#   blender -b --factory-startup --python tools/city/build.py -- --preview /tmp/city_prev
import sys, os, math, array, base64, json, importlib

HERE = os.path.dirname(os.path.abspath(__file__))
FURN_DIR = os.path.normpath(os.path.join(HERE, '..', 'furniture'))
sys.path.insert(0, FURN_DIR)

import bpy, bmesh
from mathutils import Vector, Matrix
import lib
importlib.reload(lib)
from lib import Model, box, cyl, sphere, lathe, tube, ring, prism, leaf, arc_pts, auto_smooth, add_bevel

TAU = math.pi * 2


def strut(m, slot, a, b, rad, seg=5):
    """2点 a → b を結ぶ細い支柱・ケーブル"""
    tube(m, slot, [a, b], rad, seg=seg, caps=False)


# ================= 1. 街灯（大通り・通り用のモダン湾曲LED街灯、高さ 8.5m、+Z方向へ張り出し） =================
def mk_streetLamp(m):
    m.ao_dist = 0.9
    cyl(m, 'iron', (0, -0.25, 0), 0.24, 0.45, seg=8, bev=0.0, rad2=0.21)
    cyl(m, 'iron', (0, 0.20, 0), 0.20, 0.85, seg=8, bev=0.0, rad2=0.14)
    cyl(m, 'chrome', (0, 1.05, 0), 0.145, 0.08, seg=8, bev=0.0)
    pts = [(0, 1.08, 0), (0, 4.2, 0), (0, 6.2, 0.02)]
    rads = [0.115, 0.095, 0.08]
    for k in range(1, 7):
        t = k / 6.0
        a = t * (math.pi * 0.56)
        pts.append((0, 6.2 + math.sin(a) * 2.25, (1.0 - math.cos(a)) * 1.95))
        rads.append(0.08 - 0.032 * t)
    tube(m, 'iron', pts, 0.07, seg=7, caps=True, rads=rads)
    hz, hy = pts[-1][2] + 0.18, pts[-1][1] - 0.04
    box(m, 'iron', (0, hy + 0.05, hz), (0.42, 0.12, 0.96), bev=0.02, seg=1)
    box(m, 'steel', (0, hy + 0.11, hz - 0.08), (0.32, 0.04, 0.62), bev=0.0, seg=1)
    box(m, 'lamp', (0, hy - 0.03, hz + 0.04), (0.34, 0.06, 0.78), bev=0.0, seg=1)
    tube(m, 'iron', [(0, 3.85, -0.05), (0, 4.12, -0.45), (0, 4.22, -0.82)], 0.036, seg=6)
    box(m, 'iron', (0, 4.25, -0.95), (0.24, 0.08, 0.44), bev=0.0, seg=1)
    box(m, 'lamp', (0, 4.20, -0.95), (0.19, 0.04, 0.34), bev=0.0, seg=1)


# ================= 2. 公園・遊歩道ランタン街灯（高さ 4.3m） =================
def mk_parkLamp(m):
    m.ao_dist = 0.7
    lathe(m, 'iron', (0, 0, 0), [
        (0.24, -0.25), (0.24, 0.08), (0.20, 0.14), (0.17, 0.55),
        (0.11, 0.72), (0.075, 0.85), (0.055, 3.45), (0.11, 3.55), (0.09, 3.64)
    ], seg=8, sharp=35)
    cyl(m, 'lamp', (0, 3.64, 0), 0.14, 0.48, seg=8, bev=0.0, rad2=0.19)
    for k in range(4):
        a = k * TAU / 4
        strut(m, 'iron', (math.cos(a) * 0.16, 3.63, math.sin(a) * 0.16),
              (math.cos(a) * 0.22, 4.13, math.sin(a) * 0.22), 0.015, seg=4)
    lathe(m, 'iron', (0, 4.12, 0), [
        (0.29, 0.0), (0.26, 0.05), (0.14, 0.20), (0.04, 0.26), (0.055, 0.32), (0.0, 0.40)
    ], seg=8, sharp=35)


# ================= 3. 交差点の信号機（L字アーム・3灯+歩行者信号・道路名板、+Z方向へ張り出し） =================
def mk_trafficLight(m):
    m.ao_dist = 0.8
    cyl(m, 'steel', (0, -0.25, 0), 0.25, 0.36, seg=8, bev=0.0)
    cyl(m, 'steel', (0, 0.10, 0), 0.14, 6.45, seg=8, bev=0.0, rad2=0.105)
    cyl(m, 'steel', (0, 6.55, 0), 0.115, 0.08, seg=8, bev=0.0, rad2=0.06)
    box(m, 'steel', (-0.24, 1.65, 0.0), (0.24, 0.72, 0.34), bev=0.0, seg=1)
    tube(m, 'steel', [(0, 5.75, 0.0), (0, 5.82, 2.2), (0, 5.86, 4.55)], 0.065, seg=7, rads=[0.075, 0.065, 0.05])
    strut(m, 'steel', (0, 6.32, 0.05), (0, 5.86, 3.2), 0.032, seg=5)
    box(m, 'signblue', (0, 5.42, 1.55), (0.06, 0.46, 1.35), bev=0.0, seg=1)
    box(m, 'lightbox', (0.035, 5.42, 1.55), (0.01, 0.22, 1.05), bev=0.0, seg=1)
    box(m, 'lightbox', (-0.035, 5.42, 1.55), (0.01, 0.22, 1.05), bev=0.0, seg=1)
    def add_head(xc, yc, zc, facing_x):
        box(m, 'iron', (xc, yc, zc), (0.26, 0.48, 1.36), bev=0.0, seg=1)
        s = 1 if facing_x else -1
        for slot, dz in (('sig_green', -0.40), ('sig_amber', 0.0), ('sig_red', 0.40)):
            cyl(m, slot, (xc + s * 0.11, yc, zc + dz), 0.135, 0.05, seg=8, bev=0.0,
                r=(0, 0, -math.pi / 2 if s > 0 else math.pi / 2))
            box(m, 'iron', (xc + s * 0.24, yc + 0.13, zc + dz), (0.24, 0.03, 0.28), bev=0.0, seg=1)
    add_head(0.0, 5.75, 3.65, True)
    add_head(-0.22, 5.75, 3.65, False)
    box(m, 'iron', (0.0, 3.10, 0.34), (0.24, 0.68, 0.24), bev=0.0, seg=1)
    box(m, 'sig_red', (0.0, 3.24, 0.46), (0.15, 0.17, 0.03), bev=0.0, seg=1)
    box(m, 'sig_green', (0.0, 2.96, 0.46), (0.15, 0.17, 0.03), bev=0.0, seg=1)


# ================= 4. 街路樹の植樹枡・鋳鉄グレーチング（2.2m × 2.2m） =================
def mk_treeGrate(m):
    m.ao_dist = 0.4
    S = 2.25
    for sd in (-1, 1):
        box(m, 'stone', (0, 0.02, sd * (S / 2 - 0.11)), (S, 0.22, 0.22), bev=0.0, seg=1)
        box(m, 'stone', (sd * (S / 2 - 0.11), 0.02, 0), (0.22, 0.22, S - 0.44), bev=0.0, seg=1)
    box(m, 'soil', (0, -0.02, 0), (S - 0.42, 0.10, S - 0.42), bev=0.0, seg=1)
    for k in (-0.64, 0.64):
        box(m, 'iron', (k, 0.045, 0), (0.06, 0.035, S - 0.46), bev=0.0, seg=1)
        box(m, 'iron', (0, 0.045, k), (S - 0.46, 0.035, 0.06), bev=0.0, seg=1)
    ring(m, 'iron', (0, 0.05, 0), 0.42, 0.03, seg=12, rseg=4)


# ================= 5. 公園・歩道ベンチ（鋳鉄曲線フレーム + 温かみのある木製スラット、幅 2.0m） =================
def mk_bench(m):
    m.ao_dist = 0.45
    for x in (-0.84, 0.0, 0.84):
        outer = abs(x) > 0.1
        tube(m, 'iron', [(x, -0.10, 0.25), (x, 0.42, 0.24), (x, 0.42, -0.20), (x, -0.10, -0.24)], 0.028, seg=5)
        tube(m, 'iron', [(x, 0.42, -0.20), (x, 0.65, -0.27), (x, 0.88, -0.34)], 0.025, seg=5)
        if outer:
            tube(m, 'iron', [(x, 0.42, 0.24), (x, 0.61, 0.22), (x, 0.62, -0.25)], 0.024, seg=5)
    strut(m, 'iron', (-0.84, 0.20, 0.0), (0.84, 0.20, 0.0), 0.018, seg=4)
    for y, z, ang in ((0.44, 0.20, 0.08), (0.435, 0.05, 0.02), (0.445, -0.11, -0.07)):
        box(m, 'wood', (0, y, z), (2.02, 0.038, 0.13), bev=0.0, seg=1, r=(ang, 0, 0))
    for y, z in ((0.61, -0.25), (0.79, -0.31)):
        box(m, 'wood', (0, y, z), (2.02, 0.13, 0.034), bev=0.0, seg=1, r=(-0.30, 0, 0))


# ================= 6. モダンなバス停シェルター（ガラス張り・曲面屋根・電照路線図・ベンチ付き、+Z正面） =================
def mk_busStop(m):
    m.ao_dist = 0.85
    for x in (-2.05, -0.45, 1.15):
        box(m, 'iron', (x, 1.35, -0.68), (0.11, 2.95, 0.11), bev=0.0, seg=1)
        tube(m, 'iron', [(x, 2.70, -0.82), (x, 2.82, 0.0), (x, 2.74, 0.92)], 0.048, seg=6)
    box(m, 'iron', (-0.45, 2.81, 0.05), (4.10, 0.08, 1.82), bev=0.015, seg=1)
    box(m, 'glass', (-0.45, 2.84, 0.05), (3.85, 0.04, 1.56), bev=0.0, seg=1)
    box(m, 'lamp', (-0.45, 2.75, -0.10), (3.40, 0.035, 0.10), bev=0.0, seg=1)
    for x in (-1.25, 0.35):
        box(m, 'glass', (x, 1.42, -0.68), (1.46, 2.28, 0.03), bev=0.0, seg=1)
        box(m, 'chrome', (x, 2.58, -0.68), (1.50, 0.05, 0.06), bev=0.0, seg=1)
        box(m, 'chrome', (x, 0.26, -0.68), (1.50, 0.05, 0.06), bev=0.0, seg=1)
    box(m, 'iron', (1.45, 1.42, 0.05), (0.20, 2.58, 1.48), bev=0.015, seg=1)
    box(m, 'lightbox', (1.45, 1.44, 0.05), (0.22, 2.02, 1.18), bev=0.0, seg=1)
    box(m, 'wood', (-0.65, 0.46, -0.34), (2.40, 0.06, 0.44), bev=0.0, seg=1)
    for x in (-1.65, 0.35):
        box(m, 'iron', (x, 0.20, -0.36), (0.07, 0.52, 0.34), bev=0.0, seg=1)
    cyl(m, 'steel', (-2.42, -0.15, 0.35), 0.042, 2.65, seg=7, bev=0.0)
    cyl(m, 'signblue', (-2.42, 2.28, 0.32), 0.27, 0.06, seg=12, bev=0.0, r=(math.pi / 2, 0, 0))
    cyl(m, 'lightbox', (-2.42, 2.28, 0.312), 0.21, 0.076, seg=12, bev=0.0, r=(math.pi / 2, 0, 0))


# ================= 7. 街角の自動販売機 + リサイクルBOX（日本的な都会のリアル感！+Z正面） =================
def mk_vending(m):
    m.ao_dist = 0.55
    box(m, 'paint', (-0.18, 0.96, 0.0), (1.12, 1.96, 0.72), bev=0.02, seg=1)
    box(m, 'iron', (-0.18, -0.04, 0.0), (1.06, 0.20, 0.66), bev=0.0, seg=1)
    box(m, 'iron', (-0.18, 1.34, 0.35), (0.96, 0.84, 0.05), bev=0.0, seg=1)
    box(m, 'lightbox', (-0.18, 1.34, 0.365), (0.88, 0.76, 0.03), bev=0.0, seg=1)
    for y in (1.12, 1.34, 1.56):
        box(m, 'iron', (-0.18, y, 0.382), (0.86, 0.025, 0.015), bev=0.0, seg=1)
    box(m, 'iron', (-0.18, 0.42, 0.355), (0.84, 0.32, 0.04), bev=0.0, seg=1)
    box(m, 'steel', (0.14, 0.76, 0.36), (0.24, 0.22, 0.03), bev=0.0, seg=1)
    box(m, 'steel', (0.64, 0.44, 0.04), (0.42, 0.92, 0.44), bev=0.015, seg=1)
    cyl(m, 'iron', (0.64, 0.72, 0.26), 0.075, 0.03, seg=8, bev=0.0, r=(math.pi / 2, 0, 0))


# ================= 8. 歩道ボラード（車止め・夜間足元リング照明付き、高さ 0.92m） =================
def mk_bollard(m):
    m.ao_dist = 0.35
    cyl(m, 'iron', (0, -0.15, 0), 0.095, 0.22, seg=8, bev=0.0)
    cyl(m, 'iron', (0, 0.05, 0), 0.078, 0.70, seg=10, bev=0.0)
    cyl(m, 'lamp', (0, 0.75, 0), 0.074, 0.065, seg=10, bev=0.0)
    cyl(m, 'chrome', (0, 0.815, 0), 0.080, 0.11, seg=10, bev=0.0, rad2=0.068)


# ================= 9. 歩道・広場の彫刻石プランター（層状の観葉リーフ・花付き、1.35m × 1.35m） =================
def mk_planter(m):
    m.ao_dist = 0.45
    box(m, 'stone2', (0, 0.02, 0), (1.28, 0.26, 1.28), bev=0.0, seg=1)
    box(m, 'stone', (0, 0.36, 0), (1.18, 0.50, 1.18), bev=0.0, seg=1)
    box(m, 'stone', (0, 0.64, 0), (1.36, 0.11, 1.36), bev=0.018, seg=1)
    box(m, 'soil', (0, 0.66, 0), (1.06, 0.06, 1.06), bev=0.0, seg=1)
    # 軽量かつくっきりした放射状リーフ（14枚 × 3分割）
    for tier, (n_leaf, elev, L, W, droop, y0) in enumerate([
        (8, 0.54, 0.64, 0.19, 0.25, 0.70),
        (6, 1.02, 0.52, 0.16, 0.16, 0.74),
    ]):
        for k in range(n_leaf):
            a = k * TAU / n_leaf + tier * 0.42
            dx = math.cos(a) * math.cos(elev)
            dy = math.sin(elev)
            dz = math.sin(a) * math.cos(elev)
            leaf(m, 'foliage', (math.cos(a) * 0.08, y0, math.sin(a) * 0.08),
                 (dx, dy, dz), L, W, curl=0.20, droop=droop, nl=3, nw=1, thick=0.012)
    for k in range(5):
        a = k * TAU / 5 + 0.25
        sphere(m, 'flower', (math.cos(a) * 0.22, 1.05 + 0.05 * (k % 2), math.sin(a) * 0.22), (0.095, 0.07, 0.095), seg=6, ring=4)


# ================= 10. 公園の多層彫刻石噴水（直径 14.5m、高さ 5.8m、水盤・二段鉢・放物水柱・水中ライト） =================
def mk_fountain(m):
    m.ao_dist = 1.4
    lathe(m, 'stone2', (0, 0, 0), [
        (7.55, -0.45), (7.55, 0.12), (7.30, 0.16), (7.30, 0.34), (7.05, 0.38)
    ], seg=18, sharp=35)
    lathe(m, 'stone', (0, 0, 0), [
        (7.15, 0.34), (7.15, 0.78), (7.32, 0.84), (7.32, 0.96), (6.58, 0.96), (6.58, 0.82), (6.48, 0.34)
    ], seg=18, sharp=35)
    cyl(m, 'water', (0, 0.35, 0), 6.55, 0.44, seg=18, bev=0.0)
    ring(m, 'lamp', (0, 0.78, 0), 3.35, 0.08, seg=18, rseg=5)
    lathe(m, 'stone', (0, 0, 0), [
        (1.65, 0.35), (1.55, 0.90), (1.15, 1.15), (0.82, 1.55), (0.72, 2.05),
        (2.45, 2.38), (2.68, 2.68), (2.52, 2.74), (2.15, 2.48), (0.68, 2.35),
        (0.55, 2.75), (0.48, 3.45), (1.42, 3.72), (1.55, 3.92), (1.42, 3.97),
        (1.15, 3.78), (0.42, 3.72), (0.34, 4.25), (0.20, 4.55), (0.0, 4.70)
    ], seg=16, sharp=42)
    cyl(m, 'water', (0, 2.50, 0), 2.36, 0.14, seg=14, bev=0.0)
    cyl(m, 'water', (0, 3.78, 0), 1.32, 0.12, seg=12, bev=0.0)
    lathe(m, 'foam', (0, 4.55, 0), [
        (0.08, 0.0), (0.16, 0.75), (0.32, 1.30), (0.22, 1.55), (0.0, 1.65)
    ], seg=10, sharp=50)
    for k in range(8):
        a = k * TAU / 8
        ca, sa = math.cos(a), math.sin(a)
        pts = [(ca * (5.4 * (1.0 - j / 6.0) + 1.9 * j / 6.0),
                0.78 + 2.55 * (4.0 * (j / 6.0) * (1.0 - j / 6.0)) + 0.55 * (j / 6.0),
                sa * (5.4 * (1.0 - j / 6.0) + 1.9 * j / 6.0)) for j in range(7)]
        tube(m, 'foam', pts, 0.055, seg=5, caps=False)


# ================= 11. 公園の木製パーゴラ / あずまや（7.6m × 4.6m × 3.45m） =================
def mk_pergola(m):
    m.ao_dist = 0.9
    W, D, H = 7.4, 4.4, 3.35
    for sx in (-1, 1):
        for sz in (-1, 1):
            px, pz = sx * (W / 2 - 0.45), sz * (D / 2 - 0.45)
            box(m, 'stone', (px, 0.30, pz), (0.48, 0.85, 0.48), bev=0.0, seg=1)
            box(m, 'wood', (px, 1.95, pz), (0.26, 2.75, 0.26), bev=0.0, seg=1)
            strut(m, 'wood', (px, 2.55, pz), (px - sx * 0.65, H - 0.15, pz), 0.06, seg=4)
            strut(m, 'wood', (px, 2.55, pz), (px, H - 0.15, pz - sz * 0.60), 0.06, seg=4)
    for sz in (-1, 1):
        box(m, 'wood', (0, H, sz * (D / 2 - 0.45)), (W + 0.5, 0.22, 0.24), bev=0.0, seg=1)
    for k in range(8):
        x = -W / 2 + 0.3 + k * (W - 0.6) / 7.0
        box(m, 'wood2', (x, H + 0.18, 0), (0.12, 0.16, D + 0.55), bev=0.0, seg=1)
    for x in (-1.5, 1.5):
        strut(m, 'iron', (x, H + 0.12, 0), (x, H - 0.40, 0), 0.015, seg=4)
        sphere(m, 'lamp', (x, H - 0.48, 0), 0.14, seg=8, ring=6)
    box(m, 'stone2', (0, -0.05, 0), (W + 0.6, 0.20, D + 0.6), bev=0.0, seg=1)


# ================= 12. 街角カフェのテラス席（丸テーブル + イス2脚 + パラソル） =================
def mk_cafeSet(m):
    m.ao_dist = 0.5
    cyl(m, 'iron', (0, -0.06, 0), 0.26, 0.10, seg=10, bev=0.0, rad2=0.14)
    cyl(m, 'iron', (0, 0.04, 0), 0.036, 0.72, seg=7, bev=0.0)
    cyl(m, 'stone', (0, 0.74, 0), 0.48, 0.045, seg=12, bev=0.0)
    cyl(m, 'lightbox', (-0.18, 0.785, 0.10), 0.045, 0.075, seg=6, bev=0.0)
    cyl(m, 'lightbox', (0.16, 0.785, -0.12), 0.045, 0.075, seg=6, bev=0.0)
    for sd in (-1, 1):
        cx = sd * 0.78
        for lx in (-0.18, 0.18):
            for lz in (-0.18, 0.18):
                strut(m, 'iron', (cx + lx, -0.04, lz), (cx + lx * 0.9, 0.44, lz * 0.9), 0.015, seg=4)
        cyl(m, 'wood2', (cx, 0.44, 0), 0.22, 0.032, seg=10, bev=0.0)
        tube(m, 'iron', [(cx + sd * 0.18, 0.45, -0.16), (cx + sd * 0.23, 0.85, -0.14),
                         (cx + sd * 0.23, 0.85, 0.14), (cx + sd * 0.18, 0.45, 0.16)], 0.016, seg=4)
        box(m, 'wood2', (cx + sd * 0.21, 0.75, 0), (0.025, 0.14, 0.32), bev=0.0, seg=1)
    cyl(m, 'wood', (0, 0.78, 0), 0.028, 1.85, seg=6, bev=0.0)
    lathe(m, 'paint', (0, 2.22, 0), [
        (1.38, 0.0), (1.36, 0.12), (1.02, 0.30), (0.48, 0.46), (0.04, 0.56), (0.0, 0.62)
    ], seg=8, sharp=25)


# ================= 13. 商店前の電照A型メニュー看板（高さ 1.22m） =================
def mk_shopSign(m):
    m.ao_dist = 0.35
    for sd in (-1, 1):
        box(m, 'iron', (0, 0.55, sd * 0.19), (0.64, 1.24, 0.045), bev=0.0, seg=1, r=(sd * 0.22, 0, 0))
        box(m, 'lightbox', (0, 0.64, sd * 0.21), (0.54, 0.84, 0.018), bev=0.0, seg=1, r=(sd * 0.22, 0, 0))
    box(m, 'iron', (0, 1.15, 0), (0.66, 0.06, 0.08), bev=0.0, seg=1)


# ================= 14. 屋上HVAC大型空調チラー（3.8m × 2.4m × 2.1m） =================
def mk_hvac(m):
    m.ao_dist = 0.8
    for sz in (-0.95, 0.95):
        box(m, 'iron', (0, 0.10, sz), (3.85, 0.20, 0.22), bev=0.0, seg=1)
    box(m, 'steel', (0, 1.02, 0), (3.65, 1.66, 2.15), bev=0.02, seg=1)
    for sz in (-1, 1):
        for y in (0.62, 1.02, 1.42):
            box(m, 'iron', (0, y, sz * 1.09), (3.10, 0.18, 0.05), bev=0.0, seg=1)
    for sx in (-0.92, 0.92):
        cyl(m, 'iron', (sx, 1.85, 0), 0.72, 0.28, seg=12, bev=0.0, rad2=0.68)
        cyl(m, 'stone2', (sx, 1.88, 0), 0.62, 0.12, seg=10, bev=0.0)
        for k in range(3):
            a = k * TAU / 3 + 0.3
            box(m, 'steel', (sx + math.cos(a) * 0.28, 2.02, math.sin(a) * 0.28), (0.48, 0.03, 0.14), bev=0.0, seg=1, r=(0.25, a, 0))
    tube(m, 'chrome', [(1.82, 0.65, 0.35), (2.10, 0.65, 0.35), (2.10, 0.15, 0.35)], 0.08, seg=6)


# ================= 15. 屋上高架貯水タンク（鉄骨脚＋円筒タンク＋円錐屋根＋手すり、高さ 5.4m） =================
def mk_waterTank(m):
    m.ao_dist = 0.9
    legs = [(-1.05, -1.05), (1.05, -1.05), (1.05, 1.05), (-1.05, 1.05)]
    for x, z in legs:
        strut(m, 'iron', (x * 1.15, -0.10, z * 1.15), (x * 0.92, 2.05, z * 0.92), 0.08, seg=6)
    for k in range(4):
        a, b = legs[k], legs[(k + 1) % 4]
        strut(m, 'iron', (a[0] * 1.1, 0.25, a[1] * 1.1), (b[0] * 0.95, 1.85, b[1] * 0.95), 0.035, seg=4)
        strut(m, 'iron', (b[0] * 1.1, 0.25, b[1] * 1.1), (a[0] * 0.95, 1.85, a[1] * 0.95), 0.035, seg=4)
    cyl(m, 'iron', (0, 1.98, 0), 1.65, 0.12, seg=14, bev=0.0)
    ring(m, 'steel', (0, 2.85, 0), 1.60, 0.025, seg=14, rseg=4)
    cyl(m, 'steel', (0, 2.10, 0), 1.32, 2.45, seg=14, bev=0.0)
    for y in (2.65, 3.85):
        ring(m, 'iron', (0, y, 0), 1.34, 0.03, seg=14, rseg=4)
    cyl(m, 'stone', (0, 4.55, 0), 1.42, 0.85, seg=14, bev=0.0, rad2=0.14)
    cyl(m, 'iron', (0, -0.10, 0), 0.16, 2.20, seg=7, bev=0.0)


# ================= 16. 屋上通信鉄塔マスト（トラス鉄塔 + マイクロ波パラボラ + 航空障害灯、高さ 16.5m） =================
def mk_commMast(m):
    m.ao_dist = 1.0
    H, levels = 12.0, 4
    def corner(k, t):
        w = 1.0 * (1.0 - t) + 0.18 * t
        return ((-w if k in (0, 3) else w), t * H, (-w if k in (0, 1) else w))
    for k in range(4):
        strut(m, 'steel', corner(k, 0.0), corner(k, 1.0), 0.065, seg=5)
    for lv in range(levels):
        t0, t1 = lv / levels, (lv + 1) / levels
        for k in range(4):
            k1 = (k + 1) % 4
            strut(m, 'steel', corner(k, t1), corner(k1, t1), 0.032, seg=4)
            strut(m, 'steel', corner(k, t0), corner(k1, t1), 0.028, seg=4)
    for h_p, rad in ((7.2, 1.25), (11.8, 0.95)):
        cyl(m, 'iron', (0, h_p, 0), rad, 0.10, seg=10, bev=0.0)
        ring(m, 'steel', (0, h_p + 0.85, 0), rad, 0.022, seg=10, rseg=4)
    for a, y in ((0.3, 8.2), (2.4, 9.6), (4.5, 10.8)):
        ca, sa = math.cos(a), math.sin(a)
        cyl(m, 'stone', (ca * 0.72, y, sa * 0.72), 0.52, 0.24, seg=10, bev=0.0, rad2=0.46,
            r=(math.pi / 2, a + math.pi / 2, 0))
    cyl(m, 'chrome', (0, 12.0, 0), 0.08, 4.2, seg=6, bev=0.0, rad2=0.03)
    sphere(m, 'beacon', (0, 16.35, 0), 0.28, seg=8, ring=6)


# ================= 17. 川・運河のモダン・タイドアーチ橋トラス（実寸基準: スパン 75m × 幅 24m × 高さ 15m） =================
def mk_bridgeArch(m):
    m.ao_dist = 1.6
    m.ao_floor = False
    SPAN, HALF_Z, ARCH_H = 75.0, 11.4, 14.8
    N = 12
    for sd in (-1, 1):
        z = sd * HALF_Z
        pts = [(-SPAN * 0.48 + SPAN * 0.96 * k / N, 4.0 * (k / N) * (1.0 - k / N) * ARCH_H, z) for k in range(N + 1)]
        tube(m, 'steel', pts, 0.62, seg=6, caps=True)
        for ex in (-SPAN * 0.48, SPAN * 0.48):
            box(m, 'stone', (ex, 0.85, z), (2.4, 1.9, 1.8), bev=0.0, seg=1)
        for k in range(2, N - 1):
            x, y, _ = pts[k]
            strut(m, 'chrome', (x, 0.0, z), (x, y, z), 0.11, seg=5)
        for k in (3, 6, 9):
            x, y, _ = pts[k]
            box(m, 'lamp', (x, y + 0.65, z), (1.8, 0.16, 0.36), bev=0.0, seg=1)
    for k in range(3, N - 2, 2):
        t = k / N
        x = -SPAN * 0.48 + SPAN * 0.96 * t
        y = 4.0 * t * (1.0 - t) * ARCH_H
        strut(m, 'steel', (x, y, -HALF_Z), (x, y, HALF_Z), 0.32, seg=5)
        if k + 2 <= N - 2:
            t2 = (k + 2) / N
            x2 = -SPAN * 0.48 + SPAN * 0.96 * t2
            y2 = 4.0 * t2 * (1.0 - t2) * ARCH_H
            strut(m, 'chrome', (x, y, -HALF_Z), (x2, y2, HALF_Z), 0.16, seg=4)
            strut(m, 'chrome', (x, y, HALF_Z), (x2, y2, -HALF_Z), 0.16, seg=4)


# ================= 18. ビル正面玄関の曲面ガラスキャノピー（実寸基準: 幅 8.0m × 奥行 3.8m） =================
def mk_canopy(m):
    m.ao_dist = 0.6
    m.ao_floor = False
    W, D = 8.0, 3.85
    box(m, 'iron', (0, 0.16, 0.12), (W + 0.1, 0.28, 0.24), bev=0.0, seg=1)
    box(m, 'iron', (0, -0.02, D), (W + 0.1, 0.16, 0.22), bev=0.0, seg=1)
    box(m, 'lamp', (0, -0.10, D - 0.22), (W - 0.6, 0.045, 0.14), bev=0.0, seg=1)
    N = 4
    for k in range(N):
        t0, t1 = k / N, (k + 1) / N
        z0, z1 = 0.20 + (D - 0.28) * t0, 0.20 + (D - 0.28) * t1
        y0, y1 = 0.22 - 0.20 * (t0 ** 1.35), 0.22 - 0.20 * (t1 ** 1.35)
        zc, yc = (z0 + z1) / 2, (y0 + y1) / 2
        dz, dy = z1 - z0, y1 - y0
        box(m, 'glass', (0, yc, zc), (W - 0.12, 0.04, math.hypot(dz, dy) + 0.03), bev=0.0, seg=1, r=(-math.atan2(dy, dz), 0, 0))
    for x in (-3.65, -1.82, 0.0, 1.82, 3.65):
        pts = [(x, 0.14 - 0.18 * ((k / 4.0) ** 1.35), 0.15 + (D - 0.15) * k / 4.0) for k in range(5)]
        tube(m, 'iron', pts, 0.065, seg=5)
        strut(m, 'chrome', (x, 1.75, 0.06), (x, 0.05, D - 0.42), 0.032, seg=4)


# ================= 19. 商業店舗の3D曲面オーニング（幅 5.2m × 奥行 1.45m × 高さ 0.90m、底面 y=0、壁付け z=0） =================
def mk_shopAwning(m):
    m.ao_dist = 0.5
    m.ao_floor = False
    W, H = 5.2, 0.88
    N = 4
    for k in range(N):
        t0, t1 = k / N, (k + 1) / N
        a0, a1 = t0 * (math.pi * 0.44), t1 * (math.pi * 0.44)
        z0, y0 = math.sin(a0) * 1.42, H + (math.cos(a0) - 1.0) * 0.64
        z1, y1 = math.sin(a1) * 1.42, H + (math.cos(a1) - 1.0) * 0.64
        zc, yc = (z0 + z1) / 2, (y0 + y1) / 2
        dz, dy = z1 - z0, y1 - y0
        box(m, 'paint', (0, yc, zc), (W, 0.055, math.hypot(dz, dy) + 0.03), bev=0.0, seg=1, r=(-math.atan2(dy, dz), 0, 0))
    z_end, y_end = math.sin(math.pi * 0.44) * 1.42, H + (math.cos(math.pi * 0.44) - 1.0) * 0.64
    box(m, 'paint', (0, y_end - 0.13, z_end), (W, 0.25, 0.045), bev=0.0, seg=1)
    box(m, 'iron', (0, H, 0.04), (W + 0.10, 0.09, 0.08), bev=0.0, seg=1)
    for sx in (-1, 1):
        strut(m, 'iron', (sx * (W / 2 - 0.08), 0.16, 0.04), (sx * (W / 2 - 0.08), y_end - 0.02, z_end - 0.08), 0.024, seg=4)
        strut(m, 'iron', (sx * (W / 2 - 0.08), H, 0.04), (sx * (W / 2 - 0.08), 0.16, 0.04), 0.024, seg=4)


# ================= 20. 広場・公園入口のクラシカル街頭時計塔（高さ 4.95m） =================
def mk_streetClock(m):
    m.ao_dist = 0.7
    lathe(m, 'iron', (0, 0, 0), [
        (0.36, -0.25), (0.36, 0.15), (0.30, 0.24), (0.24, 0.85),
        (0.16, 1.02), (0.11, 1.25), (0.085, 3.55), (0.15, 3.68), (0.12, 3.78)
    ], seg=10, sharp=35)
    cyl(m, 'iron', (0, 4.18, -0.13), 0.45, 0.26, seg=14, bev=0.0, r=(math.pi / 2, 0, 0))
    ring(m, 'chrome', (0, 4.18, 0.135), 0.39, 0.028, seg=14, rseg=4, r=(math.pi / 2, 0, 0))
    ring(m, 'chrome', (0, 4.18, -0.135), 0.39, 0.028, seg=14, rseg=4, r=(math.pi / 2, 0, 0))
    cyl(m, 'lamp', (0, 4.18, -0.14), 0.37, 0.28, seg=14, bev=0.0, r=(math.pi / 2, 0, 0))
    for sd in (-1, 1):
        z = sd * 0.148
        box(m, 'iron', (-0.075, 4.23, z), (0.18, 0.028, 0.014), bev=0.0, seg=1, r=(0, 0, -0.55))
        box(m, 'iron', (0.105, 4.25, z), (0.25, 0.022, 0.014), bev=0.0, seg=1, r=(0, 0, 0.52))
        for k in range(4):
            a = k * math.pi / 2
            box(m, 'iron', (math.cos(a) * 0.30, 4.18 + math.sin(a) * 0.30, z),
                (0.065 if k % 2 == 0 else 0.024, 0.024 if k % 2 == 0 else 0.065, 0.012), bev=0.0, seg=1)
    lathe(m, 'iron', (0, 4.62, 0), [
        (0.10, 0.0), (0.06, 0.08), (0.08, 0.14), (0.025, 0.24), (0.0, 0.34)
    ], seg=8, sharp=35)


MAKERS = {
    'streetLamp': mk_streetLamp,
    'parkLamp': mk_parkLamp,
    'trafficLight': mk_trafficLight,
    'treeGrate': mk_treeGrate,
    'bench': mk_bench,
    'busStop': mk_busStop,
    'vending': mk_vending,
    'bollard': mk_bollard,
    'planter': mk_planter,
    'fountain': mk_fountain,
    'pergola': mk_pergola,
    'cafeSet': mk_cafeSet,
    'shopSign': mk_shopSign,
    'hvac': mk_hvac,
    'waterTank': mk_waterTank,
    'commMast': mk_commMast,
    'bridgeArch': mk_bridgeArch,
    'canopy': mk_canopy,
    'shopAwning': mk_shopAwning,
    'streetClock': mk_streetClock,
}


def export_city_props(models, path, K=16):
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
            'b': [round(v, 4) for v in mn + mx],
            'sc': [float('%.9g' % v) for v in sc],
            'slots': slots,
            'p': b64(qp), 'n': b64(qn), 's': b64(qs), 'o': b64(qa), 'i': b64(qi),
            'i32': 1 if big else 0,
        }
        stats.append((m.name, len(P), len(I)))
    with open(path, 'w', encoding='utf-8') as f:
        f.write('// 自動で作ったファイル（手で直さない）: 街の立体部品の形。tools/city/build.py を Blender で動かして作る\n')
        f.write('//  blender -b --factory-startup --python tools/city/build.py\n')
        f.write('window.COL_CITY_PROPS = ')
        f.write(json.dumps(data, separators=(',', ':'), ensure_ascii=False))
        f.write(';\n')
    return stats


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = None
    prev = None
    out = os.path.normpath(os.path.join(HERE, '..', '..', 'js', 'city_props_data.js'))
    i = 0
    while i < len(argv):
        if argv[i] == '--only':
            only = argv[i + 1].split(','); i += 2
        elif argv[i] == '--preview':
            prev = argv[i + 1]; i += 2
        elif argv[i] == '--out':
            out = argv[i + 1]; i += 2
        else:
            i += 1

    lib.PREVIEW_COL.update({
        'iron': (0.14, 0.15, 0.17, 0.35, 0.8),
        'steel': (0.64, 0.67, 0.71, 0.28, 0.9),
        'chrome': (0.85, 0.87, 0.90, 0.10, 1.0),
        'stone': (0.74, 0.72, 0.68, 0.75, 0.0),
        'stone2': (0.44, 0.43, 0.42, 0.80, 0.0),
        'wood': (0.44, 0.28, 0.16, 0.55, 0.0),
        'wood2': (0.62, 0.45, 0.27, 0.55, 0.0),
        'soil': (0.16, 0.12, 0.09, 0.95, 0.0),
        'glass': (0.14, 0.24, 0.30, 0.06, 0.1),
        'lamp': (1.00, 0.90, 0.68, 0.25, 0.0),
        'lightbox': (0.94, 0.96, 1.00, 0.20, 0.0),
        'signblue': (0.12, 0.34, 0.68, 0.35, 0.2),
        'water': (0.30, 0.72, 0.85, 0.05, 0.0),
        'foam': (0.85, 0.95, 1.00, 0.25, 0.0),
        'paint': (0.78, 0.24, 0.20, 0.45, 0.0),
        'sig_red': (1.0, 0.15, 0.10, 0.2, 0.0),
        'sig_amber': (1.0, 0.72, 0.08, 0.2, 0.0),
        'sig_green': (0.12, 0.95, 0.56, 0.2, 0.0),
        'beacon': (1.0, 0.12, 0.08, 0.2, 0.0),
        'foliage': (0.18, 0.44, 0.16, 0.65, 0.0),
        'flower': (0.95, 0.40, 0.52, 0.60, 0.0),
    })

    lib.clear_scene()
    names = [n for n in MAKERS if (only is None or n in only)]
    models = []
    for n in names:
        m = Model(n)
        MAKERS[n](m)
        models.append(m)

    stats = export_city_props(models, out)
    tv = tt = 0
    for (n, v, t) in stats:
        print('CITY_PROP %-14s verts %5d tris %5d' % (n, v, t))
        tv += v; tt += t
    print('TOTAL verts', tv, 'tris', tt, 'file', os.path.getsize(out), 'bytes')
    if prev:
        lib.preview(models, prev, size=(360, 280), samples=8)
        print('PREVIEW', prev)


if __name__ == '__main__':
    main()
