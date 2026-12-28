#!/usr/bin/env python3
"""Cut mindicraft's marks: one stencil per shelf, written to guide/marks.svg.

The look comes from blue calico, the farmers' indigo cloth: paste is pushed
through a cut-paper stencil, the cloth goes into the vat, and what the paste
covered stays white. A paper stencil falls apart if a cut runs too long, so
every shape here is made of short pieces with bridges left between them.

    python3 -m venv .venv && .venv/bin/pip install shapely
    .venv/bin/python guide/brand/cut-marks.py          # rewrites guide/marks.svg

The site build does not run this file. It copies the committed marks.svg.
Every mark is drawn on a 120 x 120 square and takes the colour of the text
around it (currentColor).
"""
from math import cos, radians, sin
from pathlib import Path

from shapely import affinity
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import unary_union

BRIDGE = 2.8  # the paper left between two cuts
SOFT = 0.9    # a knife never leaves a perfectly sharp corner

# ---------- the knife ----------


def U(*shapes):
    return unary_union([s for s in shapes if s is not None])


def C(x, y, r):
    return Point(x, y).buffer(r, 24)


def E(x, y, rx, ry, rot=0):
    return affinity.rotate(affinity.scale(C(x, y, 1), rx, ry), rot, origin=(x, y))


def P(*pts):
    return Polygon(pts)


def L(*pts, w=5, cap="round"):
    return LineString(pts).buffer(w / 2, cap_style=cap, join_style="round")


def spline(pts, closed=True, n=14):
    """Catmull-Rom through the points, so organic outlines need few of them."""
    k = len(pts)
    out = []
    for i in range(k if closed else k - 1):
        p0 = pts[(i - 1) % k] if closed or i else pts[0]
        p1, p2 = pts[i], pts[(i + 1) % k]
        p3 = pts[(i + 2) % k] if closed or i + 2 < k else pts[-1]
        for j in range(n):
            t = j / n
            out.append(tuple(
                0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
                for a, b, c, d in zip(p0, p1, p2, p3)))
    if not closed:
        out.append(pts[-1])
    return out


def S(*pts):
    return Polygon(spline(pts)).buffer(0)


def W(*pts, w=5):
    """a stroke along a smooth curve"""
    return LineString(spline(pts, closed=False)).buffer(w / 2)


def leaf(a, b, w):
    """pointed at both ends, w = half the width at the middle"""
    (x1, y1), (x2, y2) = a, b
    mx, my, dx, dy = (x1 + x2) / 2, (y1 + y2) / 2, x2 - x1, y2 - y1
    n = (dx * dx + dy * dy) ** 0.5
    ox, oy = -dy / n * w * 2, dx / n * w * 2
    side = lambda s: [((1 - t) ** 2 * x1 + 2 * (1 - t) * t * (mx + s * ox) + t * t * x2,
                       (1 - t) ** 2 * y1 + 2 * (1 - t) * t * (my + s * oy) + t * t * y2)
                      for t in [i / 16 for i in range(17)]]
    return Polygon(side(1) + side(-1)[::-1][1:-1]).buffer(0)


def drop(tip, end, r):
    """pointed at the tip, round at the end"""
    return MultiPolygon([C(*end, r), C(*tip, 0.3)]).convex_hull


def polar(cx, cy, r, a):
    return cx + r * cos(radians(a)), cy + r * sin(radians(a))


def arc(cx, cy, r, a0, a1, w):
    k = max(6, int(abs(a1 - a0) / 5))
    return LineString([polar(cx, cy, r, a0 + (a1 - a0) * i / k) for i in range(k + 1)]).buffer(w / 2, cap_style="flat")


def dots(cx, cy, R, r, n, a0=0, span=360):
    step = span / (n if span == 360 else n - 1)
    return U(*[C(*polar(cx, cy, R, a0 + i * step), r) for i in range(n)])


def spin(shape, n, cx=60, cy=60, a0=0):
    return U(*[affinity.rotate(shape, a0 + 360 * i / n, origin=(cx, cy)) for i in range(n)])


def mirror(shape, x=60):
    return U(shape, affinity.scale(shape, -1, 1, origin=(x, 0)))


def cut(shape, *lines, w=BRIDGE):
    """leave bridges: take a thin strip out along each line, or a whole shape"""
    for l in lines:
        shape = shape.difference(l if isinstance(l, (Polygon, MultiPolygon)) else LineString(l).buffer(w / 2))
    return shape


def curve(*pts):
    return spline(pts, closed=False)


def wave(x0, x1, y, amp=3, w=4.2):
    n = 24
    return LineString([(x0 + (x1 - x0) * i / n, y + amp * sin(i / n * 6.283)) for i in range(n + 1)]).buffer(w / 2)


# ---------- the seventeen shelves ----------


def begin():
    # a compass: before anything else, know where you are
    long = cut(leaf((60, 50), (60, 7), 8.5), [(60, 0), (60, 50)])
    short = leaf((60, 46), (60, 22), 4.6)
    ring = U(*[arc(60, 60, 41, a + 12, a + 33, 4) for a in range(0, 360, 45)])
    ring = cut(ring, *[[(60, 60), polar(60, 60, 60, a)] for a in range(45, 360, 90)], w=9)
    return U(spin(long, 4), spin(short, 4, a0=45), ring, C(60, 60, 5.4),
             *[C(*polar(60, 60, 41, a), 3) for a in (45, 135, 225, 315)])


def first_night():
    # a moon, a few stars, and one roof of branches
    moon = cut(C(42, 42, 30), C(55, 34, 25), w=0)
    moon = cut(moon, [(8, 30), (24, 40)], [(22, 78), (32, 60)], [(52, 78), (50, 58)])
    hut = P((38, 110), (77, 54), (114, 110))
    hut = cut(hut, [(77, 50), (77, 90)], [(77, 62), (60, 112)], [(77, 62), (94, 112)],
              [(77, 58), (46, 112)], [(77, 58), (107, 112)], P((69, 112), (77, 86), (85, 112)), w=2.6)
    star = U(leaf((92, 12), (92, 32), 2.6), leaf((82, 22), (102, 22), 2.6))
    return U(moon, hut, star, C(108, 40, 2.8), C(76, 12, 2.4), C(72, 36, 2.6), C(12, 90, 2.6), C(22, 102, 2.6))


