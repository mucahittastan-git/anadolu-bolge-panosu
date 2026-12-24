"""Gösterge okuma (OCR) modellerini üretir: apps/web/src/data/ocr/

Kaynak: rapidocr paketinin içindeki PP-OCRv6 small modelleri (PaddleOCR, Apache-2.0).
Okuma modelinin son katmanı 18 bin karakter tanır; KM için yalnızca rakam, Latin harf ve
işaretler bırakılır. Böylece dosya 21 MB'den 12 MB'ye iner, kalan karakterlerin ağırlıkları değişmez.

    pip install rapidocr onnx
    python3 scripts/build_ocr_modeli.py
"""
import shutil
from importlib.util import find_spec
from pathlib import Path

import numpy as np
import onnx
from onnx import numpy_helper

SRC = Path(find_spec("rapidocr").origin).parent / "models"
OUT = Path(__file__).resolve().parent.parent / "apps/web/src/data/ocr"
KEEP = set(map(chr, range(33, 127))) | set("°℃×")

OUT.mkdir(parents=True, exist_ok=True)
shutil.copyfile(SRC / "PP-OCRv6_det_small.onnx", OUT / "det.onnx")

m = onnx.load(SRC / "PP-OCRv6_rec_small.onnx")
chars = next(p.value for p in m.metadata_props if p.key == "character").split("\n")
ini = {t.name: t for t in m.graph.initializer}
matmul = next(n for n in reversed(m.graph.node) if n.op_type == "MatMul")
add = next(n for n in reversed(m.graph.node) if n.op_type == "Add")
w, b = ini[matmul.input[1]], ini[add.input[1]]
n = w.dims[1]
# Sınıf sırası: 0 = boş, 1..k = karakterler, son = boşluk
assert n == b.dims[-1] and n >= len(chars) + 1, (n, len(chars))
idx = [i for i, c in enumerate(chars) if c in KEEP]
cols = [0, *[i + 1 for i in idx], n - 1]
for t in (w, b):
    t.CopyFrom(numpy_helper.from_array(np.ascontiguousarray(numpy_helper.to_array(t)[..., cols]), t.name))
m.graph.output[0].type.tensor_type.shape.dim[2].dim_value = len(cols)
del m.graph.value_info[:]   # eski sınıf sayısını taşıyan ara boyutlar
del m.metadata_props[:]
onnx.checker.check_model(m)
onnx.save(m, OUT / "rec.onnx")
(OUT / "dic.txt").write_text("\n".join(chars[i] for i in idx), encoding="utf-8")
print(n, len(chars), "->", len(cols), [f"{p.name} {p.stat().st_size / 1e6:.1f} MB" for p in OUT.iterdir()])
