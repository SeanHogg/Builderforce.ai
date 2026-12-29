在自己的电脑上运行 AI 模型，向来要先做一堆功课。找一个运行时。安装它。在花二十分钟下载之前，先弄清楚模型能不能装进你的内存。然后把它接到你真正想做的东西上，并祈祷两者在格式上谈得拢。

大多数人连第一步都没走完，于是“本地 AI”一直是别人在做的事。

这道鸿沟现在填平了。BuilderForce Desktop 在我们自研的引擎 bfi 上运行模型，而且引擎已内置在应用的 AI 项目类型中。你下载一个应用，选择想做的东西，一个适合你机器的模型就已经在运行了。

## 从下载到一个离线运行的模型

```bf-figure
{
  "kind": "flow",
  "title": "下载 BuilderForce Desktop 之后会发生什么",
  "steps": [
    { "label": "下载 BuilderForce Desktop", "note": "一个适用于 Windows、macOS 或 Linux 的安装程序。引擎 bfi 随附其中。", "hue": "idea" },
    { "label": "选择一个 AI 项目类型", "note": "从零构建模型、调优现有模型，或制作知识包。", "hue": "make" },
    { "label": "一个适合你机器的模型", "note": "BuilderForce Desktop 会检查你的电脑能容纳什么，并下载合适的模型。", "hue": "make" },
    { "label": "离线运行，不计量", "note": "本地对话在你的电脑上运行，不占用套餐额度。", "hue": "run", "tag": "在你的机器上" }
  ],
  "caption": "无需另装运行时，也不用在下载前猜测模型能否装下。"
}
```

模型系列是 Qwen3 和 Bonsai 1-bit。在配置较低的机器上，BuilderForce Desktop 会下载一个小型 Bonsai 1-bit 模型，大小为 248 MB、572 MB 或 1.16 GB，取决于你的设备能容纳哪个。你不用选择量化方式，也不用查内存表。应用会在下载任何东西之前先算好。

无需账号即可与设备端模型聊天。创建项目需要一个免费账号。

## 它变快了，而且我们做了测量

本地模型只有在普通笔记本上以阅读速度作答才有用。所以这一版专攻 CPU 路径，大多数人的模型都跑在这条路径上。

```bf-figure
{
  "kind": "bars",
  "title": "这项工作前后的生成速度，每秒 token 数（越高越好）",
  "max": 20,
  "rows": [
    { "label": "Qwen3-0.6B Q4_K_M，之前", "value": 12.6, "note": "12.6", "hue": "muted" },
    { "label": "Qwen3-0.6B Q4_K_M，之后", "value": 18.5, "note": "18.5（1.47×）", "hue": "run" },
    { "label": "Qwen3-0.6B Q8_0，之前", "value": 7.2, "note": "7.2", "hue": "muted" },
    { "label": "Qwen3-0.6B Q8_0，之后", "value": 12.2, "note": "12.2（1.71×）", "hue": "run" },
    { "label": "Bonsai-1.7B 1-bit，之前", "value": 6.3, "note": "6.3", "hue": "muted" },
    { "label": "Bonsai-1.7B 1-bit，之后", "value": 11.1, "note": "11.1（1.76×）", "hue": "run" }
  ],
  "caption": "Ryzen 7 7735HS，8 线程，仅 CPU。交错轮次的中位数。"
}
```

读取提示词也更快了：在 Qwen3-0.6B Q4_K_M 上，处理 512 个 token 的提示词从每秒 53.7 个提升到 86.9 个，快了 1.62 倍。这就是第一个字出现之前的等待，当你粘贴一篇长文档时它最要紧。

对更大的模型还有一个杠杆。在推测解码中，一个小型草稿模型先提出接下来的几个 token，再由大模型核验。Qwen3-4B 搭配 0.6B 草稿模型比普通解码快 1.41 倍，而且输出完全相同：草稿只改变你得到答案的速度，从不改变答案本身。

