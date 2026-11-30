# 用当期官方 Skill 复核

快速模式只运行本仓库的离线校验，报告保留 `officialValidation: not_run`。要运行当期官方流程，从小红书创作服务平台 → Builder Hub → 小工具 → 部署页的第一步取得**完整改写口令**。它提供规则包与操作指引，不是「让 Agent 帮我管理小工具」生成的账号授权。做本地官方审计不需要管理授权。

## 获取规则与留存证据

1. 使用当前页面生成的说明，确认下载 URL 为 HTTPS，主机属于 `xiaohongshu.com`、`xhscdn.com` 或其子域。如果有重定向，先核对目标仍属官方；不使用镜像、猜测链接或旧口令。
2. 下载到项目外的本地工作目录。查看归档条目，拒绝绝对路径、目录越界和符号链接，再解到隔离目录。`.skill` 可能是 ZIP。对规则包及其中的 `SKILL.md` 分别计算 SHA-256，记录版本、取用日期和来源类型。
3. 阅读包内 `SKILL.md` 和所引用的相关文件，按照它的要求对照[在线容器文档](https://miniapp-sandbox.xiaohongshu.com/minitool/doc)。上传页当期规范优先于本仓库快照。只执行读明白、与目标直接相关的命令。
4. 不把口令、下载地址、管理授权、浏览器会话、官方包、页面截图或本机绝对路径写入公开报告、代码包或 Git。对外保留版本、哈希、适用规则与结果即可。

## 1.11.1 基线实操

这里记录一次已实测的官方版本，**不是永远固定的命令**。先在构建器目录用本地 `build` 和 `validate --strict` 生成并检查候选 `dist/`，按当期官方模板要求复核入口、浏览器基线、离线资源引用和实际 API 行为。

1.11.1 附带的 `scripts/audit_artifact.py` 可分别审计构建目录与最终 ZIP。按以下顺序运行，前一项出错先修复再继续：

```bash
python3 "$OFFICIAL_SKILL_DIR/scripts/audit_artifact.py" "$MINITOOL_PROJECT/dist"
(cd "$MINITOOL_PROJECT/dist" && zip -X -r ../tool.official.zip . -x '*.DS_Store')
python3 "$OFFICIAL_SKILL_DIR/scripts/audit_artifact.py" "$MINITOOL_PROJECT/tool.official.zip"
node scripts/validate.mjs --project "$MINITOOL_PROJECT" --zip tool.official.zip --strict
```

`OFFICIAL_SKILL_DIR` 指解出的当期官方 Skill 根目录，`MINITOOL_PROJECT` 指小工具项目目录。官方包也可能提供 Node 版体积审计，按当前版本说明选择。官方脚本并非通用浏览器运行测试，不会穷尽判定 CSS、JS 语义或权限。保留本地包和官方流程包为不同文件，校验最终上传文件本身，避免错传旧包。

## 将验证状态分开记录

| 层 | 记录什么 |
| --- | --- |
| 本地严格校验 | 规则版本、错误/警告数、`dist/` 与实际 ZIP 的结果 |
| 当期官方审计 | Skill 版本、来源、哈希、目录与 ZIP 的审计结果，是否完成在线规范核对 |
| 平台部署预览 | 上传的 ZIP 哈希、平台解析与模拟器核心交互结果 |
| 真机验证 | 实际系统、客户端、测试的权限和原生能力；没有测试的标为未验证 |
| 审核与上架 | 只记录平台可见状态，不把已送审写成审核通过 |

没有当期口令或官方包无法获取、无法确认、无法运行时，标记 `not_run` 并注明原因。若官方审计确实运行失败，记录 `failed` 与具体输出。代码修复后重建并重新核查实际 ZIP。无需为审计安装第三方依赖，按当期 Skill 允许的方式运行。
