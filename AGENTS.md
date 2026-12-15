# Agent 开发与远程测试规则

## 1. 核心原则

- 所有开发都在功能分支上进行；绝不直接在 `main`、`master` 或受保护分支上开发。
- 本地只做轻量测试；完整测试交给 GitHub Actions。
- 推送代码到 GitHub 进行完整测试；GitHub Actions 是完整测试结果的权威来源。
- 没有经 GitHub Actions 验证的结果，不得声称测试通过。

## 2. 分支管理

开始实现前，必须先拉取并同步远程最新代码；远程更新完成前不得开始编写或修改代码。

开发前：

1. 检查当前分支与工作区状态（`git status`、`git branch --show-current`）。有未提交的无关改动时先妥善处理，不要覆盖或丢弃。
2. 拉取远程更新并清理失效引用：`git fetch origin --prune`。
3. 更新基线分支：基线以仓库默认分支为准（本仓库为 `origin/master`，可用 `git symbolic-ref --short refs/remotes/origin/HEAD` 确认），将本地 `master` 快进到 `origin/master`。
4. 创建或切换到专用功能分支：
   - 当前在 `master` 或分离 HEAD 上：从最新 `origin/master` 创建功能分支。
   - 已在功能分支上：继续使用该分支，并先把最新 `origin/master` 合入或 rebase 到该分支，冲突在功能分支上解决。
5. 确认功能分支已包含最新远程基线后，才开始实现。

分支命名：`feature/<description>`、`fix/<description>`、`refactor/<description>`、`test/<description>`。

示例：

```shell
git fetch origin --prune
git switch master
git pull --ff-only origin master
git switch -c feature/user-authentication origin/master
```

已在功能分支上时：

```shell
git fetch origin --prune
git switch master
git pull --ff-only origin master
git switch feature/<description>
git merge origin/master        # 或 git rebase origin/master
```

已在功能分支上时继续使用该分支。

禁止：

- 直接提交到 `main` 或 `master`。
- 强制推送共享分支。
- 在功能分支的 GitHub Actions 运行通过前合并（见第 10 节）。
- 覆盖无关的用户改动。

## 3. 本地测试

本地测试保持轻量，尽量少占 CPU、内存和磁盘。允许：

- 格式检查
- ESLint 或等价 lint
- 类型检查
- 快速单元测试
- 静态分析
- 基础代码验证

示例（使用当前项目支持的命令）：`npm run lint`、`npm run typecheck`、`npm run test:unit -- --run`。

除非明确要求，不要在本地运行：完整生产构建、完整单元测试套件、集成测试、端到端测试、Playwright 浏览器测试、完整 Docker 构建、资源密集型测试套件。

没有轻量检查时不要自造替代方案，记录限制并依赖远程测试。

## 4. 通过 GitHub Actions 远程测试

所有完整测试都在 GitHub Actions 上运行。完成一个逻辑里程碑后：

1. 检查改动。
2. 运行本地轻量测试。
3. 检查 `git diff` 与 `git status`。
4. 提交改动。
5. 推送前确认已包含最新远程基线（`git fetch origin --prune`，落后于 `origin/master` 时先同步并重跑本地轻量检查），再推送功能分支。
6. 触发对应 workflow（或使用仓库自动的 push 触发）。
7. 等待远程 workflow 完成。
8. 获取并检查完整测试结果。

示例：

```shell
git add <relevant-files>
git commit -m "feat: implement user authentication"
git push -u origin HEAD
gh run list --branch "$(git branch --show-current)" --limit 5
```

若未自动触发：

```shell
gh workflow run remote-test.yml \
  --ref main \
  -f target_ref="$(git branch --show-current)"
```

使用仓库实际的 workflow 名称与输入。

## 5. 远程测试要求

GitHub Actions 执行项目现有的完整流水线，按项目配置包含适用的：依赖安装、完整单元测试、集成测试、类型检查、生产构建、端到端测试、浏览器测试、覆盖率生成。不要假定每个项目都有全部类型，以现有测试配置为准。

