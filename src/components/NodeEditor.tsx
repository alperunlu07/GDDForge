"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { EditorView } from "@codemirror/view";
import { v4 as uuidv4 } from "uuid";
import { GDDNode } from "@/types/gdd";
import {
    Info,
    Sparkles,
    FileEdit,
    Hash,
    Image as ImageIcon,
    Video,
    Music,
    Wand2,
    Check,
    X,
    RotateCcw,
} from "lucide-react";
import { putMedia, makeMediaUrl, type MediaKind } from "@/lib/mediaStore";
import {
    useAISettingsStore,
    selectIsConfigured,
} from "@/store/useAISettingsStore";
import { buildMessages, streamAIResponse } from "@/lib/aiService";

type AIState = "idle" | "prompting" | "loading" | "streaming" | "done" | "error";

interface NodeEditorProps {
    node: GDDNode | null;
    isDark: boolean;
    onContentChange: (nodeId: string, content: string) => void;
    onChipClick: (nodeId: string, text: string) => void;
    markdownContent: string;
}

// CodeMirror theme: use global design tokens (CSS variables) so the editor stays readable
// across light/dark mode changes.
const editorTheme = EditorView.theme(
    {
        "&": {
            backgroundColor: "var(--bg-secondary)",
            color: "var(--text-primary)",
            fontSize: "14px",
            fontFamily: "var(--font-mono)",
        },
        ".cm-content": {
            caretColor: "var(--accent-primary)",
            lineHeight: "1.7",
            padding: "12px 0",
        },
        ".cm-cursor": {
            borderLeftColor: "var(--accent-primary)",
            borderLeftWidth: "2px",
        },
        "&.cm-focused .cm-cursor": {
            borderLeftColor: "var(--accent-primary)",
        },
        ".cm-gutters": {
            backgroundColor: "var(--bg-secondary)",
            borderRight: "1px solid var(--border-subtle)",
            color: "var(--text-muted)",
        },
        ".cm-activeLineGutter": {
            backgroundColor: "var(--bg-elevated)",
            color: "var(--accent-primary)",
        },
        ".cm-activeLine": {
            backgroundColor: "var(--accent-glow)",
        },
        ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
            backgroundColor: "var(--accent-glow-strong) !important",
        },
        ".cm-line": {
            padding: "0 12px",
        },
    },
    { dark: true }
);