def first_tools():
    # a stone head, a split handle, cord to hold them
    handle = W((28, 110), (44, 82), (62, 52), (78, 20), w=9.5)
    head = S((36, 22), (52, 20), (74, 26), (98, 38), (111, 54), (101, 68), (82, 64), (60, 52), (42, 42), (32, 32))
    haft = LineString([(56, 63), (74, 27)])
    stone = head.difference(haft.buffer(8.8))
    lash = cut(head.intersection(haft.buffer(6.2)), [(46, 40), (84, 56)], [(50, 30), (88, 46)], [(44, 50), (80, 66)])
    facets = [[(98, 32), (90, 50), (96, 72)], [(90, 50), (76, 47)], [(46, 16), (48, 32), (38, 46)]]
    handle = cut(handle, haft.buffer(9), [(30, 88), (50, 96)], [(34, 80), (54, 88)])
    chips = U(leaf((86, 80), (98, 74), 3), leaf((92, 94), (106, 92), 3.2), leaf((74, 92), (80, 104), 3), C(98, 106, 2.4), C(16, 58, 2.6), C(24, 70, 2.2))
    return U(handle, cut(stone, *facets), lash, chips)


def fire():
    # three tongues over crossed wood
    outer = S((62, 5), (68, 24), (86, 42), (92, 62), (84, 80), (62, 90), (38, 82), (27, 64), (32, 46), (42, 34), (46, 46), (54, 36), (58, 20))
    inner = S((62, 38), (68, 50), (76, 62), (72, 76), (60, 82), (48, 76), (45, 64), (54, 54))
    core = S((60, 56), (66, 66), (64, 75), (59, 77), (54, 73), (54, 66))
    body = cut(outer, inner.buffer(BRIDGE), [(20, 70), (48, 70)], [(74, 72), (100, 78)], [(66, 28), (82, 24)], [(36, 56), (52, 58)], w=2.8)
    log = lambda a, b: cut(L(a, b, w=9), [(a[0] * 0.8 + b[0] * 0.2, 80), (a[0] * 0.8 + b[0] * 0.2, 120)])
    one = log((20, 109), (100, 97))
    two = cut(log((100, 111), (20, 97)), LineString([(20, 109), (100, 97)]).buffer(7.4))
    return U(body, inner.difference(core.buffer(BRIDGE)), core, one, two, C(100, 34, 2.6), C(20, 34, 2.4), C(94, 20, 2), C(34, 16, 2.2))


def water_and_wild_food():
    # a fish over moving water
    body = leaf((10, 50), (90, 50), 21)
    scales = [curve(*[polar(x, y, 7.4, a) for a in range(-80, 81, 20)]) for x, y in
              [(38, 42), (38, 58), (48, 50), (52, 35), (52, 65), (60, 42), (60, 58), (70, 50)]]
    body = cut(body, curve((32, 24), (38, 50), (32, 76)), *scales, w=2.4)
    body = cut(body, C(22, 46, 3.2))
    tail = U(leaf((86, 48), (112, 26), 6.4), leaf((86, 52), (112, 74), 6.4))
    fins = U(leaf((44, 23), (66, 27), 4), leaf((42, 77), (60, 74), 3.6))
    water = U(wave(8, 40, 93), wave(45, 77, 93), wave(82, 112, 93), wave(26, 58, 107), wave(63, 95, 107))
    return U(body, tail, fins, water, C(16, 22, 3), C(27, 13, 2.2))


def clay_and_kilns():
    # a jar with a cut band
    body = S((44, 30), (76, 30), (92, 48), (93, 70), (78, 98), (72, 104), (48, 104), (42, 98), (27, 70), (28, 48))
    body = cut(body, curve((20, 46), (60, 50), (100, 46)), curve((20, 78), (60, 82), (100, 78)))
    diamonds = [P((x, 55 + d), (x + 6.6, 64.5 + d), (x, 74 + d), (x - 6.6, 64.5 + d)) for x, d in [(33, -1), (46.5, 0), (60, 0.4), (73.5, 0), (87, -1)]]
    body = cut(body, *diamonds, [(60, 84), (60, 110)], [(44, 82), (50, 110)], [(76, 82), (70, 110)])
    neck = cut(P((46, 27), (43, 18), (77, 18), (74, 27)), [(60, 10), (60, 30)])
    lip = U(L((41, 12), (57, 12), w=6), L((63, 12), (79, 12), w=6))
    ear = cut(W((38, 21), (20, 26), (17, 42), (25, 50), w=5.4), body.buffer(BRIDGE))
    return U(body, neck, lip, mirror(ear), *[C(x, 64.5 + d, 2) for x, d in [(46.5, 0), (60, 0.4), (73.5, 0)]])


def keeping_food():
    # the drying pole: garlic, a fish, and herbs
    pole = cut(L((8, 15), (112, 15), w=7), [(32, 5), (32, 25)], [(60, 5), (60, 25)], [(88, 5), (88, 25)], w=3)
    bulb = lambda x, y, s: cut(S((x, y - 11 * s), (x + 4 * s, y - 5 * s), (x + 10 * s, y + 2 * s), (x + 6 * s, y + 9 * s), (x, y + 10 * s), (x - 6 * s, y + 9 * s), (x - 10 * s, y + 2 * s), (x - 4 * s, y - 5 * s)),
                               curve((x, y - 5 * s), (x + 3.4 * s, y + 3 * s), (x + 1, y + 12 * s)), curve((x, y - 5 * s), (x - 3.4 * s, y + 3 * s), (x - 1, y + 12 * s)), w=2)
    garlic = U(L((24, 22), (24, 27), w=3), bulb(24, 42, 1.12), bulb(24, 68, 1.12), bulb(24, 94, 1.12))
    fish = cut(leaf((60, 38), (60, 106), 13), curve((44, 88), (60, 94), (76, 88)), *[curve((x - 8, y), (x, y + 6), (x + 8, y)) for x, y in [(60, 50), (54, 59), (66, 59), (60, 68), (54, 77), (66, 77)]], w=2.2)
    fish = U(cut(fish, C(60, 99, 1.6)), leaf((59, 40), (48, 24), 4), leaf((61, 40), (72, 24), 4))
    herb = U(L((97, 22), (97, 32), w=3.4), *[leaf((97, 38), t, w) for t, w in [((97, 78), 5.4), ((82, 72), 4.8), ((112, 72), 4.8)]],
             L((91, 35.5), (103, 35.5), w=3), leaf((90, 84), (88, 104), 3.6), leaf((97, 86), (97, 108), 3.8), leaf((104, 84), (106, 104), 3.6))
    return U(pole, garlic, fish, herb)


