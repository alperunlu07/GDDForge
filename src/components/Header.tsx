"use client";

import React, { useMemo, useState, useEffect, useRef } from "react";
import { Gamepad2, Moon, Sun, FolderOpen, CheckCircle2, Pencil, LayoutGrid, History, Undo2, Redo2, Wand2 } from "lucide-react";
import { useGDDStore } from "@/store/useGDDStore";
import { GDDNode } from "@/types/gdd";

interface HeaderProps {
    projectTitle?: string;
    isDark: boolean;
    onToggleTheme: () => void;
    onNewProject: () => void; // Actually returns to the Dashboard
    onOpenAISettings?: () => void;
}

function hasCheckboxes(text: string): boolean {
    return /^\s*[-*]\s+\[( |x|X)\]\s+/m.test(text);
}

function allCheckboxesChecked(text: string): boolean {
    const matches = text.match(/^\s*[-*]\s+\[( |x|X)\]\s+/gm) || [];
    if (matches.length === 0) return false;
    return matches.every((m) => /\[x\]/i.test(m));
}

function isSectionCompleted(content: string | undefined, minChars: number): boolean {
    const t = (content || "").trim();
    if (!t) return false;

    // If the section uses a checklist, completion means all items are checked.
    if (hasCheckboxes(t)) {
        return allCheckboxesChecked(t);
    }

    return t.length >= minChars;
}

function calculateProgress(nodes: GDDNode[], minChars: number): { total: number; completed: number } {
    let total = 0;
    let completed = 0;

    const traverse = (list: GDDNode[]) => {
        for (const node of list) {
            total++;
            if (isSectionCompleted(node.content, minChars)) {
                completed++;
            }
            if (node.children && node.children.length > 0) {
                traverse(node.children);
            }
        }
    };

    traverse(nodes);
    return { total, completed };
}

