# {{TITLE}}

模板 `{{TEMPLATE}}` · 标识 `{{SLUG}}` · 生成日期 `{{DATE}}` · 本地规则 `{{RULES_VERSION}}`

这是小红书「小工具」的离线 H5。所有资源随包提供，页面不主动联网。平台允许时，可保存本工具生成的图片到相册，或把图片与文案带入笔记发布页。打开发布页不等于笔记已发布。

## 构建和预览

先进入 `xhs-mini-tool-builder` Skill 目录，再把下面的 `TOOL_DIR` 换成此项目目录。`TOOL_DIR` 可以是相对路径。

```bash
TOOL_DIR='../my-mini-tool'
node scripts/build.mjs --project "$TOOL_DIR"
node scripts/validate.mjs --project "$TOOL_DIR" --strict --json --out "$TOOL_DIR/validation-report.json"
node scripts/pack.mjs --project "$TOOL_DIR"
node scripts/validate.mjs --project "$TOOL_DIR" --zip '{{SLUG}}.zip' --strict
node scripts/serve.mjs --project "$TOOL_DIR" --port 4173
```

用本机浏览器打开 `http://localhost:4173` 查看主流程。普通浏览器通常没有小红书注入的 `window.xhs`，所以会给出相册、发笔记的降级提示。静态校验和本地浏览器均不能代替平台模拟器、Android 和 iOS 真机预览。

## 提审物料

```bash
node scripts/materials.mjs icon --out "$TOOL_DIR/assets-submit/icon.png" --color '{{BRAND}}'
node scripts/materials.mjs cover --in './preview.png' --out "$TOOL_DIR/assets-submit/cover.png"
node scripts/materials.mjs check --project "$TOOL_DIR"
```

把 `preview.png` 换成本工具的实际界面截图，避免收进环境、账号或调试信息。图标、封面和报告放在代码 ZIP 外。ZIP 顶层应直接看到 `index.html`。

## 官方校验和提审

在创作服务平台进入「Builder Hub → 小工具」，用上传页的当期完整改写口令获取官方 Skill，按它重新审计和打包。模拟器及真机分别走完核心交互，核验顶部按钮避让、系统相册实际写入，以及笔记编辑页正确带入图片和文案。再检查当前页面上的物料规格、权限与审核要求。

此模板不带官方审计回执，也不代表已上传、已送审或已通过审核。`validation-report.json` 仅记录本地检查。