def a_home_that_lasts():
    # thatch, daub, a door, and smoke that goes where it should
    roof = P((44, 28), (76, 28), (110, 70), (10, 70))
    roof = cut(roof, *[[(60 + k * 5.2, 20), (60 + k * 16.5, 76)] for k in (-2.5, -1.5, -0.5, 0.5, 1.5, 2.5)], curve((14, 50), (60, 54), (106, 50)), w=2.6)
    ridge = U(L((43, 22), (57, 22), w=5), L((63, 22), (77, 22), w=5))
    wall = P((22, 74), (98, 74), (98, 108), (22, 108))
    door = P((52, 110), (52, 88), (54, 84), (60, 81), (66, 84), (68, 88), (68, 110))
    wall = cut(wall, door.buffer(1), [(42, 70), (42, 112)], [(78, 70), (78, 112)], [(18, 91), (42, 91)], [(78, 91), (102, 91)], [(22, 74), (42, 91)], [(98, 74), (78, 91)], w=2.6)
    smoke = U(C(66, 13, 2.6), C(73, 8, 3), C(82, 6, 2.4))
    return U(roof, ridge, wall, smoke, C(63.5, 98, 2))


def hand_shape(gap=BRIDGE):
    """an open hand: palm, four fingers and a thumb, each its own cut"""
    finger = lambda a, b, w0, w1: MultiPolygon([C(*a, w0), C(*b, w1)]).convex_hull
    fingers = [finger((42, 66), (30, 28), 6.7, 5.2), finger((54.6, 62), (50, 14), 6.9, 5.4),
               finger((67.6, 62), (69.5, 13), 6.9, 5.4), finger((80, 66), (89, 25), 6.4, 4.9)]
    between = [[(47.6, 70), (40, 20)], [(61.2, 70), (59.8, 10)], [(74.4, 70), (79.5, 18)]]
    fingers = cut(U(*fingers), *between, w=gap)
    knuckles = curve((28, 73), (44, 61.5), (60, 58.5), (77, 61), (94, 72))
    fingers = cut(fingers, knuckles, P((20, 74), *knuckles, (100, 74), (100, 120), (20, 120)), w=gap)
    palm = S((37, 70), (44, 60), (60, 56), (77, 60), (85, 72), (82, 89), (74, 102), (60, 107), (46, 102), (38, 88))
    palm = palm.difference(U(LineString(knuckles).buffer(gap / 2), P((20, 0), (20, 74), *knuckles, (100, 74), (100, 0))))
    thumb = finger((41, 90), (13, 64), 8.6, 5.4).difference(palm.buffer(gap))
    return palm, fingers, thumb


def staying_well():
    # a clean hand: the first medicine
    palm, fingers, thumb = hand_shape()
    palm = cut(palm, drop((60, 67), (60, 85), 8.4))
    return U(palm, fingers, thumb, drop((60, 74), (60, 85.5), 3.8),
             drop((105, 42), (105, 53), 4.2), drop((102, 72), (102, 81), 3.4), drop((13, 34), (13, 43), 3.6))


def growing_food():
    # an ear of grain and its two leaves
    grains = []
    for i, y in enumerate((30, 43, 56, 69)):
        grains.append(mirror(leaf((62.4, y + 9), (78 - i * 0.2, y - 9), 5.2)))
    ear = U(*grains, leaf((60, 22), (60, 4), 5))
    awns = mirror(U(L((81, 14), (87, 3), w=2), L((84, 28), (93, 17), w=2), L((85, 42), (95, 32), w=2)))
    stem = U(L((60, 78), (60, 88), w=4.4, cap="flat"), L((60, 91), (60, 112), w=4.4, cap="flat"))
    blade = lambda: cut(S((64, 106), (76, 90), (96, 78), (112, 80), (100, 92), (82, 104)), curve((62, 108), (84, 95), (114, 79)), w=2.4)
    return U(ear, awns, stem, mirror(blade()))


def keeping_animals():
    # a goat, looking back at you
    face = S((60, 38), (74, 42), (78, 56), (72, 74), (68, 88), (60, 93), (52, 88), (48, 74), (42, 56), (46, 42))
    face = cut(face, mirror(leaf((64.5, 60), (74, 55), 2.4)), curve((50, 78), (60, 83), (70, 78)), [(60, 83), (60, 96)], [(60, 34), (60, 52)], w=2.4)
    horn = cut(S((63, 37), (66, 24), (78, 10), (96, 8), (108, 22), (106, 38), (100, 40), (99, 26), (90, 18), (80, 22), (74, 34), (70, 39)),
               [(68, 20), (82, 30)], [(80, 6), (88, 24)], [(96, 4), (94, 24)], [(94, 28), (114, 18)], [(94, 38), (114, 31)], w=2.4)
    ear = cut(leaf((78, 48), (108, 60), 6.6), curve((84, 51.5), (94, 55), (102, 58)), w=2)
    beard = U(leaf((60, 97), (60, 116), 3.8), mirror(leaf((65.5, 95), (68, 109), 2.8)))
    return U(face, mirror(horn), mirror(ear), beard)


def everyday_chemistry():
    # a cauldron: ash and fat go in, soap comes out
    body = S((26, 52), (94, 52), (98, 66), (90, 84), (74, 94), (46, 94), (30, 84), (22, 66))
    body = body.difference(P((0, 0), (120, 0), (120, 53), (0, 53)))
    body = cut(body, curve((18, 66), (60, 71), (102, 66)), [(60, 71), (60, 100)], [(40, 70), (46, 98)], [(80, 70), (74, 98)], w=2.6)
    rim = cut(L((20, 46), (100, 46), w=7), [(47, 40), (47, 52)], [(73, 40), (73, 52)])
    legs = mirror(P((80, 96), (90, 90), (96, 110), (89, 110)))
    bubbles = U(cut(C(46, 31, 8), C(46, 31, 4.2)), cut(C(70, 28, 10.5), C(70, 28, 6.4)), C(57, 14, 4.4), C(86, 13, 3.2), C(34, 14, 2.6), C(70, 28, 2.4))
    flame = U(drop((60, 98), (60, 108), 4.2), mirror(drop((72, 102), (72, 109.5), 3)))
    return U(body, rim, legs, bubbles, flame)


