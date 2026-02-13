"use client";

import React, { useCallback, useRef, useEffect } from "react";
import CodeMirror, { ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { EditorView } from "@codemirror/view";
import { EditorSelection } from "@codemirror/state";
// (Search extension disabled for now)

interface MarkdownEditorProps {
    value: string;
    onChange: (value: string) => void;
    isDark: boolean;
    readOnly?: boolean;

    // Scroll sync
    scrollToNodeId?: string | null;
    scrollToNonce?: number;
    onActiveNodeIdChange?: (nodeId: string | null) => void;

    // Optional access to CodeMirror view
    onViewReady?: (view: EditorView | null) => void;
}

// CodeMirror themes: use global design tokens (CSS variables) so the editor stays readable
// across light/dark mode changes.
const editorTheme = EditorView.theme(
    {
        "&": {
            backgroundColor: "var(--bg-primary)",
            color: "var(--text-primary)",
            fontSize: "14px",
            fontFamily: "var(--font-mono)",
        },
        ".cm-content": {
            caretColor: "var(--accent-primary)",
            lineHeight: "1.7",
            padding: "16px 0",
        },
        ".cm-cursor": {
            borderLeftColor: "var(--accent-primary)",
            borderLeftWidth: "2px",
        },
        "&.cm-focused .cm-cursor": {
            borderLeftColor: "var(--accent-primary)",
        },
        ".cm-gutters": {
            backgroundColor: "var(--bg-primary)",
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
            padding: "0 16px",
        },
    },
    { dark: true }
);

export default function MarkdownEditor({
    value,
    onChange,
    isDark,
    readOnly = false,
    scrollToNodeId,
    scrollToNonce,
    onActiveNodeIdChange,
    onViewReady,
}: MarkdownEditorProps) {
    const editorRef = useRef<ReactCodeMirrorRef>(null);

    const handleChange = useCallback(
        (val: string) => {
            onChange(val);
        },
        [onChange]
    );

    // Scroll to a node (requested by the Tree selection)
    useEffect(() => {
        const view = editorRef.current?.view;
        if (!view || !scrollToNodeId) return;

        // Use the stable id marker line.
        const doc = view.state.doc;
        const marker = `<!-- gddforge:id=${scrollToNodeId} -->`;

        for (let i = 1; i <= doc.lines; i++) {
            const line = doc.line(i);
            if (line.text.trim() === marker) {
                view.dispatch({
                    selection: EditorSelection.cursor(line.from),
                    effects: EditorView.scrollIntoView(line.from, {
                        y: "start",
                        yMargin: 20,
                    }),
                });
                return;
            }
        }
    }, [scrollToNodeId, scrollToNonce]);

    // Editor -> Tree: detect the currently visible section id while scrolling
    useEffect(() => {
        const view = editorRef.current?.view;
        if (!view || !onActiveNodeIdChange) return;

        const markerRe = /^<!--\s*gddforge:id=([a-f0-9-]+)\s*-->\s*$/i;

        let raf = 0;
        let lastId: string | null = null;

        const handle = () => {
            raf = 0;
            if (!view.dom.isConnected) return;
            const rect = view.dom.getBoundingClientRect();
            if (!Number.isFinite(rect.left) || !Number.isFinite(rect.top) || rect.width <= 0 || rect.height <= 0) return;

            let pos: number | null = null;
            try {
                pos = view.posAtCoords({ x: rect.left + 20, y: rect.top + 20 });
            } catch {
                // CodeMirror can throw during transient DOM/layout states.
                return;
            }
            if (pos == null) return;

            const doc = view.state.doc;
            const line = doc.lineAt(pos);

            // Scan upward a bit to find the latest marker
            const start = Math.max(1, line.number - 80);
            for (let ln = line.number; ln >= start; ln--) {
                const t = doc.line(ln).text.trim();
                const m = t.match(markerRe);
                if (m) {
                    const id = m[1];
                    if (id !== lastId) {
                        lastId = id;
                        onActiveNodeIdChange(id);
                    }
                    return;
                }
            }

            if (lastId !== null) {
                lastId = null;
                onActiveNodeIdChange(null);
            }
        };

        const onScroll = () => {
            if (raf) return;
            raf = requestAnimationFrame(handle);
        };

        view.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
        // Initial
        onScroll();

        return () => {
            view.scrollDOM.removeEventListener("scroll", onScroll);
            if (raf) cancelAnimationFrame(raf);
        };
    }, [onActiveNodeIdChange]);

    useEffect(() => {
        const view = editorRef.current?.view ?? null;
        onViewReady?.(view);
        return () => onViewReady?.(null);
    }, [onViewReady]);

    return (
        <div className="editor-wrapper">
            <CodeMirror
                ref={editorRef}
                value={value}
                onChange={handleChange}
                extensions={[
                    markdown(),
                    EditorView.lineWrapping,
                    editorTheme,
                ]}
                theme={isDark ? "dark" : "light"}
                height="100%"
                basicSetup={{
                    lineNumbers: true,
                    highlightActiveLineGutter: true,
                    highlightActiveLine: true,
                    foldGutter: true,
                    autocompletion: false,
                }}
                readOnly={readOnly}
                editable={!readOnly}
            />
        </div>
    );
}
