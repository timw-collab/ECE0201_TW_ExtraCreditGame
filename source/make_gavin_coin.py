"""
make_gavin_coin.py -- turn a headshot into pixel-art "Gavin coin" sprites.

Steps: crop the head -> remove the plain studio backdrop -> map brightness to
a small gold palette (looks like a stamped coin) -> place inside a gold coin
with a rim -> shrink to pixel-art size with a box filter -> quantize colors.

Outputs (transparent PNG): assets/coin.png (32 px, pickups/HUD) and
assets/coin_big.png (96 px, shop/results).
Usage: python make_gavin_coin.py photo.png
"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

PHOTO = sys.argv[1] if len(sys.argv) > 1 else "photo.png"
WORK = 384                                   # draw big, then shrink (cleaner pixels)

# gold palette, dark -> light (all coin colors come from here)
GOLD = np.array([[74, 44, 10], [128, 82, 20], [184, 128, 34], [226, 176, 62], [250, 220, 120], [255, 244, 190]])


def head_crop(img):
    cx, cy, r = 196, 150, 118               # head + glasses + collar in this headshot
    return img.crop((cx - r, cy - r, cx + r, cy + r)).resize((WORK, WORK), Image.LANCZOS)


def backdrop_mask(rgb):
    """True where the pixel is the teal studio backdrop (sampled from the corners)."""
    a = np.asarray(rgb, dtype=np.float32)
    corners = np.concatenate([a[:20, :20].reshape(-1, 3), a[:20, -20:].reshape(-1, 3)])
    key = np.median(corners, axis=0)
    d = np.sqrt(((a - key) ** 2).sum(axis=2))
    m = Image.fromarray((d < 70).astype(np.uint8) * 255).filter(ImageFilter.MedianFilter(9))
    return np.asarray(m) > 127


def to_gold(rgb, bg, gamma=0.85):
    """Brightness -> gold palette index, with contrast stretch on the face only."""
    g = np.asarray(rgb.convert("L"), dtype=np.float32)
    face = g[~bg]
    lo, hi = np.percentile(face, 3), np.percentile(face, 97)
    t = np.clip((g - lo) / (hi - lo), 0, 1)
    idx = np.clip((t ** gamma * 5.99).astype(int), 0, 5)
    return GOLD[idx].astype(np.uint8)


def make_coin(photo_path, size):
    rgb = head_crop(Image.open(photo_path).convert("RGB"))
    bg = backdrop_mask(rgb)
    small_coin = size <= 48                  # tiny coins: thinner rim, darker midtones, bigger face
    portrait = to_gold(rgb, bg, gamma=1.35 if small_coin else 0.85)
    portrait[bg] = GOLD[3]                   # backdrop becomes the coin's field color

    coin = Image.new("RGBA", (WORK, WORK), (0, 0, 0, 0))
    d = ImageDraw.Draw(coin)
    R = WORK // 2 - 4
    c = WORK // 2
    d.ellipse((c - R, c - R, c + R, c + R), fill=tuple(GOLD[1]) + (255,))          # outer rim (dark)
    rim = 12 if small_coin else 26
    d.ellipse((c - R + rim // 2.6, c - R + rim // 2.6, c + R - rim // 2.6, c + R - rim // 2.6), fill=tuple(GOLD[4]) + (255,))  # rim highlight
    inner = R - rim
    # portrait inside the inner circle
    face = Image.fromarray(portrait).resize((2 * inner, 2 * inner), Image.LANCZOS)
    mask = Image.new("L", (2 * inner, 2 * inner), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, 2 * inner - 1, 2 * inner - 1), fill=255)
    coin.paste(face, (c - inner, c - inner), mask)
    if not small_coin:
        d.ellipse((c - inner, c - inner, c + inner, c + inner), outline=tuple(GOLD[0]) + (255,), width=8)  # engraved ring

    # shrink to pixel-art size, then snap every color to the gold palette
    small = coin.resize((size, size), Image.BOX)
    a = np.asarray(small).astype(np.float32)
    rgbS, al = a[..., :3], a[..., 3]
    dist = ((rgbS[..., None, :] - GOLD[None, None, :, :]) ** 2).sum(axis=3)
    out = np.dstack([GOLD[dist.argmin(axis=2)], np.where(al >= 128, 255, 0)]).astype(np.uint8)
    # 1-px dark outline so the coin reads on any background
    alpha = out[..., 3] > 0
    edge = alpha & ~(np.roll(alpha, 1, 0) & np.roll(alpha, -1, 0) & np.roll(alpha, 1, 1) & np.roll(alpha, -1, 1))
    out[edge, :3] = GOLD[0]
    return Image.fromarray(out, "RGBA")


if __name__ == "__main__":
    make_coin(PHOTO, 32).save("assets/coin.png")
    make_coin(PHOTO, 96).save("assets/coin_big.png")
    print("wrote assets/coin.png (32 px) and assets/coin_big.png (96 px)")