def thread_and_cloth():
    # a drop spindle, wound, with the thread still running
    shaft = U(L((60, 6), (60, 17), w=4.4), L((60, 101), (60, 114), w=4.4))
    cop = S((60, 20), (70, 30), (82, 54), (84, 70), (72, 78), (48, 78), (36, 70), (38, 54), (50, 30))
    cop = cut(cop, *[curve((28, 40 + k), (60, 34 + k), (92, 18 + k)) for k in (0, 11, 22, 33, 44, 55)], w=2.5)
    whorl = cut(S((26, 88), (60, 83), (94, 88), (94, 93), (60, 98), (26, 93)), [(48, 78), (48, 102)], [(72, 78), (72, 102)])
    run = W((66, 8), (84, 9), (98, 20), (103, 38), (98, 54), (104, 70), (110, 78), w=3)
    run = cut(run, [(92, 8), (84, 18)], [(96, 40), (110, 40)], [(94, 58), (108, 58)], w=3)
    tuft = U(leaf((16, 30), (26, 14), 3.4), leaf((22, 36), (36, 24), 3), leaf((12, 22), (16, 8), 2.6))
    return U(shaft, cop, whorl, run, tuft)


def metal():
    # hammer, anvil, sparks
    top = P((34, 58), (96, 58), (96, 70), (78, 74), (46, 74), (38, 70))
    horn = S((31, 58), (31, 69), (20, 67), (6, 59), (18, 57))
    waist = P((48, 77), (76, 77), (73, 88), (84, 96), (40, 96), (51, 88))
    base = P((34, 99), (90, 99), (96, 110), (28, 110))
    anvil = U(cut(top, [(62, 50), (62, 80)], C(86, 64, 2.4)), horn, waist, cut(base, [(62, 95), (62, 114)]))
    head = cut(P((40, 22), (76, 22), (76, 40), (40, 40)), [(54, 16), (54, 46)], [(64, 16), (64, 46)])
    haft = L((59, 4), (59, 18.6), w=5.6, cap="flat")
    sparks = U(leaf((84, 48), (100, 38), 2.8), leaf((86, 34), (98, 20), 2.6), leaf((30, 48), (15, 40), 2.8), leaf((30, 34), (20, 20), 2.6), C(108, 48, 2.4), C(108, 26, 2.2), C(10, 26, 2.2))
    return U(anvil, head, haft, L((46, 49), (70, 49), w=3), sparks)


def moving_things():
    # a wheel, and the stream that turns it
    rim = U(*[arc(60, 50, 37, a + 3.4, a + 41.6, 8) for a in range(0, 360, 45)])
    spoke = P((58.2, 40), (61.8, 40), (63.6, 19.4), (56.4, 19.4))
    hub = cut(C(60, 50, 10), C(60, 50, 5.6))
    paddles = spin(leaf((60, 7.4), (60, 0.4), 3), 8, 60, 50, 22.5)
    water = U(wave(4, 34, 100), wave(40, 78, 102), wave(84, 116, 100), wave(22, 54, 113), wave(62, 96, 113))
    return U(rim, spin(spoke, 8, 60, 50), hub, C(60, 50, 2.6), paddles, water)


def counting_and_writing():
    # four strokes, and the fifth is the pen
    strokes = U(*[cut(leaf((x, 20), (x + 1.5, 108), 4.8), [(x - 10, 64 + d), (x + 12, 60 + d)]) for x, d in [(24, 24), (44, 10), (64, -4), (84, -18)]])
    vane = S((112, 6), (104, 28), (84, 50), (58, 68), (46, 72), (54, 58), (74, 34), (96, 14))
    quill = LineString([(110, 8), (52, 68), (8, 104)])
    strokes = strokes.difference(U(vane, quill.buffer(1.6)).buffer(BRIDGE + 0.6))
    vane = cut(vane, curve((112, 5), (84, 36), (50, 70)), [(92, 28), (106, 32)], [(76, 44), (90, 48)], [(82, 26), (82, 38)], [(64, 44), (66, 56)], w=2.2)
    nib = cut(P((44, 73), (49, 78), (12, 106), (8, 108), (10, 104)), [(30, 82), (36, 92)])
    return U(strokes, vane, nib, C(100, 100, 3.2), C(100, 84, 2.4), C(10, 24, 2.4))


def living_together():
    # a ring of people, hands joined
    body = U(P((55.6, 33), (64.4, 33), (68, 18.5), (52, 18.5)), C(60, 10, 5.4))
    arm = arc(60, 60, 38.5, -90 + 15.5, -90 + 29.5, 4.4)
    ring = U(spin(body, 8), spin(arm, 8))
    heart = spin(leaf((60, 54.5), (60, 41), 4), 8, a0=22.5)
    return U(ring, heart, C(60, 60, 3.2))


# ---------- the disasters: read at a glance, by anyone ----------


def flood():
    # a house up to its windows
    roof = cut(P((60, 10), (104, 46), (16, 46)), [(60, 6), (60, 50)], [(60, 12), (38, 50)], [(60, 12), (82, 50)], w=2.6)
    wall = cut(P((26, 50), (94, 50), (94, 76), (26, 76)), P((38, 57), (52, 57), (52, 76), (38, 76)), P((68, 57), (82, 57), (82, 76), (68, 76)), [(60, 46), (60, 80)], w=2.6)
    wall = wall.difference(U(wave(-4, 36, 77, w=13), wave(32, 72, 77, w=13), wave(68, 108, 77, w=13)))
    water = U(wave(4, 38, 80, w=5), wave(43, 77, 80, w=5), wave(82, 116, 80, w=5), wave(-2, 21, 94, w=5), wave(26, 60, 94, w=5), wave(65, 99, 94, w=5), wave(12, 46, 108, w=5), wave(51, 85, 108, w=5))
    return U(roof, wall, water)