**我们如何测量。** 上面的每个数字都来自我们在 builderforce-inference 仓库中的基准测试记录，于 2026 年 12 月 23 日在一台 8 线程的 Ryzen 7 7735HS 笔记本上测得。当时机器还在处理其他工作，所以我们把改动前后的版本放在交错轮次中运行，并分别取中位数，让后台负载对两者的影响相同。同样的轮次中也运行了 llama.cpp 和 ik_llama.cpp。我们不声称 bfi 比它们中的任何一个更快：繁忙的机器适合比较同一引擎的前后变化，却不适合给不同引擎排名。在空闲机器上做一次干净的对比是下一步。

## 两种获取方式

大多数人想要桌面应用。已经有自己工具的开发者也许只想要引擎。两者都是同一个 bfi，都在同一个下载页面上。

```bf-figure
{
  "kind": "compare",
  "title": "在桌面应用中，还是在命令行上",
  "columns": [
    { "title": "BuilderForce Desktop", "hue": "make", "items": ["一个安装程序，无需其他设置", "挑选并下载适合你机器的模型", "AI 项目类型和知识包", "可离线使用；本地对话不计量"] },
    { "title": "bfi 命令行", "hue": "build", "items": ["发布版二进制文件，或从源代码 cargo install", "bfi fit 在下载前检查模型是否装得下", "bfi serve 响应 OpenAI、Anthropic 和 Ollama 客户端", "MIT 许可开源"] }
  ],
  "caption": "BuilderForce Desktop 安装程序同样包含命令行，所以选择应用绝不会让你失去 CLI。"
}
```

在命令行上只需三步：检查模型是否装得下，拉取它，启动服务。

```sh
bfi fit Qwen/Qwen3-0.6B-GGUF:Q4_K_M
bfi pull Qwen/Qwen3-0.6B-GGUF:Q4_K_M
bfi serve
```

然后让你已经在用的工具连接它。OpenAI 和 Anthropic 风格的客户端使用 `http://127.0.0.1:11434/v1`；Ollama 风格的客户端使用 `http://127.0.0.1:11434`。这是默认端口，bfi 实际监听的端口会写入 `~/.builderforce/bfi.json`。

## 它在方法中的位置

Builderforce 遵循一条弧线：构想 → 构建 → 运营 → 衡量 → 触达，以及一个从构想进入构建的循环：读取 → 验证 → 构建。读取和验证特意不花钱，这样决定构建才是一个真正的决定。

本地模型把这个循环中低成本的部分搬到了你自己的机器上。当你用设备端模型读取一个构想或验证一个方向时，在任何套餐上都不花钱，在火车上也能用。接着，在构建阶段，AI 项目类型就是你动手构建的地方：你自己的模型、调优后的模型，或者让模型据以作答的知识包。在运营阶段，它继续在同一台机器上运行，不需要网络，也没有计量。

## 今天就能用它做什么

- **下载 BuilderForce Desktop，当天下午就跑起一个模型**，无需另装运行时，也不用查内存表。
- **新建一个 AI 项目类型**：从零构建模型、调优现有模型，或把你自己的资料变成知识包。
- **离线工作。** 设备端对话在你的电脑上运行，无论是 Free、Pro 还是 Teams，都不会占用套餐额度。
- **训练你自己的模型**，适用于 Pro 和 Teams 套餐。
- **单独使用引擎。** 安装 bfi 命令行，检查模型是否装得下，再把它提供给你已有的客户端和脚本。
- **阅读源代码。** bfi 采用 MIT 许可，位于 builderforce-inference 仓库。

```bf-figure
{
  "kind": "launch",
  "title": "立即获取",
  "links": [
    { "label": "下载 BuilderForce Desktop", "href": "/download", "note": "适用于你电脑的安装程序，以及面向开发者的 bfi 命令行", "hue": "make" },
    { "label": "了解这个引擎", "href": "/open-source/builderforce-inference", "note": "bfi 是什么、支持什么、采用什么许可", "hue": "build" }
  ]
}
```

点击之前坦白一句：安装程序尚未签名，所以首次启动时操作系统会显示警告。下载页面会告诉你该选哪个选项。

---

**相关阅读：** [BuilderForce Desktop 现在自己运行模型](/blog/synapse-runs-models-itself) · [你的私有模型，在你自己的机器上](/blog/your-private-evermind-on-your-machine)

[下载 BuilderForce Desktop](/download)，在你自己的电脑上运行第一个模型。
