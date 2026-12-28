"""
Generate high-resolution, seamless PBR PNG texture suite for Velocity Strike Hypercar V2.
Uses only numpy and Pillow. Outputs directly into public/assets/textures/hypercar/.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "assets" / "textures" / "hypercar"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def height_to_normal(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
    """Convert a tileable [0,1] float heightmap to tangent-space RGB normal map (uint8)."""
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([(nx * inv) * 0.5 + 0.5, (ny * inv) * 0.5 + 0.5, (nz * inv) * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def generate_carbon_twill(size: int = 512) -> None:
    """Authentic 2x2 diagonal twill carbon-fibre weave albedo, normal, and roughness maps."""
    # Period of 2x2 twill is 4x4 strands
    strand_px = 8  # crisp weave visible on close-ups & smooth mipmaps at chase distance
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)

    sx = (xx / strand_px)
    sy = (yy / strand_px)
    ix = np.floor(sx).astype(np.int32)
    iy = np.floor(sy).astype(np.int32)
    fx = sx - ix  # 0..1 within strand width
    fy = sy - iy

    # 2x2 diagonal twill mask: 1 = warp (vertical over), 0 = weft (horizontal over)
    phase = (ix + iy) % 4
    warp_over = (phase < 2).astype(np.float32)

    # Rounded crown profile across each tow + directional fiber striations along tow length
    warp_arch = np.sin(np.pi * fx)
    weft_arch = np.sin(np.pi * fy)

    # Micro-filament sheen streaks running along the fiber axis
    warp_fibers = 0.88 + 0.12 * np.sin(xx * 2.1 + np.sin(yy * 0.12) * 0.5)
    weft_fibers = 0.88 + 0.12 * np.sin(yy * 2.1 + np.sin(xx * 0.12) * 0.5)

    # Subtle wave undulation along the strand length as it dives under cross strands
    warp_len_wave = 0.78 + 0.22 * np.cos(np.pi * ((phase % 2) * 0.5 + fy * 0.5 - 0.5))
    weft_len_wave = 0.78 + 0.22 * np.cos(np.pi * (((phase - 2) % 2) * 0.5 + fx * 0.5 - 0.5))

    h_warp = np.clip(warp_arch * 0.85 * warp_len_wave + 0.10, 0.0, 1.0)
    h_weft = np.clip(weft_arch * 0.85 * weft_len_wave + 0.10, 0.0, 1.0)
    height = warp_over * h_warp + (1.0 - warp_over) * h_weft

    # Realistic anisotropic luminance shift between warp & weft tows (classic glossy hypercar carbon)
    lum_warp = (0.14 + 0.22 * (warp_arch ** 0.75) * warp_len_wave) * warp_fibers
    lum_weft = (0.07 + 0.12 * (weft_arch ** 0.75) * weft_len_wave) * weft_fibers
    lum = warp_over * lum_warp + (1.0 - warp_over) * lum_weft

    # Slight cool charcoal-graphite tint
    albedo = np.stack([lum * 0.96, lum * 1.00, lum * 1.07], axis=-1)
    albedo_u8 = np.clip(albedo * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(albedo_u8, "RGB").save(OUT_DIR / "carbon_albedo.png")

    normal_u8 = height_to_normal(height, strength=3.4)
    Image.fromarray(normal_u8, "RGB").save(OUT_DIR / "carbon_normal.png")

    # Resin troughs slightly glossier/smoother than dry peaks; contrast between warp/weft catches light
    rgh = warp_over * (0.28 + 0.12 * (1.0 - warp_arch)) + (1.0 - warp_over) * (0.38 + 0.14 * (1.0 - weft_arch))
    rgh_u8 = np.clip(rgh * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(rgh_u8, "L").save(OUT_DIR / "carbon_roughness.png")


def generate_brake_disc(size: int = 512) -> None:
    """Perforated cross-drilled carbon-ceramic/steel rotor with radial lathe brushing."""
    cx = cy = size * 0.5
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    dx = (xx - cx) / (size * 0.5)
    dy = (yy - cy) / (size * 0.5)
    r = np.sqrt(dx * dx + dy * dy)
    ang = np.arctan2(dy, dx)

    # Base steel/ceramic ring (r in 0.44..0.96) + dark anodized aluminum inner hat (r < 0.44)
    ring_mask = (r >= 0.43) & (r <= 0.98)
    hat_mask = r < 0.43

    # Fine concentric lathe-machining grooves
    brush = 0.5 + 0.25 * np.sin(r * 260.0) + 0.15 * np.sin(r * 520.0 + 1.2) + 0.10 * np.cos(r * 130.0)
    base_val = np.where(ring_mask, 0.44 + 0.14 * brush, np.where(hat_mask, 0.13 + 0.04 * (r / 0.43), 0.05))
    height = np.where(ring_mask, 0.72 + 0.06 * brush, np.where(hat_mask, 0.45, 0.1))

    # Cross-drilled ventilation hole spirals (12 curved arms × 4 holes)
    hole_mask = np.zeros_like(r, dtype=bool)
    for arm in range(12):
        base_a = (arm / 12.0) * 2.0 * np.pi
        for j in range(4):
            hr = 0.52 + j * 0.108
            ha = base_a + j * 0.115
            hx = np.cos(ha) * hr
            hy = np.sin(ha) * hr
            d2 = (dx - hx) ** 2 + (dy - hy) ** 2
            hole_mask |= d2 < (0.021 ** 2)

    # Slight dark bevel rim around holes + deep black drilled interior
    base_val = np.where(hole_mask, 0.04, base_val)
    height = np.where(hole_mask, 0.08, height)

    # Hat fastener bolts
    for b in range(10):
        ba = (b / 10.0) * 2.0 * np.pi
        bx = np.cos(ba) * 0.36
        by = np.sin(ba) * 0.36
        bd = (dx - bx) ** 2 + (dy - by) ** 2
        bolt = bd < (0.026 ** 2)
        base_val = np.where(bolt, 0.72, base_val)
        height = np.where(bolt, 0.90, height)

    # Cool metallic steel tint
    albedo = np.stack([base_val * 0.97, base_val * 0.99, base_val * 1.03], axis=-1)
    Image.fromarray(np.clip(albedo * 255.0, 0, 255).astype(np.uint8), "RGB").save(OUT_DIR / "brake_disc_albedo.png")
    Image.fromarray(height_to_normal(height, strength=4.5), "RGB").save(OUT_DIR / "brake_disc_normal.png")


def generate_tire_tread(w: int = 512, h: int = 512) -> None:
    """High-grip asymmetric sport tire tread normal + roughness + subtle sidewall albedo."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / w  # across tire circumference profile (0=inner sidewall, 0.5=center tread, 1=outer)
    v = yy / h  # around circumference

    height = np.full((h, w), 0.78, dtype=np.float32)
    rgh = np.full((h, w), 0.86, dtype=np.float32)

    # Center circumferential rain channels
    for gc in [0.34, 0.44, 0.56, 0.66]:
        mask = np.abs(u - gc) < 0.014
        height = np.where(mask, 0.20, height)
        rgh = np.where(mask, 0.96, rgh)

    # Diagonal directional water-evacuation sipes on shoulders
    sipe_phase = (v * 14.0 + np.abs(u - 0.5) * 4.2) % 1.0
    in_tread = (u > 0.16) & (u < 0.84) & (np.abs(u - 0.5) > 0.04)
    sipe_mask = in_tread & (sipe_phase < 0.16)
    height = np.where(sipe_mask, 0.26, height)
    rgh = np.where(sipe_mask, 0.94, rgh)

    # Smooth rubber sidewall rim guard ring on both sides
    sidewall = (u <= 0.16) | (u >= 0.84)
    rib = ((np.abs(u - 0.10) < 0.008) | (np.abs(u - 0.90) < 0.008)) & sidewall
    height = np.where(sidewall, 0.66, height)
    height = np.where(rib, 0.80, height)
    rgh = np.where(sidewall, 0.78, rgh)

    # Subtle matte dark charcoal tire rubber grain
    rng = np.random.default_rng(2026)
    grain = rng.normal(0.0, 0.018, (h, w)).astype(np.float32)
    height = np.clip(height + grain, 0.0, 1.0)
    rgh = np.clip(rgh + grain * 0.5, 0.65, 0.98)

    lum = np.where(height < 0.35, 0.045, 0.078 + grain * 0.15)
    albedo = np.stack([lum, lum * 1.01, lum * 1.05], axis=-1)
    Image.fromarray(np.clip(albedo * 255.0, 0, 255).astype(np.uint8), "RGB").save(OUT_DIR / "tire_albedo.png")
    Image.fromarray(height_to_normal(height, strength=3.6), "RGB").save(OUT_DIR / "tire_normal.png")
    Image.fromarray(np.clip(rgh * 255.0, 0, 255).astype(np.uint8), "L").save(OUT_DIR / "tire_roughness.png")


