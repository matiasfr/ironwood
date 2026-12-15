"""Small, hand-painted voxel props. Each solid is sampled into the same Z-page contract."""
import numpy as np

from landscape import rgba, palette


class Grid:
    def __init__(self, w, d, h, scale=14):
        self.scale = scale
        self.pixels = np.zeros((h, d, w, 4), dtype=np.uint8)
        z, j, i = np.indices((h, d, w))
        self.x = (i + .5 - .5*w) / scale
        self.y = (.5*d - j - .5) / scale
        self.z = (z + .5) / scale

    def fill(self, where, color):
        if isinstance(color, str):
            self.pixels[where] = rgba(color)
        else:
            self.pixels[where] = color[where]

    def box(self, x, y, z, w, d, h, color):
        self.fill((abs(self.x - x) <= w/2) & (abs(self.y - y) <= d/2) &
                  (self.z >= z) & (self.z < z + h), color)

    def add(self, page, name):
        page.add(name, self.pixels, self.scale)


def pine(page, name, colors, seed):
    g = Grid(24, 24, 43)
    x, y, z = g.x, g.y, g.z
    rng = np.random.default_rng(seed)
    r = np.hypot(x, y)
    angle = np.arctan2(y, x)
    light = (-x - y * .42) / (r + .001)
    g.fill((r < .105) & (z < 1.12), '5a3822')
    g.fill((x < 0) & (r < .105) & (z < .69), '956032')
    for k in range(4):
        height = .5 + k * .495
        lobe = np.cos(9 * angle + .65 * seed + k * 3) + .45 * np.sin(13 * angle + k)
        rad = .795 - k * .132
        rel = (z - height + lobe * .068) / (1.19 - .06 * k)
        flutter = rng.uniform(-.047, .036, z.shape)
        inside = (rel >= 0) & (rel < 1) & (r < rad * (1 - rel) * (.9 + lobe * .103) + flutter)
        tone = (light + .5 * lobe + .2 * k + .8 * rel + flutter * 6)
        tone = np.where(rel < .08, tone - .7, tone)
        g.fill(inside, colors[np.digitize(tone, [-.75, .15, .86, 1.64])])
    g.fill((r < .055) & (z > 2.6) & (z < 3), colors[4] + np.zeros_like(g.pixels))
    g.add(page, name)


def maple(page, name, colors, seed, bush=False):
    g = Grid(28, 28, 34) if not bush else Grid(19, 19, 12)
    rng = np.random.default_rng(seed)
    x, y, z = g.x, g.y, g.z
    if not bush:
        g.fill((np.hypot(x, y) < .14) & (z < 1.5), '57331f')
        g.fill((x < -.03) & (np.hypot(x, y) < .14) & (z < 1.5), '875224')
        g.fill((abs(abs(x) - (z - .61)*.73) < .095) & (abs(y) < .095) & (z > .63) & (z < 1.4), '633921')
    for k in range(11):
        ang = k * 2.399
        h = (1.14 + .085 * k) if not bush else .2 + .031 * k
        radius = (.52 if not bush else .34) * (1 - (k / 10)**3)
        u, v = x - np.cos(ang) * radius, y - np.sin(ang) * radius
        dz = (z - h) * .87
        r = rng.uniform(.39, .5) if not bush else rng.uniform(.19, .31)
        scatter = rng.uniform(-.075, .04, z.shape)
        inside = np.sqrt(u*u + v*v + dz*dz) < r + scatter
        tone = (-u - .5*v + dz * 1.22) / r + .45 * (k / 5 - 1) - x * .29 + scatter * 4
        g.fill(inside, colors[np.digitize(tone, [-1.2, -.3, .39, 1.05])])
    g.add(page, name)


def stone(page):
    g = Grid(18, 16, 12)
    x, y, z = g.x, g.y, g.z
    cols = palette('545056', '70645b', '8b8272', 'a69b83', 'c3b89c')
    for dx, dy, r in [(0, 0, .52), (-.36, -.23, .26), (.33, .15, .3)]:
        u, v = (x - dx) * .85, (y - dy) * 1.1
        d = np.maximum.reduce([abs(u), abs(v), (abs(u) + abs(v)) * .69, (abs(u + .03) + z) * .79])
        inside = (d < r) & (z < r * 1.4 + .38 * u - .29 * v)
        tone = (-u + z - v * .42) / r - .32 * (dy + 1)
        g.fill(inside, cols[np.digitize(tone, [-.8, -.2, .44, 1.05])])
    g.add(page, 'rock')


def flowers(page, name, seed, colors):
    g = Grid(18, 12, 9, 21)
    rng = np.random.default_rng(seed)
    for _ in range(23):
        x, y, h = rng.uniform([-.35, -.2, .096], [.35, .2, .35])
        g.box(x, y, 0, .064, .064, h, rng.choice(['507332', '709348', '8ca548']))
        if rng.random() < .38:
            g.box(x, y, h - .04, .088, .09, .087, rng.choice(colors))
    g.add(page, name)