export default function Header({
    projectTitle,
    isDark,
    onToggleTheme,
    onNewProject,
    onOpenAISettings,
}: HeaderProps) {
    const { projects, activeProjectId, renameProject, history, future, undo, redo, jumpToHistory, setCompletionMinChars } = useGDDStore();
    const [showHistory, setShowHistory] = useState(false);

    // Compute active project
    const project = useMemo(() =>
        activeProjectId ? projects.find(p => p.id === activeProjectId) : null
        , [projects, activeProjectId]);

    // Progress Calculation
    const minChars = project?.completion?.minChars ?? 3;

    const { percentage, completed, total } = useMemo(() => {
        if (!project) return { percentage: 0, completed: 0, total: 0 };
        const { total, completed } = calculateProgress(project.nodes, minChars);
        const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);
        return { percentage, completed, total };
    }, [project, minChars]);

    // Title Edit State (Task 4.9)
    const [isEditingTitle, setIsEditingTitle] = useState(false);
    const [titleValue, setTitleValue] = useState(projectTitle || "");
    const titleInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (projectTitle) setTitleValue(projectTitle);
    }, [projectTitle]);

    useEffect(() => {
        if (isEditingTitle && titleInputRef.current) {
            titleInputRef.current.focus();
            titleInputRef.current.select();
        }
    }, [isEditingTitle]);

    const handleTitleSave = () => {
        if (activeProjectId && titleValue.trim()) {
            renameProject(activeProjectId, titleValue.trim());
        } else {
            setTitleValue(projectTitle || ""); // Revert if invalid
        }
        setIsEditingTitle(false);
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Enter") {
            handleTitleSave();
        } else if (e.key === "Escape") {
            setTitleValue(projectTitle || "");
            setIsEditingTitle(false);
        }
    };

    return (
        <header className="header">
            <div className="header-left">
                <div className="header-logo">
                    <Gamepad2 size={24} />
                    <span className="header-title">GDDForge</span>
                </div>
                {projectTitle && (
                    <div className="header-project-info">

                        {/* Project Title & Edit (Task 4.9) */}
                        <div className="header-project-name-wrapper">
                            {isEditingTitle ? (
                                <input
                                    ref={titleInputRef}
                                    type="text"
                                    value={titleValue}
                                    onChange={(e) => setTitleValue(e.target.value)}
                                    onBlur={handleTitleSave}
                                    onKeyDown={handleKeyDown}
                                    className="header-title-input"
                                />
                            ) : (
                                <div
                                    className="header-project-name header-project-name-clickable"
                                    onClick={() => setIsEditingTitle(true)}
                                    title="Click to edit"
                                >
                                    <FolderOpen size={14} />
                                    <span className="header-project-name-text">{projectTitle}</span>
                                    <Pencil size={12} className="header-project-name-pencil" />
                                </div>
                            )}
                        </div>

                        {/* Progress Bar (Task 4.6) */}
                        <div
                            className="header-progress-wrapper"
                            title={`${completed}/${total} sections completed (min ${minChars} chars; checklists must be fully checked)`}
                            onDoubleClick={() => {
                                const v = prompt("Minimum characters to count a section as complete", String(minChars));
                                if (v == null) return;
                                const n = Number(v);
                                if (!Number.isFinite(n) || n < 0) return;
                                if (activeProjectId) setCompletionMinChars(activeProjectId, Math.floor(n));
                            }}
                        >
                            <CheckCircle2
                                size={14}
                                className={percentage === 100 ? "text-green-500" : "text-gray-400"}
                            />
                            <div className="header-progress-bar">
                                <div
                                    className="header-progress-fill"
                                    style={{ width: `${percentage}%` }}
                                />
                            </div>
                            <span className="header-progress-percent">%{percentage}</span>
                        </div>
                    </div>
                )}
            </div>
            <div className="header-right">
                {onOpenAISettings && (
                    <button
                        className="header-btn"
                        onClick={onOpenAISettings}
                        title="AI Settings"
                    >
                        <Wand2 size={18} />
                        <span>AI</span>
                    </button>
                )}

                <button
                    className="header-btn"
                    onClick={onNewProject} // Dashboard button
                    title="My Projects (Dashboard)"
                >
                    <LayoutGrid size={18} />
                    <span>My Projects</span>
                </button>

                <button
                    className="header-btn icon-btn"
                    onClick={() => setShowHistory((v) => !v)}
                    title="History"
                    disabled={!project}
                >
                    <History size={18} />
                </button>

                <button
                    className="header-btn icon-btn"
                    onClick={undo}
                    title="Undo"
                    disabled={!project || history.length <= 1}
                >
                    <Undo2 size={18} />
                </button>

                <button
                    className="header-btn icon-btn"
                    onClick={redo}
                    title="Redo"
                    disabled={!project || future.length === 0}
                >
                    <Redo2 size={18} />
                </button>

                <button
                    className="header-btn icon-btn"
                    onClick={onToggleTheme}
                    title={isDark ? "Light theme" : "Dark theme"}
                >
                    {isDark ? <Sun size={18} /> : <Moon size={18} />}
                </button>
            </div>

            {showHistory && project && (
                <div className="history-drawer" role="dialog" aria-label="History">
                    <div className="history-drawer-header">
                        <div className="history-drawer-title">History (last {history.length} / 10)</div>
                        <button className="history-drawer-close" onClick={() => setShowHistory(false)} title="Close">
                            ×
                        </button>
                    </div>

                    <div className="history-drawer-actions">
                        <button className="history-action" onClick={undo} disabled={history.length <= 1}>Undo</button>
                        <button className="history-action" onClick={redo} disabled={future.length === 0}>Redo</button>
                    </div>

                    <div className="history-list">
                        {history.slice().reverse().map((h, idx) => {
                            const isCurrent = idx === 0;
                            return (
                                <button
                                    key={h.id}
                                    className={`history-item ${isCurrent ? "history-item-current" : ""}`}
                                    onClick={() => jumpToHistory(h.id)}
                                    disabled={isCurrent}
                                    title={new Date(h.createdAt).toLocaleString()}
                                >
                                    <div className="history-item-label">{h.label}</div>
                                    <div className="history-item-time">{new Date(h.createdAt).toLocaleTimeString()}</div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </header>
    );
}