def generate_hex_grille(size: int = 512) -> None:
    """Crisp automotive hexagonal radiator mesh albedo + normal."""
    img = Image.new("L", (size, size), 18)
    draw = ImageDraw.Draw(img)
    r = 16
    dx = r * 1.5
    dy = r * np.sqrt(3.0)
    for row in range(-1, int(size / dy) + 3):
        for col in range(-1, int(size / dx) + 3):
            cx = col * dx
            cy = row * dy + (0 if col % 2 == 0 else dy * 0.5)
            pts = [(cx + r * np.cos(a), cy + r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 7)[:-1]]
            draw.polygon(pts, fill=12, outline=215)
            draw.line(pts + [pts[0]], fill=235, width=4)

    h = np.asarray(img, dtype=np.float32) / 255.0
    lum = 0.03 + 0.19 * (h ** 1.4)
    albedo = np.stack([lum * 0.96, lum * 0.99, lum * 1.06], axis=-1)
    Image.fromarray(np.clip(albedo * 255.0, 0, 255).astype(np.uint8), "RGB").save(OUT_DIR / "grille_albedo.png")
    Image.fromarray(height_to_normal(h, strength=5.0), "RGB").save(OUT_DIR / "grille_normal.png")


def generate_paint_flake_normal(size: int = 256) -> None:
    """Ultra-fine metallic pearl microflake normal — reveals smooth specular glint without noise."""
    rng = np.random.default_rng(7711)
    # Softened random micro-facets so clearcoat reflections glide seamlessly
    raw_x = rng.normal(0.0, 0.08, (size, size)).astype(np.float32)
    raw_y = rng.normal(0.0, 0.08, (size, size)).astype(np.float32)
    img_x = Image.fromarray(np.clip((raw_x + 0.5) * 255.0, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(0.8))
    img_y = Image.fromarray(np.clip((raw_y + 0.5) * 255.0, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(0.8))
    nx = (np.asarray(img_x, dtype=np.float32) / 255.0 - 0.5) * 2.0
    ny = (np.asarray(img_y, dtype=np.float32) / 255.0 - 0.5) * 2.0
    nz = np.sqrt(np.clip(1.0 - nx * nx - ny * ny, 0.01, 1.0))
    rgb = np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, nz * 0.5 + 0.5], axis=-1)
    Image.fromarray(np.clip(rgb * 255.0, 0, 255).astype(np.uint8), "RGB").save(OUT_DIR / "paint_flake_normal.png")


