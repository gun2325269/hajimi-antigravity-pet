# Hajimi Desktop Pet for Google Antigravity（哈吉米桌宠）

基于开源项目 [Wlaeg/antigravity-pet](https://github.com/Wlaeg/antigravity-pet)（`v4.7.3`，MIT License）定制的非官方 **「哈吉米」** Google Antigravity 桌面宠物仓库，包含完整底座源码、单图透明立绘宠物包与可复现的自动抠图脚本。

> **声明**：本项目为非官方自定义桌宠。桌面底座代码与默认像素角色源自上游 [Wlaeg/antigravity-pet](https://github.com/Wlaeg/antigravity-pet)（MIT 许可，详见 [`LICENSE`](LICENSE) 与 [`docs/UPSTREAM_README.md`](docs/UPSTREAM_README.md)）；「哈吉米」角色原图 `hajimi-assets/哈吉米.jpg` 与透明立绘 `pets/hajimi/idle.png` 归本仓库作者/权利人所有，未复用任何第三方非授权美术素材。

---

## 目录说明

```text
.
├── app/                     # Windows (C# WPF) 与 macOS (Swift AppKit) 原生透明浮窗源码
├── scripts/
│   ├── cutout_hajimi.py     # 从三视图 哈吉米.jpg 自动生成去白边 RGBA idle.png 的脚本
│   ├── install-hajimi.ps1   # 一键部署宠物包到 ~/.antigravity-pet/pets/hajimi 并热切换
│   ├── hook-bridge.mjs      # Antigravity 生命周期 hooks 桥接
│   └── ...
├── pets/hajimi/             # 哈吉米极简单图宠物包（pet.json + 768×768 透明 idle.png）
├── hajimi-assets/           # 原始三视图素材（哈吉米.jpg，供复现抠图）
├── sidecars/panel/          # 独立设置面板服务 (:47822)
├── hooks.json               # Antigravity 生命周期 hooks 绑定
├── plugin.json              # Antigravity 插件清单
├── build.ps1 / build.sh     # Windows / macOS 一键编译与启动脚本
└── CUSTOM_PET_SPEC.md       # 自定义宠物包规范 (v3)
```

---

## 快速开始（Windows 10 / 11）

### 前置依赖
- **Google Antigravity**
- **Node.js 18+**（需在 `PATH` 中，用于生命周期 hooks 与独立设置面板）
- Windows 自带 **.NET Framework 4.x**（`build.ps1` 自动调用 `csc.exe` 编译，无需安装 Visual Studio）

### 方式一：完整安装底座并启用哈吉米

1. 将本仓库放入 Antigravity 插件目录：
   ```powershell
   %USERPROFILE%\.gemini\config\plugins\antigravity-pet\
   ```
2. 编译并启动桌面宠物浮窗：
   ```powershell
   cd "$env:USERPROFILE\.gemini\config\plugins\antigravity-pet"
   .\build.ps1 -Launch
   ```
3. 部署并立即切换为「哈吉米」：
   ```powershell
   .\scripts\install-hajimi.ps1
   ```

### 方式二：已安装上游 `Wlaeg/antigravity-pet`，仅导入哈吉米

- 将 `pets/hajimi/` 复制到 `%USERPROFILE%\.antigravity-pet\pets\hajimi\`（或在「桌面宠物设置 → 导入宠物包」直接导入打包好的 `hajimi-pet-pack.zip`），随后刷新列表并选择 **哈吉米**。

---

## 复现 `idle.png` 抠图

需 Python 3.10+ 及 `pillow`、`numpy`、`scipy`：

```bash
pip install pillow numpy scipy
python scripts/cutout_hajimi.py --input hajimi-assets/哈吉米.jpg --output pets/hajimi/idle.png --size 768
```

脚本特点：
- 仅裁取左侧正面角色，不拉伸原比例，居中放置于 `768×768` 透明正方形画布（约 6.5% 安全边距）。
- 基于边缘连通近白背景移除 + 头发/腿间孔洞定向清理，完整保留白色袖口、花边、袜子、眼睛高光与鞋面高光。
- 轮廓边缘采用颜色反混去白边抗锯齿，脚下阴影转换为半透明冷灰蓝，在深色与浅色壁纸下均无白边。

---

## 常用交互与快捷键

- **显示 / 隐藏**：`Win + Alt + P`（macOS：`⌥ + ⌘ + P`）
- **待机小剧场（30 FPS 高清分层 Live2D 微动）**：基于原画高清分拆的独立部件图层（尾巴、左/右猫耳、呆毛、本体与 4 档丝滑眼神），以 30 FPS 连续弹簧曲线驱动自然眨眼、猫耳随机轻抖、尾巴摇摆、呆毛回弹，以及 7 套零跳变待机小剧场（卖萌歪头笑眼、哼歌节拍摇摆、星辰漂浮魔法、犯困点头惊醒、好奇左右张望、开心蹦跳撒星、闭眼垂耳小憩）；右键菜单 **「🎭 待机小动作」** 可随时点播。
- **拖动**：左键拖动超过 4px 开始跟手移动（支持跨屏、甩动惯性倾斜、松手回弹与左右屏边缘半身贴靠探头）
- **单击 / 双击 / 右键**：单击跳跃或挥手回弹；双击打开「快捷派活」；右键切换宠物、点播小动作、贴靠、打开设置或退出。

---

## 致谢与许可

- 上游底座：[Wlaeg/antigravity-pet](https://github.com/Wlaeg/antigravity-pet) — **MIT License**（见 [`LICENSE`](LICENSE)）。
- 完整上游功能与开发文档请参阅 [`docs/UPSTREAM_README.md`](docs/UPSTREAM_README.md) 与 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)。
