# 绿色电器实验室：house-plan-designer 的可复用扩展

把官方装修设计器从“画户型 / 摆家具 / 排水电”再推进一步：从**当前实时方案**里找家电、按房间做年度用能估算，并比较基础与绿色情景。实现为生成后的附加层，**不修改 `assets/template.html`**。

## 1. 输出与文件

官方模板保持原样；扩展文件与设计器脚本放在一起：

```text
skill/
├─ assets/template.html          # 上游官方模板，不改
├─ scripts/
│  ├─ build.py                   # 上游官方：HouseSpec -> 设计器 HTML
│  ├─ green_layer.js             # 绿色账本：数据、计算、交互、导出
│  ├─ green_layer.css            # 只作用于 #gxLabLayer / .gx-open-btn
│  ├─ build_green.py             # 调用 build.py 后注入扩展层与许可声明
│  └─ ...上游识别、对账、QA 脚本
├─ reference/green-appliance-lab.md
└─ reference/examples/baisha-jiaxu-green/    # 白沙嘉序可运行源文件
```

`build_green.py` 生成一个单文件 HTML；扩展 JS/CSS 与设计师一起内联，支持 `file://` 离线打开。`window.__designer` 的调试暴露条件会在**生成后的 HTML 里**改为始终启用，供绿色层读取；模板源文件不动。

## 2. 先决条件

- 已按上游 `house-plan-designer` 准备好 `spec.json`，`python scripts/build.py` 能生成设计器；`runChecks()` 的 error / warn 已清零。
- 官方模板里有 `#quoteBtn` 和 `#saveBtn`，以及 `sW().then(...);location.search.includes("debug")&&(window.__designer=` 这个签名；上游大改后 `build_green.py` 会直接报错，提醒你重新适配。
- Python 3.9+（实测 3.13）、Pillow（`build.py` 依赖）；绿色扩展本身只要求现代浏览器与 ES2017+。
- 浏览器验收用 Playwright：`uv run --python 3.13 --with playwright python scripts/qa_green.py`。

## 3. 生成

```powershell
python scripts/build_green.py path/to/spec.json `
  -o path/to/output-designer.html `
  --house-skill <house-plan-designer skill 目录>
```

它会：

1. 调用官方 `scripts/build.py`（`--template assets/template.html`）生成基础设计器，默认留档在项目的 `build/base-designer.html`；
2. 在生成后的 HTML 中常开 `window.__designer` 读取句柄；
3. 在 `</head>` 前内联 `green_layer.css`，在 `</body>` 前内联 `green_layer.js` 与上游 MIT 许可声明；
4. 输出单文件，不覆盖上游模板。

## 4. 运行时数据契约

扩展只读取设计器的运行时状态，不自己维护一份假户型：

- `window.__designer.app.plan`：`furniture`（含 `id/key/type/name/x/y/w/d/h/rot`）、`elec`（灯具 / 插座 / 管线点）、`rooms`、`walls`、`name`。
- `window.__designer.app.rooms.regions`：每个围合区域的 `key/idx/area/rects/interior/labels`，其中 `area` 是设计器实时算出的净面积，`rects` 用于按坐标把设备归到房间。
- 设计器新增 / 删除 / 移动家电后，扩展每 700 ms 用签名检测变化并重建清单；已微调的数值按设备 id 与 profile 保存，不会因为普通移动而丢失。
- 提供 `window.__greenLab`：`open()`、`close()`、`snapshot()`（当前情景导出对象）。这些只是调试 / 验收接口，不是业务后端。

归集规则：

- 普通家电：用家具中心点落入 region 的 `rects`；落在墙边 / 门边时取最近 region 的 `interior`。
- 灯具：从 `plan.elec` 统计 `light / downlight / spot / wallLamp / pendant / strip / track / linear`，按点位归房间，聚合为每间一条“照明”，避免 18 盏灯把表格淹没。
- 电热水器 / 燃气热水器归“全屋热水”；路由 / 光猫常开底噪归“全屋公共”，这两个是全屋归集行，面积显示“全屋归集”。
- `washerTower`（洗烘叠放）拆成“洗衣机 + 烘干机”两条逻辑负荷，同一家具 id 加后缀区分；`counter / lCounter / uCounter` 合并为“烟机灶具”。

