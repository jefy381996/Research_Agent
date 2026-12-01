"""One interface to several model providers.

Which provider answers is a single environment variable, so swapping Groq for
Gemini or Claude is a deployment change and not a code change. Groq is the
default because it is the cheapest way to run an agent that calls tools.

    LLM_PROVIDER = groq | openai | gemini | anthropic      (default groq)
    LLM_MODEL    = a model id for that provider            (optional)
    GROQ_API_KEY / OPENAI_API_KEY / GEMINI_API_KEY / ANTHROPIC_API_KEY

Every provider is normalised to one shape, so the agent never has to know
which one it is talking to:

    reply = chat(messages, tools) -> {"text", "tool_calls", "usage", "model"}
"""

from __future__ import annotations

import json
import os
import time
from typing import Any

import requests

# How long one call to the model may take, and how many times it is worth
# asking again. These were 120 seconds and five attempts, with a rate-limit
# wait of up to forty-five seconds between them - which on a free tier,
# where being rate limited is the normal case rather than the exception,
# is up to three minutes of waiting inside a single round of an agent that
# is allowed eight rounds. That is where "it takes minutes" came from.
# Both are environment variables so a paid key can raise them again.
TIMEOUT = float(os.environ.get("LLM_TIMEOUT", "45"))
MAX_RETRIES = int(os.environ.get("LLM_RETRIES", "3"))
# The longest it is worth sleeping when the provider says "not so fast".
RATE_WAIT_MAX = float(os.environ.get("LLM_RATE_WAIT", "8"))
# How much the model may write in one round. Generation time is roughly
# proportional to this, and an answer of four thousand tokens is not an
# answer anybody reads - it was four times what the longest real one needs.
MAX_TOKENS = int(os.environ.get("LLM_MAX_TOKENS", "1500"))

PROVIDERS = {
    "groq": {
        "url": "https://api.groq.com/openai/v1/chat/completions",
        "key_env": "GROQ_API_KEY",
        "default_model": "openai/gpt-oss-120b",
        "style": "openai",
    },
    "openai": {
        "url": "https://api.openai.com/v1/chat/completions",
        "key_env": "OPENAI_API_KEY",
        # gpt-4o-mini, which this defaulted to, is retired - the provider's
        # own price list marks it deprecated along with gpt-4o, gpt-4.1, the
        # whole gpt-5 family and o3. Somebody setting LLM_PROVIDER=openai and
        # a key, which is what the deploy notes tell them to do, would have
        # got a dead model and no clue why.
        # terra is the middle tier: a dollar per million tokens in, five out.
        # Below it is "gpt-6-luna" at a tenth of that, which is worth trying
        # once the agent is working - this is the one that is least likely to
        # fumble a tool call, and the application being unreliable is the
        # problem being solved here.
        "default_model": "gpt-6.1-terra",
        "style": "openai",
    },
    "anthropic": {
        "url": "https://api.anthropic.com/v1/messages",
        "key_env": "ANTHROPIC_API_KEY",
        "default_model": "claude-sonnet-5-5",
        "style": "anthropic",
    },
    "gemini": {
        "url": ("https://generativelanguage.googleapis.com/v1beta/models/"
                "{model}:generateContent"),
        "key_env": "GEMINI_API_KEY",
        "default_model": "gemini-2.5-flash",
        "style": "gemini",
    },
}


class LLMUnavailable(RuntimeError):
    """No provider is configured, or the one configured will not answer."""


def provider_name() -> str:
    return (os.environ.get("LLM_PROVIDER") or "groq").strip().lower()


def model_name() -> str:
    spec = PROVIDERS.get(provider_name()) or PROVIDERS["groq"]
    return (os.environ.get("LLM_MODEL") or spec["default_model"]).strip()


def configured() -> bool:
    spec = PROVIDERS.get(provider_name())
    return bool(spec and os.environ.get(spec["key_env"], "").strip())


def status() -> dict:
    spec = PROVIDERS.get(provider_name())
    return {
        "provider": provider_name(),
        "model": model_name(),
        "configured": configured(),
        "key_variable": spec["key_env"] if spec else None,
        "providers": sorted(PROVIDERS),
    }


