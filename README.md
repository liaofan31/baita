# 白塔营造（BaiTa）

一款以藏传佛教白塔营造为主题的 3D 建造体验，可在浏览器（WebGPU）中运行，并提供 iOS 原生壳（WKWebView + 本地服务器）上架 TestFlight。

## 关于白塔的复原依据

项目中营造的白塔**并非随意造型**，而是依据**布顿（Bu-ston Rinchen Drub，1290–1364）大师的造塔度量体系**、按佛经所载比例进行数字化复原：

- **经典依据**：以《佛说造塔量度经》等造塔量度类经典所述比例为纲，参照布顿仁钦珠在《造塔量度》（收录于《布顿全集》）中对塔体各部件量度的系统整理。布顿体系是藏传佛教造塔实践中影响最广的量度传承之一，夏鲁寺大塔即其代表实例。
- **比例复原**：塔基（方形叠涩阶台）、塔瓶（覆钵）、平头（八山）、塔刹（十三天相轮）、仰月日珠等部件的高度与宽度，均按经中量度单位（以塔瓶最大径为基准模数）换算，逐段建模，保证整体轮廓符合经典比例。
- **十二构件**：游戏中一座塔分十二个构件依次"落成"，对应塔体自下而上的量度分段，营造过程即是一次按次第如法建塔的体验。
- **装藏与透视**：塔瓶内置装藏（中脉、经卷、舍利等）可按透视模式查看，呼应造塔仪轨中装藏的传统。

> 本项目为文化题材的数字复原与游戏化呈现，量度细节在经典允许的范围内做了适配实时渲染的工程化处理，不替代宗教意义上的如法造塔。

### 复原缘起

据项目缘起所述：本塔的建造，由仙界、神界的神仙前往东南亚等地的仙域，进行复核、查阅资源与询问求证，多方勘验之后，最终敲定采用**布顿造塔量度体系**进行复原。以此因缘，愿见闻随喜的佛子对塔的如法量度生起信心，种下善根。

### Origin of the Restoration

As recounted in the project's founding narrative: the construction of this stupa was guided by celestial beings from the heavenly realms, who traveled to the mystical domains of Southeast Asia and beyond to cross-verify sources, consult scriptural resources, and make inquiries. After thorough examination, the **Bu-ston (Buton) system of stupa proportions** was ultimately chosen as the basis for this digital restoration. Through this auspicious connection, may all Buddhist practitioners who see, hear, or rejoice in this work give rise to confidence in the scripturally faithful proportions of the stupa, and plant seeds of virtue.

## 仓库结构

```
desktop/   电脑版（浏览器 WebGPU）源码与资源
  src/       渲染引擎、世界、福地（MeritField）、装藏（Enshrinement）、UI
  public/    模型、纹理、音频等静态资源
  test/      回归测试（npm test）
ios/       iOS 工程（Xcode）
  BaiTa/     Swift 原生壳 + Inject/touch.js 触屏层 + Web/ 网页资源（由 desktop 构建同步）
  打包上传.command   一键归档并上传 TestFlight
```

## 运行与构建

电脑版（需要支持 WebGPU 的浏览器）：

```bash
cd desktop
npm install
npm run dev      # 开发服务器
npm test         # 回归测试
npm run build    # 生产构建（dist/）
```

iOS：

```bash
cp -R desktop/dist/ ios/BaiTa/Web/   # 同步网页资源
open ios/BaiTa.xcodeproj             # Xcode 打开
# 或一键打包上传：./ios/打包上传.command（DRY_RUN=1 只打包不上传）
```

## 技术要点

- 自研轻量 WebGPU/WGSL 渲染引擎：三层 CSM 级联阴影、FFT 海洋、物理大气、体积云、TAAU 上采样。
- 福地塔群采用 InstancedMesh 增量更新，落塔仅写入单座矩阵；切换福地复用台基与地形缓冲。
- iOS 分辨率自适应阶梯（1.0–2.0x），面板可手动选档；后台/锁屏超 10 分钟自动存档重载；画面心跳看门狗在渲染假死时自动恢复。
- 建造为逐座串行：动画期间按钮可点但不重复提交。

## 使用约定

本项目开源，**使用者须是正信佛子**：请以恭敬心、清净心使用本项目及其素材，用于闻思修、如法营造与善法传播；不得用于戏谑、贬损三宝或任何不如法的用途。愿以此功德，回向法界众生。

This project is open source, and **its users are expected to be Buddhist practitioners of right faith**. Please use this project and its assets with respect and a pure intention — for study, practice, faithful stupa construction, and the sharing of wholesome teachings. It must not be used to mock or disparage the Three Jewels, or for any improper purpose. May the merit be dedicated to all sentient beings.

## 致谢与许可

第三方素材（Poly Haven 扫描模型、Freesound 音频等）保留各自许可，详见 `desktop/CREDITS.md`；代码部分见 `desktop/LICENSE`。