def plants(page):
    pine(page, 'spruce', palette('193c34','245444','2d6a50','448058','6c9957'), 12)
    pine(page, 'fir', palette('153438','21504b','2b665a','3a7860','6c9664'), 27)
    maple(page, 'amber', palette('8f4720','b95d20','db8223','f4a932','ffcf5c'), 83)
    maple(page, 'oak', palette('48552a','68712c','8f902f','b2b641','ced45a'), 101)
    maple(page, 'rowan', palette('7b321e','a44324','c95321','e96d24','f69638'), 66)
    maple(page, 'bush', palette('3b562b','577033','748d3c','8ba245','b1be52'), 32, True)
    stone(page)
    flowers(page, 'flowers', 18, ['f8e2b1','f4b02f','fff5cf'])
    flowers(page, 'poppy', 19, ['dd4733','ffaa34','f6c755'])


def tunnel(page):
    g = Grid(74, 86, 46, 13)
    x, y, z = g.x, g.y, g.z
    u, v = abs(x), abs(y)
    rng = np.random.default_rng(245)
    # Two squared stone portals through a grass-topped rock cutting.
    opening = np.hypot(y, np.maximum(z - 1.29, 0))
    rim = .25 * np.sin(x * 4 + y * 2) + .14 * np.sin(8 * y) + .1 * np.sin(x * 2 - y * 6)
    slope = 3.24 - .108*x*x - .075*y*y - .82 * np.maximum(v - 1.14, 0)**1.47 + .48*rim
    wall = (v < 3.17 + .38 * rim) & (u < 2.57 - z * .16 + .32 * rim)
    body = wall & (opening > .92) & (z < slope)
    strata = np.floor((z + .065 * np.sin(x*3)) * 4)
    tone = -.28 * x - .27 * y + .34 * np.sin(2*x + 1.35*strata) + np.cos(y * 4 - strata) * .42
    stones = palette('524947','6b625a','81766a','968978','ac9c7d')
    g.fill(body, stones[np.digitize(tone, [-.92,-.25,.35,.92])])
    g.fill(body & (opening < 1.02), '41322a')
    turf = palette('526e36','72893d','92a345','aeb950')
    g.fill(body & (z > slope - .23), turf[np.digitize(.46*tone + .67*rng.random(tone.shape), [-.18,.21,.79])])
    outer = (u > 1.91) & (u < 2.49) & (v < 1.44) & (z < 2.58) & (opening >= .92)
    row = np.floor(z * 5)
    brick = np.floor((y + 2 + .19 * (row % 2)) / .39)
    grain = np.sin(37 * brick + 7 * row) - x * .09
    g.fill(outer, stones[np.digitize(grain, [-1.15,-.62,.21,.9])])
    g.fill(outer & ((z * 5 % 1 < .18) | ((y + 2 + .19 * (row % 2)) % .39 < .042)), '5c534c')
    arch = (u > 2.36) & (u < 2.67) & (opening >= .92) & (opening < 1.21)
    g.fill(arch, 'd3b891')
    angle = np.arctan2(np.maximum(z - 1.29, 0), y)
    g.fill(arch & np.where(z < 1.3, z % .28 < .048, (angle + .05) % (np.pi/13) < .05), '766458')
    g.fill((v < 1.55) & (u >= 1.7) & (u < 2.61) & (z > 2.53) & (z < 2.69), 'b39e7d')
    g.fill((v < 1.41) & (u >= 1.7) & (u < 2.52) & (z > 2.69) & (z < 2.78), '828f48')
    g.add(page, 'tunnel')


def cabin(page, name, roof, sides):
    g = Grid(37, 32, 36, 18)
    x, y, z = g.x, g.y, g.z
    g.box(0,0,0,1.68,1.27,.21,'6f5543')
    g.fill((abs(x) < .79) & (abs(y) < .59) & (z > .2) & (z < 1.61 - abs(y) * .91), sides)
    g.box(0,0,.23,1.62,1.22,.15,'a36842')
    g.box(0,-.59,.17,.36,.08,.78,'5d3826')
    for sign in (-1, 1):
        g.box(sign * .48,0,.47,.36,1.24,.42,'385051')
        g.box(sign * .48,0,.54,.22,1.27,.31,'ffcf65')
        g.box(sign * .79,0,.47,.065,.49,.47,'354849')
        g.box(sign * .79,0,.54,.09,.33,.31,'ffc460')
    ridge = (abs(x) < .96) & (abs(y) < .77) & (abs(z - (1.7 - abs(y) * .89)) < .102)
    g.fill(ridge, roof[np.digitize(y * -1 + ((z * 18) % 3) * .4, [.14,.8])])
    g.box(-.45,.29,1.26,.23,.22,.61,'97563c')
    g.box(-.45,.29,1.82,.31,.31,.12,'673a2c')
    g.add(page, name)


def buildings(page):
    tunnel(page)
    cabin(page, 'cottage', palette('783620','ad472b','dc6b36'), 'f4d18b')
    cabin(page, 'lodge', palette('283337','3c4947','4b6761'), 'ba673d')

