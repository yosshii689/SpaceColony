# 家具を作って js/furniture_data.js に書き出す（Blender で動かす）
#   blender -b --factory-startup --python tools/furniture/build.py                 … 全部作って書き出す
#   blender -b --factory-startup --python tools/furniture/build.py -- --only sofa,bed --preview /tmp/fp   … 一部だけ・確認用の絵も撮る
import sys, os, math, importlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lib
importlib.reload(lib)
import models_a, models_b, models_c
for mod in (models_a, models_b, models_c):
    importlib.reload(mod)

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
only = None
prev = None
out = os.path.join(HERE, '..', '..', 'js', 'furniture_data.js')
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

lib.clear_scene()
MAKERS = {}
for mod in (models_a, models_b, models_c):
    MAKERS.update(mod.MAKERS)
names = [n for n in MAKERS if (only is None or n in only)]
models = []
for n in names:
    m = lib.Model(n)
    MAKERS[n](m)
    models.append(m)
stats = lib.export_models(models, out)
tv = tt = 0
for (n, v, t) in stats:
    print('MODEL %-16s verts %6d tris %6d' % (n, v, t))
    tv += v; tt += t
print('TOTAL verts', tv, 'tris', tt, 'file', os.path.getsize(out))
if prev:
    lib.preview(models, prev)
    print('PREVIEW', prev)