def chat(messages: list[dict], tools: list[dict] | None = None,
         temperature: float = 0.0, max_tokens: int = MAX_TOKENS) -> dict:
    """One turn. Returns text, any tool calls, and what it cost."""
    name = provider_name()
    spec = PROVIDERS.get(name)
    if not spec:
        raise LLMUnavailable(f"unknown provider {name!r}; "
                             f"choose one of {sorted(PROVIDERS)}")
    key = os.environ.get(spec["key_env"], "").strip()
    if not key:
        raise LLMUnavailable(
            f"{spec['key_env']} is not set, so the agent cannot think. "
            f"Set it on the server, or set LLM_PROVIDER to one that is.")

    style = spec["style"]
    builder = {"openai": _openai, "anthropic": _anthropic, "gemini": _gemini}[style]
    url, headers, body = builder(spec, key, messages, tools, temperature, max_tokens)

    last = ""
    # The name swap below is worth exactly one attempt. Without this it can
    # swap back on the next failure and spend every retry arguing with
    # itself about what the parameter is called.
    renamed = False
    unreasoned = False
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            response = requests.post(url, headers=headers, json=body, timeout=TIMEOUT)
        except requests.RequestException as exc:
            last = f"{type(exc).__name__}: {exc}"
        else:
            if response.status_code == 200:
                return {"openai": _read_openai, "anthropic": _read_anthropic,
                        "gemini": _read_gemini}[style](response.json())
            last = f"HTTP {response.status_code}: {response.text[:220]}"
            # "Unsupported parameter: 'max_tokens' ... use 'max_completion_
            # tokens'", or the reverse from a provider that wants the old
            # name. Swap, remember it for the rest of the run, and try again
            # rather than handing the reader a 400.
            if (response.status_code == 400 and style == "openai"
                    and not renamed):
                renamed = _swap_token_param(name, body, response.text)
                if renamed:
                    continue
            # And a provider that has never heard of reasoning_effort. Drop
            # it and try again rather than handing the reader a 400.
            if (response.status_code == 400 and style == "openai"
                    and not unreasoned):
                unreasoned = _drop_reasoning(name, body, response.text)
                if unreasoned:
                    continue
            if response.status_code == 429:
                wait = float(response.headers.get("retry-after") or 2 * attempt)
                time.sleep(min(wait, RATE_WAIT_MAX))
                continue
            if response.status_code == 413:
                detail = ""
                try:
                    detail = response.json()["error"]["message"]
                except Exception:
                    pass
                if "tokens per minute" in detail or "TPM" in detail:
                    raise LLMUnavailable(
                        "The provider's per-minute token allowance is too small "
                        "to run an agent. " + detail.split("Need more tokens")[0].strip()
                        + " A tool-calling agent re-reads the whole conversation "
                          "every round, so it needs several thousand tokens per "
                          "question. Raise the limit on the provider, or set "
                          "LLM_PROVIDER to one with room.")
                raise LLMUnavailable(
                    "the conversation grew past what this model can read at once. "
                    "Ask something narrower, or set LLM_MODEL to one with a "
                    "bigger context. " + detail[:200])
            if response.status_code < 500:
                raise LLMUnavailable(last)
        if attempt < MAX_RETRIES:
            time.sleep(1.5 * attempt)
    if "rate limit" in last.lower() or "429" in last:
        raise LLMUnavailable(
            "the model provider is rate limiting this key. On Groq's free tier "
            "that happens quickly; wait a minute, or add billing, or point "
            "LLM_PROVIDER at another provider.")
    raise LLMUnavailable(f"the model did not answer after {MAX_RETRIES} attempts. {last}")


def _drop_reasoning(name: str, body: dict, said: str) -> bool:
    """A provider that does not know this parameter. Stop sending it."""
    if "reasoning_effort" not in (said or "").lower():
        return False
    if "reasoning_effort" not in body:
        return False
    _REASONING[name] = False
    body.pop("reasoning_effort", None)
    return True


def _swap_token_param(name: str, body: dict, said: str) -> bool:
    """The provider objected to whichever name was used. Use the other one."""
    text = (said or "").lower()
    if "max_tokens" not in text and "max_completion_tokens" not in text:
        return False
    was = _token_param(name)
    now = "max_tokens" if was == "max_completion_tokens" else "max_completion_tokens"
    if was not in body:
        return False
    _TOKEN_PARAM[name] = now
    body[now] = body.pop(was)
    return True


# ── request shapes ─────────────────────────────────────────────────────────

# What the newer models call the ceiling on their own reply. OpenAI renamed
# "max_tokens" to "max_completion_tokens" and the newer models refuse the old
# name outright - a 400 saying so, on every request, which reads in the
# application as the agent being unable to answer. Groq serves the same API
# shape and still wants the old name, so this cannot simply be swapped: it is
# remembered per provider, and corrected the first time a provider objects.
_TOKEN_PARAM: dict[str, str] = {}
# Whether this provider is sent reasoning_effort at all. Only OpenAI by
# default: its cheaper models refuse to call tools without it, and nobody
# else has asked for it. Sending a parameter a provider has never heard of
# to buy a fix it does not need is how a working path gets broken.
_REASONING: dict[str, bool] = {}


def _wants_reasoning(name: str) -> bool:
    return _REASONING.get(name, name == "openai")


def _token_param(name: str) -> str:
    return _TOKEN_PARAM.get(name, "max_completion_tokens"
                            if name == "openai" else "max_tokens")


def _openai(spec, key, messages, tools, temperature, max_tokens):
    body: dict[str, Any] = {"model": model_name(), "messages": messages,
                            "temperature": temperature}
    body[_token_param(provider_name())] = max_tokens
    if tools:
        body["tools"] = tools
        body["tool_choice"] = "auto"
        # The cheaper models think before they answer, and on this endpoint
        # thinking and calling tools are mutually exclusive: gpt-6-luna
        # refuses outright with "Function tools with reasoning_effort are
        # not supported ... set reasoning_effort to 'none'". This agent
        # wants the tools, not the thinking - its job is to look things up
        # and the looking up is what the tools do. Only sent when there are
        # tools to call, and dropped if a provider has never heard of it.
        if _wants_reasoning(provider_name()):
            body["reasoning_effort"] = "none"
    return spec["url"], {"Authorization": f"Bearer {key}",
                         "Content-Type": "application/json"}, body


