# Shrinks the screenshots for the guide: python3 pictures.py <png folder> <output folder>
import glob, os, re, sys
from PIL import Image
text = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'guide.mjs'), encoding='utf8').read()
for f in glob.glob(sys.argv[1] + '/*.png'):
    n = os.path.basename(f)[:-4]
    if f"'{n}'" not in text:
        continue
    im = Image.open(f).convert('RGB'); im.thumbnail((1500, 1500)); im.save(f'{sys.argv[2]}/{n}.jpg', quality=84, optimize=True)