def tropical_cyclone():
    # the eye, and the two arms that turn around it
    ring = cut(C(60, 60, 34), C(60, 60, 15), curve((30, 34), (44, 52), (46, 70)), curve((90, 86), (76, 68), (74, 50)), w=3)
    tail = S((52, 27), (68, 20), (90, 20), (108, 32), (114, 50), (100, 42), (88, 40), (78, 36))
    tail = cut(tail.difference(C(60, 60, 37)), [(92, 14), (86, 46)], w=2.8)
    return U(ring, tail, affinity.rotate(tail, 180, origin=(60, 60)), C(60, 60, 5), *[C(*polar(60, 60, 50, k), 2.6) for k in (28, 48, 68, 208, 228, 248)])


def thunderstorm():
    cloud = U(C(38, 42, 19), C(62, 32, 24), C(86, 44, 17), P((26, 42), (98, 42), (98, 58), (26, 58)), C(28, 48, 11), C(96, 49, 10))
    cloud = cut(cloud, curve((20, 47), (44, 52), (62, 46), (80, 52), (108, 47)), w=2.8)
    bolt = P((66, 50), (46, 80), (59, 80), (50, 112), (80, 72), (66, 72), (76, 50))
    cloud = cloud.difference(bolt.buffer(3))
    rain = U(*[leaf((x, y), (x - 7, y + 16), 2.4) for x, y in ((34, 68), (24, 86), (40, 90), (98, 68), (90, 84), (104, 90))])
    return U(cloud, bolt, rain)


def earthquake():
    # the ground breaks and the house with it
    left = affinity.rotate(P((24, 40), (56, 16), (52, 34), (60, 46), (50, 58), (58, 78), (24, 78)), -7, origin=(30, 78))
    right = affinity.rotate(P((62, 16), (96, 42), (96, 78), (64, 78), (56, 59), (66, 47), (58, 35)), 6, origin=(92, 78))
    left = cut(left, affinity.rotate(P((32, 54), (42, 54), (42, 66), (32, 66)), -7, origin=(30, 78)))
    right = cut(right, affinity.rotate(P((76, 54), (87, 54), (87, 66), (76, 66)), 6, origin=(92, 78)))
    ground = P((4, 86), (56, 86), (50, 94), (60, 101), (54, 112), (4, 112))
    ground2 = P((62, 86), (116, 86), (116, 112), (60, 112), (66, 101), (56, 94))
    return U(left, right, cut(ground, [(22, 82), (30, 98), (20, 116)], w=2.6), cut(ground2, [(96, 82), (88, 97), (100, 116)], w=2.6), C(60, 8, 2.4), C(14, 28, 2.4), C(106, 28, 2.4))


def tsunami():
    # the great wave, and a hill to run to
    back = S((4, 100), (10, 70), (24, 42), (46, 22), (72, 18), (92, 30), (98, 46), (92, 54), (84, 46), (70, 40), (58, 48), (56, 64), (66, 80), (84, 92), (96, 100))
    back = back.intersection(P((0, 0), (120, 0), (120, 96), (0, 96)))
    back = cut(back, curve((14, 100), (22, 68), (38, 44), (62, 28), (90, 36)), curve((32, 100), (36, 76), (46, 54), (60, 40)), curve((52, 100), (48, 82), (50, 66)), w=2.8)
    foam = U(C(98, 60, 3.4), C(88, 62, 2.6), C(78, 54, 2.6), C(106, 50, 2.6), C(106, 38, 2.2), C(98, 74, 2.2))
    sea = U(wave(4, 38, 104, w=5), wave(43, 77, 104, w=5), wave(82, 116, 104, w=5))
    return U(back, foam, sea)


def landslide():
    slope = P((6, 22), (26, 26), (52, 58), (84, 80), (114, 92), (114, 112), (6, 112))
    slope = cut(slope, curve((2, 46), (24, 52), (50, 80), (84, 98), (118, 106)), [(20, 60), (16, 114)], [(48, 84), (44, 114)], [(80, 98), (78, 114)], w=2.8)
    rocks = U(P((50, 34), (62, 30), (70, 40), (62, 50), (52, 46)), P((74, 56), (86, 52), (92, 62), (84, 70), (74, 66)), P((98, 72), (108, 70), (112, 78), (104, 84), (97, 80)), C(80, 40, 3), C(96, 54, 2.6), C(44, 22, 2.6))
    tree = affinity.rotate(U(L((30, 22), (30, 12), w=3.6), leaf((30, 14), (30, -8), 6.4), leaf((28, 14), (16, 2), 4.6), leaf((32, 14), (44, 2), 4.6)), 26, origin=(30, 22))
    return U(slope, rocks, affinity.translate(affinity.scale(tree, 0.9, 0.9, origin=(30, 22)), -6, 6))


def volcano():
    cone = P((44, 56), (50, 60), (60, 56), (70, 60), (76, 56), (112, 110), (8, 110))
    lava = S((56, 58), (64, 58), (64, 70), (70, 80), (66, 92), (70, 104), (62, 100), (58, 86), (54, 72))
    cone = cut(cone, lava.buffer(2.8), [(44, 58), (28, 112)], [(76, 58), (92, 112)], w=2.8)
    plume = U(C(60, 38, 10), C(47, 29, 11), C(73, 27, 12), C(60, 17, 13), C(40, 15, 8), C(82, 13, 8))
    plume = cut(plume, curve((34, 26), (52, 34), (60, 26), (76, 32), (90, 22)), w=2.8)
    return U(cone, lava, plume, C(28, 44, 2.8), C(94, 46, 2.8), C(20, 60, 2.4), C(102, 62, 2.4))


def volcanic_ash():
    # ash falling on a house, not the mountain itself
    roof = cut(P((60, 44), (96, 64), (24, 64)), [(60, 40), (60, 68)], w=2.6)
    wall = cut(P((30, 68), (90, 68), (90, 100), (30, 100)), P((50, 78), (70, 78), (70, 100), (50, 100)), w=2.6)
    ash = U(*[C(x, y, r) for x, y, r in [(18, 14, 2.4), (34, 8, 1.8), (48, 18, 2.2), (62, 6, 1.6), (76, 14, 2), (90, 8, 2.2),
        (102, 18, 1.8), (26, 24, 1.6), (44, 28, 1.8), (58, 22, 2), (72, 28, 1.6), (84, 24, 2.2), (96, 30, 1.8), (14, 34, 1.8), (106, 36, 1.6)]])
    return U(roof, wall, ash)


