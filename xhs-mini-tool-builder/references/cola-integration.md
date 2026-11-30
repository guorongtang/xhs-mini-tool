# Cola 安装与触发

从仓库根目录运行以下命令，先把 `ACCOUNT_DIRECTORY` 换成当前 Cola 账号在数据根目录 `accounts/` 下的**目录名**。它不是账号用户名、手机号或小红书账号。如果有多个目录，先在 Cola 中确认要用的账号，不要猜。

```bash
node xhs-mini-tool-builder/scripts/install-cola.mjs install --account ACCOUNT_DIRECTORY
node xhs-mini-tool-builder/scripts/install-cola.mjs status --account ACCOUNT_DIRECTORY
node xhs-mini-tool-builder/scripts/install-cola.mjs update --account ACCOUNT_DIRECTORY
```

脚本默认读取 `COLA_DATA_DIR`，未设置时用 `~/.cola`。使用中国版、开发版或迁移过的数据目录时，追加 `--data-dir` 指向实际目录。例如 `--data-dir ~/.cola-cn`。脚本不会自动登录、联网、安装依赖或修改 Cola 应用。

也可将整个 `xhs-mini-tool-builder/` 手动复制到 `accounts/ACCOUNT_DIRECTORY/skills/`。目标目录第一层必须有 `SKILL.md`，同级保留 `scripts/`、`references/`、`templates/`。更新器会保留旧副本至该账号的隐藏更新目录，不把它放在 Skill 扫描根内。

## 使用

在 Cola 的 Skill 列表确认该 Skill 对模型开放，打开新会话后输入：

> 帮我做一个小红书小工具：用三道题测学习风格，出一张结果卡。用纯离线快速模式，在当前工作区的 learning-style 子目录生成。

如需显式调用，可改用：

```text
/xhs-mini-tool-builder 帮我做一个三题测评，出一张结果卡。
```

Cola 按**账号安装目录 → 设备资源 Skill → 外部共享 Skill**的顺序发现，名称冲突时用最先加载的副本。外部共享目录通常是 `~/.agents/skills`。以账号目录安装可避免同名共享副本覆盖本 Skill，不需要发布到 Skill Hub。

`name` 与目录名一致，采用小写连字符标识。`description` 非空且包含实际的中文发问方式。`disable-model-invocation: false` 与 `user-invocable: true` 分别支持模型读取和显式调用。Cola 将可见的名称、描述、位置放入模型上下文，模型判断请求匹配后才读取 `SKILL.md`。这是语义选择，不是固定关键词规则。用户设置或 Skill 上下文预算也会影响模型可见性。自然语言没有选中时，检查应用内开关、是否有同名副本，并尝试显式调用。

## 验证边界

- `status` 核对安装内容，不等于 Cola 已发现或模型已选择。应用内 Skill 列表用来确认发现和启用状态。
- 本地构建可由 `bash xhs-mini-tool-builder/scripts/verify.sh` 检查，不需要模型、网络或小红书账号。
- 隔离的本地加载验证可以确认文档被发现、描述进入模型可见的列表、显式调用能展开，以及 Markdown 中的脚本可离线运行。若用桩替代模型的选择，应如实记录，不宣称验证过真实模型的触发率。日常在 Cola 中发自然语言消息时，是否消耗模型用量取决于所用模型和配置。

本次在 macOS 的 Cola 2.0.0 隔离账户内通过了安装、更新和真实运行时发现检查。关闭再开启本 Skill 时，运行时的模型可见列表计数相应减少再恢复一项。显式调用的改写与文档展开已验证。自然语言选择用测试桩代替模型，从安装目录完成脚手架、构建、严格校验与打包，未调用付费模型或上传产物。
