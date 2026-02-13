import { NextRequest, NextResponse } from "next/server";
import type { AIProviderConfig } from "@/types/gdd";

interface AIRequestBody {
  provider: AIProviderConfig;
  messages: Array<{ role: string; content: string }>;
  stream: boolean;
}

// ---------------------------------------------------------------------------
// OpenAI-compatible (OpenAI, Ollama, Custom)
// ---------------------------------------------------------------------------

async function handleOpenAICompatible(
  provider: AIProviderConfig,
  messages: Array<{ role: string; content: string }>,
  stream: boolean
): Promise<Response> {
  const url = `${provider.baseUrl.replace(/\/+$/, "")}/chat/completions`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (provider.apiKey) {
    headers["Authorization"] = `Bearer ${provider.apiKey}`;
  }

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: provider.model,
      messages,
      stream,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Provider error (${res.status}): ${text}`);
  }

  if (!stream) {
    const json = await res.json();
    const content = json.choices?.[0]?.message?.content ?? "";
    return new Response(content, { headers: { "Content-Type": "text/plain" } });
  }

  // Stream: parse SSE and emit raw text
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();

  const readable = new ReadableStream({
    async pull(controller) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.slice(5).trim();
          if (data === "[DONE]") continue;
          try {
            const parsed = JSON.parse(data);
            const token = parsed.choices?.[0]?.delta?.content;
            if (token) {
              controller.enqueue(new TextEncoder().encode(token));
            }
          } catch {
            // skip unparseable lines
          }
        }
      }
    },
  });

  return new Response(readable, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

// ---------------------------------------------------------------------------
// Anthropic Messages API
// ---------------------------------------------------------------------------

async function handleAnthropic(
  provider: AIProviderConfig,
  messages: Array<{ role: string; content: string }>,
  stream: boolean
): Promise<Response> {
  const url = `${provider.baseUrl.replace(/\/+$/, "")}/messages`;

  // Extract system message
  const systemMsg = messages.find((m) => m.role === "system");
  const nonSystemMsgs = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({ role: m.role, content: m.content }));

  const body: Record<string, unknown> = {
    model: provider.model,
    max_tokens: 4096,
    messages: nonSystemMsgs,
    stream,
  };
  if (systemMsg) {
    body.system = systemMsg.content;
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": provider.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Anthropic error (${res.status}): ${text}`);
  }

  if (!stream) {
    const json = await res.json();
    const content =
      json.content?.map((b: { text?: string }) => b.text ?? "").join("") ?? "";
    return new Response(content, { headers: { "Content-Type": "text/plain" } });
  }

  // Stream: parse Anthropic SSE
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();

  const readable = new ReadableStream({
    async pull(controller) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.slice(5).trim();
          try {
            const parsed = JSON.parse(data);
            if (parsed.type === "content_block_delta") {
              const token = parsed.delta?.text;
              if (token) {
                controller.enqueue(new TextEncoder().encode(token));
              }
            }
          } catch {
            // skip
          }
        }
      }
    },
  });

  return new Response(readable, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

// ---------------------------------------------------------------------------
// Google Gemini REST API
// ---------------------------------------------------------------------------

async function handleGemini(
  provider: AIProviderConfig,
  messages: Array<{ role: string; content: string }>,
  stream: boolean
): Promise<Response> {
  const baseUrl = provider.baseUrl.replace(/\/+$/, "");
  const method = stream ? "streamGenerateContent" : "generateContent";
  const url = `${baseUrl}/models/${provider.model}:${method}?key=${provider.apiKey}${stream ? "&alt=sse" : ""}`;

  // Build Gemini format
  const systemMsg = messages.find((m) => m.role === "system");
  const nonSystemMsgs = messages.filter((m) => m.role !== "system");

  const contents = nonSystemMsgs.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const body: Record<string, unknown> = { contents };
  if (systemMsg) {
    body.systemInstruction = { parts: [{ text: systemMsg.content }] };
  }

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gemini error (${res.status}): ${text}`);
  }

  if (!stream) {
    const json = await res.json();
    const content =
      json.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? "")
        .join("") ?? "";
    return new Response(content, { headers: { "Content-Type": "text/plain" } });
  }

  // Stream: parse Gemini SSE
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();

  const readable = new ReadableStream({
    async pull(controller) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.slice(5).trim();
          try {
            const parsed = JSON.parse(data);
            const parts = parsed.candidates?.[0]?.content?.parts;
            if (parts) {
              for (const part of parts) {
                if (part.text) {
                  controller.enqueue(new TextEncoder().encode(part.text));
                }
              }
            }
          } catch {
            // skip
          }
        }
      }
    },
  });

  return new Response(readable, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

// ---------------------------------------------------------------------------
// Main POST handler
// ---------------------------------------------------------------------------

export async function POST(request: NextRequest) {
  try {
    const body: AIRequestBody = await request.json();
    const { provider, messages, stream } = body;

    if (!provider || !messages || messages.length === 0) {
      return NextResponse.json(
        { error: "Missing provider or messages" },
        { status: 400 }
      );
    }

    switch (provider.preset) {
      case "anthropic":
        return await handleAnthropic(provider, messages, stream);

      case "gemini":
        return await handleGemini(provider, messages, stream);

      case "openai":
      case "ollama":
      case "custom":
      default:
        return await handleOpenAICompatible(provider, messages, stream);
    }
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Unknown error";
    console.error("AI proxy error:", message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
