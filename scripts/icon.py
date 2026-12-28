"""Membuat build/icon.png: bendera (Fanpage) dengan tanda centang."""
from PIL import Image, ImageDraw
S = 2048
im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
d.rounded_rectangle((96, 96, S - 96, S - 96), 420, fill="#1a211d")
d.rounded_rectangle((520, 440, 640, 1640), 60, fill="#f4f5f2")
d.polygon([(640, 480), (1560, 480), (1400, 810), (1560, 1140), (640, 1140)], fill="#86d3a5")
d.line([(830, 820), (990, 975), (1270, 650)], fill="#1a211d", width=120, joint="curve")
for x, y in [(830, 820), (1270, 650)]:
    d.ellipse((x - 60, y - 60, x + 60, y + 60), fill="#1a211d")
im.resize((512, 512), Image.LANCZOS).save("build/icon.png")
