"""
Generate Apple Music style PWA & Web App icons for Music-fy.
Outputs:
- public/favicon.svg
- public/favicon.ico (16, 32, 48)
- public/icon-192.png
- public/icon-maskable-192.png
- public/icon-512.png
- public/icon-maskable-512.png
- public/apple-touch-icon.png (180x180)
- public/apple-touch-icon-180x180.png
"""

import os
import math
from PIL import Image, ImageDraw, ImageFilter

def create_apple_music_canvas(width, height, is_maskable=False, corner_radius_ratio=0.22):
    # Render at 2x supersampling for ultra-crisp edges
    scale = 2
    W, H = width * scale, height * scale
    
    # 1. Vibrant Apple Music Gradient:
    # Diagonal angle ~ 135 deg: Top-left #fa2d48 (250, 45, 72) -> #fb5870 (251, 88, 112) -> #c81033 (200, 16, 51)
    bg = Image.new('RGBA', (W, H))
    draw_bg = ImageDraw.Draw(bg)
    for y in range(H):
        for x in range(0, W, 4):
            t = (x * 0.45 + y * 0.55) / (W * 0.45 + H * 0.55)
            # Quadratic ease for rich color transition
            r = int(250 * (1 - t * 0.8) + 200 * (t * 0.8))
            g = int(55 * (1 - t) + 16 * t)
            b = int(75 * (1 - t) + 48 * t)
            draw_bg.rectangle([x, y, x + 4, y + 1], fill=(r, g, b, 255))
    
    # 2. Draw Note onto a high-res mask
    mask = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(mask)
    
    # Coordinates normalized for 1024x1024
    # Shifted slightly to be visually centered
    def draw_tilted_ellipse(draw_obj, cx, cy, rx, ry, angle_deg):
        ew, eh = int(rx * 3.5), int(ry * 3.5)
        temp = Image.new('L', (ew, eh), 0)
        td = ImageDraw.Draw(temp)
        td.ellipse([ew / 2 - rx, eh / 2 - ry, ew / 2 + rx, eh / 2 + ry], fill=255)
        temp_rot = temp.rotate(angle_deg, resample=Image.Resampling.BICUBIC)
        rw, rh = temp_rot.size
        draw_obj.bitmap((int(cx - rw / 2), int(cy - rh / 2)), temp_rot, fill=255)
    
    # Scaled parameters based on W
    s = W / 1024.0
    
    # Left note head (tilted egg shape)
    draw_tilted_ellipse(d, 395 * s, 695 * s, 80 * s, 56 * s, 26)
    # Right note head (tilted egg shape, higher up)
    draw_tilted_ellipse(d, 675 * s, 605 * s, 80 * s, 56 * s, 26)
    
    # Left vertical stem
    d.rectangle([432 * s, 330 * s, 474 * s, 695 * s], fill=255)
    # Right vertical stem
    d.rectangle([712 * s, 240 * s, 754 * s, 605 * s], fill=255)
    
    # Top connecting beam (sloping upwards to the right)
    d.polygon([
        (432 * s, 252 * s),
        (754 * s, 168 * s),
        (754 * s, 252 * s),
        (432 * s, 336 * s)
    ], fill=255)
    
    # Organic smoothing of joins
    smoothed = mask.filter(ImageFilter.GaussianBlur(2.5 * s))
    smoothed = smoothed.point(lambda p: 255 if p > 130 else int(p * 1.9))
    
    # 3. Soft warm drop shadow beneath the white note
    shadow_offset = int(10 * s)
    shadow_mask = smoothed.filter(ImageFilter.GaussianBlur(12 * s))
    shadow = Image.new('RGBA', (W, H), (120, 5, 20, 130))
    bg.paste(shadow, (0, shadow_offset), shadow_mask)
    
    # 4. Pure crisp white note
    white_note = Image.new('RGBA', (W, H), (255, 255, 255, 255))
    bg.paste(white_note, (0, 0), smoothed)
    
    # Downsample with Lanczos for sub-pixel anti-aliasing
    final_img = bg.resize((width, height), Image.Resampling.LANCZOS)
    
    # If not maskable and has rounded corners (e.g. for standard desktop/web favicon)
    if not is_maskable and corner_radius_ratio > 0:
        corner_r = int(width * corner_radius_ratio)
        corner_mask = Image.new('L', (width, height), 0)
        cd = ImageDraw.Draw(corner_mask)
        cd.rounded_rectangle([0, 0, width, height], radius=corner_r, fill=255)
        
        output = Image.new('RGBA', (width, height), (0, 0, 0, 0))
        output.paste(final_img, (0, 0), corner_mask)
        return output
    
    return final_img

def main():
    os.makedirs('public', exist_ok=True)
    print("Generating Apple Music App Icons...")
    
    # 1. 512x512 standard (rounded squircle)
    icon_512 = create_apple_music_canvas(512, 512, is_maskable=False, corner_radius_ratio=0.22)
    icon_512.save('public/icon-512.png', 'PNG')
    print("✓ Created public/icon-512.png")
    
    # 2. 512x512 maskable (full bleed square for Android launcher adaptive icons)
    maskable_512 = create_apple_music_canvas(512, 512, is_maskable=True)
    maskable_512.save('public/icon-maskable-512.png', 'PNG')
    print("✓ Created public/icon-maskable-512.png")
    
    # 3. 192x192 standard
    icon_192 = create_apple_music_canvas(192, 192, is_maskable=False, corner_radius_ratio=0.22)
    icon_192.save('public/icon-192.png', 'PNG')
    print("✓ Created public/icon-192.png")
    
    # 4. 192x192 maskable
    maskable_192 = create_apple_music_canvas(192, 192, is_maskable=True)
    maskable_192.save('public/icon-maskable-192.png', 'PNG')
    print("✓ Created public/icon-maskable-192.png")
    
    # 5. apple-touch-icon (180x180 - Full bleed square as required by Apple)
    apple_touch = create_apple_music_canvas(180, 180, is_maskable=True)
    apple_touch.save('public/apple-touch-icon.png', 'PNG')
    apple_touch.save('public/apple-touch-icon-180x180.png', 'PNG')
    print("✓ Created public/apple-touch-icon.png & 180x180")
    
    # 6. favicon.ico multi-resolution (16, 32, 48)
    ico_16 = create_apple_music_canvas(16, 16, is_maskable=False, corner_radius_ratio=0.2)
    ico_32 = create_apple_music_canvas(32, 32, is_maskable=False, corner_radius_ratio=0.2)
    ico_48 = create_apple_music_canvas(48, 48, is_maskable=False, corner_radius_ratio=0.2)
    
    ico_48.save(
        'public/favicon.ico',
        format='ICO',
        sizes=[(16, 16), (32, 32), (48, 48)],
        append_images=[ico_16, ico_32]
    )
    print("✓ Created public/favicon.ico (multi-size 16, 32, 48)")

if __name__ == '__main__':
    main()
