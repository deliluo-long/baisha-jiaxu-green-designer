# 白沙嘉序 · 绿色装修实验室

把白沙嘉序的 1.35 m 剖切样板间做成一个**可交互装修设计器**，并在官方设计器之上加一间“**绿色电器实验室**”：从当前方案里实时读取房间、家具家电与灯具点位，按房间估算年度用电、电费、碳排放与峰值负荷，比较基础／绿色情景，试算光伏抵扣。

**在线体验（GitHub Pages）：** <https://deliluo-long.github.io/baisha-jiaxu-green-designer/>

![绿色电器实验室 · 桌面端总览](docs/qa/screenshots/02-green-overview-desktop.png)

> 这是基于公开户型资料、剖切重建模型和典型用电假设做的**概念测试**。不是实测户型、不是电表计量、不是能效认证、不是电气施工图。可在页面里查看“口径与参数”和三处“批注”。

## 网站展示

| 装修设计器 · 2D 平面 | 绿色电器实验室 · 年度总览 |
|---|---|
| ![装修设计器：白沙嘉序 2D 平面、房间面积、家具与顶栏绿色账本入口](docs/qa/screenshots/01-designer-desktop.png) | ![绿色电器实验室：年度用电、电费、碳排、峰值负荷和 24 小时负荷曲线](docs/qa/screenshots/02-green-overview-desktop.png) |
| **家电明细 · 逐项可调** | **口径与参数 · 假设透明** |
| ![家电明细：按房间筛选，调整功率与日均等效小时，开关设备并查看年用电量](docs/qa/screenshots/03-green-appliances-desktop.png) | ![口径与参数：电价、电网排放因子、光伏自用比例与计算公式](docs/qa/screenshots/05-green-parameters-desktop.png) |
| **手机 · 总览** | **手机 · 家电明细** |
| ![手机端绿色电器实验室总览，390×844 无横向溢出](docs/qa/screenshots/08-green-overview-mobile.png) | ![手机端家电明细，390×844 单列可滚动的设备编辑卡片](docs/qa/screenshots/09-green-appliances-mobile.png) |

以上均为本项目真实页面在 Chromium 中截取的画面（1600×960 与 390×844），不是概念稿；更多状态见 [`docs/qa/screenshots/`](docs/qa/screenshots/)。

## 立即打开

- 在线页面：<https://deliluo-long.github.io/baisha-jiaxu-green-designer/>；源码仓库：<https://github.com/deliluo-long/baisha-jiaxu-green-designer>。
单文件成品：[baisha-jiaxu-green-designer.html](baisha-jiaxu-green-designer.html)，双击即可离线打开（文件约 2.19 MiB，设计师、CSS、JS 均已内联）。
打包版：[dist/baisha-jiaxu-green-designer-bundle.zip](dist/baisha-jiaxu-green-designer-bundle.zip)（含成品、规格、脚本、文档与验收证据）。

也可以在该目录启动静态服务：

```powershell
.\serve.cmd
```

然后打开 <http://127.0.0.1:8790/baisha-jiaxu-green-designer.html>。这只是静态文件服务，**不是后端**；所有计算都在浏览器本地完成。

## 怎么用

1. 打开页面后先看到完整装修设计器：2D／分屏／3D、家具库、水电、管线、吊顶、铺装、拆改、检查、导出图纸、报价都沿用 `house-plan-designer` 的原有功能；当前方案是白沙嘉序的两室两卫概念重建。
2. 点顶栏的深绿色“**绿色账本**”按钮，打开右侧实验室面板。
3. 在面板顶部切换“基础情景 / 绿色情景”：看年度用电、电费、碳排、峰值负荷、单位面积用电、清洁电力自给率与全天负荷曲线如何变化。
4. 在“总览”拖动“屋顶光伏年发电量”滑杆：年用电量不变，净购电、电费、碳排、清洁电力占比随光伏自用抵扣变化。
5. 进“家电明细”：按房间筛选；逐项勾选／取消设备，改额定功率与日均等效满载小时；每行右侧小 `↺` 恢复预设。清单每 0.7 s 跟设计器方案同步，新添一台家电就会自动入账。
6. 在“口径与参数”改电价、电网因子、光伏自用比例，查看全部公式、数据边界与重置按钮；右上“导出情景”会下载当前情景 JSON。
7. 按 `Esc` 或点右上 `×` 关闭面板；自定义存在浏览器 `localStorage`，刷新后保留。

## 示例初始结果

默认：电价 0.65 元/kWh、电网因子 0.5568 kgCO₂e/kWh、光伏 0、自用比例 90%。2026-12-25 验收时由页面实时计算：

| 指标 | 基础情景 | 绿色情景（默认打开） |
|---|---:|---:|
| 年用电量 | 5,052.8 kWh | **3,156.9 kWh**（−37.5%） |
| 年电费（净购电） | 约 ¥3,284 | **约 ¥2,052** |
| 年碳排（净购电） | 约 2.81 tCO₂e | **约 1.76 tCO₂e** |
| 峰值负荷（典型启用日） | — | **约 1.07 kW，约 21:00–22:00** |
| 单位面积用电 | — | **约 33.0 kWh/㎡·a**（净面积 95.5 ㎡） |