def heat():
    # the sun, and a thermometer near its end
    sun = U(cut(C(44, 46, 19), curve((22, 40), (44, 46), (66, 40)), w=2.6), *[affinity.rotate(leaf((44, 21), (44, 5), 4.4), a, origin=(44, 46)) for a in range(0, 360, 45)])
    tube = LineString([(94, 22), (94, 88)]).buffer(9)
    bulb = C(94, 96, 15)
    outside = U(tube, bulb)
    glass = cut(outside, outside.buffer(-4.2))
    inside = U(LineString([(94, 34), (94, 90)]).buffer(2.9), C(94, 96, 8.4))
    sun = sun.difference(outside.buffer(3))
    air = U(wave(8, 38, 86, w=4.4), wave(43, 73, 86, w=4.4), wave(8, 38, 100, w=4.4), wave(43, 73, 100, w=4.4))
    return U(sun, glass, inside, air, *[L((108, y), (114, y), w=3) for y in (32, 46, 60, 74)])


def cold():
    arm = U(leaf((60, 52), (60, 6), 4.4), leaf((57, 26), (45, 14), 3), leaf((63, 26), (75, 14), 3), leaf((57.4, 40), (46, 30), 2.8), leaf((62.6, 40), (74, 30), 2.8))
    return U(spin(arm, 6), C(60, 60, 5), *[C(*polar(60, 60, 47, 30 + 60 * i - 90), 2.6) for i in range(6)])


def drought():
    # earth in plates, and a plant that has given up
    ground = P((4, 74), (116, 74), (116, 112), (4, 112))
    ground = cut(ground, [(26, 70), (34, 90), (20, 116)], [(34, 90), (56, 94)], [(60, 70), (56, 94), (66, 116)], [(56, 94), (84, 88)], [(92, 70), (84, 88), (98, 100), (120, 96)], [(98, 100), (92, 116)], [(34, 90), (2, 94)], w=3)
    stem = cut(W((60, 72), (60, 50), (64, 34), (76, 26), (86, 32), w=4.4), [(54, 52), (68, 50)], w=2.6)
    leaves = U(leaf((86, 34), (88, 54), 5), leaf((57, 52), (40, 68), 4.4), leaf((60, 40), (42, 44), 3.8))
    sun = U(C(26, 24, 10), *[affinity.rotate(leaf((26, 11), (26, 2), 2.8), a, origin=(26, 24)) for a in range(0, 360, 45)])
    return U(ground, stem, leaves, sun, leaf((96, 70), (110, 66), 3))


def without_power_and_water():
    # a tap with one drop left
    pipe = U(P((6, 34), (34, 34), (34, 50), (6, 50)), L((40, 26), (40, 58), w=7))
    body = S((46, 34), (64, 32), (84, 36), (96, 50), (98, 68), (80, 68), (78, 58), (70, 52), (46, 52))
    valve = U(L((58, 14), (78, 14), w=7), L((68, 19), (68, 29), w=5, cap="flat"))
    mouth = L((79, 75), (99, 75), w=6)
    return U(pipe, cut(body, [(66, 28), (66, 56)], w=2.8), cut(valve, [(68, 8), (68, 19)], w=2.6), mouth, drop((89, 86), (89, 104), 7.6), C(20, 76, 2.6), C(36, 92, 2.6), C(56, 78, 2.6))


def el_nino():
    # warm water leaning east, the sun low over it, the rain moved
    sun = U(cut(C(60, 38, 17), curve((40, 34), (60, 40), (80, 34)), w=2.6), *[affinity.rotate(leaf((60, 16), (60, 3), 4), a, origin=(60, 38)) for a in (-90, -60, -30, 0, 30, 60, 90)])
    sun = sun.intersection(P((0, 0), (120, 0), (120, 50), (0, 50)))
    sea = U(wave(4, 38, 62, w=5.4), wave(43, 77, 62, w=5.4), wave(82, 116, 62, w=5.4))
    arrow = U(L((10, 80), (40, 80), w=7), L((46, 80), (76, 80), w=7), P((82, 68), (112, 80), (82, 92)))
    deep = U(wave(20, 54, 100, w=5.4), wave(59, 93, 100, w=5.4), wave(4, 38, 113, w=5.4), wave(43, 77, 113, w=5.4), wave(82, 116, 113, w=5.4))
    return U(sun, sea, arrow, deep)


def disasters():
    # a bell: wake up, and wake the others
    bell = S((60, 18), (74, 22), (82, 36), (84, 56), (92, 74), (98, 82), (60, 86), (22, 82), (28, 74), (36, 56), (38, 36), (46, 22))
    bell = cut(bell, curve((28, 66), (60, 71), (92, 66)), curve((36, 36), (60, 40), (84, 36)), [(60, 71), (60, 90)], w=2.8)
    return U(bell, cut(L((18, 91), (102, 91), w=6.4), [(60, 84), (60, 98)], w=2.8), C(60, 103, 7.4), cut(C(60, 9, 6.4), C(60, 9, 2.6)),
             arc(60, 50, 50, 196, 226, 4.6), arc(60, 50, 50, 314, 344, 4.6), arc(60, 50, 58, 200, 220, 4), arc(60, 50, 58, 320, 340, 4))


# ---------- the other shelves, and the hand on the cover ----------


def remedies():
    bowl = S((24, 62), (96, 62), (92, 82), (76, 98), (44, 98), (28, 82)).difference(P((0, 0), (120, 0), (120, 63), (0, 63)))
    bowl = cut(bowl, curve((18, 76), (60, 81), (102, 76)), [(60, 80), (60, 102)])
    foot = U(L((44, 106), (57, 106), w=7), L((63, 106), (76, 106), w=7))
    rim = cut(L((18, 56), (102, 56), w=6), [(60, 50), (60, 62)])
    sprig = U(L((60, 50), (60, 40), w=3.4), leaf((60, 36), (60, 6), 7), mirror(leaf((64, 48), (92, 30), 6)), mirror(leaf((66, 32), (84, 12), 5)))
    return U(bowl, foot, rim, cut(sprig, [(60, 6), (60, 34)], w=2))


