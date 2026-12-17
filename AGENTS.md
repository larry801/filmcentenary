# Agent 开发与远程测试规则

## 1. 原则

- 只在功能分支开发，绝不直接提交或推送 `master`。
- 本地只跑轻量检查；完整测试由 GitHub Actions 完成，这是唯一权威。
- 没有针对确切 commit SHA 的绿灯，不得声称测试通过。
- 纯文档改动（`*.md` 等）不必跑 CI：提交信息里写 `[skip ci]` 跳过远程运行，并说明这是有意跳过，而不是测试通过。

## 2. 分支

```shell
git status                      # 有未提交的无关改动先处理，不要覆盖或丢弃
git fetch origin --prune
git switch master && git pull --ff-only origin master
git switch -c feature/<description> origin/master
```

已在功能分支上时，先 `git merge origin/master`，冲突在该分支解决。

前缀只能是 `feature/`、`fix/`、`refactor/`、`test/`、`perf/`（`ci.yml` 只对这些推送触发）。禁止提交到 `master`、强制推送共享分支、覆盖用户无关改动。

## 3. 本地轻量检查

- `yarn tsc --noEmit` — 类型检查
- `yarn ie:tokens:check` / `yarn ie:contrast` / `yarn ie:table:check`
- `yarn test --ci <单个测试文件>`

不跑完整构建、完整单测、集成/e2e/Playwright、Docker 构建。没有轻量检查就记录限制，依赖远程。

纯文档改动（`*.md` 等）不跑上述轻量检查，人工核对 diff 即可。

## 4. 远程测试

```shell
git add <files> && git commit -m "feat: ..."
git push -u origin HEAD
gh run list --branch "$(git branch --show-current)" --limit 5
gh run watch <RUN_ID> --exit-status
```

推送前确认已含最新 `origin/master`。必须等到确切 SHA 的全部必需 job 通过。失败用 `gh run view <RUN_ID> --log-failed` 查根因再修复，不理解原因不重试；基础设施故障可重试。

纯文档改动（`*.md` 等，且未触碰代码或配置）不跑 CI：在提交信息（主题或正文）里写 `[skip ci]` 跳过推送触发的工作流，最终回复标注「文档改动，按规则未跑 CI」，不要写成「远程通过」。若改动同时包含代码，则照常跑 CI。

## 5. 合并

确切 SHA 绿灯后直接合并并删分支，无需另行授权：

```shell
git fetch origin && git switch master && git pull --ff-only origin master
git merge --no-ff feature/<description> && git push origin master
git branch -d feature/<description> && git push origin --delete feature/<description>
```

失败、取消、进行中或被取代的运行都不算绿灯。冲突回功能分支解决并重走远程测试。远程分支删不掉必须报告。记录 master 合并 SHA 与被测功能 SHA。

纯文档改动不适用「必须绿灯」：确认 diff 只含文档后可直接合并，并在回复里说明「未跑 CI」。一旦 diff 里混入代码、脚本或配置，就要恢复完整远程测试。

## 6. 最终回复

报告：分支名；改动摘要；本地检查结果；CI 运行 URL；被测 SHA；远程结果；master 合并 SHA 与本地/远程分支已删除；剩余失败或限制。区分「本地通过」「远程通过」「远程失败」「远程待定」；纯文档改动报告「文档改动，按规则未跑 CI」。