远程 workflow 必须测试 Agent 推送的确切 commit SHA。有产物时下载并检查：测试日志、JUnit 报告、覆盖率报告、Playwright HTML 报告、截图、执行轨迹。

## 6. 失败处理

GitHub Actions 失败时：

1. 获取 workflow 日志。
2. 定位失败的 job 与测试。
3. 判断原因属于应用代码、测试代码、依赖、CI 配置还是远程环境。
4. 修复根因。
5. 运行本地轻量检查。
6. 提交并推送修复。
7. 再次触发远程测试。
8. 等待新运行完成。

不要在不理解失败原因的情况下反复重试；基础设施故障可适当重试。绝不把失败或未完成的 workflow 报告为成功。

## 7. 测试完成标准

开发任务只有同时满足以下条件才算测试完成：功能分支已推送；GitHub Actions 已成功完成；被测试的 commit SHA 是最新的预期功能提交；所有必需 job 通过；没有必需测试被意外跳过。

任何必需检查失败则任务未完成；无法完成测试时明确报告原因。

## 8. 监控 GitHub Actions

用 `gh` 监控：

```shell
gh run list --branch "$(git branch --show-current)" --limit 5   # 列出运行
gh run view <RUN_ID>                                            # 查看某次运行
gh run view <RUN_ID> --log-failed                               # 查看失败日志
gh run watch <RUN_ID> --exit-status                             # 等待完成
gh run download <RUN_ID> --dir ./remote-test-results            # 下载产物
```

结果始终与确切的 commit SHA 关联。

## 9. 提交与推送

使用有意义的约定式提交信息：`feat:`、`fix:`、`refactor:`、`test:`、`docs:`、`chore:`。

定期推送功能分支，让远程测试尽早开始。不要推送无关文件、本地构建产物、密钥、凭据或临时测试数据。除非明确授权，不要强制推送。

## 10. 合并到 master 并删除分支

远程 workflow 对最新功能提交通过后，默认以合并功能分支到 `master` 并删除分支结束任务，绿灯后无需另行授权。

步骤：

1. 确认推送的确切 SHA 的运行为绿色（第 7 节）。
2. 从远程更新基线分支。
3. 合并功能分支到 `master`。
4. 推送 `master`。
5. 确认 `master` 的合并提交包含被测试的功能提交。
6. 删除本地功能分支。
7. 删除远程功能分支。
8. 切回 `master` 并拉取。

示例：

```shell
git fetch origin
git switch master
git pull --ff-only origin master
git merge --no-ff feature/<description>
git push origin master

git branch -d feature/<description>
git push origin --delete feature/<description>

git switch master
git pull --ff-only origin master
```

规则：

- 只有最新功能提交在 GitHub Actions 通过后才能合并；失败、取消、进行中或被取代的运行都不算绿色。
- 绝不通过强推 `master` 来合并。
- 合并冲突时在新功能分支上解决并重走远程测试周期，不直接在 `master` 上手工解决。
- 若合并引入了远程运行未覆盖的改动，推送合并提交并等待其 workflow 通过后再报告完成。
- 远程分支无法删除时要报告，不能静默留下一半工作。
- 同时记录 `master` 合并提交 SHA 与被测试的功能 SHA。

## 11. 最终回复

每个开发任务结束时报告：

1. 功能分支名称。
2. 实现的改动摘要。
3. 执行的本地轻量测试及结果。
4. GitHub Actions 运行 URL。
5. 被测试的 commit SHA。
6. 完整远程测试结果。
7. `master` 合并提交 SHA，以及功能分支（本地和远程）已删除的确认。
8. 任何剩余失败或限制。

清楚区分：本地测试通过、远程测试通过、远程测试失败、远程测试待定。

最终规则：代码在本地能跑并不意味着开发完成；必须由 GitHub Actions 完成完整验证，并在验证通过后合并到 `master` 并删除分支。