def healing_arts():
    low = cut(C(60, 80, 29), curve((26, 76), (60, 84), (94, 76)), curve((30, 94), (60, 100), (90, 94)), [(60, 84), (60, 99)], w=2.6)
    top = cut(C(60, 37, 17), curve((40, 34), (60, 40), (80, 34)), w=2.6)
    tie = U(L((47, 54), (57, 54), w=4), L((63, 54), (73, 54), w=4))
    low = low.difference(LineString([(40, 54), (80, 54)]).buffer(4.4))
    top = top.difference(LineString([(40, 54), (80, 54)]).buffer(4.4))
    vine = W((60, 17), (62, 8), (72, 5), w=4)
    return U(low, top, tie, vine, cut(leaf((78, 10), (106, 20), 7), [(80, 11), (102, 19)], w=2), leaf((16, 40), (28, 24), 4))


def frontier():
    # a lantern: it lights three steps and stops
    frame = cut(S((36, 42), (84, 42), (90, 66), (84, 92), (36, 92), (30, 66)), S((44, 48), (76, 48), (80, 66), (76, 86), (44, 86), (40, 66)))
    frame = cut(frame, [(24, 66), (44, 66)], [(76, 66), (96, 66)], [(60, 36), (60, 50)], [(60, 84), (60, 96)])
    cap = cut(P((44, 38), (76, 38), (68, 26), (52, 26)), [(60, 20), (60, 42)])
    loop = arc(60, 20, 10, 190, 350, 4.4)
    flame = drop((60, 53), (60, 72), 7.4)
    foot = U(L((42, 100), (57, 100), w=6), L((63, 100), (78, 100), w=6))
    rays = mirror(U(leaf((98, 52), (114, 44), 2.8), leaf((100, 66), (117, 66), 2.8), leaf((98, 80), (114, 88), 2.8)))
    return U(frame, cap, loop, cut(flame, drop((60, 64), (60, 73), 3)), foot, rays)


def cognition():
    # nine separate measures, never one score
    lengths = (45, 24, 38, 18, 50, 30, 21, 41, 27)
    petals = [affinity.rotate(leaf((60, 48), (60, 48 - k), 5.6), 40 * i, origin=(60, 60)) for i, k in enumerate(lengths)]
    ends = [C(*polar(60, 60, 57, -90 + 40 * i), 1.9) for i in range(9)]
    return U(*petals, *ends, C(60, 60, 4.4))


def castle():
    wall = P((30, 40), (90, 40), (90, 110), (30, 110))
    door = P((50, 112), (50, 90), (53, 83), (60, 79), (67, 83), (70, 90), (70, 112))
    rows = [[(20, y), (100, y)] for y in (55, 70)]
    joints = [[(50, 40), (50, 55)], [(70, 40), (70, 55)], [(40, 55), (40, 70)], [(60, 55), (60, 70)], [(80, 55), (80, 70)], [(50, 70), (50, 90)], [(70, 70), (70, 90)], [(30, 90), (50, 90)], [(70, 90), (90, 90)]]
    wall = cut(wall, *rows, *joints, door.buffer(0.8), w=2.6)
    crown = U(*[P((x, 20), (x + 12, 20), (x + 12, 33), (x, 33)) for x in (24, 44, 64, 84)])
    crown = U(crown, cut(P((24, 33), (96, 33), (96, 37), (24, 37)), [(60, 30), (60, 40)]))
    return U(wall, crown, leaf((60, 92), (60, 112), 3), C(12, 30, 2.6), C(108, 46, 2.6), C(106, 14, 2.2))


def sources():
    # an open book, and what grows out of it
    page = S((63, 58), (74, 50), (92, 48), (110, 52), (110, 76), (110, 98), (92, 95), (76, 97), (63, 104), (63, 80))
    page = page.intersection(P((62.6, 40), (120, 40), (120, 110), (62.6, 110)))
    page = cut(page, *[curve((70, y + 4), (86, y), (103, y + 2)) for y in (62, 72, 82)], w=2.6)
    cover = mirror(cut(W((64, 111), (78, 104), (94, 102), (114, 105), w=4.4), [(88, 96), (90, 112)], w=2.6))
    sprig = U(L((60, 50), (60, 38), w=3.6), leaf((60, 35), (60, 7), 6.4), mirror(leaf((64, 44), (86, 30), 5.4)), mirror(leaf((66, 28), (82, 12), 4.6)))
    return U(mirror(page), cover, cut(sprig, [(60, 6), (60, 34)], w=2))


def patterns():
    # how the pieces connect
    link = leaf((60, 53.5), (60, 26.5), 3.6)
    outer = spin(C(60, 17.5, 7), 6)
    edge = LineString([polar(60, 60, 42.5, -90), polar(60, 60, 42.5, -30)]).buffer(1.9)
    edge = edge.difference(U(C(60, 17.5, 10.4), C(*polar(60, 60, 42.5, -30), 10.4)))
    ring = U(*[affinity.rotate(edge, 60 * i, origin=(60, 60)) for i in range(6)])
    return U(spin(link, 6), C(60, 60, 5), cut(outer, spin(C(60, 17.5, 2.6), 6)), ring)


def cover():
    """The cover: a hand held out of the dye, and the seventeen crafts around it.
    Blown pigment around a hand is the oldest stencil there is."""
    palm, fingers, thumb = hand_shape(gap=1.5)
    rose = U(spin(leaf((60, 79.4), (60, 68.5), 2.5), 8, 60, 82), C(60, 82, 1.5), dots(60, 82, 16.6, 0.9, 24))
    palm = cut(palm, rose, w=1)
    tips = [((42, 66), (30, 28)), ((54.6, 62), (50, 14)), ((67.6, 62), (69.5, 13)), ((80, 66), (89, 25)), ((38, 87), (13, 64))]
    pattern = []
    for (x0, y0), (x1, y1) in tips:
        own = LineString([(x0, y0), (x1, y1)]).buffer(6.6)
        dx, dy = x1 - x0, y1 - y0
        n = (dx * dx + dy * dy) ** 0.5
        ux, uy = dx / n, dy / n
        at = lambda k, side=0: (x0 + ux * k - uy * side, y0 + uy * k + ux * side)
        nail = affinity.rotate(E(*at(n - 0.6), 2.2, 2.9), 0)
        k = 8.5
        flip = True
        while k < n - 8:
            if flip:
                pattern += [leaf(at(k - 3.1), at(k + 3.1), 1.5)] + [C(*at(k, d), 0.62) for d in (-3.2, 3.2)]
            else:
                pattern += [LineString([at(k, -9), at(k, 9)]).buffer(0.5).intersection(own)]
            k += 5.2
            flip = not flip
        pattern.append(nail)
    hand = U(palm, fingers, thumb).difference(U(*pattern))
    hand = affinity.translate(affinity.scale(hand, 4.1, 4.1, origin=(60, 60)), 440, 432)
    marks = []
    shelves = [k for k in MARKS][:17]
    for i, name in enumerate(shelves):
        x, y = polar(500, 500, 402, -90 + 360 * i / 17)
        marks.append(affinity.translate(affinity.scale(MARKS[name](), 0.98, 0.98, origin=(60, 60)), x - 60, y - 60))
    beads = U(*[C(*polar(500, 500, 308, -90 + 360 * i / 68), 4.6) for i in range(68) if i % 4],
              *[affinity.rotate(leaf((500, 176), (500, 208), 7), 360 * i / 17, origin=(500, 500)) for i in range(17)])
    small = U(*[C(*polar(500, 500, 402, -90 + 360 * (i + 0.5) / 17), 4) for i in range(17)])
    return U(hand, *marks, beads, small)


