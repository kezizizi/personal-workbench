"""国内模型网关直连：玻尔网关经本机代理会被中途断开（实测 SSL EOF），必须绕过代理。"""
import os
import sys
import unittest
import urllib.request
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("WORKBENCH_MODE", "test")

import onboarding  # noqa: E402


def proxies(opener):
    """直连时没有生效的代理表（空的 ProxyHandler 不会挂进 opener）。"""
    for handler in opener.handlers:
        if isinstance(handler, urllib.request.ProxyHandler):
            return handler.proxies
    return {}


class ProviderProxyTests(unittest.TestCase):
    def test_bohrium_gateway_bypasses_system_proxy(self):
        for url in ("https://open.bohrium.com/openapi/model-gateway/v1/chat/completions",
                    "https://openapi.dp.tech/openapi/v1/models"):
            self.assertEqual(proxies(onboarding.provider_opener(url)), {}, url)

    def test_loopback_still_bypasses_proxy(self):
        self.assertEqual(proxies(onboarding.provider_opener("http://127.0.0.1:11434/v1")), {})

    def test_other_providers_keep_system_proxy(self):
        with patch.object(urllib.request, "getproxies", return_value={"https": "http://127.0.0.1:7897"}):
            self.assertNotEqual(proxies(onboarding.provider_opener("https://api.openai.com/v1/chat/completions")), {})

    def test_lookalike_host_is_not_direct(self):
        with patch.object(urllib.request, "getproxies", return_value={"https": "http://127.0.0.1:7897"}):
            self.assertNotEqual(proxies(onboarding.provider_opener("https://open.bohrium.com.evil.example/v1")), {})


if __name__ == "__main__":
    unittest.main()
