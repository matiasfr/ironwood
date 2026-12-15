"""Station sign painting and wood grain, kept separate from native sources."""
import numpy as np


def waiting_room(out, ridge):
    # The hall is solid in the original kit. Cut a hollow above its floor
    # and furnish it so the follow camera can lift the roof in front of us.
    assert out.shape[1:3] == (54, 84)
    out[5:27, 11:36, 10:74] = 0
    oak, dark = (175, 106, 62, 255), (86, 54, 42, 255)
    light, gold = (221, 155, 88, 255), (246, 192, 89, 255)
    cushion = (147, 56, 39, 255) if ridge else (33, 85, 73, 255)
    # Offset plank joints, a woven runner, and a pair of facing benches.
    for row in range(11, 36):
        out[4, row, 10:74] = oak if row % 3 == 0 else light
        out[4, row, 12 + (row // 3 * 7) % 17:74:17] = oak
    out[4, 18:30, 26:58] = dark
    out[4, 19:29, 27:57] = gold
    out[4, 20:28, 28:56] = cushion
    for x in range(29, 55, 6):
        out[4, 23:25, x:x+3] = light
    for x, back in ((14, 14), (63, 69)):
        for y in (13, 25):
            out[5:7, y:y+9, x:x+7] = dark
            out[7, y:y+9, x:x+7] = oak
            out[8, y+1:y+8, x+1:x+6] = cushion
            out[7:12, y:y+9, back] = dark
            out[11, y:y+9, back] = gold
    # Ticket desk and brass bell, followed by two small travelling trunks.
    out[5:11, 12:17, 30:55] = dark
    out[9, 12:17, 30:55] = oak
    out[10, 12:18, 29:56] = light
    out[11:13, 14:16, 48:51] = gold
    out[11, 13:16, 34:40] = (249, 225, 175, 255)
    for x in (22, 54):
        out[5:9, 30:35, x:x+7] = (118, 62, 37, 255)
        out[8, 30:35, x+1:x+6:4] = gold


def detail(name, voxels, scale):
    if name not in ("station", "ridge", "open", "van", "mill", "market", "camp", "logs", "lumber", "quay"):
        return voxels
    out = voxels.copy()
    z, y, x = np.indices(out.shape[:3])
    rgb = out[..., :3]
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    if name in ("station", "ridge"):
        roof = (z >= 1.47 * scale) & (r > g * 1.85) & (r > b * 2)
        tile = (x + (z // 3 % 2) * 2) % 5
        value = np.where((z % 3 == 0) | (tile == 0), 0.85, 1.09)
        rgb[roof] = np.clip(rgb[roof] * value[roof, None], 0, 255)
        if name == "ridge":
            s = rgb[roof][:, :1] / 187.0
            rgb[roof] = np.clip(s * [49, 96, 94], 0, 255)
            clapboard = (z > scale * .44) & (z < scale * 1.38) & (r > 120) & (g > .63*r) & (b > 68)
            rgb[clapboard] = np.clip(rgb[clapboard] * [1, 1.13, 1.4], 0, 255)
        # Hand-paint the recessed door across the two frontmost voxels.
        front = out.shape[1] // 2 + round((1.17 - .19) * scale)
        centre_x = out.shape[2] // 2
        out[4:24, front-1:front+1, centre_x-6:centre_x+6] = [31, 76, 71, 255]
        out[16:22, front:front+2, centre_x-4:centre_x+4] = [255, 202, 105, 255]
        out[5:23, front+1, centre_x] = [69, 49, 32, 255]
        out[12:14, front+1, centre_x+3:centre_x+5] = [223, 158, 63, 255]
        # Baked station clock, ten past ten, big enough to survive a zoom.
        mid = out.shape[2] // 2
        centre = round(2 * scale)
        row = round(out.shape[1] / 2 + (1.17 - 0.19) * scale)
        for dx, dz in ((0, 0), (-1, 1), (-2, 1), (1, 1), (2, 2), (3, 2)):
            out[centre + dz, row:row + 2, mid + dx] = [62, 42, 32, 255]
        waiting_room(out, name == "ridge")
    if name in ("camp", "mill", "market"):
        # Alternate courses and moss or patina on three distinct roof materials.
        threshold = {"camp": 1.17, "mill": 1.94, "market": 1.53}[name]
        roofs = {"camp": (g > r) & (g > b), "mill": (b > r * 1.5) & (b > g),
                 "market": (r > g * 1.8) & (r > b * 2)}
        roof = (z >= scale * threshold) & roofs[name]
        seam = ((x + 3 * (z // 3 % 2)) % 6 == 0) | (z % 3 == 0)
        value = np.where(seam, 0.81, 1.09)
        rgb[roof] = np.clip(rgb[roof] * value[roof, None], 0, 255)
        boards = (z < scale * threshold) & (r > 1.45 * g) & (r < 235) & (z % 4 == 0)
        rgb[boards] = rgb[boards] * 0.86
    if name == "quay":
        brick = (r > 1.65 * g) & (z > 4)
        joints = (z % 3 == 0) | ((x + y + 3 * (z // 3 % 2)) % 7 == 0)
        rgb[brick & joints] = np.clip(rgb[brick & joints] * 1.19, 0, 255)
        tin = (z > 38) & (b > r * 1.5) & (y % 6 == 0)
        rgb[tin] = np.clip(rgb[tin] * 0.76, 0, 255)
    if name in ("logs", "lumber"):
        streak = ((x // 6 + y * 13 + z * 5) % 7 == 0) & (r > 1.18 * g)
        rgb[streak] = rgb[streak] * 0.84
    if name == "open":
        wood = (z >= 12) & (r > 1.8 * g)
        line = ((x // 3 + y * 17 + z * 7) % 9 == 0)
        rgb[wood & line] = rgb[wood & line] * 0.8
    if name == "van":
        seams = (z > 31) & (x % 9 == 0) & (r > 115)
        rgb[seams] = rgb[seams] * 0.85
    return out
