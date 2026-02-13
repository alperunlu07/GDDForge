import type { AIProviderConfig } from "@/types/gdd";

// ---------------------------------------------------------------------------
// Default system prompt
// ---------------------------------------------------------------------------

const DEFAULT_SYSTEM_PROMPT = `You are an expert game design document writer. Your task is to improve and enhance the content of a specific section in a Game Design Document (GDD).

Guidelines:
- Maintain the existing tone and style of the document.
- Expand on existing ideas rather than rewriting from scratch.
- Use clear, professional game design language.
- Keep the content relevant to the section's purpose (described below).
- Output ONLY the improved section content in Markdown format.
- Do NOT include the section heading itself (do not start with "## Section Name").
- Do NOT add meta-commentary like "Here is the improved version:".
- If the section is empty, write a solid first draft based on the section description and the overall document context.`;

// ---------------------------------------------------------------------------
// Prompt builder
// ---------------------------------------------------------------------------

export interface AIPromptContext {
  sectionTitle: string;
  sectionDescription: string;
  sectionContent: string;
  fullMarkdown: string;
  customInstruction?: string;
}

export function buildMessages(
  ctx: AIPromptContext,
  customSystemPrompt?: string
): Array<{ role: "system" | "user"; content: string }> {
  const systemPrompt = customSystemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT;

  let userMessage = `## Context: Full Document\n\n${ctx.fullMarkdown}\n\n---\n\n`;
  userMessage += `## Section to Improve\n\n`;
  userMessage += `**Title:** ${ctx.sectionTitle}\n`;
  if (ctx.sectionDescription) {
    userMessage += `**Description (what should this section contain):** ${ctx.sectionDescription}\n`;
  }
  userMessage += `\n**Current Content:**\n${ctx.sectionContent || "(empty — please write a first draft)"}\n`;

  if (ctx.customInstruction?.trim()) {
    userMessage += `\n**Additional Instruction from the author:** ${ctx.customInstruction.trim()}\n`;
  }

  userMessage += `\nPlease provide an improved version of this section's content.`;

  return [
    { role: "system", content: systemPrompt },
    { role: "user", content: userMessage },
  ];
}

// ---------------------------------------------------------------------------
// Streaming client
// ---------------------------------------------------------------------------

export interface AIStreamCallbacks {
  onToken: (token: string) => void;
  onComplete: (fullText: string) => void;
  onError: (error: Error) => void;
}

export async function streamAIResponse(
  provider: AIProviderConfig,
  messages: Array<{ role: string; content: string }>,
  callbacks: AIStreamCallbacks,
  abortSignal?: AbortSignal
): Promise<void> {
  let res: Response;
  try {
    res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, messages, stream: true }),
      signal: abortSignal,
    });
  } catch (err) {
    if (abortSignal?.aborted) return;
    callbacks.onError(
      err instanceof Error ? err : new Error(String(err))
    );
    return;
  }

  if (!res.ok) {
    let errorText: string;
    try {
      const body = await res.json();
      errorText = body.error || res.statusText;
    } catch {
      errorText = await res.text();
    }
    callbacks.onError(new Error(`AI request failed (${res.status}): ${errorText}`));
    return;
  }

  const reader = res.body?.getReader();
  if (!reader) {
    callbacks.onError(new Error("No response stream available"));
    return;
  }

  const decoder = new TextDecoder();
  let fullText = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });
      fullText += chunk;
      callbacks.onToken(chunk);
    }
    callbacks.onComplete(fullText);
  } catch (err) {
    if (abortSignal?.aborted) return;
    callbacks.onError(
      err instanceof Error ? err : new Error(String(err))
    );
  }
}
