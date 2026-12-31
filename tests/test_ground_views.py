"""The stones put on photos of ground for training (tools/views/ground_views.py)."""
import importlib.util
import random
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageDraw

pytest.importorskip("scipy")
spec = importlib.util.spec_from_file_location("ground_views", Path(__file__).resolve().parents[1] / "tools/views/ground_views.py")
gv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gv)


def test_a_stone_is_cut_out_and_put_on_ground(tmp_path):
    photo = Image.new("RGB", (400, 300), (245, 245, 245))
    ImageDraw.Draw(photo).ellipse((100, 60, 300, 240), fill=(150, 30, 30))
    stone, mask = gv.cut(photo)
    assert abs(stone.width - 200) < 6 and abs(stone.height - 180) < 6 and np.asarray(mask).max() == 255
    Image.new("RGB", (900, 900), (40, 120, 40)).save(tmp_path / "wood__green.jpg")
    surfaces = {"wood": [str(tmp_path / "wood__green.jpg")]}
    a = np.asarray(gv.view(photo, surfaces, random.Random(1)), np.int16)
    red = (a[..., 0] > a[..., 1] + 30).mean()
    assert a.shape == (gv.SIDE, gv.SIDE, 3) and 0.05 < red < 0.8
    assert (a == np.asarray(gv.view(photo, surfaces, random.Random(1)), np.int16)).all()


def test_a_photo_without_a_plain_backdrop_is_left_out():
    busy = Image.fromarray(np.random.default_rng(1).integers(0, 255, (300, 300, 3), np.uint8))
    assert gv.cut(busy) is None
