import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AIProviderConfig, AIProviderPreset } from "@/types/gdd";

// Default base URLs per preset
const DEFAULT_BASE_URLS: Record<AIProviderPreset, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  ollama: "http://localhost:11434/v1",
  custom: "",
};

const DEFAULT_MODELS: Record<AIProviderPreset, string> = {
  openai: "gpt-4o",
  anthropic: "claude-sonnet-4-20250514",
  gemini: "gemini-2.0-flash",
  ollama: "llama3",
  custom: "",
};

interface AISettingsStore {
  provider: AIProviderConfig;
  customSystemPrompt: string;

  // Actions
  setPreset: (preset: AIProviderPreset) => void;
  setApiKey: (key: string) => void;
  setModel: (model: string) => void;
  setBaseUrl: (url: string) => void;
  setCustomSystemPrompt: (prompt: string) => void;
}

/** Selector: true when the provider is usable (has API key or is Ollama) */
export const selectIsConfigured = (state: AISettingsStore): boolean => {
  const p = state.provider;
  return p.preset === "ollama" || p.apiKey.trim().length > 0;
};

export const useAISettingsStore = create<AISettingsStore>()(
  persist(
    (set, get) => ({
      provider: {
        preset: "openai",
        apiKey: "",
        model: DEFAULT_MODELS.openai,
        baseUrl: DEFAULT_BASE_URLS.openai,
      },
      customSystemPrompt: "",

      setPreset: (preset) => {
        set({
          provider: {
            preset,
            apiKey: get().provider.apiKey, // keep existing key
            model: DEFAULT_MODELS[preset],
            baseUrl: DEFAULT_BASE_URLS[preset],
          },
        });
      },

      setApiKey: (key) =>
        set({ provider: { ...get().provider, apiKey: key } }),

      setModel: (model) =>
        set({ provider: { ...get().provider, model } }),

      setBaseUrl: (url) =>
        set({ provider: { ...get().provider, baseUrl: url } }),

      setCustomSystemPrompt: (prompt) =>
        set({ customSystemPrompt: prompt }),
    }),
    {
      name: "gddforge-ai-settings",
      version: 1,
      partialize: (state) =>
        ({
          provider: state.provider,
          customSystemPrompt: state.customSystemPrompt,
        }) as unknown as AISettingsStore,
    }
  )
);
