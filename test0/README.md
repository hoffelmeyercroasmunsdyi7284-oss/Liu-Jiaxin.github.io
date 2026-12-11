# TETRIS · 俄罗斯方块

一个纯前端的俄罗斯方块游戏，无需构建、无依赖，直接打开 `index.html` 即可游玩。

## 功能

- 标准 10×20 棋盘，7-BAG 随机器
- 幽灵方块落点预览
- 暂存（Hold）系统，每个方块限用一次
- 下一个方块队列（预览 4 个）
- 消行计分（1/2/3/4 行 = 100/300/500/800 × 等级），软降与硬降计分
- 每消 10 行升一级，下落速度递增
- 最高分本地保存（localStorage）
- 暂停、重新开始、音效开关
- 键盘、触屏按钮、滑动手势三种操作方式

## 操作

| 按键 | 功能 |
| --- | --- |
| ← / → | 左右移动 |
| ↓ | 软降 |
| ↑ / X | 顺时针旋转 |
| Z | 逆时针旋转 |
| Space | 硬降 |
| C | 暂存 |
| P / Esc | 暂停 |
| R | 重新开始 |

触屏：屏幕下方按钮，或直接在棋盘上左右滑动移动、下滑软降、上滑硬降、轻点旋转。

## 本地运行

直接双击 `index.html`，或在目录下启动静态服务器：

```bash
python -m http.server 8000
# 打开 http://localhost:8000
```

## 部署到 GitHub Pages

1. 新建一个公开仓库 `test0`。
2. 把本目录下的 `index.html`、`styles.css`、`game.js` 上传到仓库根目录。
3. 进入仓库 Settings → Pages → Build and deployment，Source 选择 `Deploy from a branch`，Branch 选 `main` / `/ (root)`，保存。
4. 访问 `https://<你的账号>.github.io/test0/`。
