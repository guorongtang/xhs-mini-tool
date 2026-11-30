# xhs-mini-tool-builder

把小红书「小工具」的想法变成可构建、校验和部署预览的离线 H5。支持 `quiz` 和 `image-card`。Node.js 22+ 即可运行，无需第三方依赖。

- [Skill 入口](SKILL.md)
- [安装到 Cola、加载与验证](references/cola-integration.md)
- [容器约束与规则来源](references/rules.md)
- [官方 Skill 模式](references/official-mode.md)
- [上传、预览和送审清单](references/upload-checklist.md)

可在本目录运行 `bash scripts/verify.sh`，或直接运行 `node scripts/self-check.mjs`。离线自检会生成、构建、严格校验和打包两套模板。运行 `node scripts/<命令>.mjs --help` 查看具体参数。

模板包含小红书容器 SDK 的适配代码，不包含任何账号配置、授权信息或官方 Skill。普通浏览器预览、严格静态检查和平台审核是三件不同的事。用于送审时要用上传页当期的官方 Skill 校验，并做模拟器与真机验证。
