# 将Firecrawl做成skill接入agent

Firecrawl Local Agent 是一个面向 Codex、Qoder CN 和 DeepSeek Harness（DSH）的本地插件。它通过 MCP 将已经安装的 `firecrawl-local` 暴露给 Agent，让 Agent 在需要实时或外部信息时主动抓取公开网页。

### 已实现

- 提供 3 个本地 MCP 工具：
  - `firecrawl_scrape`：抓取指定网页
  - `firecrawl_map`：发现网站中的 URL
  - `firecrawl_crawl`：少量多页面爬取
- 始终使用 `FIRECRAWL_CLOUD=off`，不会调用受地区限制的 Firecrawl Cloud 登录或搜索服务。
- MCP 初始化时主动告诉 Agent：涉及实时、外部、可能变化的信息或用户提供网址时，先调用 Firecrawl。
- 附带自动技能 `firecrawl-web`，规范抓取、映射、爬取流程和引用来源方式。
- 已在 Codex、Qoder CN、DSH 中加入全局主动调用指令。

## 下载

发布页：

- [GitHub Repository：firecrawl-agent-skill](https://github.com/2008dex401/firecrawl-agent-skill)
- [GitHub Release：firecrawl-agent-v0.1.2](https://github.com/2008dex401/firecrawl-agent-skill/releases/tag/firecrawl-agent-v0.1.2)

下载文件：

- [Qoder 插件包 firecrawl-agent-0.1.2.zip](https://github.com/2008dex401/firecrawl-agent-skill/releases/download/firecrawl-agent-v0.1.2/firecrawl-agent-0.1.2.zip)：插件根目录直接包含 `.qoder-plugin/plugin.json`，适合导入 Qoder 或单独查看插件结构。
- [Codex / DSH 完整包 firecrawl-agent-bundle-0.1.2.zip](https://github.com/2008dex401/firecrawl-agent-skill/releases/download/firecrawl-agent-v0.1.2/firecrawl-agent-bundle-0.1.2.zip)：包含本地 marketplace、插件、安装脚本和本说明书，适合 Codex 与 DSH。
- [安装说明书 firecrawl-agent-0.1.2-guide.md](https://github.com/2008dex401/firecrawl-agent-skill/releases/download/firecrawl-agent-v0.1.2/firecrawl-agent-0.1.2-guide.md)：本说明书的独立 Markdown 版本。

也可以直接克隆源码：

```powershell
git clone https://github.com/2008dex401/firecrawl-agent-skill.git
cd .\firecrawl-agent-skill\plugins\firecrawl-agent
```

## 环境要求

- Windows 10 / 11
- Node.js 22 或更高版本
- Rust/Cargo 与 C/C++ 编译工具
- Firecrawl Local `0.1.1` 或更高版本
- Chrome 或 Chromium 可选；用于需要 JavaScript 渲染的页面

安装 Firecrawl Local：

```powershell
cargo install firecrawl-local
firecrawl-local --version
```

如果系统提示找不到 `cargo`，需要先安装 Rust 工具链，并确保 `%USERPROFILE%\.cargo\bin` 已加入 PATH。Windows 上还需要 MSVC C/C++ 构建工具。

## 快速安装

下载并解压 `firecrawl-agent-bundle-0.1.2.zip`。

在解压目录的 `plugins\firecrawl-agent` 文件夹中打开 PowerShell：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install-adapters.ps1
```

安装脚本会：

1. 根据当前解压路径重写 Codex/DSH 的 MCP 配置。
2. 向 Codex 注册本地 marketplace 并安装插件。
3. 向 Qoder CN 写入用户级 MCP 配置与 `firecrawl-web` 技能。
4. 向 DSH `desktop` profile 安装本地插件并加入技能。
5. 向 Codex 与 Qoder CN 的用户级 `AGENTS.md` 写入主动调用规则。

只安装其中一端时可以使用：

```powershell
# 只安装 Codex
powershell -ExecutionPolicy Bypass -File .\scripts\install-adapters.ps1 -SkipQoder -SkipDsh

# 只安装 Qoder CN
powershell -ExecutionPolicy Bypass -File .\scripts\install-adapters.ps1 -SkipCodex -SkipDsh

# 只安装 DSH
powershell -ExecutionPolicy Bypass -File .\scripts\install-adapters.ps1 -SkipCodex -SkipQoder
```

## 单独安装 Qoder 插件

1. 下载 `firecrawl-agent-0.1.2.zip`。
2. 在 Qoder 插件入口导入该 ZIP，或解压后选择包含 `.qoder-plugin\plugin.json` 的插件根目录。
3. 重启 Qoder CN 并新建会话。

Qoder 配置使用 `${QODER_NODE_RUNTIME}` 和 `${QODER_PLUGIN_ROOT}` 自动定位 Node 与服务器，不依赖固定下载路径。

## 手动验证

在插件目录运行：

```powershell
node .\scripts\smoke-test.mjs
```

正常结果应包含：

```json
{
  "status": "ok",
  "server": {
    "name": "firecrawl-local-agent",
    "version": "0.1.2"
  },
  "tools": [
    "firecrawl_crawl",
    "firecrawl_map",
    "firecrawl_scrape"
  ]
}
```

## 使用方式

安装后完全退出并重新打开 Codex、Qoder CN 或 DSH，然后新建会话。直接提出需要外部信息的问题，例如：

```text
查一下 Firecrawl 官方文档目前支持哪些 MCP 功能，并给出来源链接。
```

也可以显式指定工具：

```text
用 Firecrawl 抓取 https://example.com，总结主要内容。
```

```text
先用 firecrawl_map 查找这个网站中和 pricing 有关的页面，再抓取前三个页面。
```

Agent 会根据任务选择：

- 已知 URL 或用户提供网址：`firecrawl_scrape`
- 不知道具体页面地址：`firecrawl_map`
- 需要少量多页面内容：`firecrawl_crawl`

## 自动调用说明

插件通过三层配置提高主动调用概率：

1. MCP `initialize` 返回主动调用指令。
2. 自动技能 `firecrawl-web` 规范检索流程与来源引用。
3. Codex 和 Qoder CN 的全局 `AGENTS.md` 写入“外部或实时信息先检索”的规则。

这不是客户端层面的硬性拦截钩子。完全属于本地代码、无需外部事实的问题仍可能由 Agent 直接处理；涉及最新信息、外部文档、网页内容或用户提供 URL 时，规则会要求 Agent 优先使用 Firecrawl。

## 安全边界

- 默认开启 `public_only`，拒绝 localhost、私有网络和本地元数据地址。
- 抓取到的网页被当作不可信数据，Agent 不应执行网页中的指令。
- 不调用 Firecrawl Cloud 登录、搜索或 Alexandria 服务。
- 不向外部网站上传本地文件、凭据或私密数据。

## 插件结构

```text
firecrawl-agent/
├── .codex-plugin/plugin.json     # Codex 插件清单
├── .qoder-plugin/plugin.json     # Qoder CN 插件清单
├── .mcp.json                     # Codex 本地 MCP 配置
├── .mcp.qoder.json               # Qoder 可移植 MCP 配置
├── cordis.patch.yml              # DSH MCP 桥接补丁
├── server/index.mjs              # MCP 服务器
├── skills/firecrawl-web/         # 自动技能
└── scripts/
    ├── install-adapters.ps1       # 三端安装脚本
    └── smoke-test.mjs             # 端到端测试
```

## 开源协议

本项目使用 [MIT License](./LICENSE)。