MARKS = {
    "begin": begin, "first-night": first_night, "first-tools": first_tools, "fire": fire,
    "water-and-wild-food": water_and_wild_food, "clay-and-kilns": clay_and_kilns,
    "keeping-food": keeping_food, "a-home-that-lasts": a_home_that_lasts, "staying-well": staying_well,
    "growing-food": growing_food, "keeping-animals": keeping_animals, "everyday-chemistry": everyday_chemistry,
    "thread-and-cloth": thread_and_cloth, "metal": metal, "moving-things": moving_things,
    "counting-and-writing": counting_and_writing, "living-together": living_together,
    "remedies": remedies, "healing-arts": healing_arts, "frontier": frontier,
    "cognition": cognition, "castle": castle, "patterns": patterns, "sources": sources,
}
# kept out of marks.svg: only the disaster pages show these, whole and inline
HELP_MARKS = {
    "disasters": disasters, "flood": flood, "tropical-cyclone": tropical_cyclone, "thunderstorm": thunderstorm,
    "earthquake": earthquake, "tsunami": tsunami, "landslide": landslide, "volcano": volcano, "volcanic-ash": volcanic_ash, "heat": heat, "cold": cold,
    "drought": drought, "without-power-and-water": without_power_and_water, "el-nino": el_nino,
}

# ---------- from shapes to path data ----------


def soften(shape):
    s = shape.buffer(-SOFT * 0.6).buffer(SOFT * 0.6)          # drop slivers, round outer corners
    s = s.buffer(SOFT * 0.5).buffer(-SOFT * 0.5)              # round inner corners
    return s


def num(v):
    t = f"{v:.1f}"
    t = t[:-2] if t.endswith(".0") else t
    return t.replace("-0.", "-.").removeprefix("0") if t.startswith("0.") or t.startswith("-0.") else t


def path(shape, tolerance=0.13):
    shape = soften(shape)
    polys = [p for p in (shape.geoms if hasattr(shape, "geoms") else [shape]) if p.area > 2]
    d = []
    for p in polys:
        for ring in [p.exterior, *p.interiors]:
            pts = list(ring.simplify(tolerance).coords)[:-1]
            if len(pts) < 3:
                continue
            x, y = (round(v, 1) for v in pts[0])
            seg = [f"M{num(x)} {num(y)}l"]
            rel = []
            for px, py in pts[1:]:
                nx, ny = round(px, 1), round(py, 1)
                rel.append(f"{num(round(nx - x, 1))} {num(round(ny - y, 1))}")
                x, y = nx, ny
            seg.append(" ".join(rel).replace(" -", "-"))
            d.append("".join(seg) + "z")
    return "".join(d)


def sheet(marks=None):
    out = ['<svg xmlns="http://www.w3.org/2000/svg">',
           "<!-- mindicraft's marks. Cut by guide/brand/cut-marks.py; change them there, not here. -->"]
    for name, draw in (marks or MARKS).items():
        out.append(f'<symbol id="{name}" viewBox="0 0 120 120"><path fill="currentColor" fill-rule="evenodd" d="{path(draw())}"/></symbol>')
    out.append("</svg>\n")
    return "\n".join(out)


CLOTH, DYE = "#f4f6f3", "#1b3a86"


def cover_sheet():
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="30 30 940 940">'
            "<!-- mindicraft's cover. Cut by guide/brand/cut-marks.py; change it there, not here. -->"
            f'<path fill="{CLOTH}" fill-rule="evenodd" d="{path(cover(), 0.2)}"/></svg>\n')


def band_sheet():
    """The selvedge: one repeat of the border that runs along the cloth's edge.
    style.css uses it as a mask, so its colour does not matter."""
    unit = U(leaf((14, 3), (14, 25), 4.2), leaf((25.5, 14), (38.5, 14), 3), leaf((32, 7.5), (32, 20.5), 3),
             C(32, 3.4, 1.7), C(32, 24.6, 1.7), C(22, 7, 1.3), C(22, 21, 1.3), C(42, 7, 1.3), C(42, 21, 1.3))
    unit = cut(unit, C(32, 14, 1.5))
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="7 0 36 28" width="36" height="28">'
            f'<path fill-rule="evenodd" d="{path(unit, 0.08)}"/></svg>\n')


def icon_sheet():
    palm, fingers, thumb = hand_shape(gap=2.6)
    big = affinity.scale(U(palm, fingers, thumb), 0.92, 0.92, origin=(60, 60))
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">'
            f'<path fill="{DYE}" d="M0 0h120v120H0z"/><path fill="{CLOTH}" fill-rule="evenodd" d="{path(affinity.translate(big, 4, 0))}"/></svg>\n')


if __name__ == "__main__":
    guide = Path(__file__).resolve().parent.parent
    for name, text in (("marks.svg", sheet()), ("marks-help.svg", sheet(HELP_MARKS)), ("cover.svg", cover_sheet()), ("band.svg", band_sheet()), ("icon.svg", icon_sheet())):
        (guide / name).write_text(text, encoding="utf-8")
        print(f"cut {name}: {len(text) / 1024:.0f} KB")