def _anthropic(spec, key, messages, tools, temperature, max_tokens):
    system = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
    turns = []
    for m in messages:
        if m["role"] == "system":
            continue
        if m["role"] == "tool":
            turns.append({"role": "user", "content": [{
                "type": "tool_result", "tool_use_id": m.get("tool_call_id"),
                "content": m["content"]}]})
        elif m.get("tool_calls"):
            blocks = [{"type": "text", "text": m.get("content") or "."}]
            for call in m["tool_calls"]:
                blocks.append({"type": "tool_use", "id": call["id"],
                               "name": call["function"]["name"],
                               "input": json.loads(call["function"]["arguments"] or "{}")})
            turns.append({"role": "assistant", "content": blocks})
        else:
            turns.append({"role": m["role"], "content": m["content"]})
    body = {"model": model_name(), "system": system, "messages": turns,
            "max_tokens": max_tokens, "temperature": temperature}
    if tools:
        body["tools"] = [{"name": t["function"]["name"],
                          "description": t["function"]["description"],
                          "input_schema": t["function"]["parameters"]} for t in tools]
    return spec["url"], {"x-api-key": key, "anthropic-version": "2023-06-01",
                         "Content-Type": "application/json"}, body


def _gemini(spec, key, messages, tools, temperature, max_tokens):
    system = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
    contents = []
    for m in messages:
        if m["role"] == "system":
            continue
        if m["role"] == "tool":
            contents.append({"role": "user", "parts": [{"functionResponse": {
                "name": m.get("name", "tool"),
                "response": {"result": m["content"]}}}]})
        elif m.get("tool_calls"):
            contents.append({"role": "model", "parts": [
                {"functionCall": {"name": c["function"]["name"],
                                  "args": json.loads(c["function"]["arguments"] or "{}")}}
                for c in m["tool_calls"]]})
        else:
            contents.append({"role": "user" if m["role"] == "user" else "model",
                             "parts": [{"text": m["content"]}]})
    body: dict[str, Any] = {
        "contents": contents,
        "generationConfig": {"temperature": temperature,
                             "maxOutputTokens": max_tokens}}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    if tools:
        body["tools"] = [{"functionDeclarations": [
            {"name": t["function"]["name"],
             "description": t["function"]["description"],
             "parameters": t["function"]["parameters"]} for t in tools]}]
    url = spec["url"].format(model=model_name())
    return url, {"x-goog-api-key": key, "Content-Type": "application/json"}, body


# ── response shapes ────────────────────────────────────────────────────────

def _read_openai(data):
    choice = (data.get("choices") or [{}])[0]
    message = choice.get("message") or {}
    calls = []
    for call in message.get("tool_calls") or []:
        fn = call.get("function") or {}
        calls.append({"id": call.get("id") or fn.get("name"),
                      "name": fn.get("name"),
                      "arguments": _loads(fn.get("arguments"))})
    # Reasoning models put their working in a separate field and spend real
    # tokens on it. Keep it: the interface shows it as the agent's thinking,
    # and a token budget that ignores it starves the actual answer.
    return {"text": message.get("content") or "",
            "reasoning": message.get("reasoning") or "",
            "tool_calls": calls,
            "usage": data.get("usage") or {}, "model": data.get("model")}


def _read_anthropic(data):
    text, calls = [], []
    for block in data.get("content") or []:
        if block.get("type") == "text":
            text.append(block.get("text") or "")
        elif block.get("type") == "tool_use":
            calls.append({"id": block.get("id"), "name": block.get("name"),
                          "arguments": block.get("input") or {}})
    usage = data.get("usage") or {}
    return {"text": "".join(text), "reasoning": "", "tool_calls": calls,
            "usage": {"prompt_tokens": usage.get("input_tokens"),
                      "completion_tokens": usage.get("output_tokens")},
            "model": data.get("model")}


def _read_gemini(data):
    cand = (data.get("candidates") or [{}])[0]
    parts = ((cand.get("content") or {}).get("parts")) or []
    text, calls = [], []
    for part in parts:
        if "text" in part:
            text.append(part["text"])
        elif "functionCall" in part:
            fc = part["functionCall"]
            calls.append({"id": fc.get("name"), "name": fc.get("name"),
                          "arguments": fc.get("args") or {}})
    usage = data.get("usageMetadata") or {}
    return {"text": "".join(text), "reasoning": "", "tool_calls": calls,
            "usage": {"prompt_tokens": usage.get("promptTokenCount"),
                      "completion_tokens": usage.get("candidatesTokenCount")},
            "model": model_name()}


def _loads(raw):
    if isinstance(raw, dict):
        return raw
    try:
        return json.loads(raw or "{}")
    except (TypeError, ValueError):
        return {}