把光伏滑杆拉到 2,400 kWh/年（90% 自用）时，验收实测净购电费用约 **¥648/年**、清洁电力自给约 **68.4%**。这些是情景假设，不是承诺账单或减排量。

### 房间账本（绿色情景）

| 房间 | 净面积 | 年用电 | 占比 |
|---|---:|---:|---:|
| 客餐厨 | 55.46 ㎡ | 1,320 kWh | 42% |
| 主卧 | 17.46 ㎡ | 578 kWh | 18% |
| 次卧 | 10.04 ㎡ | 551 kWh | 18% |
| 全屋热水 | 全屋归集 | 299 kWh | 9% |
| 生活阳台 | 2.35 ㎡ | 181 kWh | 6% |
| 全屋公共 | 全屋归集 | 79 kWh | 2% |
| 公卫 | 5.51 ㎡ | 75 kWh | 2% |
| 主卫 | 4.70 ㎡ | 75 kWh | 2% |

## 界面与能力

- **官方设计器本体不改模板**：`scripts/build_green.py` 先调用上游 `build.py`，再把 `green_layer.css / green_layer.js` 内联进生成后的单文件 HTML；上游 `assets/template.html` 保持原样。
- **实时方案账本**：读取 `window.__designer.app.plan` 与 `app.rooms.regions`；19 组逻辑设备（含 6 间房照明、送风空调、厨房烟机灶具、冰箱、烤箱、电视、洗烘、热水器、浴霸等）和 2 个全屋归集行来自当前方案，不是静态表。
- **两种情景**：每个 profile 带常规 / 高效两套功率、等效时长、天数和待机假设；支持逐项改功率、日均等效满载小时、开关与恢复预设。
- **绿色指标**：年用电量、净购电、年电费、年碳排、单位面积用电、峰值负荷、清洁电力自给率；单日 24 小时负荷曲线 + 基础情景虚线对照。
- **光伏抵扣**：可拖 0–6,000 kWh/年光伏，按自用比例抵扣购电；不计余电上网收益。
- **分房间账本**：按设计器实时净面积和区域坐标归集；点任一房间直接跳到该房间设备。
- **可追溯**：面板“口径与参数”展示公式、默认假设与适用范围；设计器自身“批注”页也列出户型来源与设备补充说明；导出 JSON 包含当前假设、总计、房间与设备明细。
- **响应式与无障碍**：1600×960、1280×800、390×844 实测；移动端面板满宽；`role=dialog`、焦点循环、Esc 关闭、输入不触发设计器快捷键、`prefers-reduced-motion`。
- **可验证**：每项苛刻假设、类型映射与验收入口见 [绿色电器实验室技术参考](docs/green-appliance-lab-reference.md)。

## 白沙嘉序的落位与改造口径

