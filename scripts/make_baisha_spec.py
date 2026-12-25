#!/usr/bin/env python3
"""Build the Baisha Jiaxu cutaway HouseSpec used by the green lab demo.

Coordinate basis:
  * source: baisha_jiaxu_sample/scripts/s02_shell.py, s03_joinery.py,
    s04_furniture.py (Blender metres; +Y is north/up on the plan)
  * HouseSpec: millimetres; X=(blender_x-0.10)*1000,
    Y=(10.19-blender_y)*1000 so the entry wall sits at Y=0 and south at Y=10090.

The walls and major furniture are adapted from that model, simplified for an
editable pre-renovation concept. Appliances added only for the green scenario
are called out in the spec comments. This is not a measured floor plan.
"""
import json
from pathlib import Path


HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent
OUT = PROJECT / "spec.json"


def X(x):
    return round((x - 0.10) * 1000)


def Y(y):
    return round((10.19 - y) * 1000)


def hw(y, x0, x1, t, bearing=False, ops=None):
    wall = {"a": [X(x0), Y(y)], "b": [X(x1), Y(y)], "t": t, "bearing": bearing}
    if ops:
        wall["openings"] = ops
    return wall


def vw(x, y0, y1, t, bearing=False, ops=None):
    # y0 is the southern / smaller Blender-y coordinate, y1 the northern one.
    wall = {"a": [X(x), Y(y1)], "b": [X(x), Y(y0)], "t": t, "bearing": bearing}
    if ops:
        wall["openings"] = ops
    return wall


def hop(kind, x0, x1, **extra):
    return dict({"type": kind, "from": X(x0), "to": X(x1)}, **extra)


def vop(kind, y0, y1, **extra):
    return dict({"type": kind, "from": Y(y1), "to": Y(y0)}, **extra)


def F(key, x, y, rot=0, **extra):
    item = {"key": key, "at": [X(x), Y(y)], "rot": rot}
    item.update(extra)
    return item


def FS(key, x, y, rot=0, **extra):
    item = {"key": key, "at": [x, y], "rot": rot}
    item.update(extra)
    return item


# ---------------------------------------------------------------------------
# Shell adapted from s02_shell.py
# ---------------------------------------------------------------------------
walls = [
    # South facade: large sliding glass living/study wall and master window.
    hw(
        0.10, 0.10, 11.0, 220, True,
        [
            hop("slideWindow", 0.20, 7.38, sill=60, head=2580),
            hop("window", 8.29, 10.51, sill=300, head=2560),
        ],
    ),
    # West wall, with the kitchen window near the sink.
    vw(0.10, 0.10, 10.19, 220, True, [vop("window", 7.95, 8.85, sill=1050, head=2400)]),
    # East wall only reaches the north spine of the bedrooms/baths.
    vw(11.0, 0.10, 9.07, 220, True),
    # North wall of the private rooms, plus the kitchen-to-balcony sliding bay.
    hw(
        9.07, 2.63, 11.0, 160, False,
        [
            hop("sliding", 2.76, 4.44, head=2400),
            hop("highWindow", 5.18, 5.62, sill=1480, head=2320),
            hop("window", 6.72, 8.50, sill=450, head=2450),
            hop("highWindow", 10.07, 10.54, sill=1450, head=2320),
        ],
    ),
    # Entry wall and service balcony north glazing.
    hw(
        10.19, 0.10, 2.63, 220, True,
        [hop("unequal", 0.41, 1.975, hinge="from", into=[1000, 470], entry=True, head=2150)],
    ),
    hw(10.13, 2.63, 5.38, 160, True,
       [hop("window", 2.68, 5.36, sill=860, head=2550)]),
    vw(2.63, 9.07, 10.19, 140),   # service west
    vw(5.38, 9.07, 10.13, 140),   # service east
    # Bedroom/bath spine at Blender y=5.54.
    hw(
        5.54, 4.55, 11.0, 140, False,
        [
            hop("door", 5.10, 5.93, hinge="from", into=[5400, 3950]),
            hop("door", 6.78, 7.60, hinge="to", into=[7100, 5150]),
            hop("door", 9.93, 10.74, hinge="from", into=[10200, 4000]),
        ],
    ),
    vw(4.55, 5.54, 9.07, 140),    # kitchen / public bath
    vw(6.32, 5.54, 9.07, 140),    # public bath / bedroom 2
    vw(9.43, 5.54, 9.07, 140),    # bedroom 2 / master bath
    vw(
        7.49, 0.10, 5.54, 160, False,
        [vop("door", 4.18, 5.08, hinge="from", into=[7900, 5550])],
    ),
]


rooms = [
    {"at": [3300, 6100], "name": "客餐厨", "mat": "tile",
     "ceil": {"type": "edge", "drop": 240, "edgeW": 450, "cove": True}},
    {"at": [9200, 7200], "name": "主卧", "mat": "walnut",
     "ceil": {"type": "edge", "drop": 220, "edgeW": 400, "cove": True}},
    {"at": [7800, 3050], "name": "次卧", "mat": "oak",
     "ceil": {"type": "edge", "drop": 220, "edgeW": 380, "cove": False}},
    {"at": [5350, 3000], "name": "公卫", "mat": "bath", "wallMat": "wallTile",
     "ceil": {"type": "alu", "drop": 300, "cove": False}},
    {"at": [10100, 3250], "name": "主卫", "mat": "bath", "wallMat": "wallTile",
     "ceil": {"type": "alu", "drop": 300, "cove": False}},
    {"at": [3900, 580], "name": "生活阳台", "mat": "tile", "wallMat": "wallTile",
     "ceil": {"type": "flat", "drop": 220, "cove": False}},
]


