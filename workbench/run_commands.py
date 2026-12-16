"""内置执行器的命令构造辅助（纯函数）：TOML 字面量与 MCP 配置。"""
import json
from typing import Any, Dict, List


def _toml(value: str) -> str:
    """TOML 字面量：优先用单引号（Windows 路径不用转义），含单引号或换行时退回带转义的字符串。"""
    if "'" not in value and "\n" not in value and "\r" not in value:
        return f"'{value}'"
    return json.dumps(value, ensure_ascii=False)


def codex_mcp_overrides(spec: Dict[str, Any]) -> List[str]:
    """`-c mcp_servers.workbench.*` 覆盖项：只作用于本次进程，不改 config.toml。"""
    env = ",".join(f"{key}={_toml(str(value))}" for key, value in spec["env"].items())
    args = ",".join(_toml(str(item)) for item in spec["args"])
    prefix = "mcp_servers.workbench"
    return ["-c", f"{prefix}.command={_toml(str(spec['command']))}", "-c", f"{prefix}.args=[{args}]",
            "-c", f"{prefix}.env={{{env}}}"]


def claude_mcp_config(spec: Dict[str, Any]) -> Dict[str, Any]:
    return {"mcpServers": {"workbench": {"command": spec["command"], "args": list(spec["args"]),
                                         "env": dict(spec["env"])}}}
