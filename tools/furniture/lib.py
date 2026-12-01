# 家具づくりの道具（Blender の中で動かす）
#  - 座標は three.js と同じ: x 横, y 上, z 前（座った人・使う人が向く側が +z）。単位は m
#  - 部品ごとに「材料の役」（slot: 'fabric', 'wood' など）を付ける。色や質感は JS の側で、置く場所ごとに決める
#  - 書き出す時に、頂点ごとの陰り（物の隅や床の近くが暗くなる。光の届きにくさをレイを飛ばして測る）を焼き込む
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, Euler, noise
from mathutils.bvhtree import BVHTree

TAU = math.pi * 2


def clear_scene():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)


# 置き方の行列: 位置 t、回転 r（x → z → y の順に回す。y 軸まわりが向き）、大きさ s
def TM(t=(0, 0, 0), r=(0, 0, 0), s=(1, 1, 1)):
    R = Matrix.Rotation(r[1], 4, 'Y') @ Matrix.Rotation(r[2], 4, 'Z') @ Matrix.Rotation(r[0], 4, 'X')
    S = Matrix.Diagonal((s[0], s[1], s[2], 1.0))
    return Matrix.Translation(Vector(t)) @ R @ S


def _rigid(t, r):
    return TM(t, r)


class Model:
    """1つの家具。parts に (object, slot, variant) をためる"""
    def __init__(self, name):
        self.name = name
        self.parts = []
        self.anchors = {}
        self.boxes = []          # 当たり判定の箱 [x0, x1, y0, y1, z0, z1]
        self.ao_dist = 0.35
        self.ao_floor = True
        self._pending = []

    def obj(self, me, slot, var=0):
        ob = bpy.data.objects.new(self.name + '_' + str(len(self.parts)), me)
        bpy.context.scene.collection.objects.link(ob)
        self.parts.append((ob, slot, var))
        return ob

    def solid(self, x0, x1, y0, y1, z0, z1):
        self.boxes.append([min(x0, x1), max(x0, x1), y0, y1, min(z0, z1), max(z0, z1)])


def _mesh_from_bm(bm, smooth=True, name='m'):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    return me


def auto_smooth(me, deg=35):
    bm = bmesh.new()
    bm.from_mesh(me)
    lim = math.radians(deg)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > lim:
            e.smooth = False
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(me)
    bm.free()


def add_bevel(ob, w, seg=3, harden=True, prof=0.5):
    if w <= 0:
        return
    m = ob.modifiers.new('bev', 'BEVEL')
    m.width = w
    m.segments = seg
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(30)
    m.harden_normals = harden
    m.profile = prof
    m.use_clamp_overlap = True


def add_subsurf(ob, lv):
    if lv > 0:
        m = ob.modifiers.new('sub', 'SUBSURF')
        m.levels = lv
        m.render_levels = lv


def bake(ob):
    """モディファイアを当てた形にして、モディファイアを外す（そのあと Python で形を変えられる）"""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def transform(ob, M):
    ob.data.transform(M)
    ob.data.update()


