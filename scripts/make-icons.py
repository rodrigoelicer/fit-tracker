"""
Genera los íconos de la app (assets/images) a partir del logo "Disco": un disco de pesas visto de
frente que también es un anillo de avance. Python puro, sin dependencias, para no instalar nada:

    python3 scripts/make-icons.py

Las formas se dibujan en el lienzo de 108 de un ícono adaptativo de Android (la zona visible es el
círculo central de 72 y la segura, el de 66). Los bordes se suavizan con la distancia de cada píxel
al borde de la forma. Después de cambiar los íconos, el APK se compila con `npm run apk -- --clean`.
"""
import math
import os
import struct
import zlib

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'images')

BACKGROUND = (0x0E, 0x0E, 0x10)
ACCENT = (0xFF, 0x7A, 0x3D)  # Ember, el acento del tema oscuro
WHITE = (0xFF, 0xFF, 0xFF)

CENTER = 54.0
RING_RADIUS = 20.0
RING_HALF_WIDTH = 5.5
ARC_SPAN = 0.72 * 360.0  # parte llena del anillo, en grados desde arriba y a favor del reloj
DOT_RADIUS = 5.0


def ring_distance(x, y):
    """Distancia con signo al borde del anillo completo (negativa adentro)."""
    return abs(math.hypot(x - CENTER, y - CENTER) - RING_RADIUS) - RING_HALF_WIDTH


def cap(angle_degrees):
    a = math.radians(angle_degrees - 90.0)
    return CENTER + RING_RADIUS * math.cos(a), CENTER + RING_RADIUS * math.sin(a)


CAP_START = cap(0.0)
CAP_END = cap(ARC_SPAN)


def arc_distance(x, y):
    """Distancia con signo al arco de avance, con las puntas redondeadas."""
    angle = (math.degrees(math.atan2(y - CENTER, x - CENTER)) + 90.0) % 360.0
    if angle <= ARC_SPAN:
        return ring_distance(x, y)
    nearest = min(math.hypot(x - CAP_START[0], y - CAP_START[1]), math.hypot(x - CAP_END[0], y - CAP_END[1]))
    return nearest - RING_HALF_WIDTH


def dot_distance(x, y):
    return math.hypot(x - CENTER, y - CENTER) - DOT_RADIUS


def coverage(distance, pixel):
    return min(1.0, max(0.0, 0.5 - distance / pixel))


def over(dst, color, alpha):
    """Pinta `color` con opacidad `alpha` sobre `dst` (RGBA en 0..1, alfa no premultiplicado)."""
    r, g, b, a = dst
    out_a = alpha + a * (1.0 - alpha)
    if out_a <= 0:
        return (0.0, 0.0, 0.0, 0.0)
    mix = lambda c, d: (c * alpha + d * a * (1.0 - alpha)) / out_a
    return (mix(color[0], r), mix(color[1], g), mix(color[2], b), out_a)


def render(size, view, background=None, ink=None, faint_alpha=0.13):
    """
    Dibuja el logo en `size` x `size` píxeles mirando la zona `view` = (desde, hasta) del lienzo de
    108. Sin `background` queda transparente. Con `ink` todo va en esa tinta (monocromo); si no, el
    arco en el acento y el anillo y el centro en blanco tenue.
    """
    start, end = view
    pixel = (end - start) / size
    arc_color = ink or ACCENT
    faint_color = ink or WHITE
    base = (*(c / 255 for c in background), 1.0) if background else (0.0, 0.0, 0.0, 0.0)
    rows = []
    for j in range(size):
        y = start + (j + 0.5) * pixel
        row = bytearray([0])  # filtro PNG "ninguno"
        for i in range(size):
            x = start + (i + 0.5) * pixel
            px = base
            ring = coverage(ring_distance(x, y), pixel)
            if ring > 0:
                px = over(px, [c / 255 for c in faint_color], ring * faint_alpha)
                arc = coverage(arc_distance(x, y), pixel)
                if arc > 0:
                    px = over(px, [c / 255 for c in arc_color], arc)
            dot = coverage(dot_distance(x, y), pixel)
            if dot > 0:
                px = over(px, [c / 255 for c in faint_color], dot * faint_alpha)
            row += bytes(round(v * 255) for v in px)
        rows.append(bytes(row))
    return rows


def solid(size, color):
    row = bytes([0]) + bytes([*color, 255]) * size
    return [row] * size


def write_png(name, size, rows):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xFFFFFFFF)

    header = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)  # RGBA de 8 bits
    data = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(b''.join(rows), 9)) + chunk(b'IEND', b'')
    with open(os.path.join(ROOT, name), 'wb') as f:
        f.write(data)
    print(f'{name}: {size}x{size}')


VISIBLE = (18.0, 90.0)  # lo que se ve de un ícono adaptativo
CANVAS = (0.0, 108.0)

# Ícono clásico y favicon: el fondo casi negro de la app con el logo, sin transparencia.
write_png('icon.png', 1024, render(1024, VISIBLE, background=BACKGROUND))
write_png('favicon.png', 48, render(48, VISIBLE, background=BACKGROUND))
# Ícono adaptativo de Android: fondo liso y primer plano transparente, en el lienzo completo.
write_png('android-icon-background.png', 512, solid(512, BACKGROUND))
write_png('android-icon-foreground.png', 512, render(512, CANVAS))
# Ícono con tema (Android 13+): una sola tinta; el sistema solo mira la opacidad.
write_png('android-icon-monochrome.png', 432, render(432, CANVAS, ink=WHITE, faint_alpha=0.35))
# Pantalla de arranque: el logo sobre el fondo negro que pone app.json.
write_png('splash-icon.png', 228, render(228, VISIBLE))
# Aviso de "Rest over": silueta blanca, el sistema la pinta con el color de la notificación.
write_png('notification-icon.png', 96, render(96, VISIBLE, ink=WHITE, faint_alpha=0.4))