# ---------------------------------------------------------------------------
# Furniture: main pieces mapped from s03/s04. Added appliances are test inputs.
# rot: 0 back=north, 90=east, 180=south, 270=west
# ---------------------------------------------------------------------------
furniture = [
    # Living / study — furniture positions follow the source layout.
    F("rug", 3.65, 2.78, 0, w=3300, d=2600),
    FS("tvCabinet", 380, 7150, 270, w=2500, d=450),
    F("sofa", 4.77, 2.86, 90, w=2900, d=1050),
    F("ovalCoffee", 3.45, 2.78, 0, w=1400, d=1000),
    F("armchair", 1.57, 1.25, 180, w=850, d=850),
    F("sideTable", 0.74, 1.28, 0, w=500, d=500),
    FS("bigPlant", 650, 9440, 0, w=600, d=600),
    FS("cabTall", 7110, 7310, 90, w=2700, d=400, h=2580),
    F("desk", 6.30, 1.14, 0, w=1880, d=720),
    F("officeChair", 6.32, 1.87, 0),

    # Dining — long stone table, three west chairs and an upholstered banquette.
    FS("rug", 2320, 3420, 0, w=2700, d=2500),
    F("diningTable", 2.37, 6.77, 90, w=2300, d=1040),
    F("chair", 1.55, 5.98, 270),
    F("chair", 1.55, 6.77, 270),
    F("chair", 1.55, 7.56, 270),
    FS("booth", 3110, 3420, 90, w=2050, d=560),

    # Open kitchen: galley layout leaves a clear route from the entry and a
    # 400 mm landing strip in front of the balcony sliding doors.
    FS("tallOven", 290, 3120, 270, w=760, d=360, h=2200),
    FS("counter", 4080, 2600, 90, w=2000, d=600),
    FS("fridge", 4080, 4050, 90, w=700, d=600, h=1850),

    # Master suite.
    FS("rug", 9380, 7640, 0, w=3000, d=2600),
    F("bed18", 9.48, 2.55, 0, w=1850, d=2150),
    FS("nightstand", 8230, 6650, 0, w=440, d=420),
    FS("nightstand", 10550, 6650, 0, w=440, d=420),
    FS("bedBench", 9380, 9020, 0, w=1360, d=440),
    FS("cabWardrobe", 7740, 7520, 270, w=2500, d=480, h=2600),
    FS("acWall", 10680, 7900, 90, w=900, d=260),
    FS("waterHeater", 7695, 9180, 270, w=800, d=450, z=1800),

    # Secondary bedroom.
    FS("rug", 7550, 3010, 0, w=2050, d=1750),
    F("bed15", 7.62, 7.26, 0, w=1550, d=2000),
    FS("nightstand", 8550, 1800, 0, w=440, d=420),
    FS("dresser", 6500, 2350, 270, w=1200, d=380),
    FS("acWall", 9120, 3000, 90, w=900, d=260),

    # Public bath.
    FS("shower", 5335, 1720, 0, w=1500, d=1000),
    FS("vanity", 4760, 3660, 270, w=1000, d=480),
    FS("toilet", 5800, 3170, 90, w=400, d=700),
    FS("bathHeater", 5335, 2750, 0),

    # Master bath.
    FS("shower", 10110, 1720, 0, w=1100, d=950),
    FS("vanity", 9620, 3640, 270, w=1000, d=400),
    FS("toilet", 10460, 3090, 90, w=400, d=700),
    FS("bathHeater", 10110, 2750, 0),

    # Service balcony: test appliances not physically present in the cutaway.
    FS("washerTower", 4885, 550, 90, w=600, d=650),

    # Living-room HVAC test input: concealed ducted indoor unit at ceiling.
    FS("ductAC", 5300, 6250, 0, w=1000, d=500),
]


spec = {
    "name": "白沙嘉序 · 剖切样板间绿色装修实验",
    "height": 2780,
    "phase": "renovate",
    "north": 0,
    "site": {"city": "武汉", "month": 9},
    "style": "cream",
    "look": {"style": "real", "palette": "plan", "labels": True},
    "walls": walls,
    "rooms": rooms,
    "furniture": furniture,
    "autoElec": True,
    "structs": [
        {"kind": "drain", "at": [5335, 1720]},
        {"kind": "drain", "at": [10110, 1720]},
        {"kind": "sewer", "at": [5800, 3170]},
        {"kind": "sewer", "at": [10460, 3090]},
    ],
    "comments": [
        {"at": [420, 4650], "text": "墙线按白沙剖切模型的 s02_shell.py 米制坐标换算为 HouseSpec；仅保留户内，公区电梯厅未纳入装修设计。"},
        {"at": [7440, 9780], "text": "家具位置主要取自 s03 / s04 并做设计器映射；洗烘、电热水器、空调、浴霸等绿色试算设备属测试补充，不是原剖切模型实物清单。"},
        {"at": [4930, 960], "text": "绿色指标是行为假设下的年度估算，不是电表实测、能效认证或电气施工依据；电价、电网因子和运行时长均可在绿色面板修改。"},
    ],
}


OUT.write_text(json.dumps(spec, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps({
    "spec": str(OUT),
    "walls": len(walls),
    "openings": sum(len(w.get("openings", [])) for w in walls),
    "rooms": len(rooms),
    "furniture": len(furniture),
}, ensure_ascii=False))