## 5. 情景与计算

每个设备 profile 带两套预设 `base` / `green`：

```js
{
  powerW,        // 额定功率 W
  hoursDay,      // 日均等效满载小时 h；把待机、变频、间歇折成满功率时间
  daysYear,      // 年运行天数
  standbyW       // 常开待机 / 控制电路功率 W
}
```

计算口径（页面“口径与参数”页同步展示）：

```text
年用电量 = powerW/1000 × hoursDay × daysYear + standbyW/1000 × 24 × 365
净购电 = 年用电量 − min(光伏年发电量 × 光伏自用比例, 年用电量)
年电费 = 净购电 × 电价
年碳排 = 净购电 × 电网排放因子
单位面积用电 = 年用电量 / 有标签房间净面积合计
清洁电力自给率 = 光伏自用 / 年用电量
```

光伏只计自用抵扣，**不计算余电上网收益**。24 小时“典型启用日”曲线把每个设备的日均电量按 `SHAPES[profile.shape]` 分到每个小时，再相加取峰值；这是用于比较设备组合的概念负荷曲线，不是实测需量或配电计算。

默认全局参数：电价 `0.65 元/kWh`、电网因子 `0.5568 kgCO₂e/kWh`、光伏 `0 kWh/年`、光伏自用比例 `90%`。它们是可编辑的演示假设，不是实时官方数据。

示例 profile：

| profile | 基础 | 绿色 |
|---|---|---|
| 空调 | 900 W × 5.5 h × 160 d + 1.2 W 待机 | 680 W × 4.8 h × 160 d + 0.6 W |
| 电热水器 | 1800 W × 0.75 h × 365 d + 1.5 W | 1600 W × 0.5 h × 365 d + 0.8 W |
| 冰箱 | 145 W × 9.0 h × 365 d | 105 W × 6.6 h × 365 d |
| 烟机灶具 | 1750 W × 0.75 h × 340 d | 1550 W × 0.55 h × 340 d |
| 洗衣机 / 烘干机（洗烘塔拆项） | 1800 W × 0.35 h × 220 d / 1100 W × 0.75 h × 160 d | 1500 W × 0.26 h × 220 d / 560 W × 0.7 h × 160 d |
| 照明（每间聚合） | 灯具典型瓦数之和 × 5.0 h × 365 d | 同功率 × 3.2 h × 365 d |
| 路由 / 光猫 | 13 W × 24 h × 365 d | 9 W × 24 h × 365 d |

完整 profile 表在 `scripts/green_layer.js` 的 `PROFILES`；`TYPE_TO_PROFILE` 负责把设计器家具 key/type 对应到 profile。新增家电类型时两处都加，并把默认值写进 `base` / `green`。

用户可以在“家电明细”逐项改功率、日均等效小时、是否纳入；本地叠加保存在 `localStorage['house-green-lab:v1']`。可一键恢复当前情景预设、恢复默认参数或清空全部自定义。

## 6. 界面与交互

- 入口：设计器顶栏“绿色账本”按钮（插在 `#quoteBtn` 前；窄屏只显示叶子图标）。
- 右侧整高面板（`role=dialog`，Escape 关闭，Tab 焦点循环）；背景设计师保持原位。
- 三块信息：总览 / 家电明细 / 口径与参数。
- 顶部账本带：基础／绿色情景切换、年度 kWh 大字、较基础方案变化、年电费、年碳排、峰值负荷、单位面积用电、清洁电力自给。
- 总览：当前情景实线 + 基础情景虚线的小时负荷 SVG；光伏滑杆；分房间账本，点房间跳到家电明细并按该房间筛选。
- 家电明细：房间筛选 chips、逐项开关、功率 / 日均等效小时输入、年 kWh 结果、单行重置。
- 参数：电价 / 碳因子 / 光伏自用比例；公式和边界文字；导出当前情景 JSON。
- 响应式：≤720 px 时面板切为全屏；≤390 px 时压紧标题与统计网格；已用 1600×960、1280×800、390×844 实测无横向溢出。

