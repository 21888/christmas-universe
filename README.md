# 极夜颂歌 · Christmas Universe

穿过雪林，看星尘聚成一棵圣诞树。你可以让树上的光点散开、重新聚拢，也可以写下收件人的名字，把这场雪景作为一张圣诞贺卡分享出去。

![雪林中由星光组成的圣诞树](verification/07-full-tree.jpg)

## 用 AI 创作

本项目的提示词收录在 [prompt.md](prompt.md)。

- **从零搭建**　在空目录中打开你的编程 AI，复制[从零搭建提示词](prompt.md#从零搭建)，让它从第一行代码开始实现。
- **基于本项目二创**　克隆本仓库，用编程 AI 打开项目目录，再选一个方向：[生日星空](prompt.md#生日星空)、[把礼盒变成回忆相册](prompt.md#把礼盒变成回忆相册)、[一起倒数跨年](prompt.md#一起倒数跨年)。每个示例都可单独复制。

## 体验

- 在工具栏切换主题、播放音乐，或重新观看圣诞树点亮的过程。
- 打开摄像头后，跟随画面中的手势提示牵引星尘。
- 点击信封，输入名字并复制专属链接。对方打开时会看到自己的名字。

## 本地运行

使用 Node.js 22.12 或更高版本。在项目根目录执行以下命令，安装依赖并下载摄像头手势识别所用的 MediaPipe Hand Landmarker 模型。

```bash
npm ci
curl -fL https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task -o public/hand/hand_landmarker.task
npm run dev
```

打开终端显示的本地地址。实时场景需要浏览器支持 WebGL 2 和浮点渲染。

## 静态部署

运行 `npm run build`，将 `dist/` 中的全部文件上传至静态托管服务。线上使用 HTTPS 以支持摄像头手势。

## 许可

原创代码采用 [MIT 许可证](LICENSE)。Cormorant 字体随附 [SIL Open Font License](public/fonts/OFL.txt)。手势模型由 Google MediaPipe 提供。
