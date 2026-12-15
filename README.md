# NIGHTSHIFT · 午夜疾驰

在浏览器中打开 `dist/NIGHTSHIFT.html` 即可离线游玩。开发时可以直接打开 `index.html`，修改源码后用 `node build.mjs` 重新生成单文件版。无需安装 npm 包。

![横滨湾岸实机画面](preview.jpg)

## 玩法

从第六名发车，在东京首都高、横滨湾岸或箱根山道上抢先冲线。点击主菜单左下角的缩略图切换赛道。个人最佳成绩保存在当前浏览器。

| 操作 | 键盘 |
| --- | --- |
| 加速、刹车 | W、S 或 ↑、↓ |
| 转向 | A、D 或 ←、→ |
| 漂移 | 时速超过 70 公里后转向并按住空格 |
| 氮气 | 按住 Shift |
| 切换视角 | C |
| 暂停、重开 | Esc 或 P 暂停，R 重开 |
| 声音、全屏 | M、F |

漂移、超车和跟车吃尾流都会补充氮气。触屏设备自动加速，可以同时按方向和氮气按钮。键盘玩家也能在设置中开启自动油门。

## 实现

- `simulation.js` 以 120 Hz 模拟车辆、AI、碰撞和冲线排名。
- `world.js` 和 `cars.js` 使用 Three.js 构建赛道、赛车、材质和车灯。无 WebGL 时切换到 `fallback.js` 的 Canvas 2D 渲染。
- `audio.js` 通过 Web Audio 实时合成配乐和音效。
- `game.js` 管理菜单、按键、触控、比赛和本地纪录。
- 封面与远景由图像生成工具制作。Three.js 的 MIT 许可证见 [vendor/three.LICENSE](vendor/three.LICENSE)。