所有样式以 `#gxLabLayer` 或 `.gx-open-btn` 作用域隔离。注意上游对通用 `header / aside` 有全局规则：本扩展显式重置了 `.gx-sheet { max-width:none }` 与 `.gx-head { height:auto; min-height:0; }`，否则会被 `aside` 的 86vw 上限或 `header` 固定高度挤压。

## 7. 验收

示例脚本 `scripts/qa_green.py` 是无头 Chrome 的真实交互验收：

```powershell
uv run --python 3.13 --with playwright python scripts/qa_green.py
```

检查范围：

- 不用 `?debug` 也能打开设计器并拿到 `__designer`；`runChecks()` 的 error / warn 为 0；
- 顶栏入口在视口内且不压住报价、保存按钮；标题不与深色指标带重叠；
- 默认 6 个房间、42 件家具；绿色账本 19 组逻辑设备、8 个归集行；
- 绿色预设相对基础情景节电、切换情景后大数字更新；
- 光伏滑杆只改费用 / 碳排 / 清洁自给，不改年用电量；电价只改费用；
- 房间筛选、改洗衣机功率、取消烘干机、恢复当前情景预设、恢复全局参数；
- 导出 JSON 可读且 schema / 设备 / 房间数量正确；
- Esc 关闭、重新打开、刷新后状态保留；
- 在设计器方案里新增一台微波炉后，绿色清单自动从 19 条变 20 条并增加用电；
- 1600×960 与 1280×800 桌面、390×844 手机；页面和面板均无横向溢出，控制台 error / pageerror 为 0。

样例验收报告在 `docs/qa/green_qa_report.json`，共 36 项通过（2026-12-25 最终版）。

## 8. 白沙嘉序示例口径与边界

- 平面是以白沙嘉序剖切模型的 `s02_shell.py` 墙线为骨架，换算为 HouseSpec 的毫米坐标（`X=(blender_x-0.10)*1000`、`Y=(10.19-blender_y)*1000`）；只保留户内，公区电梯厅没有纳入。
- 最终方案：13 面墙、13 个门窗、6 个房间（客餐厨、生活阳台、公卫、次卧、主卫、主卧）、95.52 ㎡净面积、42 件家具；官方自查 **0 error / 0 warn / 3 info**（两间淋浴房与洗烘塔遮窗的提示，保留为设计取舍）。
- 家具位置来自 `s03_joinery.py` / `s04_furniture.py` 的主体重映射；为适配可编辑设计器做了简化（如厨房由 L 形改为留出 400 mm 阳台门前净空的一字橱柜、主卧墙补到南外墙）。**不是实测户型或施工图**。
- 为绿色试算补充了空调、电热水器、洗烘塔、浴霸、风管机等；这些并非原始剖切模型的完整实物清单，已写入设计器“批注”和 README。
- 默认参数下：基础情景约 **5,052.8 kWh/年**，绿色情景约 **3,156.9 kWh/年**（少约 37.5%）；绿色情景净购电费用约 **¥2,052/年**、碳排约 **1.76 tCO₂e/年**、峰值约 **1.07 kW**、单位面积约 **33.0 kWh/㎡·a**。数值来自情景假设，不是电表实测或能效认证。
- 这个结果可随光伏、电价、电网因子与逐项设备设置调整；模型不可用于电费账单、碳核查、电气施工或设备选型定型。

## 9. 迁移到另一个户型

1. 先按上游 SKILL 做准确 HouseSpec，并过 `build.py`、`check.mjs` / `runChecks()`。
2. 把 `green_layer.js/css` 与 `build_green.py` 复制到设计器 scripts 目录。
3. 新设备类型在 `green_layer.js` 增加 profile 与映射；不同气候 / 使用强度改 `PROFILES` 的 `green` / `base` 数字。
4. 新项目改 `localStorage` 键（`STORAGE_KEY`）和导出的项目文件名，避免共享域名下串情景。
5. 先跑 `qa_green.py` 的结构检查，再按实际房间 / 设备数量改断言。验证数据、滑杆、逐项编辑、持久化、移动端和 console error。

完整示范见本仓库根目录：`README.md`、`baisha-jiaxu-green-designer.html`、`spec.json` 与 `scripts/`。
