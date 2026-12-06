# 家具を作って js/furniture_data.js に書き出す（Blender で動かす）
#   blender -b --factory-startup --python tools/furniture/build.py                 … 全部作って書き出す
#   blender -b --factory-startup --python tools/furniture/build.py -- --only sofa,bed --preview /tmp/fp   … 一部だけ作り直す・確認用の絵も撮る
#     （--only だけなら js/furniture_data.js の中のその家具だけを入れ替える。--out を付けると、その家具だけのファイルを別に書く）
import sys, os, math, importlib, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lib
importlib.reload(lib)
import models_a, models_b, models_c, models_d, models_e
for mod in (models_a, models_b, models_c, models_d, models_e):
    importlib.reload(mod)

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
only = None
prev = None
out = os.path.join(HERE, '..', '..', 'js', 'furniture_data.js')
out_given = False
i = 0
while i < len(argv):
    if argv[i] == '--only':
        only = argv[i + 1].split(','); i += 2
    elif argv[i] == '--preview':
        prev = argv[i + 1]; i += 2
    elif argv[i] == '--out':
        out = argv[i + 1]; out_given = True; i += 2
    else:
        i += 1

lib.clear_scene()
MAKERS = {}
for mod in (models_a, models_b, models_c, models_d, models_e):
    MAKERS.update(mod.MAKERS)
names = [n for n in MAKERS if (only is None or n in only)]
models = []
for n in names:
    m = lib.Model(n)
    MAKERS[n](m)
    models.append(m)
merge = only is not None and not out_given and os.path.exists(out)
stats = lib.export_models(models, out + '.part' if merge else out)
if merge:
    # 作り直した家具だけを、今のファイルの中で入れ替える（ほかの家具はそのまま）
    def load(path):
        t = open(path, encoding='utf-8').read()
        k = t.index('window.COL_FURN_DATA = ') + len('window.COL_FURN_DATA = ')
        return t[:k], json.loads(t[k:t.rindex(';')])
    head, data = load(out)
    _, part = load(out + '.part')
    data.update(part)
    with open(out, 'w', encoding='utf-8') as f:
        f.write(head + json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ';\n')
    os.remove(out + '.part')
tv = tt = 0
for (n, v, t) in stats:
    print('MODEL %-16s verts %6d tris %6d' % (n, v, t))
    tv += v; tt += t
print('TOTAL verts', tv, 'tris', tt, 'file', os.path.getsize(out))
if prev:
    lib.preview(models, prev)
    print('PREVIEW', prev)
