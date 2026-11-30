# 周末能量测试

这是一个离线答题小工具。完成 6 道题后会得到四种结果之一，并生成一张结果卡。支持的客户端可以将卡片存到相册，或把卡片与文案直接带入笔记编辑页。测评结果仅供娱乐。

## 从源码复现

在仓库根目录运行：

```bash
BUILDER='./xhs-mini-tool-builder/scripts'
TOOL='./examples/quiz-demo'
node "$BUILDER/build.mjs" --project "$TOOL"
node "$BUILDER/validate.mjs" --project "$TOOL" --strict
node "$BUILDER/pack.mjs" --project "$TOOL"
node "$BUILDER/validate.mjs" --project "$TOOL" --zip weekend-energy.zip --strict
node "$BUILDER/serve.mjs" --project "$TOOL" --port 4173
```

在普通浏览器走主流程，验证「慢活回血型」可依次选择 `C C C C C A`。相册写入和唤起笔记页需要小红书 App，不在普通浏览器里假装成功。构建出的 `dist/` 和 ZIP 均不入库。

## 送审记录

1. 已送审的 1.0.0 版本用上传页下载的官方 `minitool-zip-builder` 1.11.1 审计了产物目录与 ZIP，并补正了数字版本门槛、顶部按钮避让、启动就绪与空卡片拦截。
2. 创作服务平台返回部署成功。模拟器验证了答题、回退保留选项、Canvas 结果卡和重测。用户另行确认真机测试无问题，具体设备未记录。
3. 创作服务平台回执为「已提交审核」，最后核对状态为「审核中」。没有声称获批、上架或已在笔记里发布。

当前源码采用相同的规则基线，并可随着模板改进重新构建。重新构建的 ZIP 不是已送审文件的逐字节副本，改动后仍需重新执行当期官方校验与真机验证。
