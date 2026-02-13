"use client";

import React, { useState, useCallback, useEffect, useRef } from "react";
import { Allotment } from "allotment";
import "allotment/dist/style.css";
import Header from "@/components/Header";
import LeftPanel from "@/components/LeftPanel";
import NodeEditor from "@/components/NodeEditor";
import RightPanel from "@/components/RightPanel";
import TemplateSelector from "@/components/TemplateSelector"; // Now behaves like a dashboard
import AISettingsModal from "@/components/AISettingsModal";
import { useGDDStore } from "@/store/useGDDStore";
import { GDDNode } from "@/types/gdd";

// Find a node by id (deep search)
function findNodeById(nodes: GDDNode[], id: string): GDDNode | null {
    for (const node of nodes) {
        if (node.id === id) return node;
        if (node.children) {
            const found = findNodeById(node.children, id);
            if (found) return found;
        }
    }
    return null;
}

export default function GDDForgeApp() {
    const [isDark, setIsDark] = useState(true);
    const [mounted, setMounted] = useState(false);
    const [scrollToNonce, setScrollToNonce] = useState(0);
    const [showAISettings, setShowAISettings] = useState(false);
    const suppressEditorSelectionUntilRef = useRef(0);

    const {
        projects,
        activeProjectId,
        selectedNodeId,
        searchQuery,
        createProject,
        setActiveProject,
        setSelectedNode,
        toggleNodeExpand,
        updateNodeContent,
        updateMarkdownContent,
        syncNodesFromMarkdown,
        addChildNode,
        renameNode,
        deleteNode,
        moveNode,
        setSearchQuery,
        expandAll,
        collapseAll,
    } = useGDDStore();

    // Active project (computed)
    const project = activeProjectId ? projects.find((p) => p.id === activeProjectId) || null : null;

    useEffect(() => {
        // Load persisted theme preference.
        try {
            const saved = localStorage.getItem("gddforge-theme");
            // eslint-disable-next-line react-hooks/set-state-in-effect
            if (saved === "light") setIsDark(false);
            if (saved === "dark") setIsDark(true);
        } catch {
            // Ignore storage errors.
        }

        setMounted(true);
    }, []);

    useEffect(() => {
        if (!mounted) return;
        try {
            localStorage.setItem("gddforge-theme", isDark ? "dark" : "light");
        } catch {
            // Ignore storage errors.
        }
    }, [isDark, mounted]);

    // Theme toggle
    const handleToggleTheme = useCallback(() => {
        setIsDark((prev) => !prev);
    }, []);

    // Return to dashboard (My Projects)
    const handleReturnToDashboard = useCallback(() => {
        setActiveProject(null);
    }, [setActiveProject]);

    // Create a new project (after template selection)
    const handleTemplateSelect = useCallback(
        (templateId: string, projectTitle: string) => {
            createProject(templateId, projectTitle);
        },
        [createProject]
    );

    // Markdown sync
    const handleMarkdownSync = useCallback(
        (markdown: string) => {
            syncNodesFromMarkdown(markdown);
        },
        [syncNodesFromMarkdown]
    );

    // Move node
    const handleMoveNode = useCallback(
        (activeId: string, overId: string) => {
            moveNode(activeId, overId);
        },
        [moveNode]
    );

    // Add sub-section
    const handleAddChild = useCallback(
        (parentId: string, title: string) => {
            addChildNode(parentId, title);
        },
        [addChildNode]
    );

    // Rename section
    const handleRename = useCallback(
        (id: string, newTitle: string) => {
            renameNode(id, newTitle);
        },
        [renameNode]
    );

    // Delete section
    const handleDelete = useCallback(
        (id: string) => {
            deleteNode(id);
        },
        [deleteNode]
    );

    // Update content
    const handleNodeContentChange = useCallback(
        (nodeId: string, content: string) => {
            updateNodeContent(nodeId, content);
        },
        [updateNodeContent]
    );

    // Chip click
    // Chip click
    const handleChipClick = useCallback(
        (nodeId: string, text: string) => {
            if (!project) return;

            // Clicking a suggested answer updates markdown. CodeMirror may emit transient
            // scroll/active-section events during re-render, which can override the tree
            // selection and jump to the first heading. Suppress editor-driven selection
            // briefly to keep the user's context stable.
            suppressEditorSelectionUntilRef.current = Date.now() + 1500;

            const node = findNodeById(project.nodes, nodeId);
            if (!node) return;
            const currentContent = node.content || "";
            const newContent = currentContent
                ? currentContent + "\n\n" + text
                : text;
            updateNodeContent(nodeId, newContent);
        },
        [project, updateNodeContent]
    );

    // Selected node
    const selectedNode =
        project && selectedNodeId
            ? findNodeById(project.nodes, selectedNodeId)
            : null;

    if (!mounted) {
        return (
            <div className="loading-screen">
                <div className="loading-spinner" />
            </div>
        );
    }

    return (
        <div className={`app ${isDark ? "dark" : "light"}`}>
            {!project ? (
                // If no project is active, show the Dashboard/TemplateSelector
                <TemplateSelector onSelect={handleTemplateSelect} />
            ) : (
                <>
                    <Header
                        projectTitle={project.title}
                        isDark={isDark}
                        onToggleTheme={handleToggleTheme}
                        onNewProject={handleReturnToDashboard} // Turned into a dashboard button
                        onOpenAISettings={() => setShowAISettings(true)}
                    />
                    <AISettingsModal
                        isOpen={showAISettings}
                        onClose={() => setShowAISettings(false)}
                    />
                    <main className="main-content">
                        <Allotment defaultSizes={[550, 450]} separator={true}>
                            <Allotment.Pane minSize={400}>
                                <Allotment defaultSizes={[220, 380]} vertical={false}>
                                    <Allotment.Pane minSize={180} maxSize={350}>
                                        <LeftPanel
                                            nodes={project.nodes}
                                            selectedNodeId={selectedNodeId}
                                            searchQuery={searchQuery}
                                            onSelect={(id) => {
                                                // Prevent the editor scroll listener from immediately overriding
                                                // the user's tree selection during programmatic scroll.
                                                suppressEditorSelectionUntilRef.current = Date.now() + 600;
                                                setScrollToNonce((n) => n + 1);
                                                setSelectedNode(id);
                                            }}
                                            onToggle={toggleNodeExpand}
                                            onAddChild={handleAddChild}
                                            onRename={handleRename}
                                            onDelete={handleDelete}
                                            onSearchChange={setSearchQuery}
                                            onExpandAll={expandAll}
                                            onCollapseAll={collapseAll}
                                            onMove={handleMoveNode}
                                        />
                                    </Allotment.Pane>
                                    <Allotment.Pane minSize={280}>
                                        <NodeEditor
                                            node={selectedNode}
                                            isDark={isDark}
                                            onContentChange={handleNodeContentChange}
                                            onChipClick={handleChipClick}
                                            markdownContent={project.markdownContent}
                                        />
                                    </Allotment.Pane>
                                </Allotment>
                            </Allotment.Pane>
                            <Allotment.Pane minSize={300}>
                                <RightPanel
                                    markdownContent={project.markdownContent}
                                    isDark={isDark}
                                    onMarkdownChange={updateMarkdownContent}
                                    onSync={handleMarkdownSync}
                                    selectedNodeId={selectedNodeId}
                                    scrollToNonce={scrollToNonce}
                                    onActiveNodeIdChange={(id) => {
                                        if (!id) return;
                                        if (Date.now() < suppressEditorSelectionUntilRef.current) return;
                                        if (id === selectedNodeId) return;
                                        setSelectedNode(id);
                                    }}
                                />
                            </Allotment.Pane>
                        </Allotment>
                    </main>
                </>
            )}
        </div>
    );
}
