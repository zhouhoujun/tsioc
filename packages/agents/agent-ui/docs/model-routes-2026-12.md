# 模型配置入库与 Model Route 使用说明（2026-12）

## 存储优先级

1. **数据库为主**：`~/.tsdi-agent/agent.db` 的 `agent_model_config` 表（`key = model`）保存非密钥模型配置：
   - provider / model / baseUrl / headers / timeout
   - `profiles`（模型 profile）
   - `routes`（命名模型路由）
   - `route`（当前显式选中的路由）
   - `complexityRouting` / `complexityThresholds`
2. **settings.json 次之**：仍作为可读回退和备份。首次启动 DB 为空时，会把 settings.json 的 `model` 段写入 DB；之后每次切换模型/路由都会先写 settings.json（同时把 API key 移入 credential store），再写 DB。
3. **API key 不进入 DB**：`apiKey` 仍由 CLI credential store 管理；DB 只保存非密钥配置。启动时用 settings.json/credential store 恢复的 key 合并到 DB 配置上。
4. **显式 CLI 参数优先**：`--model` / `--provider` 设置了 `explicitModel` 时不会被 DB 配置覆盖，也不会反向改写 DB。

## 切换模型（Model）

在 TUI 或 Web 控制台都可以使用同一组命令：

```text
/model
```

打开模型提供方菜单。第一项是 **Model routes**，其余是 provider；进入 provider 后选择实时模型目录中的模型。

```text
/model deepseek-v4-pro
/model deepseek/deepseek-v4-pro
/model fast
```

- `/model <profile>` 选择已配置的 profile（如 `fast` / `strong`）。
- `/model <provider>/<model>` 或 `/model <model>` 直接选择具体模型。
- 选择具体模型会清除当前显式 route，避免旧 route 继续覆盖新模型。
- `/fast`、`/model once <profile>` 等原有用法保持不变。

## 切换模型路由（Model Route）

路由与模型分开选择，路由只描述“什么条件下用哪个 profile/模型”：

```text
/model route
```

打开路由选择器，列出：

```text
auto        自动 · 复杂度路由
heavy       命名路由
cheap       命名路由
```

```text
/model route heavy
```

直接切换到命名路由。显式路由优先于 `when` 条件匹配；适合临时强制使用某个路由。

```text
/model route auto
```

清除显式路由，回到现有 `complexityRouting`（fast/balanced/strong）自动路由。

## 配置模型路由

不编辑 JSON 也可以增删路由：

```text
/model route add heavy strong
/model route add cheap deepseek/deepseek-v4-flash
/model route add cheap deepseek-v4-flash
/model route add review openai/gpt-4.1
/model route remove cheap
```

目标参数规则：

- 如果在 `profiles` 中存在同名 profile：`add <name> <profile>`
- 如果包含 `/`：`add <name> <provider>/<model>`
- 否则：`add <name> <model>`，使用当前 provider

对应 RPC：

- `model.route.list`
- `model.route.activate` (`name`)
- `model.route.save` (`name`, `profile` 或 `provider`/`model`, 可选 `when`)
- `model.route.remove` (`name`)

## 高级配置：JSON / DB 直接写入

settings.json（或 DB 的 `model` 值）支持：

```json
{
  "model": {
    "provider": "deepseek",
    "model": "deepseek-v4-flash",
    "profiles": {
      "fast": { "provider": "deepseek", "model": "deepseek-v4-flash" },
      "strong": { "provider": "deepseek", "model": "deepseek-v4-pro" }
    },
    "routes": [
      {
        "name": "heavy",
        "profile": "strong"
      },
      {
        "name": "cheap",
        "provider": "deepseek",
        "model": "deepseek-v4-flash"
      },
      {
        "name": "architecture-review",
        "profile": "strong",
        "when": { "containsAny": ["架构", "architecture"] }
      }
    ]
  }
}
```

`when` 支持：

- `complexity`: `simple` / `moderate` / `complex`（可数组）
- `inputPattern`: 正则（不区分大小写）
- `containsAny`: 关键词数组
- `minInputLength` / `maxInputLength`
- `falsifyRateGt`: 高失败率轨迹阈值

自动模式下按 `routes` 的 `when` 匹配；显式 `/model route <name>` 会跳过 `when`，直接使用该路由的目标。`/model route auto` 回到复杂度路由。

## 重启与恢复

- 重启后优先读取 DB 的 `model` 行；如果 DB 没有行，才使用 settings.json 并播种 DB。
- `settings.json` 始终作为可读备份；即使 DB 写入失败，下一次启动仍可从 settings.json 恢复并重新播种。
- 已选中的 route 也保存在 DB/settings 的 `model.route` 中；显式 CLI `--model` 仍优先。
