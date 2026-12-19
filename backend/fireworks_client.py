"""Minimal Fireworks (Nexus) chat-completions client.

The API key is read from the server environment (FIREWORKS_API_KEY) and is
never returned to clients or written to logs.
"""

from __future__ import annotations

import asyncio
import os

import httpx

DEFAULT_BASE_URL = "https://api.fireworks.ai/inference/v1"
DEFAULT_MODEL = "auto"
# `auto` may route to a reasoning model; reasoning tokens count against
# max_tokens, so leave headroom or content comes back empty.
DEFAULT_MAX_TOKENS = 16384


class FireworksError(RuntimeError):
    """Raised when the Fireworks API cannot produce a usable response."""


class FireworksClient:
    def __init__(
        self,
        api_key: str | None = None,
        model: str | None = None,
        base_url: str | None = None,
        timeout: float = 45.0,
        transport: httpx.AsyncBaseHTTPTransport | None = None,
    ) -> None:
        self.api_key = (api_key if api_key is not None else os.getenv("FIREWORKS_API_KEY", "")).strip()
        self.model = (model or os.getenv("FIREWORKS_MODEL") or DEFAULT_MODEL).strip()
        self.base_url = (base_url or os.getenv("FIREWORKS_BASE_URL") or DEFAULT_BASE_URL).rstrip("/")
        try:
            self.max_tokens = int(os.getenv("FIREWORKS_MAX_TOKENS", str(DEFAULT_MAX_TOKENS)))
        except ValueError:
            self.max_tokens = DEFAULT_MAX_TOKENS
        self.timeout = timeout
        self.transport = transport

    @property
    def configured(self) -> bool:
        return bool(self.api_key)

    async def complete_json(self, system_prompt: str, user_prompt: str) -> str:
        if not self.configured:
            raise FireworksError("FIREWORKS_API_KEY is not set on the server")

        url = f"{self.base_url}/chat/completions"
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": 0,
            "max_tokens": self.max_tokens,
            "response_format": {"type": "json_object"},
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

        last_error: Exception | None = None
        for attempt in range(2):
            try:
                client_kwargs: dict = {"timeout": self.timeout}
                if self.transport is not None:
                    client_kwargs["transport"] = self.transport
                async with httpx.AsyncClient(**client_kwargs) as client:
                    response = await client.post(url, json=payload, headers=headers)
                if response.status_code >= 400:
                    detail = response.text[:300].replace("\n", " ")
                    raise FireworksError(f"Fireworks API returned HTTP {response.status_code}: {detail}")
                data = response.json()
                choices = data.get("choices") or []
                if not choices:
                    raise FireworksError("Fireworks API returned no choices")
                message = choices[0].get("message") or {}
                content = message.get("content")
                if isinstance(content, list):
                    content = "".join(
                        part.get("text", "") if isinstance(part, dict) else str(part)
                        for part in content
                    )
                if not isinstance(content, str) or not content.strip():
                    raise FireworksError("Fireworks API returned empty content")
                return content
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_error = FireworksError(f"Fireworks request failed: {type(exc).__name__}")
            except FireworksError as exc:
                last_error = exc
                # Retry once on rate limits / server errors only.
                if "HTTP 429" not in str(exc) and "HTTP 5" not in str(exc):
                    break
            if attempt == 0:
                await asyncio.sleep(0.5)

        raise last_error or FireworksError("Fireworks request failed")