来源项目：[ZWD11/house-plan-designer](https://github.com/ZWD11/house-plan-designer)（MIT）以及本系列先前的白沙嘉序剖切重建模型；本仓库的 `scripts/make_baisha_spec.py` 记录了模型坐标到本方案的换算。

平面脚本 `scripts/make_baisha_spec.py` 直接引用/换算 `s02_shell.py` 与 `s03_joinery.py / s04_furniture.py`：

- 源建模是 Blender 米制；本方案 `X=(blender_x-0.10)*1000`、`Y=(10.19-blender_y)*1000` 转成 HouseSpec 毫米，图上方为北。
- 只保留**户内**：客餐厨、主卧、次卧、公卫、主卫、生活阳台，共 6 区、95.52 ㎡净面积；公区电梯厅和楼梯不纳入设计。
- 13 面墙、13 个门窗洞口、42 件家具/设备；层高 2,780 mm。墙体、门窗、主要家具取自原模型，为了能施工化布置做了必要简化（主卧西墙补到南外墙；厨房由原 U 形改成一字橱柜，留出 400 mm 阳台推拉门前净空；部分家具尺寸/位置微调避免挡门）。
- 为绿色试算补入或替换的典型设备：3 台空调（客餐厨风管机 + 两卧挂机）、2 台风暖浴霸、洗烘塔、电热水器、客餐厨排烟/灶具；**这些不是原剖切模型完整的实物清单**，在生成脚本批注和面板口径里都标明了。主卧电热水器是测试设备，绿色账本归入“全屋热水”，不按它挂的墙给主卧加能耗。
- 官方 `runChecks()` 结果：**0 error / 0 warn / 3 info**（两间淋浴房与洗烘塔遮住既有高窗的提示，选择保留高窗采光并接受这一设计取舍）。同一份自查数据已由 `scripts/qa_green.py` 自动化断言。

## 绿色指标的估算公式与边界

```text
年用电量 = 额定功率(kW) × 日均等效满载小时(h) × 年运行天数 + 待机功率(kW) × 24 × 365
净购电 = 年用电量 − min(光伏年发电量 × 自用比例, 年用电量)
年电费 = 净购电 × 居民电价
年碳排 = 净购电 × 电网排放因子
清洁电力自给率 = 光伏自用 ÷ 年用电量
```

- 日均等效满载小时是把待机、变频、间歇工作折算到额定功率下的小时数；不是机器每天满功率运行。
- 24 小时曲线按每个 profile 的典型启用时段分摊日均用电量后逐时相加；“峰值负荷”是比较设备组合与错峰潜力的示意值，不是需量电费或配电容量计算。
- 默认电价 `0.65 元/kWh`、电网因子 `0.5568 kgCO₂e/kWh`、空调 160 天、烘干机 160 天等均为可编辑的演示假设，不是实时官方数据、武汉气象实测或设备铭牌数据库。
- 这是方案前期的**概念估算**，不用于电费结算、碳核查、能效认证、暖通负荷计算或电气施工。

## 验收与证据

最终一次运行（2026-12-25）：

```powershell
uv run --python 3.13 --with playwright python scripts\qa_green.py
```

- **36 / 36 通过**，控制台 error / pageerror 0；详见 [green_qa_report.json](docs/qa/green_qa_report.json)。
- 覆盖：无 `?debug` 正常打开、官方自查 0 error/0 warn、6 房间 42 家具、19 条设备、情景切换、光伏滑杆、房间筛选、改功率、取消设备、重置、导出 JSON、刷新持久化、设计器新增微波炉后从 19→20 条自动同步、1600/1280/390 px 布局无横向溢出。
- 截图：`docs/qa/screenshots/01…10`。桌面总览 [02](docs/qa/screenshots/02-green-overview-desktop.png)、桌面明细 [03](docs/qa/screenshots/03-green-appliances-desktop.png)、移动端总览 [08](docs/qa/screenshots/08-green-overview-mobile.png)、移动端明细 [09](docs/qa/screenshots/09-green-appliances-mobile.png)。
- 导出样例：[exported-scenario.json](docs/qa/exported-scenario.json)。
- 官方回归：`node qa.mjs … --lite --quick --only screen` 跑 **屏幕组 5/5 通过**（1280×720、1366×768、1440×900、1920×1080 的 2D/3D 顶栏 + 手机打开），见 [report.md](docs/qa/official-screen/report.md)。只跑了屏幕组，不是完整官方全功能验收。

说明：结构自查使用与官方 `check.mjs` 同源的 `runChecks()` 数据，并由本项目的 Playwright 验收断言；官方 `qa.mjs` 另完成屏幕组 5/5。上游 `assets/template.html` 的完整功能仍保留，绿色层只注入自己的命名空间。

## 目录

```text
baisha_jiaxu_green_simulator/
├─ baisha-jiaxu-green-designer.html   ← 单文件成品，双击或 HTTP 打开
├─ index.html                         ← GitHub Pages 入口（同一份成品）
├─ serve.cmd                          ← python -m http.server 8790
├─ spec.json                         ← HouseSpec（由 make_baisha_spec.py 生成）
├─ scripts/
│  ├─ make_baisha_spec.py            ← 白沙剖切版 → HouseSpec（mm）
│  ├─ build_green.py                 ← 调官方 build.py + 注入绿色层 + 许可声明
│  ├─ green_layer.js / green_layer.css
│  └─ qa_green.py                    ← Playwright 端到端验收
├─ build/base-designer.html          ← 注入前留档，便于 diff 审计
├─ docs/
│  ├─ green-appliance-lab-reference.md
│  └─ qa/{green_qa_report.json, exported-scenario.json, screenshots/}
├─ dist/baisha-jiaxu-green-designer-bundle.zip  ← 整包下载
└─ README.md
```

## 重建

依赖：Python 3.10+ 与 Pillow / numpy（本机实测 Python 3.13）；运行上游 QA / 审计脚本时还要 Node 与 `house-plan-designer/scripts/node_modules`（官方 `build.py` 自身只依赖 Python）。

```powershell
# 1. 如修改了白沙墙线 / 家具 / 设备
python scripts/make_baisha_spec.py

# 2. 用官方模板重建并注入绿色层（house-skill 可用参数指定）
python scripts/build_green.py `
  --house-skill <你本机的 house-plan-designer 目录>

# 3. 端到端验收
uv run --python 3.13 --with playwright python scripts\qa_green.py
```

## 许可与上游

- 官方设计器模板与脚本来自 [ZWD11/house-plan-designer](https://github.com/ZWD11/house-plan-designer)，MIT License，Copyright (c) 2026 ZWD11；许可全文见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)，也已内联在单文件 HTML 注释中。
- 模板内联的 Three.js 等第三方代码保留各自文件头中的许可注释。
- 白沙嘉序模型为本系列重建作品，用于本项目概念测试；在地理展示中的“概念落位 / 非测绘成果”声明同样适用于这里的户型与绿色指标。
