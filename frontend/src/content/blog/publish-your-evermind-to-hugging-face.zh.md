你让一个 BuilderForce 模型学会了你的代码库、你的客服语气、你的行文风格。它通过了就绪检查。它在工作区里作答。然后，工作区之外的某个人要求试用它。

直到今天，老实的答案还是一个 zip 文件。导出面板会构建完整的 Hugging Face 仓库——safetensors 格式的权重、ONNX 图、GGUF 容器、配置、分词器和模型卡片——然后以下载的形式交给你。把它放上 Hub 是你自己的活：解压、安装命令行工具、登录、创建仓库、以正确的方式上传大文件，并祈祷模型卡片在途中没有损坏。这相当于在一个完成的模型和可能使用它的人之间，横着一个小型软件项目。

## 发布，而不是下载

在导出面板中选择 **Hugging Face 仓库**，它下方会展开第二个区域：**发布到 Hugging Face**。以 `owner/name` 的形式命名仓库，粘贴一个具有写入权限的 Hugging Face 令牌，选择仓库一开始是否为私有，然后发布。

```bf-figure
{
  "kind": "flow",
  "title": "按下“发布”时会发生什么",
  "steps": [
    { "label": "导出", "note": "服务器构建与下载相同的仓库包：safetensors、ONNX、GGUF、配置、分词器和模型卡片。", "hue": "make" },
    { "label": "解包", "note": "你的浏览器把这个包展开成构成 Hub 仓库的各个文件。", "hue": "run" },
    { "label": "推送", "note": "如果仓库不存在就创建它，并上传每个文件，大体积权重按 Hub 期望的方式处理。", "hue": "reach", "tag": "你的令牌，你的仓库" }
  ],
  "caption": "导出本身没有变化。新增的是最后一跳：它不再需要终端、登录或第二套工具。"
}
```

上传完成的那一刻，新仓库的链接就会出现。任何你分享给的人，都可以用他们已经在用的工具加载这个模型。

```bf-figure
{
  "kind": "screen",
  "frame": "选中 Hugging Face 的导出面板",
  "ratio": 1.4,
  "regions": [
    { "label": "已发布的模型", "note": "工作区已发布的任何 BuilderForce 模型", "x": 5, "y": 6, "w": 90, "h": 12, "hue": "make" },
    { "label": "格式：Hugging Face 仓库", "x": 5, "y": 21, "w": 90, "h": 12, "hue": "make" },
    { "label": "导出并下载", "note": "仍然保留，用于离线副本", "x": 5, "y": 36, "w": 40, "h": 9, "hue": "muted" },
    { "label": "发布到 Hugging Face", "note": "仓库 · 你的令牌 · 私有或公开", "x": 5, "y": 49, "w": 90, "h": 45, "hue": "reach" }
  ],
  "caption": "发布位于下载之下，而不是取代它。同一个包同时服务于两者，所以你发布的，正是你本会下载的内容。"
}
```

## 你的令牌始终属于你

令牌从页面直接发往 Hugging Face。Builderforce 从不接收它，从不存储它，也从不需要它。仓库属于你的 Hugging Face 账号，而不是我们的，并且你一用完就可以立即撤销该令牌。这也是为什么我们这边无需任何设置：没有需要连接的集成，也没有需要交出的密钥。

## 它在方法论中的位置

这条弧线从 Idea → Make → Run → Measure 一路走来，然后是 **Reach**：让你做出的东西出现在它所服务的人面前。一个只在训练它的工作区里作答的模型，是由构建它的人度量的，而不是由任何可能需要它的人度量的。Reach 是这一点发生改变的阶段，而到目前为止，它是从一项手动打包工作开始的。

```bf-figure
{
  "kind": "compare",
  "title": "从一个完成的模型，到别人可以加载的模型",
  "columns": [
    { "title": "之前", "hue": "muted", "items": ["导出并下载 zip", "解压", "安装 Hub 命令行工具", "登录", "创建仓库", "把权重作为大文件上传", "检查模型卡片是否安然无恙"] },
    { "title": "现在", "hue": "reach", "items": ["选择 Hugging Face 仓库", "为仓库命名", "粘贴你的令牌", "发布"] }
  ],
  "caption": "消失的那些步骤并不是决策。它们是打包，而打包正是完成的模型停滞不前、无人共享的地方。"
}
```

## 你今天就能用它做什么

- **公开分享训练好的 BuilderForce 模型**，放在你自己的 Hugging Face 账号下，连同它的模型卡片，一步完成。
- **从私有开始**，等你准备好时再向全世界开放仓库。
- **发布新版本**到同一个仓库，在你教给模型更多东西之后。再次发布会向仓库添加一个新的提交。
- **保留离线副本**：下载仍然只需点击一下，由同一个包构建。

---

**相关阅读：**[在创作画布上构建并训练 BuilderForce 模型](/blog/build-and-train-evermind-on-the-creation-canvas) · [BuilderForce Models，自我更新的模型](/blog/evermind-self-updating-model) · [深入 BuilderForce Models 的架构](/blog/inside-evermind-architecture)

打开 LLM Studio，导出一个已发布的模型，然后选择 **Hugging Face 仓库**。
