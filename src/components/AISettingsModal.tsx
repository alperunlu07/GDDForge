"use client";

import React, { useState } from "react";
import { X, Zap, Eye, EyeOff } from "lucide-react";
import {
  useAISettingsStore,
  selectIsConfigured,
} from "@/store/useAISettingsStore";
import type { AIProviderPreset } from "@/types/gdd";

interface AISettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PROVIDER_LABELS: Record<AIProviderPreset, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic (Claude)",
  gemini: "Google Gemini",
  ollama: "Ollama (Local)",
  custom: "Custom (OpenAI-compatible)",
};

export default function AISettingsModal({
  isOpen,
  onClose,
}: AISettingsModalProps) {
  const {
    provider,
    customSystemPrompt,
    setPreset,
    setApiKey,
    setModel,
    setBaseUrl,
    setCustomSystemPrompt,
  } = useAISettingsStore();

  const isConfigured = useAISettingsStore(selectIsConfigured);

  const [showKey, setShowKey] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [testing, setTesting] = useState(false);

  if (!isOpen) return null;

  const handlePresetChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setPreset(e.target.value as AIProviderPreset);
    setTestResult(null);
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);

    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          messages: [
            { role: "system", content: "Reply with exactly: OK" },
            { role: "user", content: "Test" },
          ],
          stream: false,
        }),
      });

      if (!res.ok) {
        let msg: string;
        try {
          const body = await res.json();
          msg = body.error || res.statusText;
        } catch {
          msg = await res.text();
        }
        setTestResult({ ok: false, message: msg });
      } else {
        const text = await res.text();
        setTestResult({
          ok: true,
          message: `Connection successful! Response: "${text.slice(0, 80)}"`,
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  const needsApiKey = provider.preset !== "ollama";

  return (
    <div className="ai-settings-overlay" onClick={onClose}>
      <div
        className="ai-settings-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="ai-settings-modal-header">
          <div className="ai-settings-modal-title">AI Settings</div>
          <button
            className="ai-settings-modal-close"
            onClick={onClose}
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="ai-settings-modal-body">
          {/* Provider */}
          <div className="ai-settings-field">
            <label>Provider</label>
            <select value={provider.preset} onChange={handlePresetChange}>
              {(
                Object.entries(PROVIDER_LABELS) as [AIProviderPreset, string][]
              ).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* API Key */}
          <div className="ai-settings-field">
            <label>
              API Key{" "}
              {!needsApiKey && (
                <span style={{ fontWeight: 400, textTransform: "none" }}>
                  (not required for Ollama)
                </span>
              )}
            </label>
            <div style={{ position: "relative" }}>
              <input
                type={showKey ? "text" : "password"}
                value={provider.apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setTestResult(null);
                }}
                placeholder={
                  needsApiKey ? "sk-... or your API key" : "Optional"
                }
                style={{ paddingRight: 36 }}
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                style={{
                  position: "absolute",
                  right: 8,
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  color: "var(--text-muted)",
                  cursor: "pointer",
                  padding: 2,
                }}
                title={showKey ? "Hide" : "Show"}
              >
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          {/* Model */}
          <div className="ai-settings-field">
            <label>Model</label>
            <input
              type="text"
              value={provider.model}
              onChange={(e) => {
                setModel(e.target.value);
                setTestResult(null);
              }}
              placeholder="e.g. gpt-4o, claude-sonnet-4-20250514"
            />
          </div>

          {/* Base URL */}
          <div className="ai-settings-field">
            <label>Base URL</label>
            <input
              type="text"
              value={provider.baseUrl}
              onChange={(e) => {
                setBaseUrl(e.target.value);
                setTestResult(null);
              }}
              placeholder="https://api.openai.com/v1"
            />
            <span className="ai-hint">
              Auto-filled per provider. Change only if using a custom endpoint.
            </span>
          </div>

          {/* Custom System Prompt */}
          <div className="ai-settings-field">
            <label>Custom System Prompt (optional)</label>
            <textarea
              value={customSystemPrompt}
              onChange={(e) => setCustomSystemPrompt(e.target.value)}
              placeholder="Leave empty to use the default GDD expert prompt..."
              rows={3}
            />
          </div>

          {/* Test Result */}
          {testResult && (
            <div
              className={`ai-test-result ${testResult.ok ? "ai-test-success" : "ai-test-failure"}`}
            >
              {testResult.message}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="ai-settings-modal-footer">
          <button
            className="ai-settings-test-btn"
            onClick={handleTestConnection}
            disabled={testing || !isConfigured}
          >
            <Zap size={14} />
            {testing ? " Testing..." : " Test Connection"}
          </button>
          <button className="ai-settings-save-btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
