"""Regenerate the module's white line icon; Pillow is a build-time tool only.

Run from any directory: python tools/render-icon.py
The PNG is a source-owned runtime resource declared by manifest.json.
"""
from pathlib import Path
from PIL import Image, ImageDraw


def render():
    size, supersampling = 96, 4
    image = Image.new("RGBA", (size * supersampling, size * supersampling))
    draw = ImageDraw.Draw(image)
    white = (255, 255, 255, 255)

    def line(points):
        scaled = [(x * supersampling, y * supersampling) for x, y in points]
        draw.line(scaled, fill=white, width=4 * supersampling, joint="curve")
        radius = 2 * supersampling
        for x, y in (scaled[0], scaled[-1]):
            draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=white)

    line([(22, 12), (58, 12), (76, 30), (76, 82), (22, 82), (22, 12)])
    line([(58, 12), (58, 30), (76, 30)])
    line([(34, 44), (63, 44)])
    line([(34, 56), (63, 56)])
    line([(34, 68), (54, 68)])
    image = image.resize((size, size), Image.Resampling.LANCZOS)
    destination = Path(__file__).resolve().parents[1] / "assets" / "notes.png"
    destination.parent.mkdir(parents=True, exist_ok=True)
    image.save(destination, optimize=True)
    print(destination)


if __name__ == "__main__":
    render()