export default function NodeEditor({
    node,
    isDark,
    onContentChange,
    onChipClick,
    markdownContent,
}: NodeEditorProps) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const mediaTypeRef = useRef<"image" | "video" | "audio" | null>(null);

    // AI state
    const [aiState, setAiState] = useState<AIState>("idle");
    const [aiSuggestion, setAiSuggestion] = useState("");
    const [aiError, setAiError] = useState("");
    const [customInstruction, setCustomInstruction] = useState("");
    const abortControllerRef = useRef<AbortController | null>(null);
    const aiSuggestionRef = useRef("");

    const isAIConfigured = useAISettingsStore(selectIsConfigured);

    const extensions = useMemo(
        () => [
            markdown(),
            EditorView.lineWrapping,
            editorTheme,
        ],
        []
    );

    const handleChange = useCallback(
        (val: string) => {
            if (node) {
                onContentChange(node.id, val);
            }
        },
        [node, onContentChange]
    );

    const handleMediaClick = (type: "image" | "video" | "audio") => {
        mediaTypeRef.current = type;
        if (fileInputRef.current) {
            // Restrict file types
            if (type === "image") fileInputRef.current.accept = "image/*";
            else if (type === "video") fileInputRef.current.accept = "video/*";
            else fileInputRef.current.accept = "audio/*";

            fileInputRef.current.click();
        }
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !node) return;

        const kind = mediaTypeRef.current as MediaKind | null;
        if (!kind) return;

        try {
            // Local-only: store in IndexedDB (no server upload)
            const id = uuidv4();
            await putMedia({
                id,
                kind,
                filename: file.name,
                mimeType: file.type || "application/octet-stream",
                createdAt: Date.now(),
                blob: file,
            });

            const url = makeMediaUrl(id);

            let markdownSnippet = "";
            if (kind === "image") {
                markdownSnippet = `\n![${file.name}](${url})\n`;
            } else if (kind === "video") {
                markdownSnippet = `\n<video controls src="${url}" width="100%"></video>\n`;
            } else if (kind === "audio") {
                markdownSnippet = `\n<audio controls src="${url}"></audio>\n`;
            }

            const newContent = (node.content || "") + markdownSnippet;
            onContentChange(node.id, newContent);

        } catch (error) {
            console.error("Media save error:", error);
            alert("An error occurred while saving media locally.");
        } finally {
            e.target.value = "";
            mediaTypeRef.current = null;
        }
    };

    // Reset AI state when selected node changes
    useEffect(() => {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        setAiState("idle");
        setAiSuggestion("");
        setAiError("");
        setCustomInstruction("");
        aiSuggestionRef.current = "";
    }, [node?.id]);

    // AI handlers
    const handleAIClick = () => {
        if (aiState !== "idle") return;
        setAiState("prompting");
        setCustomInstruction("");
        setAiSuggestion("");
        setAiError("");
        aiSuggestionRef.current = "";
    };

    const handleAIGenerate = async () => {
        if (!node) return;

        const settings = useAISettingsStore.getState();
        if (!selectIsConfigured(settings)) {
            setAiError("AI is not configured. Please set up your AI provider in Settings (Header > AI button).");
            setAiState("error");
            return;
        }

        setAiState("loading");
        setAiSuggestion("");
        setAiError("");
        aiSuggestionRef.current = "";

        const messages = buildMessages(
            {
                sectionTitle: node.title,
                sectionDescription: node.description || "",
                sectionContent: node.content || "",
                fullMarkdown: markdownContent,
                customInstruction,
            },
            settings.customSystemPrompt
        );

        const controller = new AbortController();
        abortControllerRef.current = controller;

        await streamAIResponse(
            settings.provider,
            messages,
            {
                onToken: (token) => {
                    setAiState("streaming");
                    aiSuggestionRef.current += token;
                    setAiSuggestion(aiSuggestionRef.current);
                },
                onComplete: () => {
                    setAiState("done");
                    abortControllerRef.current = null;
                },
                onError: (err) => {
                    setAiError(err.message);
                    setAiState("error");
                    abortControllerRef.current = null;
                },
            },
            controller.signal
        );
    };

    const handleAIAccept = () => {
        if (!node || !aiSuggestion) return;
        onContentChange(node.id, aiSuggestion);
        setAiState("idle");
        setAiSuggestion("");
        setCustomInstruction("");
        aiSuggestionRef.current = "";
    };

    const handleAIReject = () => {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        setAiState("idle");
        setAiSuggestion("");
        setAiError("");
        aiSuggestionRef.current = "";
    };

    const handleAIRetry = () => {
        setAiState("prompting");
        setAiSuggestion("");
        setAiError("");
        aiSuggestionRef.current = "";
    };

    const aiPanelVisible =
        aiState === "loading" ||
        aiState === "streaming" ||
        aiState === "done" ||
        aiState === "error";

    if (!node) {
        return (
            <div className="node-editor-empty">
                <div className="node-editor-empty-content">
                    <FileEdit size={48} strokeWidth={1} />
                    <h3>Select a section</h3>
                    <p>
                        Click a section in the left panel to start editing.
                        What you write will appear instantly in the Markdown preview on the right.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="node-editor">
            <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                onChange={handleFileChange}
            />

            {/* Header */}
            <div className="node-editor-header">
                <div className="node-editor-level">
                    <Hash size={14} />
                    <span>Level {node.level}</span>
                </div>
                <h2 className="node-editor-title">{node.title}</h2>
            </div>

            {/* Description */}
            {node.description && (
                <div className="node-editor-description">
                    <div className="node-editor-section-label">
                        <Info size={13} />
                        <span>What should I write?</span>
                    </div>
                    <p>{node.description}</p>
                </div>
            )}

            {/* Suggested answers */}
            {node.suggestedAnswers && node.suggestedAnswers.length > 0 && (
                <div className="node-editor-suggestions">
                    <div className="node-editor-section-label">
                        <Sparkles size={13} />
                        <span>Suggested answers</span>
                    </div>
                    <div className="node-editor-chips">
                        {node.suggestedAnswers.map((answer, idx) => (
                            <button
                                key={idx}
                                type="button"
                                className="chip"
                                onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onChipClick(node.id, answer);
                                }}
                                title="Click to insert into the editor"
                            >
                                {answer}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* Editor toolbar & content */}
            <div className="node-editor-content">
                <div className="node-editor-toolbar">
                    <div className="node-editor-section-label node-editor-section-label-no-margin">
                        <FileEdit size={13} />
                        <span>Content</span>
                    </div>
                    <div className="media-buttons">
                        <button
                            className="media-btn"
                            onClick={() => handleMediaClick("image")}
                            title="Add image"
                        >
                            <ImageIcon size={14} />
                            <span>Image</span>
                        </button>
                        <button
                            className="media-btn"
                            onClick={() => handleMediaClick("video")}
                            title="Add video"
                        >
                            <Video size={14} />
                            <span>Video</span>
                        </button>
                        <button
                            className="media-btn"
                            onClick={() => handleMediaClick("audio")}
                            title="Add audio"
                        >
                            <Music size={14} />
                            <span>Audio</span>
                        </button>
                        <button
                            className="media-btn ai-btn"
                            onClick={handleAIClick}
                            title={isAIConfigured ? "Enhance this section with AI" : "Configure AI in Settings first"}
                            disabled={aiState !== "idle"}
                        >
                            <Wand2 size={14} />
                            <span>AI Enhance</span>
                        </button>
                    </div>
                </div>

                {/* AI Prompt Bar */}
                {aiState === "prompting" && (
                    <div className="ai-prompt-bar">
                        <input
                            className="ai-prompt-input"
                            placeholder="Optional: Tell the AI what to do (e.g., 'Add more detail about combat mechanics')..."
                            value={customInstruction}
                            onChange={(e) => setCustomInstruction(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") handleAIGenerate();
                                if (e.key === "Escape") handleAIReject();
                            }}
                            autoFocus
                        />
                        <button
                            className="ai-prompt-generate"
                            onClick={handleAIGenerate}
                        >
                            Generate
                        </button>
                        <button
                            className="ai-prompt-cancel"
                            onClick={handleAIReject}
                        >
                            Cancel
                        </button>
                    </div>
                )}

                <div
                    className="node-editor-codemirror"
                    style={aiPanelVisible ? { flex: "0.6" } : undefined}
                >
                    <CodeMirror
                        value={node.content || ""}
                        onChange={handleChange}
                        extensions={extensions}
                        theme={isDark ? "dark" : "light"}
                        height="100%"
                        basicSetup={{
                            lineNumbers: true,
                            highlightActiveLineGutter: true,
                            highlightActiveLine: true,
                            foldGutter: false,
                            autocompletion: false,
                        }}
                        placeholder="Write this section's content here..."
                    />
                </div>

                {/* AI Suggestion Panel */}
                {aiPanelVisible && (
                    <div className="ai-suggestion-panel">
                        <div className="ai-suggestion-header">
                            <div className="node-editor-section-label node-editor-section-label-no-margin">
                                <Sparkles size={13} />
                                <span>AI Suggestion</span>
                            </div>
                            <div className="ai-suggestion-actions">
                                {aiState === "done" && (
                                    <>
                                        <button
                                            className="ai-action-btn ai-accept"
                                            onClick={handleAIAccept}
                                        >
                                            <Check size={14} />
                                            Accept
                                        </button>
                                        <button
                                            className="ai-action-btn ai-retry"
                                            onClick={handleAIRetry}
                                        >
                                            <RotateCcw size={14} />
                                            Retry
                                        </button>
                                    </>
                                )}
                                <button
                                    className="ai-action-btn ai-reject"
                                    onClick={handleAIReject}
                                >
                                    <X size={14} />
                                    {aiState === "done" ? "Reject" : "Cancel"}
                                </button>
                            </div>
                        </div>
                        <div className="ai-suggestion-content">
                            {aiState === "loading" && (
                                <div className="ai-loading">
                                    <div className="loading-spinner" />
                                    Generating...
                                </div>
                            )}
                            {aiState === "error" && (
                                <div className="ai-error">{aiError}</div>
                            )}
                            {(aiState === "streaming" || aiState === "done") && (
                                <pre className="ai-suggestion-text">
                                    {aiSuggestion}
                                    {aiState === "streaming" && (
                                        <span className="ai-cursor" />
                                    )}
                                </pre>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