# ================= 基本の形 =================
def box(m, slot, c, s, bev=0.006, seg=2, r=(0, 0, 0), var=0, harden=True):
    """中心 c・大きさ s の箱。bev: 角の丸み [m]"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((s[0], s[1], s[2], 1.0)))
    me = _mesh_from_bm(bm, True)
    ob = m.obj(me, slot, var)
    transform(ob, _rigid(c, r))
    add_bevel(ob, min(bev, min(s) * 0.49), seg, harden)
    return ob


def _slices(bm, s, step):
    """箱を、各向きに step [m] ごとに切って細かくする（ふくらませたり、へこませたりできるように）"""
    for k in range(3):
        n = max(1, int(round(s[k] / step)))
        for i in range(1, n):
            co = [0.0, 0.0, 0.0]
            co[k] = -s[k] / 2 + s[k] * i / n
            no = [0.0, 0.0, 0.0]
            no[k] = 1.0
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)


def soft(m, slot, c, s, rnd=0.05, puff=0.0, r=(0, 0, 0), var=0, sub=1, wr=0.0, wrf=9.0, step=0.15, seed=0, tufts=None, tdepth=0.02, trad=0.06, taxis=(0, 0, 1)):
    """ふっくらした箱（クッション・座面・頭板）。rnd: 角の丸み, puff: 面の真ん中のふくらみ, wr: しわの深さ
       tufts: ボタン留めの点（箱の中心からの位置。taxis の面の上）"""
    step = max(step, 0.05 if tufts else 0.1)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((s[0], s[1], s[2], 1.0)))
    _slices(bm, s, step)
    me = _mesh_from_bm(bm, True)
    ob = m.obj(me, slot, var)
    m2 = ob.modifiers.new('bev', 'BEVEL')
    m2.width = min(rnd, min(s) * 0.45)
    m2.segments = 2
    m2.limit_method = 'ANGLE'
    m2.use_clamp_overlap = True
    add_subsurf(ob, sub)
    bake(ob)
    me = ob.data
    if puff or wr:
        h = [s[0] / 2, s[1] / 2, s[2] / 2]
        off = Vector((seed * 3.1, seed * 1.7, seed * 2.3))
        for v in me.vertices:
            p, n = v.co.copy(), v.normal.copy()
            u = [min(1.0, abs(p[k]) / h[k]) for k in range(3)]
            g = [max(0.0, 1.0 - u[k] ** 4) for k in range(3)]
            # 面の向きで重みをつけて混ぜる（角の所で急に変わらないように）
            w = [n[k] * n[k] for k in range(3)]
            f = (w[0] * g[1] * g[2] + w[1] * g[0] * g[2] + w[2] * g[0] * g[1]) / max(1e-6, sum(w))
            d = puff * f
            if wr:
                d += wr * noise.noise(p * wrf + off) * f
            v.co = p + n * d
        me.update()
    if tufts:
        ax = Vector(taxis)
        top = Vector([s[k] / 2 * ax[k] for k in range(3)])
        tuft(ob, [Vector(q) + top + ax * puff for q in tufts], ax, trad, tdepth)
        for q in tufts:
            bt = sphere(m, 'button' if slot != 'leather' else 'leather', Vector(q) + top + ax * (puff - tdepth * 0.75), 0.011, 10, 6)
            bt['local'] = True
            m._pending.append((bt, c, r))
    transform(ob, _rigid(c, r))
    for (bt, cc, rr) in getattr(m, '_pending', []):
        transform(bt, _rigid(cc, rr))
    m._pending = []
    return ob


def cyl(m, slot, c, rad, h, seg=32, bev=0.004, r=(0, 0, 0), var=0, rad2=None):
    """縦の円柱（c は下の面の中心）。rad2 を渡すと上の半径（円すい台）"""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=rad, radius2=rad if rad2 is None else rad2, depth=h,
                          matrix=Matrix.Translation((0, 0, h / 2)))
    for v in bm.verts:
        x, y, z = v.co
        v.co = Vector((x, z, -y))
    me = _mesh_from_bm(bm, True)
    ob = m.obj(me, slot, var)
    transform(ob, _rigid(c, r))
    if bev > 0:
        add_bevel(ob, min(bev, rad * 0.45, h * 0.45), 2, True)
    else:
        auto_smooth(ob.data, 40)
    return ob


def sphere(m, slot, c, rad, seg=24, ring=14, var=0, r=(0, 0, 0)):
    rr = rad if isinstance(rad, (tuple, list)) else (rad, rad, rad)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=ring, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co
        v.co = Vector((x * rr[0], z * rr[1], -y * rr[2]))
    me = _mesh_from_bm(bm, True)
    ob = m.obj(me, slot, var)
    transform(ob, _rigid(c, r))
    return ob


def lathe(m, slot, c, prof, seg=36, r=(0, 0, 0), var=0, sharp=40, a0=0.0, a1=TAU, cap=False):
    """回転体。prof: [(半径, 高さ), ...] を下から順に。半径 0 の点は軸の上の1点にまとめる"""
    bm = bmesh.new()
    full = abs(a1 - a0 - TAU) < 1e-6
    ns = seg if full else seg + 1
    rings = []
    for (rr, y) in prof:
        if rr <= 1e-6:
            rings.append([bm.verts.new((0, y, 0))])
        else:
            ring = []
            for k in range(ns):
                a = a0 + (a1 - a0) * k / seg
                ring.append(bm.verts.new((math.sin(a) * rr, y, math.cos(a) * rr)))
            rings.append(ring)
    nf = seg
    for i in range(len(rings) - 1):
        A, Bv = rings[i], rings[i + 1]
        for k in range(nf):
            k1 = (k + 1) % ns
            if len(A) == 1 and len(Bv) == 1:
                continue
            if len(A) == 1:
                vs = [A[0], Bv[k1], Bv[k]]
            elif len(Bv) == 1:
                vs = [A[k], A[k1], Bv[0]]
            else:
                vs = [A[k], A[k1], Bv[k1], Bv[k]]
            try:
                bm.faces.new(vs)
            except ValueError:
                pass
    if cap:
        for ring in (rings[0], rings[-1]):
            if len(ring) > 2:
                try:
                    bm.faces.new(ring if ring is rings[-1] else list(reversed(ring)))
                except ValueError:
                    pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = _mesh_from_bm(bm, True)
    auto_smooth(me, sharp)
    ob = m.obj(me, slot, var)
    transform(ob, _rigid(c, r))
    return ob


def _frames(P):
    T = []
    for i in range(len(P)):
        a = P[max(0, i - 1)]
        b = P[min(len(P) - 1, i + 1)]
        T.append((b - a).normalized())
    up = Vector((0, 1, 0)) if abs(T[0].y) < 0.9 else Vector((1, 0, 0))
    Nn = [T[0].cross(up).normalized()]
    for i in range(1, len(P)):
        n = Nn[-1] - T[i] * Nn[-1].dot(T[i])
        if n.length < 1e-8:
            n = Nn[-1]
        Nn.append(n.normalized())
    return T, Nn


def tube(m, slot, pts, rad, seg=12, caps=True, var=0, rads=None):
    """点の列に沿った管。rads: 点ごとの半径"""
    P = [Vector(p) for p in pts]
    T, Nn = _frames(P)
    bm = bmesh.new()
    rings = []
    for i, p in enumerate(P):
        rr = rads[i] if rads else rad
        n = Nn[i]
        b = T[i].cross(n)
        rings.append([bm.verts.new(p + (n * math.cos(TAU * k / seg) + b * math.sin(TAU * k / seg)) * rr) for k in range(seg)])
    for i in range(len(rings) - 1):
        for k in range(seg):
            k1 = (k + 1) % seg
            bm.faces.new([rings[i][k], rings[i][k1], rings[i + 1][k1], rings[i + 1][k]])
    if caps:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = _mesh_from_bm(bm, True)
    auto_smooth(me, 50)
    return m.obj(me, slot, var)


def arc_pts(c, R, a0, a1, n, plane='xy'):
    out = []
    for k in range(n + 1):
        a = a0 + (a1 - a0) * k / n
        if plane == 'xy':
            out.append((c[0] + math.cos(a) * R, c[1] + math.sin(a) * R, c[2]))
        elif plane == 'zy':
            out.append((c[0], c[1] + math.sin(a) * R, c[2] + math.cos(a) * R))
        else:
            out.append((c[0] + math.cos(a) * R, c[1], c[2] + math.sin(a) * R))
    return out


def ring(m, slot, c, R, rad, seg=40, rseg=10, r=(0, 0, 0), var=0):
    """輪（xz 面に寝かせた輪。r で向きを変える）"""
    bm = bmesh.new()
    rings = []
    for k in range(seg):
        a = TAU * k / seg
        ca, sa = math.cos(a), math.sin(a)
        rings.append([bm.verts.new(((R + rad * math.cos(TAU * j / rseg)) * ca, rad * math.sin(TAU * j / rseg), (R + rad * math.cos(TAU * j / rseg)) * sa)) for j in range(rseg)])
    for k in range(seg):
        A, Bv = rings[k], rings[(k + 1) % seg]
        for j in range(rseg):
            j1 = (j + 1) % rseg
            bm.faces.new([A[j], Bv[j], Bv[j1], A[j1]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = _mesh_from_bm(bm, True)
    ob = m.obj(me, slot, var)
    transform(ob, _rigid(c, r))
    return ob


def prism(m, slot, outline, y0, y1, bev=0.004, seg=2, var=0, r=(0, 0, 0), c=(0, 0, 0)):
    """xz 面の輪郭（反時計回りの点の列）を y0〜y1 に押し出した形"""
    bm = bmesh.new()
    lo = [bm.verts.new((x, y0, z)) for (x, z) in outline]
    hi = [bm.verts.new((x, y1, z)) for (x, z) in outline]
    n = len(outline)
    bm.faces.new(list(reversed(lo)))
    bm.faces.new(hi)
    for k in range(n):
        k1 = (k + 1) % n
        bm.faces.new([lo[k], lo[k1], hi[k1], hi[k]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = _mesh_from_bm(bm, True)
    ob = m.obj(me, slot, var)
    transform(ob, _rigid(c, r))
    if bev > 0:
        add_bevel(ob, bev, seg, True)
    else:
        auto_smooth(me, 30)
    return ob


def leaf(m, slot, base, dirv, L, W, curl=0.3, droop=0.2, twist=0.0, nl=8, nw=4, var=0, thick=0.002):
    """葉っぱ1枚。base から dirv の向きへ長さ L、幅 W。curl: 横の反り, droop: 先の垂れ"""
    d = Vector(dirv).normalized()
    side = d.cross(Vector((0, 1, 0)))
    if side.length < 1e-4:
        side = Vector((1, 0, 0))
    side.normalize()
    up = side.cross(d).normalized()
    if twist:
        side, up = (side * math.cos(twist) + up * math.sin(twist)), (up * math.cos(twist) - side * math.sin(twist))
    bm = bmesh.new()
    grid = []
    for i in range(nl + 1):
        t = i / nl
        w = W * math.sin(math.pi * min(1.0, t * 1.05)) ** 0.8 * (1.0 - 0.25 * t)
        row = []
        for j in range(nw + 1):
            s = -1 + 2 * j / nw
            p = Vector(base) + d * (t * L) + side * (s * w / 2) + up * (curl * W * s * s * 0.5 - droop * L * t * t)
            row.append(bm.verts.new(p))
        grid.append(row)
    for i in range(nl):
        for j in range(nw):
            bm.faces.new([grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]])
    me = _mesh_from_bm(bm, True)
    ob = m.obj(me, slot, var)
    so = ob.modifiers.new('sol', 'SOLIDIFY')
    so.thickness = thick
    so.offset = 0
    return ob


def tuft(ob, pts, axis, rad, depth, button=None, m=None, slot=None, brad=0.012):
    """ボタン留め: pts の各点のまわりを、面の内側（-axis 方向）へへこませる。axis: 面の外向き (0,0,1) など"""
    me = ob.data
    ax = Vector(axis).normalized()
    for v in me.vertices:
        p = v.co
        best = 0.0
        for q in pts:
            dv = p - Vector(q)
            dv -= ax * dv.dot(ax)
            d = dv.length
            if d < rad:
                best = max(best, (1 - (d / rad) ** 2) ** 2)
        if best > 0:
            v.co = p - ax * depth * best
    me.update()
    if m is not None:
        for q in pts:
            sphere(m, slot or 'button', Vector(q) - ax * (depth * 0.8), brad, 10, 6)


def bake_all_and_join_check(m):
    pass


# ================= 書き出し =================
def _hemi(K, seed=7):
    rnd = random.Random(seed)
    out = []
    for i in range(K):
        u1 = (i + rnd.random()) / K
        u2 = rnd.random()
        r = math.sqrt(u1)
        a = TAU * u2
        out.append((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - u1))))
    return out


def gather(m):
    """形を三角形の集まりにする。戻り値: P（位置）, N（法線）, S（材料の番号）, Vr（色の変わり種）, I（三角形）, slots"""
    dg = bpy.context.evaluated_depsgraph_get()
    P, N, S, Vr, I, slots = [], [], [], [], [], []
    for (ob, slot, var) in m.parts:
        if slot not in slots:
            slots.append(slot)
        si = slots.index(slot)
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        cn = me.corner_normals
        key = {}
        for lt in me.loop_triangles:
            if lt.area < 1e-9:
                continue
            tri = []
            for li in lt.loops:
                vi = me.loops[li].vertex_index
                n = cn[li].vector
                k = (vi, round(n.x * 100), round(n.y * 100), round(n.z * 100))
                idx = key.get(k)
                if idx is None:
                    idx = len(P)
                    key[k] = idx
                    co = me.vertices[vi].co
                    P.append((co.x, co.y, co.z))
                    N.append((n.x, n.y, n.z))
                    S.append(si)
                    Vr.append(var)
                tri.append(idx)
            I.append(tri)
        ev.to_mesh_clear()
    return P, N, S, Vr, I, slots


def bake_ao(m, P, N, I, K=20):
    """頂点ごとの光の届きやすさ（1 = よく届く）。物の隅・クッションのすき間・床の近くが暗くなる"""
    tree = BVHTree.FromPolygons([Vector(p) for p in P], I, all_triangles=True)
    H = _hemi(K)
    D = m.ao_dist
    out = []
    for p, n in zip(P, N):
        nv = Vector(n)
        if nv.length < 1e-6:
            out.append(1.0)
            continue
        nv.normalize()
        t = Vector((1, 0, 0)) if abs(nv.x) < 0.9 else Vector((0, 1, 0))
        b1 = nv.cross(t).normalized()
        b2 = nv.cross(b1)
        o = Vector(p) + nv * 0.0015
        occ = 0.0
        for (a, b, c) in H:
            d = b1 * a + b2 * b + nv * c
            hit = tree.ray_cast(o, d, D)
            if hit[0] is not None:
                occ += 1.0 - 0.6 * (hit[3] / D)
            elif m.ao_floor and d.y < -1e-3 and p[1] > -1e-3:
                tf = (p[1] + 0.001) / -d.y
                if tf < D:
                    occ += 1.0 - 0.6 * (tf / D)
        out.append(1.0 - occ / K)
    return out


def export_models(models, path, K=20):
    import array, base64, json
    data = {}
    stats = []
    for m in models:
        P, N, S, Vr, I, slots = gather(m)
        if not P:
            continue
        ao = bake_ao(m, P, N, I, K)
        mn = [min(p[k] for p in P) for k in range(3)]
        mx = [max(p[k] for p in P) for k in range(3)]
        sc = [max(1e-6, (mx[k] - mn[k]) / 65534.0) for k in range(3)]
        qp = array.array('h', [int(round((p[k] - mn[k]) / sc[k])) - 32767 for p in P for k in range(3)])
        qn = array.array('b', [max(-127, min(127, int(round(n[k] * 127)))) for n in N for k in range(3)])
        qs = array.array('B', S)
        qa = array.array('B', [max(0, min(255, int(round(a * 255)))) for a in ao])
        qv = array.array('B', [v & 255 for v in Vr])
        big = len(P) > 65535
        qi = array.array('I' if big else 'H', [i for t in I for i in t])
        b64 = lambda a: base64.b64encode(a.tobytes()).decode('ascii')
        data[m.name] = {
            'b': [round(v, 5) for v in mn + mx], 'sc': [float('%.9g' % v) for v in sc], 'slots': slots,
            'p': b64(qp), 'n': b64(qn), 's': b64(qs), 'o': b64(qa), 'v': b64(qv), 'i': b64(qi), 'i32': 1 if big else 0,
            'a': m.anchors, 'box': [[round(v, 4) for v in bx] for bx in m.boxes],
        }
        stats.append((m.name, len(P), len(I)))
    with open(path, 'w') as f:
        f.write('// 自動で作ったファイル（手で直さない）: 家具の形。tools/furniture/build.py を Blender で動かして作る\n')
        f.write('//  blender -b --factory-startup --python tools/furniture/build.py\n')
        f.write('window.COL_FURN_DATA = ')
        f.write(json.dumps(data, separators=(',', ':'), ensure_ascii=False))
        f.write(';\n')
    return stats


# ================= 確かめるための絵（1つずつ撮って並べる） =================
PREVIEW_COL = {
    'fabric': (0.55, 0.52, 0.47, 0.9, 0), 'fabric2': (0.15, 0.25, 0.32, 0.9, 0), 'pillow': (0.75, 0.55, 0.30, 0.9, 0), 'linen': (0.92, 0.91, 0.88, 0.9, 0),
    'velvet': (0.06, 0.30, 0.24, 0.8, 0), 'leather': (0.40, 0.20, 0.09, 0.45, 0), 'wood': (0.33, 0.20, 0.11, 0.4, 0), 'wood2': (0.55, 0.38, 0.22, 0.45, 0),
    'metal': (0.85, 0.65, 0.35, 0.25, 1), 'chrome': (0.9, 0.9, 0.92, 0.08, 1), 'steel': (0.7, 0.71, 0.72, 0.3, 1), 'black': (0.02, 0.02, 0.025, 0.08, 0),
    'marble': (0.9, 0.89, 0.87, 0.12, 0), 'stone': (0.5, 0.48, 0.45, 0.6, 0), 'ceramic': (0.92, 0.92, 0.9, 0.1, 0), 'shade': (0.95, 0.88, 0.75, 0.9, 0),
    'bulb': (1.0, 0.9, 0.7, 0.3, 0), 'screen': (0.01, 0.01, 0.012, 0.05, 0), 'rubber': (0.05, 0.05, 0.05, 0.7, 0), 'plant': (0.12, 0.32, 0.10, 0.5, 0),
    'plant2': (0.20, 0.42, 0.12, 0.5, 0), 'soil': (0.10, 0.07, 0.05, 1.0, 0), 'keys': (0.95, 0.94, 0.9, 0.2, 0), 'felt': (0.05, 0.35, 0.18, 1.0, 0),
    'water': (0.3, 0.6, 0.7, 0.05, 0), 'button': (0.5, 0.45, 0.4, 0.5, 0), 'glass': (0.6, 0.7, 0.72, 0.05, 0), 'book': (0.5, 0.2, 0.15, 0.6, 0),
    'bottle': (0.15, 0.3, 0.15, 0.1, 0), 'flower': (0.9, 0.3, 0.4, 0.6, 0), 'fire': (1.0, 0.5, 0.15, 0.5, 0), 'canvas': (0.6, 0.5, 0.4, 0.8, 0),
    'ball': (0.8, 0.1, 0.1, 0.15, 0), 'globe': (0.25, 0.45, 0.6, 0.4, 0), 'rope': (0.6, 0.5, 0.35, 0.9, 0),
    'led': (0.35, 0.85, 1.0, 0.3, 0), 'mirror': (0.8, 0.83, 0.85, 0.05, 1),
}


def preview(models, outdir, size=(420, 320), samples=12):
    import os
    os.makedirs(outdir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.device = 'CPU'
    try:
        sc.cycles.use_denoising = False
    except Exception:
        pass
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.film_transparent = False
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.57, 0.6, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.6
    sc.world = world
    mats = {}
    for k, (r, g, b, rough, met) in PREVIEW_COL.items():
        mt = bpy.data.materials.new(k)
        mt.use_nodes = True
        bs = mt.node_tree.nodes['Principled BSDF']
        bs.inputs['Base Color'].default_value = (r, g, b, 1)
        bs.inputs['Roughness'].default_value = rough
        bs.inputs['Metallic'].default_value = met
        if k in ('shade', 'bulb', 'fire', 'led'):
            bs.inputs['Emission Color'].default_value = (r, g, b, 1)
            bs.inputs['Emission Strength'].default_value = 1.5
        mats[k] = mt
    # 床
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=30)
    for v in bm.verts:
        x, y, z = v.co
        v.co = Vector((x, 0, -y))
    fme = _mesh_from_bm(bm, False, 'floor')
    floor = bpy.data.objects.new('floor', fme)
    sc.collection.objects.link(floor)
    fm = bpy.data.materials.new('floor')
    fm.use_nodes = True
    fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.5, 0.48, 0.45, 1)
    floor.data.materials.append(fm)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = Euler((math.radians(-55), math.radians(-25), 0))   # y-up の世界: x まわりに倒す
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    files = []
    for m in models:
        for ob in bpy.data.objects:
            if ob.name.startswith('__'):
                continue
        obs = [p[0] for p in m.parts]
        for ob in bpy.data.objects:
            if ob.type == 'MESH' and ob is not floor:
                ob.hide_render = ob not in obs
        for (ob, slot, var) in m.parts:
            if not ob.data.materials:
                ob.data.materials.append(mats.get(slot, mats['fabric']))
        P = [ob.matrix_world @ v.co for ob in obs for v in ob.data.vertices]
        if not P:
            continue
        mn = Vector([min(p[k] for p in P) for k in range(3)])
        mx = Vector([max(p[k] for p in P) for k in range(3)])
        ctr = (mn + mx) / 2
        R = max((mx - mn).length / 2, 0.2)
        # y-up の世界で、斜め前の上から見る（Blender のカメラは -z を見るので、向きを合わせる）
        eye = ctr + Vector((0.75, 0.55, 1.0)).normalized() * R * 2.6
        fwd = (ctr - eye).normalized()
        upw = Vector((0, 1, 0))
        rt = fwd.cross(upw).normalized()
        up2 = rt.cross(fwd)
        Mr = Matrix((rt, up2, -fwd)).transposed()
        cam.matrix_world = Matrix.Translation(eye) @ Mr.to_4x4()
        cam.data.lens = 50
        f = os.path.join(outdir, m.name + '.png')
        sc.render.filepath = f
        bpy.ops.render.render(write_still=True)
        files.append(f)
    return files
