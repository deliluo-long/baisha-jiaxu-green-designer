/*
 * House Plan Designer — Green Appliance Lab
 * A post-build extension for the official single-file designer template.
 * It never modifies the template source; it reads the live plan from
 * window.__designer and renders its own dialog layer.
 */
(function () {
  'use strict';

  if (window.__greenLab) return;
  window.__greenLab = { version: '1.0' };

  var STORAGE_KEY = 'house-green-lab:v1';

  function defaultGlobals() {
    return { price: 0.65, carbonFactor: 0.5568, pvKwh: 0, pvSelfUseRatio: 0.9 };
  }

  function freshState() {
    return {
      scenario: 'green',
      globals: defaultGlobals(),
      overrides: { base: {}, green: {} },
      roomFilter: 'all'
    };
  }

  function clamp(value, lo, hi) {
    return Math.max(lo, Math.min(hi, value));
  }

  function finiteOr(value, fallback) {
    var number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function loadState() {
    var state = freshState();
    try {
      var raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!raw || raw.version !== 1) return state;
      if (raw.scenario === 'base' || raw.scenario === 'green') state.scenario = raw.scenario;
      if (raw.globals) {
        state.globals.price = clamp(finiteOr(raw.globals.price, state.globals.price), 0.05, 5);
        state.globals.carbonFactor = clamp(finiteOr(raw.globals.carbonFactor, state.globals.carbonFactor), 0, 2);
        state.globals.pvKwh = clamp(finiteOr(raw.globals.pvKwh, 0), 0, 50000);
        state.globals.pvSelfUseRatio = clamp(finiteOr(raw.globals.pvSelfUseRatio, 0.9), 0, 1);
      }
      if (raw.overrides && typeof raw.overrides === 'object') {
        state.overrides.base = raw.overrides.base && typeof raw.overrides.base === 'object' ? raw.overrides.base : {};
        state.overrides.green = raw.overrides.green && typeof raw.overrides.green === 'object' ? raw.overrides.green : {};
      }
      if (typeof raw.roomFilter === 'string') state.roomFilter = raw.roomFilter;
    } catch (error) {
      // Private file:// contexts may deny localStorage. The in-memory lab still works.
    }
    return state;
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 1,
        scenario: state.scenario,
        globals: state.globals,
        overrides: state.overrides,
        roomFilter: state.roomFilter
      }));
    } catch (error) {
      // Ignore denied storage; the current session remains usable.
    }
  }

  var state = loadState();

  function peakShape(base, peaks) {
    return Array.from({ length: 24 }, function (_, hour) {
      var value = base;
      peaks.forEach(function (peak) {
        var distance = Math.abs(hour - peak[0]);
        distance = Math.min(distance, 24 - distance);
        value += peak[2] * Math.exp(-(distance * distance) / (2 * peak[1] * peak[1]));
      });
      return value;
    });
  }

  var SHAPES = {
    flat: Array(24).fill(1),
    evening: peakShape(0.06, [[20.3, 2.5, 1.0]]),
    ac: peakShape(0.26, [[2.2, 2.2, 0.65], [14.5, 2.7, 0.9], [21.2, 2.0, 0.8]]),
    cooking: peakShape(0.03, [[12.2, 1.1, 0.85], [19.0, 1.6, 1.2]]),
    entertainment: peakShape(0.04, [[20.6, 2.0, 1.0]]),
    laundry: peakShape(0.04, [[10.2, 2.4, 1.0], [15.0, 1.6, 0.6]]),
    hotWater: peakShape(0.05, [[7.2, 1.1, 0.9], [20.2, 1.8, 1.0]]),
    bath: peakShape(0.02, [[7.4, 0.8, 1.0], [21.3, 1.1, 1.0]])
  };
  Object.keys(SHAPES).forEach(function (name) {
    var sum = SHAPES[name].reduce(function (a, b) { return a + b; }, 0);
    SHAPES[name] = SHAPES[name].map(function (value) { return value / sum; });
  });

  function cfg(powerW, hoursDay, daysYear, standbyW) {
    return { powerW: powerW, hoursDay: hoursDay, daysYear: daysYear, standbyW: standbyW };
  }

  var PROFILES = {
    lighting: {
      label: '照明', shape: 'evening',
      base: cfg(60, 5.0, 365, 0.6), green: cfg(60, 3.2, 365, 0.3)
    },
    fridge: {
      label: '冰箱', shape: 'flat',
      base: cfg(145, 9.0, 365, 0), green: cfg(105, 6.6, 365, 0)
    },
    freezer: {
      label: '冰柜', shape: 'flat',
      base: cfg(120, 10.0, 365, 0), green: cfg(85, 7.5, 365, 0)
    },
    cooking: {
      label: '烟机灶具', shape: 'cooking',
      base: cfg(1750, 0.75, 340, 0.8), green: cfg(1550, 0.55, 340, 0.5)
    },
    oven: {
      label: '蒸烤箱', shape: 'cooking',
      base: cfg(2200, 0.28, 120, 0.8), green: cfg(1850, 0.20, 120, 0.5)
    },
    hood: {
      label: '油烟机', shape: 'cooking',
      base: cfg(180, 0.75, 340, 0.5), green: cfg(150, 0.55, 340, 0.3)
    },
    tv: {
      label: '电视', shape: 'entertainment',
      base: cfg(110, 3.2, 350, 0.6), green: cfg(85, 2.2, 350, 0.35)
    },
    projector: {
      label: '投影仪', shape: 'entertainment',
      base: cfg(180, 1.5, 180, 0.5), green: cfg(130, 1.2, 180, 0.3)
    },
    ac: {
      label: '空调', shape: 'ac',
      base: cfg(900, 5.5, 160, 1.2), green: cfg(680, 4.8, 160, 0.6)
    },
    waterHeater: {
      label: '电热水器', shape: 'hotWater',
      base: cfg(1800, 0.75, 365, 1.5), green: cfg(1600, 0.50, 365, 0.8)
    },
    gasHeater: {
      label: '燃气热水器（仅电耗）', shape: 'hotWater',
      base: cfg(40, 0.5, 365, 0.3), green: cfg(30, 0.4, 365, 0.2)
    },
    bathHeater: {
      label: '风暖浴霸', shape: 'bath',
      base: cfg(2200, 0.30, 120, 0.6), green: cfg(1800, 0.22, 120, 0.4)
    },
    washer: {
      label: '洗衣机', shape: 'laundry',
      base: cfg(1800, 0.35, 220, 0.8), green: cfg(1500, 0.26, 220, 0.5)
    },
    dryer: {
      label: '烘干机', shape: 'laundry',
      base: cfg(1100, 0.75, 160, 0.8), green: cfg(560, 0.70, 160, 0.5)
    },
    dishwasher: {
      label: '洗碗机', shape: 'cooking',
      base: cfg(1500, 0.50, 220, 0.8), green: cfg(900, 0.40, 220, 0.5)
    },
    microwave: {
      label: '微波炉', shape: 'cooking',
      base: cfg(1100, 0.12, 300, 0.8), green: cfg(950, 0.10, 300, 0.5)
    },
    airPurifier: {
      label: '空气净化器', shape: 'flat',
      base: cfg(45, 6.0, 120, 0.8), green: cfg(28, 5.0, 120, 0.5)
    },
    dehumidifier: {
      label: '除湿机', shape: 'ac',
      base: cfg(260, 4.0, 120, 0.8), green: cfg(200, 3.0, 120, 0.5)
    },
    robotVac: {
      label: '扫地机器人基站', shape: 'laundry',
      base: cfg(45, 1.0, 180, 0.8), green: cfg(35, 0.9, 180, 0.5)
    },
    waterDispenser: {
      label: '饮水机', shape: 'hotWater',
      base: cfg(420, 0.4, 365, 2.0), green: cfg(320, 0.3, 365, 1.0)
    },
    towelWarmer: {
      label: '电热毛巾架', shape: 'bath',
      base: cfg(80, 4.0, 160, 0.5), green: cfg(55, 3.0, 160, 0.3)
    },
    smartToilet: {
      label: '智能马桶', shape: 'flat',
      base: cfg(35, 0.6, 365, 1.0), green: cfg(20, 0.5, 365, 0.6)
    },
    ledMirror: {
      label: '智能浴镜', shape: 'bath',
      base: cfg(18, 2.0, 365, 0.4), green: cfg(10, 1.5, 365, 0.2)
    },
    lamp: {
      label: '台灯 / 落地灯', shape: 'evening',
      base: cfg(10, 4.0, 365, 0.3), green: cfg(7, 3.0, 365, 0.2)
    },
    network: {
      label: '路由 / 光猫', shape: 'flat',
      base: cfg(13, 24, 365, 0), green: cfg(9, 24, 365, 0)
    }
  };

  var TYPE_TO_PROFILE = {
    counter: 'cooking', lCounter: 'cooking', uCounter: 'cooking', integratedStove: 'cooking',
    fridge: 'fridge', fridgeDouble: 'fridge', fridgeFrench: 'fridge', builtinFridge: 'fridge',
    freezer: 'freezer', tallOven: 'oven', hood: 'hood',
    tvCabinet: 'tv', wallTV: 'tv', projector: 'projector',
    acWall: 'ac', acFloor: 'ac', ductAC: 'ac', cassetteAC: 'ac', vrfOutdoor: 'ac',
    waterHeater: 'waterHeater', gasHeater: 'gasHeater', bathHeater: 'bathHeater',
    washer: 'washer', dryer: 'dryer',
    dishwasher: 'dishwasher', microwave: 'microwave', airPurifier: 'airPurifier',
    dehumidifier: 'dehumidifier', robotVac: 'robotVac', waterDispenser: 'waterDispenser',
    towelWarmer: 'towelWarmer', smartToilet: 'smartToilet', ledMirror: 'ledMirror',
    deskLamp: 'lamp', floorLamp: 'lamp'
  };

  var LIGHT_POWER = {
    light: 18, downlight: 7, spot: 7, wallLamp: 8, pendant: 12, strip: 16, track: 8, linear: 8
  };

  var SCENARIO_LABEL = { base: '基础情景', green: '绿色情景' };
  var PSEUDO_ROOMS = {
    'global:hotwater': { key: 'global:hotwater', name: '全屋热水', area: 0, order: 900 },
    'global:common': { key: 'global:common', name: '全屋公共', area: 0, order: 901 }
  };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
    });
  }

  function fmtInt(number) {
    return Math.round(number).toLocaleString('zh-CN');
  }

  function fmtDec(number, digits) {
    return Number(number).toLocaleString('zh-CN', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
  }

  function compactNumber(number) {
    return String(Math.round(Number(number) * 100) / 100);
  }

  function pad2(number) {
    return String(number).padStart(2, '0');
  }

  function effectiveConfig(item, scenario) {
    var defaults = item.defaults[scenario];
    var override = state.overrides[scenario][item.id];
    if (!override || override.profile !== item.profile) {
      return Object.assign({ enabled: true }, defaults);
    }
    return {
      enabled: override.enabled !== false,
      powerW: clamp(finiteOr(override.powerW, defaults.powerW), 0, 20000),
      hoursDay: clamp(finiteOr(override.hoursDay, defaults.hoursDay), 0, 24),
      daysYear: clamp(finiteOr(override.daysYear, defaults.daysYear), 0, 365),
      standbyW: clamp(finiteOr(override.standbyW, defaults.standbyW), 0, 100)
    };
  }

  function hasOverride(item, scenario) {
    var override = state.overrides[scenario][item.id];
    return !!override && override.profile === item.profile;
  }

  function energyOf(item, config) {
    var active = config.powerW / 1000 * config.hoursDay * config.daysYear;
    var standby = config.standbyW / 1000 * 24 * 365;
    return { kwh: active + standby, activeKwh: active, standbyKwh: standby };
  }

  function getRegionName(region) {
    var labels = (region.labels || []).map(function (label) { return label.name; }).filter(Boolean);
    return labels.join(' / ') || '未命名区域';
  }

  function readLive() {
    var designer = window.__designer;
    if (!designer || !designer.app || !designer.app.plan) return null;
    var app = designer.app;
    return {
      plan: app.plan,
      rawRegions: app.rooms && Array.isArray(app.rooms.regions) ? app.rooms.regions : []
    };
  }

  function roomAt(x, y, regions) {
    var best = null;
    var bestDistance = Infinity;
    for (var i = 0; i < regions.length; i += 1) {
      var region = regions[i];
      var rects = region.rects || [];
      for (var j = 0; j < rects.length; j += 1) {
        var rect = rects[j];
        if (x >= rect.x - 8 && x <= rect.x + rect.w + 8 && y >= rect.y - 8 && y <= rect.y + rect.h + 8) {
          return region;
        }
      }
      var interior = region.interior || { x: region.bb.x + region.bb.w / 2, y: region.bb.y + region.bb.h / 2 };
      var distance = Math.pow(x - interior.x, 2) + Math.pow(y - interior.y, 2);
      if (distance < bestDistance) {
        best = region;
        bestDistance = distance;
      }
    }
    return best;
  }

  function buildModel(live) {
    var plan = live.plan;
    var regions = live.rawRegions.filter(function (region) {
      return region && region.area >= 0.6 && region.labels && region.labels.length;
    }).map(function (region) {
      return {
        key: 'room:' + String(region.key || region.idx),
        raw: region,
        name: getRegionName(region),
        area: Number(region.area) || 0,
        order: Number(region.idx) || 0
      };
    });
    regions.sort(function (a, b) { return a.order - b.order; });
    var roomMap = {};
    regions.forEach(function (room) { roomMap[room.key] = room; });
    Object.keys(PSEUDO_ROOMS).forEach(function (key) { roomMap[key] = PSEUDO_ROOMS[key]; });

    function resolveRoom(x, y, specialKey) {
      if (specialKey && roomMap[specialKey]) return roomMap[specialKey];
      var raw = roomAt(x, y, live.rawRegions.filter(function (region) {
        return region.labels && region.labels.length && region.area >= 0.6;
      }));
      if (!raw) return null;
      return roomMap['room:' + String(raw.key || raw.idx)] || null;
    }

    var items = [];

    function addItem(furniture, profileKey, suffix) {
      var profile = PROFILES[profileKey];
      if (!profile) return;
      var special = profileKey === 'waterHeater' || profileKey === 'gasHeater' ? 'global:hotwater'
        : profileKey === 'network' ? 'global:common' : null;
      var room = resolveRoom(furniture.x, furniture.y, special);
      if (!room) return;
      items.push({
        id: String(furniture.id) + (suffix || ''),
        furnitureId: furniture.id,
        profile: profileKey,
        label: profile.label,
        furnitureName: furniture.name || profile.label,
        roomKey: room.key,
        roomName: room.name,
        roomArea: room.area,
        roomOrder: room.order || 0,
        shape: profile.shape,
        defaults: {
          base: Object.assign({}, profile.base),
          green: Object.assign({}, profile.green)
        }
      });
    }

    (plan.furniture || []).forEach(function (furniture) {
      if (furniture.key === 'washerTower') {
        addItem(furniture, 'washer', ':washer');
        addItem(furniture, 'dryer', ':dryer');
        return;
      }
      var profileKey = TYPE_TO_PROFILE[furniture.key] || TYPE_TO_PROFILE[furniture.type];
      if (profileKey) addItem(furniture, profileKey, '');
    });

    // Lighting is aggregated per room from the actual electrical fixture list.
    var lightGroups = {};
    (plan.elec || []).forEach(function (point) {
      var watts = LIGHT_POWER[point.kind];
      if (!watts) return;
      var px = finiteOr(point.x, NaN);
      var py = finiteOr(point.y, NaN);
      if (!Number.isFinite(px) && point.pts && point.pts.length) {
        px = finiteOr(point.pts[0][0], NaN);
        py = finiteOr(point.pts[0][1], NaN);
      }
      if (!Number.isFinite(px) || !Number.isFinite(py)) return;
      var room = resolveRoom(px, py, null);
      if (!room) return;
      if (!lightGroups[room.key]) lightGroups[room.key] = { room: room, count: 0, watts: 0, kinds: {} };
      lightGroups[room.key].count += 1;
      lightGroups[room.key].watts += watts;
      lightGroups[room.key].kinds[point.kind] = (lightGroups[room.key].kinds[point.kind] || 0) + 1;
    });
    Object.keys(lightGroups).forEach(function (roomKey) {
      var group = lightGroups[roomKey];
      var item = {
        id: 'lights:' + roomKey,
        furnitureId: null,
        profile: 'lighting',
        label: '照明',
        furnitureName: group.count + ' 个灯具点位',
        detail: group.count + ' 个点位 · 按典型瓦数估算',
        roomKey: roomKey,
        roomName: group.room.name,
        roomArea: group.room.area,
        roomOrder: group.room.order || 0,
        shape: PROFILES.lighting.shape,
        defaults: {
          base: Object.assign({}, PROFILES.lighting.base, { powerW: Math.max(10, group.watts) }),
          green: Object.assign({}, PROFILES.lighting.green, { powerW: Math.max(10, group.watts) })
        }
      };
      items.push(item);
    });

    items.push({
      id: 'baseline:network',
      furnitureId: null,
      profile: 'network',
      label: PROFILES.network.label,
      furnitureName: '全屋网络常开设备',
      detail: '24 h 常开',
      roomKey: 'global:common',
      roomName: '全屋公共',
      roomArea: 0,
      roomOrder: 901,
      shape: PROFILES.network.shape,
      defaults: {
        base: Object.assign({}, PROFILES.network.base),
        green: Object.assign({}, PROFILES.network.green)
      }
    });

    items.sort(function (a, b) {
      if (a.roomOrder !== b.roomOrder) return a.roomOrder - b.roomOrder;
      return energyOf(b, b.defaults.base).kwh - energyOf(a, a.defaults.base).kwh;
    });

    var allRooms = regions.slice();
    Object.keys(PSEUDO_ROOMS).forEach(function (key) {
      var pseudo = PSEUDO_ROOMS[key];
      if (items.some(function (item) { return item.roomKey === key; })) allRooms.push(pseudo);
    });
    allRooms.sort(function (a, b) { return (a.order || 0) - (b.order || 0); });

    return {
      planName: plan.name || '当前方案',
      areas: regions.reduce(function (sum, room) { return sum + room.area; }, 0),
      rooms: allRooms,
      roomMap: roomMap,
      items: items
    };
  }

  var current = null;
  var lastSignature = '';
  var activeTab = 'overview';
  var lastFocus = null;
  var closeTimer = null;
  var toastTimer = null;
  var layer = null;

  function signatureOf(live) {
    var plan = live.plan;
    return JSON.stringify([
      plan.name,
      (plan.furniture || []).map(function (f) {
        return [f.id, f.key, f.type, f.name, f.x, f.y, f.w, f.d, f.h, f.rot];
      }),
      (plan.elec || []).map(function (e) {
        return [e.id, e.kind, e.x, e.y, e.pts && e.pts.length ? e.pts[0] : null];
      }),
      (live.rawRegions || []).map(function (r) {
        return [r.key || r.idx, r.area, (r.labels || []).map(function (l) { return l.name; })];
      })
    ]);
  }

  function computeScenario(scenario) {
    var global = state.globals;
    var hourly = Array(24).fill(0);
    var roomKwh = {};
    var itemRows = [];
    var activeCount = 0;
    var totalKwh = 0;
    current.items.forEach(function (item) {
      var config = effectiveConfig(item, scenario);
      var energy = energyOf(item, config);
      var row = {
        item: item,
        config: config,
        kwh: energy.kwh,
        activeKwh: energy.activeKwh,
        standbyKwh: energy.standbyKwh,
        hourly: Array(24).fill(0)
      };
      if (config.enabled) {
        activeCount += 1;
        totalKwh += energy.kwh;
        roomKwh[item.roomKey] = (roomKwh[item.roomKey] || 0) + energy.kwh;
        var weights = SHAPES[item.shape] || SHAPES.flat;
        var activeDayKwh = config.powerW / 1000 * config.hoursDay;
        var standbyDayKwh = config.standbyW / 1000 * 24;
        for (var hour = 0; hour < 24; hour += 1) {
          var value = (config.daysYear > 0 ? activeDayKwh * weights[hour] : 0) + standbyDayKwh / 24;
          row.hourly[hour] = value;
          hourly[hour] += value;
        }
      }
      itemRows.push(row);
    });
    var peakKw = 0;
    var peakHour = 0;
    hourly.forEach(function (value, hour) {
      if (value > peakKw) { peakKw = value; peakHour = hour; }
    });
    var pvSelfUsed = Math.min(totalKwh, global.pvKwh * global.pvSelfUseRatio);
    var netPurchased = Math.max(0, totalKwh - pvSelfUsed);
    var netCost = netPurchased * global.price;
    var carbonKg = netPurchased * global.carbonFactor;
    var cleanShare = totalKwh > 0 ? pvSelfUsed / totalKwh : 0;
    var totalArea = current.areas || 0;
    var intensity = totalArea > 0 ? totalKwh / totalArea : 0;
    var roomRows = current.rooms.map(function (room) {
      var kwh = roomKwh[room.key] || 0;
      var netKwh = totalKwh > 0 ? kwh * (netPurchased / totalKwh) : 0;
      return {
        key: room.key,
        name: room.name,
        area: room.area || 0,
        kwh: kwh,
        share: totalKwh > 0 ? kwh / totalKwh : 0,
        cost: netKwh * global.price,
        carbonKg: netKwh * global.carbonFactor
      };
    });
    return {
      scenario: scenario,
      label: SCENARIO_LABEL[scenario],
      totalKwh: totalKwh,
      activeCount: activeCount,
      hourly: hourly,
      peakKw: peakKw,
      peakHour: peakHour,
      pvSelfUsed: pvSelfUsed,
      netPurchased: netPurchased,
      netCost: netCost,
      carbonKg: carbonKg,
      cleanShare: cleanShare,
      intensity: intensity,
      rooms: roomRows,
      rows: itemRows
    };
  }

  function computeResults() {
    return { base: computeScenario('base'), green: computeScenario('green') };
  }

  function topMetricsMarkup(selected, base) {
    var savingKwh = base.totalKwh - selected.totalKwh;
    var savingPct = base.totalKwh > 0 ? savingKwh / base.totalKwh * 100 : 0;
    var stampText = '基准情景';
    var stampClass = 'gx-stamp is-base';
    if (state.scenario === 'green' && savingPct > 0.05) {
      stampText = '较基础方案 ↓ ' + savingPct.toFixed(0) + '%';
      stampClass = 'gx-stamp is-better';
    } else if (state.scenario === 'green' && savingPct < -0.05) {
      stampText = '较基础方案 ↑ ' + Math.abs(savingPct).toFixed(0) + '%';
      stampClass = 'gx-stamp is-worse';
    } else if (state.scenario === 'base') {
      var green = computeScenario('green');
      var potential = green.totalKwh < base.totalKwh && base.totalKwh > 0
        ? (base.totalKwh - green.totalKwh) / base.totalKwh * 100 : 0;
      stampText = potential > 0 ? '绿色预设可省约 ' + potential.toFixed(0) + '%' : '基准情景';
    }
    return [
      '<div class="gx-ribbon-top">',
      '  <div>',
      '    <p class="gx-ribbon-label">' + esc(selected.label) + ' · 年度用电</p>',
      '    <p class="gx-big-number"><span class="gx-big-value">' + fmtInt(selected.totalKwh) + '</span><span class="gx-big-unit">kWh<small>/ 年</small></span></p>',
      '  </div>',
      '  <span class="' + stampClass + '">' + esc(stampText) + '</span>',
      '</div>',
      '<p class="gx-ribbon-sub">' + esc(current.planName) + ' · 净面积 ' + fmtDec(current.areas, 1) + ' m² · ' + selected.activeCount + ' 组设备纳入</p>',
      '<div class="gx-stat-grid">',
      '  <div><span>年电费</span><b>¥ ' + fmtInt(selected.netCost) + '</b><small>按净购电计算</small></div>',
      '  <div><span>年碳排</span><b>' + (selected.carbonKg >= 1000 ? fmtDec(selected.carbonKg / 1000, 2) + ' <i>t</i>' : fmtInt(selected.carbonKg) + ' <i>kg</i>') + '</b><small>CO₂e / 年</small></div>',
      '  <div><span>峰值负荷</span><b>' + fmtDec(selected.peakKw, 2) + ' <i>kW</i></b><small>约 ' + pad2(selected.peakHour) + ':00–' + pad2((selected.peakHour + 1) % 24) + ':00</small></div>',
      '  <div><span>单位面积用电</span><b>' + fmtDec(selected.intensity, 1) + ' <i>kWh/㎡</i></b><small>年度强度</small></div>',
      '</div>',
      '<div class="gx-ribbon-foot"><span>清洁电力自给 <b>' + fmtDec(selected.cleanShare * 100, 0) + '%</b></span><span>光伏自用 ' + fmtInt(selected.pvSelfUsed) + ' kWh</span></div>'
    ].join('');
  }

  function svgChart(selected, base) {
    var values = selected.hourly.concat(base.hourly);
    var maxValue = Math.max.apply(null, values.concat([0.1]));
    var top = 14, bottom = 138, left = 42, right = 626;
    var height = bottom - top;
    var width = right - left;
    var xFor = function (hour) { return left + width * hour / 23; };
    var yFor = function (value) { return bottom - height * value / (maxValue * 1.12); };
    function linePath(data) {
      return data.map(function (value, hour) {
        return (hour === 0 ? 'M' : 'L') + xFor(hour).toFixed(1) + ' ' + yFor(value).toFixed(1);
      }).join(' ');
    }
    var selectedPath = linePath(selected.hourly);
    var basePath = linePath(base.hourly);
    var areaPath = selectedPath + ' L ' + xFor(23).toFixed(1) + ' ' + bottom + ' L ' + xFor(0).toFixed(1) + ' ' + bottom + ' Z';
    var ticks = [0, 0.5, 1].map(function (ratio) {
      var y = yFor(maxValue * 1.12 * ratio);
      return '<line x1="' + left + '" y1="' + y.toFixed(1) + '" x2="' + right + '" y2="' + y.toFixed(1) + '" class="gx-grid-line"/>' +
        '<text x="' + (left - 8) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" class="gx-axis-text">' + fmtDec(maxValue * 1.12 * ratio, 1) + '</text>';
    }).join('');
    var labels = [0, 6, 12, 18, 23].map(function (hour) {
      return '<text x="' + xFor(hour).toFixed(1) + '" y="166" text-anchor="middle" class="gx-axis-text">' + pad2(hour) + ':00</text>';
    }).join('');
    var hits = selected.hourly.map(function (value, hour) {
      var x = xFor(hour) - width / 46;
      var hitWidth = width / 23;
      return '<rect x="' + x.toFixed(1) + '" y="' + top + '" width="' + hitWidth.toFixed(1) + '" height="' + height + '" fill="transparent"><title>' +
        pad2(hour) + ':00 · 当前 ' + fmtDec(value, 2) + ' kW / 基础 ' + fmtDec(base.hourly[hour], 2) + ' kW</title></rect>';
    }).join('');
    var sameCurve = state.scenario === 'base';
    return [
      '<svg viewBox="0 0 660 178" role="img" aria-label="24 小时典型日用电负荷曲线" preserveAspectRatio="xMidYMid meet">',
      '  <defs><linearGradient id="gxAreaFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5d825f" stop-opacity=".36"/><stop offset="1" stop-color="#5d825f" stop-opacity=".03"/></linearGradient></defs>',
      ticks,
      '  <path d="' + areaPath + '" fill="url(#gxAreaFill)"/>',
      sameCurve ? '' : '  <path d="' + basePath + '" fill="none" stroke="#9d947e" stroke-width="1.6" stroke-dasharray="4 5" stroke-linecap="round"/>',
      '  <path d="' + selectedPath + '" fill="none" stroke="#1d4a3a" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>',
      labels,
      hits,
      '</svg>',
      '<div class="gx-chart-legend"><span><i class="gx-legend-line"></i>' + esc(SCENARIO_LABEL[state.scenario]) + '</span>' + (sameCurve ? '' : '<span><i class="gx-legend-dash"></i>基础情景</span>') + '<span class="gx-chart-note">典型启用日 · kW</span></div>'
    ].join('');
  }

  function roomsMarkup(selected) {
    var maxKwh = Math.max.apply(null, selected.rooms.map(function (room) { return room.kwh; }).concat([1]));
    return selected.rooms.map(function (room) {
      var width = maxKwh > 0 ? room.kwh / maxKwh * 100 : 0;
      var active = state.roomFilter === room.key ? ' is-active' : '';
      return [
        '<button class="gx-room' + active + '" data-gx-room="' + esc(room.key) + '" type="button">',
        '  <span class="gx-room-name">' + esc(room.name) + '<small>' + (room.area > 0 ? fmtDec(room.area, 1) + ' m²' : '全屋归集') + '</small></span>',
        '  <span class="gx-room-meter"><i style="width:' + width.toFixed(1) + '%"></i></span>',
        '  <span class="gx-room-value"><b>' + fmtInt(room.kwh) + '</b><small>kWh · ' + fmtInt(room.share * 100) + '%</small></span>',
        '</button>'
      ].join('');
    }).join('');
  }

  function renderPvReadout(selected) {
    var out = layer.querySelector('#gxPvOut');
    var hint = layer.querySelector('#gxPvHint');
    if (out) out.textContent = fmtInt(state.globals.pvKwh) + ' kWh / 年';
    if (hint) {
      hint.textContent = state.globals.pvKwh > 0
        ? '按 ' + Math.round(state.globals.pvSelfUseRatio * 100) + '% 自用，预计替代 ' + fmtInt(selected.pvSelfUsed) + ' kWh 购电，减碳 ' + fmtDec(selected.pvSelfUsed * state.globals.carbonFactor, 0) + ' kgCO₂e。'
        : '默认不计光伏。把滑杆拉高，观察电费、碳排与清洁电力占比如何变化。';
    }
  }

  function renderRibbon(results) {
    var selected = results[state.scenario];
    var ribbon = layer.querySelector('#gxRibbon');
    if (ribbon) ribbon.innerHTML = topMetricsMarkup(selected, results.base);
    var baseBtn = layer.querySelector('[data-gx-scenario="base"]');
    var greenBtn = layer.querySelector('[data-gx-scenario="green"]');
    [baseBtn, greenBtn].forEach(function (button) {
      if (!button) return;
      var pressed = button.getAttribute('data-gx-scenario') === state.scenario;
      button.classList.toggle('is-active', pressed);
      button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    });
  }

  function renderOverview(results) {
    var selected = results[state.scenario];
    var chart = layer.querySelector('#gxChart');
    var rooms = layer.querySelector('#gxRooms');
    if (chart) chart.innerHTML = svgChart(selected, results.base);
    if (rooms) rooms.innerHTML = roomsMarkup(selected);
    renderPvReadout(selected);
    var pv = layer.querySelector('#gxPv');
    if (pv) {
      pv.value = String(state.globals.pvKwh);
      pv.style.setProperty('--gx-pv', (clamp(state.globals.pvKwh, 0, 6000) / 6000 * 100).toFixed(1) + '%');
    }
  }

  function itemMeta(item, scenario, config) {
    var status = hasOverride(item, scenario) ? '已微调' : '预设';
    var details = item.detail || (config.daysYear + ' 天/年 · 待机 ' + compactNumber(config.standbyW) + ' W');
    return details + ' · ' + status;
  }

  function renderAppliances(results) {
    var selected = results[state.scenario];
    var rows = selected.rows;
    var filtered = state.roomFilter === 'all' ? rows : rows.filter(function (row) {
      return row.item.roomKey === state.roomFilter;
    });
    var roomKeysWithItems = {};
    rows.forEach(function (row) { roomKeysWithItems[row.item.roomKey] = true; });
    var chips = ['<button class="gx-chip' + (state.roomFilter === 'all' ? ' is-active' : '') + '" data-gx-filter="all" type="button">全部 <span>' + rows.length + '</span></button>'];
    current.rooms.forEach(function (room) {
      if (!roomKeysWithItems[room.key]) return;
      var count = rows.filter(function (row) { return row.item.roomKey === room.key; }).length;
      chips.push('<button class="gx-chip' + (state.roomFilter === room.key ? ' is-active' : '') + '" data-gx-filter="' + esc(room.key) + '" type="button">' + esc(room.name) + ' <span>' + count + '</span></button>');
    });
    var listHtml = filtered.length ? filtered.map(function (row) {
      var item = row.item;
      var config = row.config;
      var override = hasOverride(item, state.scenario);
      return [
        '<div class="gx-appliance' + (config.enabled ? '' : ' is-off') + '" data-gx-item="' + esc(item.id) + '">',
        '  <label class="gx-toggle" title="纳入 / 排除模拟"><input type="checkbox" data-gx-field="enabled"' + (config.enabled ? ' checked' : '') + ' aria-label="纳入 ' + esc(item.label) + '"><span></span></label>',
        '  <div class="gx-app-main"><strong>' + esc(item.label) + '</strong><small>' + esc(item.roomName) + ' · ' + esc(itemMeta(item, state.scenario, config)) + '</small></div>',
        '  <label class="gx-num"><span>功率</span><input type="number" inputmode="decimal" min="0" max="20000" step="10" data-gx-field="powerW" value="' + compactNumber(config.powerW) + '" aria-label="' + esc(item.label) + ' 功率（瓦）"><i>W</i></label>',
        '  <label class="gx-num"><span>日均等效</span><input type="number" inputmode="decimal" min="0" max="24" step="0.1" data-gx-field="hoursDay" value="' + compactNumber(config.hoursDay) + '" aria-label="' + esc(item.label) + ' 日均等效满载小时"><i>h</i></label>',
        '  <div class="gx-app-result"><b>' + fmtInt(row.kwh) + '</b><small>kWh / 年</small></div>',
        '  <button class="gx-row-reset" type="button" data-gx-action="reset" title="恢复本情景预设"' + (override ? '' : ' disabled') + '>↺</button>',
        '</div>'
      ].join('');
    }).join('') : '<div class="gx-empty"><strong>这个筛选下没有可模拟设备</strong><p>切回“全部”，或到设计器家具库里添加家电。</p></div>';
    var pane = layer.querySelector('#gxAppliances');
    pane.innerHTML = [
      '<div class="gx-section-head"><div><p class="gx-section-kicker">LIVE INVENTORY</p><h3>方案里有什么，就模拟什么</h3></div><span class="gx-count">' + filtered.length + ' / ' + rows.length + ' 项</span></div>',
      '<p class="gx-help">清单跟随左侧设计器实时更新。改功率、日均等效满载时长或取消勾选，结果立即重算；自定义只保存在本机浏览器。</p>',
      '<div class="gx-chip-row" role="group" aria-label="按房间筛选">' + chips.join('') + '</div>',
      '<div class="gx-appliances">' + listHtml + '</div>',
      '<p class="gx-table-note">“日均等效满载小时”把待机、变频和间歇运行折算为额定功率下的等效小时，不代表机器每天连续满功率运行。</p>'
    ].join('');
  }

  function syncAssumptionInputs() {
    var price = layer.querySelector('#gxPrice');
    var factor = layer.querySelector('#gxFuelFactor');
    var ratio = layer.querySelector('#gxSelfUse');
    if (price) price.value = compactNumber(state.globals.price);
    if (factor) factor.value = compactNumber(state.globals.carbonFactor);
    if (ratio) ratio.value = String(Math.round(state.globals.pvSelfUseRatio * 100));
  }

  function renderAll() {
    if (!current) return;
    var results = computeResults();
    renderRibbon(results);
    renderOverview(results);
    renderAppliances(results);
    syncAssumptionInputs();
    if (state.roomFilter !== 'all' && !current.rooms.some(function (room) { return room.key === state.roomFilter; })) {
      state.roomFilter = 'all';
    }
  }

  function setTab(name) {
    if (['overview', 'appliances', 'parameters'].indexOf(name) < 0) return;
    activeTab = name;
    if (!layer) return;
    layer.querySelectorAll('[data-gx-tab]').forEach(function (button) {
      var active = button.getAttribute('data-gx-tab') === name;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
      button.setAttribute('tabindex', active ? '0' : '-1');
    });
    layer.querySelectorAll('[data-gx-pane]').forEach(function (pane) {
      var active = pane.getAttribute('data-gx-pane') === name;
      pane.hidden = !active;
    });
    var scroller = layer.querySelector('#gxScroll');
    if (scroller) scroller.scrollTop = 0;
  }

  function showToast(message) {
    var toast = layer && layer.querySelector('#gxToast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('is-visible'); }, 2800);
  }

  function stateForExport() {
    var results = computeResults();
    var selected = results[state.scenario];
    return {
      schema: 'house-green-appliance-lab/1.0',
      generatedAt: new Date().toISOString(),
      project: current.planName,
      note: 'Conceptual scenario estimate. Not metered energy, a certified rating, or electrical design.',
      scenario: state.scenario,
      assumptions: Object.assign({}, state.globals),
      totals: {
        annualKwh: Math.round(selected.totalKwh * 10) / 10,
        netPurchasedKwh: Math.round(selected.netPurchased * 10) / 10,
        annualCostCny: Math.round(selected.netCost * 100) / 100,
        annualCarbonKgCo2e: Math.round(selected.carbonKg * 10) / 10,
        peakKw: Math.round(selected.peakKw * 1000) / 1000,
        peakHour: selected.peakHour,
        cleanSharePct: Math.round(selected.cleanShare * 1000) / 10,
        intensityKwhPerM2: Math.round(selected.intensity * 100) / 100
      },
      baselineAnnualKwh: Math.round(results.base.totalKwh * 10) / 10,
      greenAnnualKwh: Math.round(results.green.totalKwh * 10) / 10,
      rooms: selected.rooms.map(function (room) {
        return {
          name: room.name, areaM2: room.area, annualKwh: Math.round(room.kwh * 10) / 10,
          costCny: Math.round(room.cost * 100) / 100, carbonKgCo2e: Math.round(room.carbonKg * 10) / 10
        };
      }),
      devices: selected.rows.map(function (row) {
        return {
          id: row.item.id, label: row.item.label, room: row.item.roomKey,
          enabled: row.config.enabled, powerW: row.config.powerW,
          equivalentHoursPerDay: row.config.hoursDay, daysPerYear: row.config.daysYear,
          standbyW: row.config.standbyW, annualKwh: Math.round(row.kwh * 10) / 10
        };
      })
    };
  }

  function exportScenario() {
    if (!current) return;
    var blob = new Blob([JSON.stringify(stateForExport(), null, 2) + '\n'], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'baisha-green-appliance-scenario.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast('已导出当前情景估算 JSON');
  }

  function applyFieldChange(element) {
    var row = element.closest('[data-gx-item]');
    if (!row) return;
    var itemId = row.getAttribute('data-gx-item');
    var rowData = null;
    var results = computeResults();
    results[state.scenario].rows.some(function (entry) {
      if (entry.item.id === itemId) { rowData = entry; return true; }
      return false;
    });
    if (!rowData) return;
    var base = effectiveConfig(rowData.item, state.scenario);
    var field = element.getAttribute('data-gx-field');
    var override = { profile: rowData.item.profile, powerW: base.powerW, hoursDay: base.hoursDay, enabled: base.enabled };
    if (field === 'enabled') {
      override.enabled = element.checked;
    } else if (field === 'powerW') {
      override.powerW = clamp(finiteOr(element.value, base.powerW), 0, 20000);
    } else if (field === 'hoursDay') {
      override.hoursDay = clamp(finiteOr(element.value, base.hoursDay), 0, 24);
    }
    state.overrides[state.scenario][itemId] = override;
    saveState();
    renderAll();
  }

  function stripOverrides(scenario) {
    state.overrides[scenario] = {};
    saveState();
    renderAll();
  }

  function buildLayer() {
    var root = document.createElement('div');
    root.id = 'gxLabLayer';
    root.className = 'gx-layer';
    root.hidden = true;
    root.innerHTML = [
      '<div class="gx-backdrop" data-gx-close></div>',
      '<aside class="gx-sheet" role="dialog" aria-modal="true" aria-labelledby="gxTitle" tabindex="-1">',
      '  <header class="gx-head">',
      '    <div class="gx-heading">',
      '      <p class="gx-kicker">家庭用能账本 <span>由当前装修方案实时计算</span></p>',
      '      <h2 id="gxTitle">绿色电器实验室</h2>',
      '      <p class="gx-subtitle">把家电账本，摊到每个房间。</p>',
      '    </div>',
      '    <div class="gx-head-actions">',
      '      <button class="gx-text-btn" id="gxExport" type="button">导出情景</button>',
      '      <button class="gx-close" type="button" data-gx-close aria-label="关闭绿色电器实验室" title="关闭（Esc）">×</button>',
      '    </div>',
      '  </header>',
      '  <div class="gx-scroll" id="gxScroll">',
      '    <section class="gx-ribbon" aria-label="年度绿色指标">',
      '      <div class="gx-scenario-switch" role="group" aria-label="切换模拟情景">',
      '        <button type="button" data-gx-scenario="base" aria-pressed="false"><span>基础情景</span><small>常规设备与习惯</small></button>',
      '        <button type="button" data-gx-scenario="green" aria-pressed="true"><span>绿色情景</span><small>高效设备与节能习惯</small></button>',
      '      </div>',
      '      <div id="gxRibbon"></div>',
      '    </section>',
      '    <nav class="gx-tabs" role="tablist" aria-label="绿色实验室页面">',
      '      <button role="tab" type="button" data-gx-tab="overview" aria-selected="true" aria-controls="gxOverview" tabindex="0">总览</button>',
      '      <button role="tab" type="button" data-gx-tab="appliances" aria-selected="false" aria-controls="gxAppliances" tabindex="-1">家电明细</button>',
      '      <button role="tab" type="button" data-gx-tab="parameters" aria-selected="false" aria-controls="gxParameters" tabindex="-1">口径与参数</button>',
      '    </nav>',
      '    <section id="gxOverview" class="gx-pane" data-gx-pane="overview" role="tabpanel" aria-label="总览">',
      '      <div class="gx-block">',
      '        <div class="gx-section-head"><div><p class="gx-section-kicker">DAILY LOAD</p><h3>一天的用电，什么时候最紧</h3></div><span class="gx-peak" id="gxPeakHint"></span></div>',
      '        <div id="gxChart" class="gx-chart"></div>',
      '      </div>',
      '      <div class="gx-solar-card">',
      '        <label for="gxPv"><span class="gx-solar-title">屋顶光伏年发电量</span><output id="gxPvOut" for="gxPv"></output></label>',
      '        <input id="gxPv" type="range" min="0" max="6000" step="100" value="0">',
      '        <p id="gxPvHint" class="gx-help"></p>',
      '      </div>',
      '      <div class="gx-block">',
      '        <div class="gx-section-head"><div><p class="gx-section-kicker">ROOM LEDGER</p><h3>分房间，看电都花在哪里</h3></div><span class="gx-count">点击房间筛选设备</span></div>',
      '        <div id="gxRooms" class="gx-rooms"></div>',
      '      </div>',
      '      <p class="gx-footnote">“净购电”= 年用电量 − 光伏自用；不计余电上网收益。分房间电费与碳排按用电占比分摊。</p>',
      '    </section>',
      '    <section id="gxAppliances" class="gx-pane" data-gx-pane="appliances" role="tabpanel" aria-label="家电明细" hidden></section>',
      '    <section id="gxParameters" class="gx-pane" data-gx-pane="parameters" role="tabpanel" aria-label="口径与参数" hidden>',
      '      <div class="gx-section-head"><div><p class="gx-section-kicker">ASSUMPTIONS</p><h3>把假设摊开，再谈结论</h3></div></div>',
      '      <p class="gx-help">电价与电网因子是演示参数，不是实时官方数据。它们只影响费用与碳排换算，不改变用电量。</p>',
      '      <div class="gx-param-grid">',
      '        <label class="gx-param"><span>居民电价</span><small>元 / kWh</small><input id="gxPrice" type="number" inputmode="decimal" min="0.05" max="5" step="0.01" aria-label="居民电价"></label>',
      '        <label class="gx-param"><span>电网排放因子</span><small>kgCO₂e / kWh</small><input id="gxFuelFactor" type="number" inputmode="decimal" min="0" max="2" step="0.001" aria-label="电网排放因子"></label>',
      '        <label class="gx-param"><span>光伏自用比例</span><small>%</small><input id="gxSelfUse" type="number" inputmode="decimal" min="0" max="100" step="1" aria-label="光伏自用比例"></label>',
      '      </div>',
      '      <div class="gx-method">',
      '        <h4>估算口径</h4>',
      '        <p><b>年用电量</b> = 额定功率 × 日均等效满载小时 × 年运行天数 ÷ 1000 + 待机功率 × 24 × 365 ÷ 1000。</p>',
      '        <p><b>净购电</b> = 年用电量 − min(光伏年发电量 × 光伏自用比例, 年用电量)。</p>',
      '        <p><b>年电费</b> = 净购电 × 电价；<b>年碳排</b> = 净购电 × 电网排放因子。</p>',
      '        <p><b>峰值负荷</b>来自 24 小时典型启用日曲线：每台设备按自身运行形状分摊电量，再逐小时叠加。曲线用于比较设备组合，不等同于实测需量或配电设计。</p>',
      '      </div>',
      '      <div class="gx-method">',
      '        <h4>数据来源与边界</h4>',
      '        <p>房间、面积、家具和灯具点位来自 <code>house-plan-designer</code> 当前方案的实时计算；户型骨架按白沙嘉序剖切模型的墙线换算，家具家电为测试布置。</p>',
      '        <p>“基础情景”和“绿色情景”的功率、等效小时、运行天数与待机功率是典型值预设，可在“家电明细”逐项修改。空调运行天数按 160 天、烘干机按 160 天等均为情景假设，不代表武汉气象实测。</p>',
      '        <p>本页是方案前期的概念估算，不是电表实测、能效认证、碳排放核查或电气施工依据；落地前应由设计师与持证电工复核。</p>',
      '      </div>',
      '      <div class="gx-reset-row">',
      '        <button class="gx-text-btn" id="gxResetScenario" type="button">恢复当前情景预设</button>',
      '        <button class="gx-text-btn" id="gxResetGlobals" type="button">恢复默认参数</button>',
      '        <button class="gx-text-btn is-danger" id="gxResetAll" type="button">清空全部自定义</button>',
      '      </div>',
      '    </section>',
      '  </div>',
      '  <footer class="gx-foot"><span>场景估算 · 非电表实测 · 随方案实时同步</span><span id="gxToast" class="gx-toast" role="status" aria-live="polite"></span></footer>',
      '</aside>'
    ].join('');
    document.body.appendChild(root);
    return root;
  }

  function setPvValue(raw) {
    state.globals.pvKwh = clamp(finiteOr(raw, 0), 0, 50000);
    saveState();
    if (!current) return;
    var results = computeResults();
    renderRibbon(results);
    renderOverview(results);
  }

  function handleRootChange(event) {
    var target = event.target;
    if (!target) return;
    if (target.id === 'gxPrice') {
      state.globals.price = clamp(finiteOr(target.value, defaultGlobals().price), 0.05, 5);
      saveState();
      renderAll();
    } else if (target.id === 'gxFuelFactor') {
      state.globals.carbonFactor = clamp(finiteOr(target.value, defaultGlobals().carbonFactor), 0, 2);
      saveState();
      renderAll();
    } else if (target.id === 'gxSelfUse') {
      state.globals.pvSelfUseRatio = clamp(finiteOr(target.value, 90) / 100, 0, 1);
      saveState();
      renderAll();
    } else if (target.matches && target.matches('[data-gx-field]')) {
      applyFieldChange(target);
    }
  }

  function handleRootClick(event) {
    var target = event.target.closest ? event.target.closest('button') : null;
    if (!target) return;
    if (target.hasAttribute('data-gx-close')) { closeLab(); return; }
    if (target.hasAttribute('data-gx-scenario')) {
      state.scenario = target.getAttribute('data-gx-scenario');
      saveState();
      renderAll();
      return;
    }
    if (target.hasAttribute('data-gx-tab')) {
      setTab(target.getAttribute('data-gx-tab'));
      return;
    }
    if (target.hasAttribute('data-gx-filter')) {
      state.roomFilter = target.getAttribute('data-gx-filter');
      saveState();
      renderAppliances(computeResults());
      return;
    }
    if (target.hasAttribute('data-gx-room')) {
      state.roomFilter = target.getAttribute('data-gx-room');
      saveState();
      setTab('appliances');
      renderAppliances(computeResults());
      return;
    }
    if (target.getAttribute('data-gx-action') === 'reset') {
      var row = target.closest('[data-gx-item]');
      if (row) {
        delete state.overrides[state.scenario][row.getAttribute('data-gx-item')];
        saveState();
        renderAll();
      }
      return;
    }
    if (target.id === 'gxExport') { exportScenario(); return; }
    if (target.id === 'gxResetScenario') { stripOverrides(state.scenario); showToast('已恢复' + SCENARIO_LABEL[state.scenario] + '预设'); return; }
    if (target.id === 'gxResetGlobals') {
      state.globals = defaultGlobals();
      saveState();
      renderAll();
      showToast('已恢复默认电价、碳因子与光伏自用比例');
      return;
    }
    if (target.id === 'gxResetAll') {
      var globals = defaultGlobals();
      state = { scenario: 'green', globals: globals, overrides: { base: {}, green: {} }, roomFilter: 'all' };
      saveState();
      renderAll();
      showToast('已清空全部自定义');
    }
  }

  function onKeydown(event) {
    if (!layer || layer.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeLab();
      return;
    }
    if (event.key === 'Tab') {
      var focusable = Array.from(layer.querySelectorAll('button, input, [tabindex]:not([tabindex="-1"])')).filter(function (element) {
        return !element.disabled && element.offsetParent !== null && element.getAttribute('aria-hidden') !== 'true';
      });
      if (!focusable.length) return;
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  function openLab() {
    if (!layer) {
      layer = buildLayer();
      layer.addEventListener('click', handleRootClick);
      layer.addEventListener('change', handleRootChange);
      layer.addEventListener('input', function (event) {
        if (event.target && event.target.id === 'gxPv') setPvValue(event.target.value);
      });
      layer.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') return;
        event.stopPropagation();
      }, true);
      document.addEventListener('keydown', onKeydown, true);
    }
    clearTimeout(closeTimer);
    lastFocus = document.activeElement;
    sync(true);
    layer.hidden = false;
    setTab(activeTab);
    window.requestAnimationFrame(function () { layer.classList.add('is-open'); });
    var sheet = layer.querySelector('.gx-sheet');
    if (sheet) setTimeout(function () { sheet.focus({ preventScroll: true }); }, 60);
  }

  function closeLab() {
    if (!layer || layer.hidden) return;
    layer.classList.remove('is-open');
    closeTimer = setTimeout(function () { layer.hidden = true; }, 220);
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus({ preventScroll: true });
  }

  function sync(force) {
    var live = readLive();
    if (!live) return false;
    var signature = signatureOf(live);
    if (!force && signature === lastSignature) return true;
    lastSignature = signature;
    current = buildModel(live);
    if (state.roomFilter !== 'all' && !current.rooms.some(function (room) { return room.key === state.roomFilter; })) {
      state.roomFilter = 'all';
    }
    if (layer) renderAll();
    return true;
  }

  function addOpenButton() {
    if (document.getElementById('gxOpenBtn')) return true;
    var quote = document.getElementById('quoteBtn');
    if (!quote || !quote.parentNode) return false;
    var button = document.createElement('button');
    button.id = 'gxOpenBtn';
    button.type = 'button';
    button.className = 'gx-open-btn';
    button.title = '打开绿色电器实验室';
    button.setAttribute('aria-haspopup', 'dialog');
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 14c0-5 4-8 14-8 0 9-4 13-10 13H5v-5Z"/><path d="M5 20c3-5 7-8 12-10"/></svg><span class="gx-open-label">绿色账本</span>';
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      openLab();
    });
    quote.parentNode.insertBefore(button, quote);
    return true;
  }

  function boot() {
    addOpenButton();
    if (!readLive()) {
      setTimeout(boot, 180);
      return;
    }
    sync(true);
    setTimeout(addOpenButton, 500);
    setInterval(function () {
      addOpenButton();
      if (layer && !layer.hidden) sync(false);
    }, 700);
  }

  window.__greenLab.open = openLab;
  window.__greenLab.close = closeLab;
  window.__greenLab.snapshot = function () { return current ? stateForExport() : null; };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
