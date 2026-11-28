"""Local model adapter for Ollama (handbook D2, ADR-19). Free to run; data stays on your own network.

Status: implemented against Ollama's documented /api/chat streaming format and tested with a simulated server.
It has NOT been verified against a real Ollama install or benchmarked on the owner's hardware.
"""
import ipaddress
import json
import socket
from urllib.parse import urlsplit

import httpx

from .assistant import AssistantCapabilities, AssistantFailure, AssistantRequest, Chunk


def validate_local_url(url: str) -> str:
    """Only loopback or private-network hosts, so listing data is never sent to the internet by mistake."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.username or parts.password \
            or parts.path not in ("", "/") or parts.query or parts.fragment:
        raise RuntimeError("OLLAMA_URL must be an origin such as http://127.0.0.1:11434")
    try:
        addresses = {info[4][0] for info in socket.getaddrinfo(parts.hostname, parts.port or 80, proto=socket.IPPROTO_TCP)}
    except socket.gaierror:
        raise RuntimeError(f"OLLAMA_URL host {parts.hostname} does not resolve") from None
    for address in addresses:
        ip = ipaddress.ip_address(address.split("%")[0])
        if not (ip.is_loopback or ip.is_private) or ip.is_unspecified:
            raise RuntimeError("OLLAMA_URL must point to this computer or your private network")
    return url.rstrip("/")


class OllamaProvider:
    def __init__(self, base_url: str, model: str, *, context_tokens: int = 8_192, transport=None, validate=True):
        if not model:
            raise RuntimeError("Set OLLAMA_MODEL to a model you have pulled, for example with `ollama pull <model>`")
        self.base_url = validate_local_url(base_url) if validate else base_url.rstrip("/")
        self.model = model
        self.transport = transport
        self.capabilities = AssistantCapabilities(
            id="ollama", model=model, label=f"Local model · {model} (Ollama)", streaming=True,
            vision=False, structured_output=False, tools=False, context_tokens=context_tokens, cloud=False)

    async def stream(self, request: AssistantRequest):
        body = {"model": self.model, "stream": True,
                "messages": [{"role": "system", "content": request.system}, *request.messages],
                "options": {"num_predict": request.max_output_tokens, "num_ctx": self.capabilities.context_tokens}}
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(10, read=120), transport=self.transport,
                                         trust_env=False) as client:
                async with client.stream("POST", f"{self.base_url}/api/chat", json=body) as response:
                    if response.status_code == 404:
                        raise AssistantFailure("model_not_found", f"Ollama has no model named {self.model}; run `ollama pull {self.model}`")
                    if response.status_code >= 400:
                        raise AssistantFailure("provider_error", f"Ollama returned HTTP {response.status_code}")
                    async for line in response.aiter_lines():
                        if not line.strip():
                            continue
                        try:
                            data = json.loads(line)
                        except ValueError:
                            raise AssistantFailure("provider_error", "Ollama sent an unreadable response") from None
                        if data.get("error"):
                            raise AssistantFailure("provider_error", "Ollama reported an error")
                        text = (data.get("message") or {}).get("content") or ""
                        if text:
                            yield Chunk(text=text)
                        if data.get("done"):
                            yield Chunk(input_tokens=data.get("prompt_eval_count"), output_tokens=data.get("eval_count"))
                            return
        except httpx.ConnectError:
            raise AssistantFailure("assistant_unavailable", "Ollama is not running at the configured address") from None
        except httpx.TimeoutException:
            raise AssistantFailure("provider_timeout", "Ollama did not respond in time") from None
        raise AssistantFailure("provider_error", "Ollama ended the reply early")
