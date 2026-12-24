"""Makes the lighter copies of the site's still pictures (docs/QUALITY.md), from the repository's root:

    python3 docs/make-copies.py                    every copy that is missing
    python3 docs/make-copies.py pictures/x/y.jpg   the copies of these pictures again (after replacing one)

Needs Pillow. Films and the 360s: the commands in docs/QUALITY.md."""
import glob
import os
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

# folder -> {level: length of the picture's long side}
SIZES = {
    'pictures/*/*.jpg': {'480': 854, '720': 1280},
    'photos/*/*.jpg': {'480': 640},
    'plans/*.jpg': {'480': 1280, '720': 1920},
    'landing/*.webp': {'480': 854},
    'ui/house.jpg': {'720': 1280},
    'flights/phone/ground-rest-tall.jpg': {'480': 960, '720': 1280},
}


def make(job):
    src, dst, side = job
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im = Image.open(src)
    icc = im.info.get('icc_profile')
    k = side / max(im.size)
    im = im.convert('RGB').resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    im.save(dst, quality=80 if dst.endswith('webp') else 84, icc_profile=icc)
    return src, os.path.getsize(src), dst, os.path.getsize(dst)


def jobs(only):
    for pattern, sizes in SIZES.items():
        for src in sorted(glob.glob(pattern)):
            top, rest = src.replace(os.sep, '/').split('/', 1)
            if rest.split('/')[0] in ('480', '720') or (only and src not in only):
                continue
            for level, side in sizes.items():
                dst = f'{top}/{level}/{rest}'
                if only or not os.path.exists(dst):
                    yield src, dst, side


if __name__ == '__main__':
    with ProcessPoolExecutor() as pool:
        done = list(pool.map(make, jobs(set(sys.argv[1:]))))
    for src, a, dst, b in done:
        if b >= a:
            print(f'not lighter than its original: {dst} {b} / {a}')
    print(f'{len(done)} copies, {sum(d[3] for d in done) / 1e6:.1f} MB')
