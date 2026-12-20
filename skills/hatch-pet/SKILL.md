---
name: hatch-pet
description: >-
  孵化自定义 Antigravity 桌面宠物（hatch-pet 技能）。
  当用户想用描述文字或参考图定制一只专属的桌面宠物角色、生成像素雪碧图与 pet.json
  并立即换上时使用。
---

# 孵化自定义桌面宠物（Hatch Pet）

遵循 **Antigravity Pet v2 像素雪碧图规范** 为用户生成并装载专属桌面宠物。

## 宠物包结构与位置

保存到以下任一目录（推荐写入插件目录以便立即加载）：
- `C:\Users\Nelson\.gemini\config\plugins\antigravity-pet\pets\<pet-id>\`
- 或 `%USERPROFILE%\.antigravity-pet\pets\<pet-id>\`

### 模式 A：极简单图模式（推荐快速孵化，最少 2 个文件）
桌面端程序已内置程序化动画引擎（待机呼吸、抛物线跳跃、果冻回弹、`ScaleX = -1` 翻转），因此用户提供单张参考图或仅需快速生成时，**只需 `pet.json` + `idle.png`**：
```json
{
  "id": "<pet-id>",
  "displayName": "<中文或英文显示名>",
  "description": "<简短介绍>",
  "spriteVersionNumber": 3,
  "themeColor": "#06B6D4",
  "idleImage": "idle.png"
}
```

### 模式 B：完整 8×11 精灵图模式（多帧精细动作）
每个宠物包包含 `pet.json` 与 `spritesheet.png`：

### 1. `pet.json`
```json
{
  "id": "<pet-id>",
  "displayName": "<中文或英文显示名>",
  "description": "<简短介绍>",
  "spriteVersionNumber": 2,
  "spritesheetPath": "spritesheet.png"
}
```

### 2. `spritesheet.png`（8×11 精灵图网格规范）
- 透明背景 PNG（32 位 RGBA）
- **网格尺寸**：`8 列 × 11 行`（共 88 格）
- **单格尺寸**：`192 × 208 px`
- **整图分辨率**：`1536 × 2288 px`
- **行动作映射**（未使用的行尾单元格必须保持全透明）：
  - Row 0: `idle`（待机呼吸 + 眨眼，推荐 6 帧）
  - Row 1: `running-right`（向右小跑，推荐 8 帧）
  - Row 2: `running-left`（向左小跑，推荐 8 帧）
  - Row 3: `waving`（挥手打招呼，推荐 4 帧）
  - Row 4: `jumping`（开心跳跃，推荐 5 帧）
  - Row 5: `failed`（出错晕眩，推荐 8 帧）
  - Row 6: `waiting`（等待输入/感叹，推荐 6 帧）
  - Row 7: `running`（忙碌工作/敲键盘，推荐 6 帧）
  - Row 8: `review`（完成/星星庆祝，推荐 6 帧）
  - Row 9–10: `look-directions`（顺时针 16 个看鼠标方向，第 0 帧朝正右、第 4 帧朝正下、第 8 帧朝正左、第 12 帧朝正上）

## v3 宠物包扩展字段（可选）

- `spriteVersionNumber`: 推荐设为 `3`。
- `themeColor`: 16 进制主色调（如 `"#06B6D4"`），用于匹配角色专属光环与类像素风状态气泡边框。
- `sounds`: 自定义 `.wav` 音效映射（相对于宠物目录，支持 `ready`、`needs_input`、`blocked`），例如：
  ```json
  "sounds": { "ready": "sounds/ready.wav", "needs_input": "sounds/ask.wav" }
  ```
- **分动作序列帧目录回退**：如果未提供 `spritesheet.png`，也可按动作名建立子目录（`idle/`、`walk_right/`、`walk_left/`、`wave/`、`jump/`、`blocked/`、`needs_input/`、`running/`、`ready/`），按文件名排序放入逐帧 `.png`。

## 生成与立即启用流程

1. 可基于用户描述参考 [generate-default-pets.ps1](file:///C:/Users/Nelson/.gemini/config/plugins/antigravity-pet/scripts/generate-default-pets.ps1) 的 `System.Drawing` 像素画生成器快速构建高质量无锯齿 1536×2288 精灵图（或结合图像生成工具产出后再用脚本按 192×208 网格对齐裁剪）。
2. 写入 `pet.json` 与 `spritesheet.png` 后，通过本地接口热重载并切换到新宠物（或打包为 `.zip` 在设置面板点击「导入宠物包」一键导入）：
   ```powershell
   Invoke-RestMethod -Uri "http://127.0.0.1:47821/reload" -Method Post -Body '{}' -ContentType "application/json"
   Invoke-RestMethod -Uri "http://127.0.0.1:47821/skin" -Method Post -Body '{"skin":"<pet-id>"}' -ContentType "application/json"
   ```
