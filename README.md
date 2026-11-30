# 小红书小工具构建器

`xhs-mini-tool-builder` 是一个面向 Cola Agent 的 Skill，也可以独立用命令行运行。它从答题或图片卡片模板生成离线 H5，检查容器规则与包体，打出可用于创作服务平台部署预览的 ZIP。脚本使用 Node.js 22+，无需安装 npm 依赖。

它面向 Builder Hub 的「小工具」，不是小红书小程序、小组件或通用建站工具。页面资源随包交付，不依赖外部 API。构建器不能代替小红书平台审核，也不自动发布笔记。

## 在 Cola 安装和使用

在下载或克隆得到的仓库根目录执行。将 `<accountKey>` 换成当前要使用的 Cola 账号目录名。安装器只操作明确指定的已有账号。

```bash
node xhs-mini-tool-builder/scripts/install-cola.mjs status --account '<accountKey>'
node xhs-mini-tool-builder/scripts/install-cola.mjs install --account '<accountKey>'
# 已装旧版时使用 update，安装新内容前保留旧版本备份
node xhs-mini-tool-builder/scripts/install-cola.mjs update --account '<accountKey>'
```

账号级 Skill 的目录为 `<Cola 数据目录>/accounts/<accountKey>/skills/xhs-mini-tool-builder/`。如使用非默认数据目录，给安装器传 `--data-dir '<Cola 数据目录>'`。安装或更新后，新开一个 Cola 会话验证：

> 帮我做一个小红书小工具，用 6 道题测出周末能量类型，结果做成一张能保存的卡片。

Cola 将 Skill 的名称和描述放进候选目录，具体自然语言是否命中由当前模型决定。想明确选用时，可以输入 `/xhs-mini-tool-builder 帮我做一个小红书小工具`。[安装、加载和验证细节](xhs-mini-tool-builder/references/cola-integration.md)

## 用命令行构建

以下命令从仓库根目录执行。`quiz` 可换成 `image-card`。改题目或卡片内容时，只编辑生成项目的 `src/`。

```bash
BUILDER='./xhs-mini-tool-builder/scripts'
TOOL='./outputs/my-quiz'

node "$BUILDER/scaffold.mjs" --template quiz --out "$TOOL" --title '周末能量测试' --slug my-quiz
node "$BUILDER/build.mjs" --project "$TOOL"
node "$BUILDER/validate.mjs" --project "$TOOL" --strict
node "$BUILDER/pack.mjs" --project "$TOOL"
node "$BUILDER/validate.mjs" --project "$TOOL" --zip my-quiz.zip --strict
node "$BUILDER/serve.mjs" --project "$TOOL" --port 4173
```

ZIP 顶层直接包含 `index.html`。提交图标、封面等用 `materials.mjs` 准备，和代码 ZIP 分开。`bash xhs-mini-tool-builder/scripts/verify.sh` 可在不联网的情况下跑两套模板与校验负例。浏览器预览只验证页面流程，平台接口仍需在创作服务平台模拟器和 App 真机上验证。

## 官方模式和示例

本地规则以小红书官方 Skill `minitool-zip-builder` 1.11.1、当期上传表单与公开容器文档为对照。保留了包体预算、离线资源和容器 API 约束，但本地静态检查并不生成官方回执。用于送审时，应从上传页取**当期完整改写口令**，按新下载的官方 Skill 再审计、适配和打包。[官方模式](xhs-mini-tool-builder/references/official-mode.md) · [小红书容器能力清单](https://miniapp-sandbox.xiaohongshu.com/minitool/doc)

[「周末能量测试」](examples/quiz-demo/README.md)是一个 6 题、4 种结果的示例。它的 1.0.0 发布包曾按官方 Skill 1.11.1 通过本地审计，在创作服务平台部署，并走完模拟器流程与用户真机复验后提交审核。最后一次核对时显示「审核中」，不代表已过审或上架。仓库只保留可重建的示例源码和去标识的流程记录，不分发旧代码包、账号数据、平台口令或临时截图。

## 目录

| 目录 | 用途 |
| --- | --- |
| `xhs-mini-tool-builder/` | Cola 入口、安装和本地构建脚本 |
| `xhs-mini-tool-builder/templates/` | 答题和图片卡片模板 |
| `xhs-mini-tool-builder/references/` | 容器约束、官方审计、提审与 Cola 用法 |
| `examples/quiz-demo/` | 可重新构建的「周末能量测试」 |