def generate_titanium_heat(w: int = 256, h: int = 64) -> None:
    """Heat-blued anodized titanium gradient for high-mount exhaust tips."""
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    # Dark soot/bronze inner -> golden amber -> violet -> vivid heat-blued lip
    stops = np.array([
        [0.00, 0.34, 0.34, 0.38],
        [0.42, 0.48, 0.42, 0.34],
        [0.64, 0.68, 0.52, 0.24],
        [0.78, 0.40, 0.22, 0.58],
        [0.92, 0.14, 0.38, 0.88],
        [1.00, 0.18, 0.50, 0.96],
    ], dtype=np.float32)
    r = np.interp(u, stops[:, 0], stops[:, 1])
    g = np.interp(u, stops[:, 0], stops[:, 2])
    b = np.interp(u, stops[:, 0], stops[:, 3])
    rgb = np.repeat(np.stack([r, g, b], axis=-1), h, axis=0)
    # Fine circumferential turning streaks
    rng = np.random.default_rng(99)
    streaks = rng.normal(0.0, 0.025, (h, w, 1)).astype(np.float32)
    rgb = np.clip(rgb + streaks, 0.0, 1.0)
    Image.fromarray((rgb * 255.0).astype(np.uint8), "RGB").save(OUT_DIR / "titanium_heat.png")


def generate_vs_badge(size: int = 256) -> None:
    """Original stylized geometric Velocity Strike metallic shield crest emblem."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # Outer shield silhouette
    outer = [(128, 12), (226, 48), (208, 172), (128, 244), (48, 172), (30, 48)]
    inner = [(128, 26), (212, 57), (196, 165), (128, 228), (60, 165), (44, 57)]
    d.polygon(outer, fill=(224, 186, 86, 255), outline=(255, 228, 130, 255))
    d.polygon(inner, fill=(10, 14, 22, 255), outline=(58, 128, 255, 255))
    # Geometric electric-blue + gold speed chevrons / stylized V mark
    d.polygon([(74, 72), (104, 72), (128, 152), (152, 72), (182, 72), (138, 194), (118, 194)], fill=(238, 200, 96, 255))
    d.polygon([(92, 62), (128, 128), (164, 62), (144, 62), (128, 96), (112, 62)], fill=(24, 146, 255, 255))
    img.save(OUT_DIR / "badge_vs.png")


def generate_taillight_lens(w: int = 256, h: int = 64) -> None:
    """Crystalline micro-prism LED optical diffuser texture for rear Y-taillights."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    rib = 0.72 + 0.28 * np.abs(np.sin(xx * 0.45))
    core = np.exp(-((yy / h - 0.5) / 0.28) ** 2)
    val = np.clip(rib * (0.45 + 0.55 * core), 0.0, 1.0)
    r = np.clip(0.85 + 0.15 * val, 0.0, 1.0)
    g = np.clip(0.03 + 0.16 * (val ** 2.2), 0.0, 1.0)
    b = np.clip(0.05 + 0.08 * (val ** 2.5), 0.0, 1.0)
    rgb = np.stack([r, g, b], axis=-1)
    Image.fromarray((rgb * 255.0).astype(np.uint8), "RGB").save(OUT_DIR / "taillight_lens.png")


if __name__ == "__main__":
    generate_carbon_twill(512)
    generate_brake_disc(512)
    generate_tire_tread(512, 512)
    generate_hex_grille(512)
    generate_paint_flake_normal(256)
    generate_titanium_heat(256, 64)
    generate_vs_badge(256)
    generate_taillight_lens(256, 64)
    for p in sorted(OUT_DIR.glob("*.png")):
        print(f"Generated {p.name} ({p.stat().st_size} bytes)")
