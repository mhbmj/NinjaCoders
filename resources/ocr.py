"""Local printed-text OCR. Only extraction workers load the ONNX sessions."""
from functools import lru_cache
from pathlib import Path

from django.conf import settings


class OCRUnavailable(Exception):
    pass


@lru_cache(maxsize=1)
def _reader(model_dir):
    root = Path(model_dir)
    model = root / "models/v11.onnx"
    lines = root / "book/lines.onnx"
    if not model.is_file() or not lines.is_file():
        raise OCRUnavailable("Missing Ketab OCR model files")
    try:
        from ketab_ocr import KetabOCR
        return KetabOCR(
            model, lines=lines,
            threads=4, spelling=True,
        )
    except Exception as exc:
        raise OCRUnavailable("Cannot load Ketab OCR locally") from exc


def _columns(gray):
    """Split a Persian two-page spread at a light central gutter, right page first."""
    width, height = gray.size
    if width < height * 1.2:
        return [gray]

    import numpy as np
    middle = width // 2
    radius = width // 20
    strip = np.asarray(gray)[:, middle - radius : middle + radius]
    ink = (strip < 150).mean(axis=0)
    gap = max(3, width // 100)
    density = np.convolve(ink, np.ones(gap) / gap, mode="valid")
    start = int(density.argmin())
    if density[start] > 0.01:
        return [gray]
    cut = middle - radius + start + gap // 2
    return [gray.crop((cut, 0, width, height)), gray.crop((0, 0, cut, height))]


def read_image(image):
    if min(image.size) < 80:
        return ""
    gray = image.convert("L")
    gray.thumbnail((3000, 3000))
    low, high = gray.getextrema()
    if high - low < 25:
        return ""
    reader = _reader(settings.OCR_MODEL_DIR)
    parts = reader.read_many(_columns(gray))
    return "\n".join(parts).strip()
