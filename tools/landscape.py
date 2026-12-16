"""Hand-authored landscape for Willowmere. Source coordinates use metres, Z up.
Generates horizontal terrain and tiny scenery slices offline, never at launch.
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image


def rgba(hexcolor):
    return [int(hexcolor[i:i+2], 16) for i in (0, 2, 4)] + [255]


def palette(*colors):
    return np.array([rgba(c) for c in colors], dtype=np.uint8)


def noise(rng, h, w, scale):
    cols, rows = math.ceil(w / scale), math.ceil(h / scale)
    field = rng.normal(size=(rows, cols)).astype(np.float32)
    return np.array(Image.fromarray(field).resize((w, h), Image.Resampling.BILINEAR))


def path_distance(x, y, points):
    d = np.full_like(x, 99.)
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        dx, dy = bx - ax, by - ay
        t = np.clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
        d = np.minimum(d, np.hypot(x - ax - dx * t, y - ay - dy * t))
    return d


def meadow():
    rng = np.random.default_rng(1830)
    h, w = 296, 496
    j, i = np.indices((h, w))
    x, y = (i + .5 - w / 2) / 16, (h / 2 - j - .5) / 16
    slope, patch, small, speck = [noise(rng, h, w, k) for k in (58, 16, 4, 1)]
    lake = (np.hypot((x - 4.8) / 3.15, y / 2.04) - 1) * 2.1
    stream = np.maximum(6.5 - x, abs(y - .10 - .22 * np.sin((x - 8) * 2)) - .69)
    bank = np.minimum(lake, stream) + .12 * patch + .06 * small + .02 * speck
    tone = slope * .82 + .62 * patch + .35 * small + .14 * speck + .26 * np.sin(x * 1.5 - y)
    tone += np.clip(.6 - abs(y + 5.25) / 3, 0, .5)
    tone -= np.maximum(0, .9 - abs(bank)) + np.clip((abs(y) - 7.5) * .43, 0, .8)
    grass = palette('5b814d', '729553', '87a455', '98af59', 'a8bb60', 'bac868', 'cad374')
    ground = grass[np.digitize(tone, [-1.6, -.95, -.25, .4, 1.1, 1.7])]
    # Golden pasture on either side of the station footpaths.
    for cx, cy, w2, h2, angle in [(9.1, 2.7, 1.35, .93, .11), (-9.17, 7.22, 1.7, .98, -.10)]:
        u, v = x - cx + (y - cy) * angle, y - cy - (x - cx) * angle
        field = (abs(u) < w2) & (abs(v) < h2)
        straw = palette('a07635', 'c5943e', 'd9a844', 'ebc457', 'f5d87a')
        furrow = np.floor((u + 10) * 16) % 5 + small * .8
        ground[field] = straw[np.clip(furrow[field], 0, 4).astype(int)]
    trails = [
        ([(-8.4, -2.1), (-10, -1.2), (-10.5, -.27), (-15.5, -.27)], .27),
        ([(-4.1, -3.9), (-2.7, -3.6), (-1.9, -2.45), (-1.5, -.7), (-.45, .3),
          (-.3, 1.2), (.85, 2.66), (2.4, 3.6), (3.25, 4.37), (3.25, 6.2)], .33),
        ([(-1.9, -2.45), (-.5, -2.17), (1.6, -2.6), (2.36, -1.97)], .19),
        ([(-1.5, -.7), (-4.7, .26), (-7.15, .38), (-9, -1.6)], .18),
        ([(6.4, 6.6), (7.6, 6.76), (9.75, 7.76), (10.6, 9.3)], .22),
    ]
    paths = np.minimum.reduce([path_distance(x, y, p) - size for p, size in trails]) + .036 * (small + speck)
    pebbles = palette('af874e', 'caa467', 'daba7a', 'e3c688', 'ebd198')
    worn = np.digitize(patch * .4 + speck * .64 - np.maximum(paths + .08, 0) * 14, [-1.3, -.62, .13, .94])
    ground[paths < .07] = pebbles[worn[paths < .07]]
    # A few miniature wildflower patches and sunlit grass flecks.
    for _ in range(1300):
        py, px = rng.integers([2, 2], [h - 3, w - 3])
        if bank[py, px] < .18 or paths[py, px] < .05:
            continue
        for _ in range(rng.integers(2, 7)):
            dy, dx = rng.integers(-2, 3, size=2)
            ground[py + dy, px + dx] = grass[rng.choice((1, 2, 4, 5, 6))]
    # The water lies four steps below turf. Separate bank strata preserve its
    # silhouette even at a grazing angle through the timber trestle.
    blues = palette('276c79', '307e88', '36949a', '46a5a4', '62b7ad', '86c5b3', 'b8d8b1')
    water = blues[np.digitize(bank + .085 * patch + .044 * small, [-1.2, -.84, -.59, -.34, -.23, -.11])]
    for _ in range(1800):
        py, px = rng.integers([1, 1], [h - 1, w - 6])
        if bank[py, px] > -.25:
            continue
        water[py, px:px+rng.integers(1, 6)] = rgba(rng.choice(('71cfca', '8ad9c5', 'e6f4ce', '4ebabe')))
    layers = np.zeros((5, h, w, 4), np.uint8)
    layers[0] = water
    layers[0, bank > .6] = 0
    for z, rim in enumerate(('896341', 'bc985b', 'dfbf7d'), start=1):
        layers[z, (bank >= .04 * (z - 1)) & (bank <= .67)] = rgba(rim)
    layers[4, bank >= .12] = ground[bank >= .12]
    layers[4, (bank >= .12) & (bank < .25)] = rgba('e1ca84')
    return layers


def east_leaf():
    # Sixteen metres, same pitch and waterline as the original table. The
    # brook widens to a paved basin behind the brick exchange.
    rng = np.random.default_rng(1870)
    h, w = 296, 256
    j, i = np.indices((h, w))
    x, y = (i + .5) / 16, (h / 2 - j - .5) / 16
    patch, small, speck = [noise(rng, h, w, k) for k in (21, 4, 1)]
    tone = patch * .78 + small * .29 + speck * .23 - np.maximum(0., abs(y) - 8)
    grass = palette('577c48', '759651', '98aa5c', 'adba60', 'b9c263')
    ground = grass[np.digitize(tone, [-1.23, -.5, .26, .85])]
    # Roads to the exchange, little kitchen gardens and a broad strip of
    # open pasture at the outer edge for the player's viaduct.
    tracks = np.minimum.reduce([
        path_distance(x, y, [(0, -3.2), (1.45, -3.2), (2.45, -2.2), (7.5, -2.2),
                             (9.6, -2.5), (11.5, -5.3), (13.3, -6.9), (16, -7.6)]) - .25,
        path_distance(x, y, [(0, 2.65), (4, 2.44), (6, 3.15), (10.3, 3.15),
                             (11.6, 4.06), (12.7, 6.7), (14.3, 7.4)]) - .2,
        path_distance(x, y, [(6, 3.15), (7.1, 6.48), (5.8, 9.25)]) - .16,
    ]) + .045 * (small + speck)
    road = palette('ac814f', 'c99e65', 'd6b376', 'e1c385', 'efcf90')
    worn = np.digitize(patch * .38 + speck * .61 - np.maximum(tracks + .08, 0) * 12, [-1.4, -.7, .1, .94])
    ground[tracks < .07] = road[worn[tracks < .07]]
    for cx, cy, angle in [(9.56, 7.12, .09), (2.64, -7.54, -.12)]:
        u, v = x - cx + (y - cy) * angle, y - cy - (x - cx) * angle
        field = (abs(u) < 1.45) & (abs(v) < .84)
        straw = palette('a0783a', 'c99146', 'd9a845', 'eabf5b', 'f2cf70')
        furrow = np.floor((u + 10) * 16) % 5 + small * .85
        ground[field] = straw[np.clip(furrow[field], 0, 4).astype(int)]
    quayside = (x > 2.56) & (x < 8.68) & (y > -4.66) & (y < 3.81)
    joint = (j % 4 == 0) | ((i + j // 4 % 2 * 3) % 7 == 0)
    paving = palette('746150', '927860', 'ae9476', 'c7ac85', 'd7bb94')
    stone = np.digitize(patch * .65 + .4 * small + .23 * speck - joint * .68, [-1.2, -.53, .15, .74])
    ground[quayside] = paving[stone[quayside]]
    bank = abs(y - .19) - .72 - np.clip(x * .54, 0, .64) + .036 * small
    water = palette('286673', '32848c', '479d9c', '6fb7ad', '9cd5bd')
    surface = water[np.digitize(bank + .13 * patch + .1 * small, [-1.03, -.73, -.41, -.18])]
    for _ in range(276):
        row, col = rng.integers([1, 1], [h - 1, w - 6])
        surface[row, col:col+rng.integers(1, 6)] = rgba(rng.choice(('8dd6c7', '66bfc3', 'e0eccf')))
    layers = np.zeros((5, h, w, 4), np.uint8)
    layers[0] = surface
    layers[0, bank > .58] = 0
    for z, colour in enumerate(('574538', '895f42', 'ba8854'), start=1):
        layers[z, (bank >= .04 * (z - 1)) & (bank <= .65)] = rgba(colour)
    layers[4, bank >= .12] = ground[bank >= .12]
    layers[4, (bank >= .12) & (bank < .31)] = rgba('deb47e')
    return layers


def west_leaf():
    # A pleasure garden around a small regatta lake. The gravel paths
    # approach the platform from the water, leaving both rail pins clear.
    rng = np.random.default_rng(1910)
    h, w = 296, 256
    j, i = np.indices((h, w))
    x, y = -31.5 + (i + .5) / 16, (h / 2 - j - .5) / 16
    patch, small, speck = [noise(rng, h, w, k) for k in (22, 5, 1)]
    grass = palette('547840', '729449', '91aa59', 'aaba5f', 'bfc667')
    strip = (np.floor((x + y * .36) * 1.5) % 2) * .18
    tone = patch * .67 + small * .3 + speck * .23 + strip - np.maximum(0., abs(y) - 8)
    ground = grass[np.digitize(tone, [-1.2, -.48, .25, .85])]
    # Ripe wheat and rows of beans above the western village.
    for cx, cy, angle, half, high, straw in [
            (-28.6, -6.7, .09, 1.8, 1.36, True), (-25.4, -7.2, .09, 1.03, 1., False),
            (-28.3, 6.95, -.12, 1.46, .99, True), (-17.8, -5.65, -.2, 1.7, 1.27, True)]:
        u, v = x - cx + (y - cy) * angle, y - cy - (x - cx) * angle
        plot = (abs(u) < half) & (abs(v) < high)
        ink = palette('a67835', 'c89846', 'dfa847', 'efbd62', 'f6d67e') if straw else (
            palette('577a43', '638a45', '739344', '84a644', '9db053'))
        ground[plot] = ink[np.clip(np.floor((u[plot] + 10) * 16) % 5 + small[plot] * .74, 0, 4).astype(int)]
    bank = (np.hypot((x + 23.9) / 2.45, (y - 1.) / 1.58) - 1) * 1.86 + small * .046 + patch * .066
    paths = np.minimum.reduce([
        abs(bank - .59) - .138,
        path_distance(x, y, [(-15.5, -3.2), (-17, -2.6), (-20, -3.7), (-22, -5.1),
                             (-26.6, -4.97), (-30.5, -3.86), (-31.5, -3.)]) - .18,
        path_distance(x, y, [(-21.4, -.06), (-21.24, -1.89), (-22., -5.1), (-21., -9.25)]) - .17,
        path_distance(x, y, [(-21.3, 6.5), (-21.3, 3.35), (-22.76, 2.94)]) - .26,
        path_distance(x, y, [(-26.9, 1.55), (-29.62, 3.75), (-31.5, 4.23)]) - .14,
        path_distance(x, y, [(-15.5, 7.26), (-18.64, 7.26), (-21.3, 6.7), (-25., 7.84), (-26.8, 7.2)]) - .26,
    ]) + .033 * (small + speck)
    pea = palette('ab804b', 'c7a16b', 'daba81', 'e6c991', 'f4ddae')
    dust = np.digitize(patch * .4 + speck * .57 - np.maximum(paths + .055, 0) * 12, [-1.5, -.65, .2, .9])
    ground[paths < .07] = pea[dust[paths < .07]]
    # Rose parterres on either side of the clock, with clipped hedges.
    for cx in [-25.12, -17.48]:
        for cy in [6.38, 8.16]:
            u, v = abs(x - cx), abs(y - cy)
            edge = np.maximum(u - .79, v - .43)
            ground[edge < .08] = rgba('436d3c')
            ground[edge < -.045] = rgba('dfbe76')
            petals = edge < -.14
            bloom = palette('7b2525', 'b53626', 'ec7043', 'f8d68b', 'fff4c2')
            ground[petals] = bloom[np.digitize(speck[petals] + .26 * small[petals], [-.71, -.15, .43, 1.23])]
    water = palette('246e77', '29848a', '399994', '60b0a4', '9bcdb0')
    surface = water[np.digitize(bank + small * .12 + patch * .12, [-1.19, -.82, -.48, -.22])]
    for _ in range(72):
        row, col = rng.integers([108, 78], [159, 157])
        surface[row, col:col+rng.integers(1, 6)] = rgba(rng.choice(('7dc9be', '64bec1', 'dbefd0')))
    layers = np.zeros((5, h, w, 4), np.uint8)
    layers[0, bank < .52] = surface[bank < .52]
    for z, colour in enumerate(('605042', '897050', 'bb925a'), start=1):
        layers[z, (bank >= .04 * (z - 1)) & (bank < .71)] = rgba(colour)
    layers[4, bank >= .12] = ground[bank >= .12]
    layers[4, (bank >= .12) & (bank < .29)] = rgba('dec182')
    return layers


def wood(output: Path):
    rng = np.random.default_rng(1849)
    h, w = 80, 1024
    y, x = np.indices((h, w))
    veins = y + 1.3 * np.sin(x * .024 + y * .075) + .88 * np.sin(x * .013 - y * .18)
    disorder = noise(rng, h, w, 4) * .4 + noise(rng, h, w, 22) * 1.5
    grain = np.sin(veins * 1.56 + disorder) + np.cos(veins * .6 + disorder) * .42
    grain += rng.normal(size=(h, w)) * .15 + np.sin(veins * .23 + 2) * .67
    colors = np.array([145., 79., 41.]) + grain[..., None] * np.array([12, 9, 5])
    Image.fromarray(np.clip(colors, 0, 255).astype(np.uint8)).save(output / "walnut.png")


def landscape(Page, output):
    from props import plants, buildings

    # Four half-width cells fit each shelf, including transparent gutters.
    terrain = Page(1032)
    terrain.add("meadow", meadow(), 16, pivot=[248, 148, 4.75])
    terrain.add("leaf", east_leaf(), 16, pivot=[128, 148, 4.75])
    terrain.add("terrace", west_leaf(), 16, pivot=[128, 148, 4.75])
    terrain.save("terrain")
    wood(output)
    decor = Page(1024)
    buildings(decor)
    plants(decor)
    decor.save("decor")
