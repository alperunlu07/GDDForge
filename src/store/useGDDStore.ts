import { create } from "zustand";
import { persist } from "zustand/middleware";
import { GDDNode, GDDProject, GDDTemplate } from "@/types/gdd";
import { v4 as uuidv4 } from "uuid";
import { parseMarkdownToNodes } from "@/lib/markdownParser";

// --- Helper Functions ---

function hasStableIdMarkers(markdown: string): boolean {
    return markdown.includes("<!-- gddforge:id=");
}

function generateMarkdownFromNodes(nodes: GDDNode[], depth = 0): string {
    let md = "";
    for (const node of nodes) {
        const prefix = "#".repeat(Math.min(node.level + depth, 6));
        // Stable id marker (prevents ambiguity when titles are duplicated)
        md += `<!-- gddforge:id=${node.id} -->\n`;
        md += `${prefix} ${node.title}\n\n`;
        if (node.content) {
            md += `${node.content}\n\n`;
        }
        if (node.children && node.children.length > 0) {
            md += generateMarkdownFromNodes(node.children, depth);
        }
    }
    return md;
}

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

function removeNodeById(nodes: GDDNode[], id: string): GDDNode[] {
    return nodes
        .filter((n) => n.id !== id)
        .map((n) => ({
            ...n,
            children: n.children ? removeNodeById(n.children, id) : undefined,
        }));
}

// NOTE: findParentNode was removed because it was unused.

function deepUpdateNode(
    nodes: GDDNode[],
    id: string,
    updater: (node: GDDNode) => GDDNode
): GDDNode[] {
    return nodes.map((node) => {
        if (node.id === id) {
            return updater(node);
        }
        if (node.children) {
            return { ...node, children: deepUpdateNode(node.children, id, updater) };
        }
        return node;
    });
}

function setAllExpanded(nodes: GDDNode[], expanded: boolean): GDDNode[] {
    return nodes.map((n) => ({
        ...n,
        isExpanded: expanded,
        children: n.children ? setAllExpanded(n.children, expanded) : undefined,
    }));
}

function deepClone<T>(obj: T): T {
    // Nodes/projects are plain JSON data.
    return JSON.parse(JSON.stringify(obj)) as T;
}

function makeSnapshot(project: GDDProject, selectedNodeId: string | null): ProjectSnapshot {
    return {
        project: deepClone(project),
        selectedNodeId,
    };
}

// --- Store Interface ---

type UserTemplate = GDDTemplate & { createdAt: string };

type ProjectSnapshot = {
    project: GDDProject;
    selectedNodeId: string | null;
};

type HistoryEntry = {
    id: string;
    label: string;
    createdAt: string;
    snapshot: ProjectSnapshot;
};

interface GDDStore {
    // History (internal helpers)
    _pushHistory?: (label: string, snapshot: ProjectSnapshot) => void;
    _scheduleCheckpoint?: (key: string, label: string) => void;
    // Multi-project State
    projects: GDDProject[];
    activeProjectId: string | null;

    // User templates (local-only)
    userTemplates: UserTemplate[];

    // History (active project only)
    history: HistoryEntry[];
    future: HistoryEntry[];

    // UI Info
    selectedNodeId: string | null;
    searchQuery: string;

    // Templates
    templates: GDDTemplate[];
    isLoadingTemplates: boolean;

    // Actions
    fetchTemplates: () => Promise<void>;

    // Project Management
    createProject: (templateId: string, projectTitle: string) => void;
    setActiveProject: (projectId: string | null) => void;
    deleteProject: (projectId: string) => void;
    renameProject: (projectId: string, newTitle: string) => void;
    importProject: (project: GDDProject) => void;
    setCompletionMinChars: (projectId: string, minChars: number) => void;
    setExportSettings: (projectId: string, patch: Partial<NonNullable<GDDProject["exportSettings"]>>) => void;

    // Template Management (local-only)
    saveProjectAsTemplate: (projectId: string, templateName: string, description: string) => void;
    deleteUserTemplate: (templateId: string) => void;

    // History
    undo: () => void;
    redo: () => void;
    jumpToHistory: (entryId: string) => void;

    // Node Actions (on Active Project)
    setSelectedNode: (nodeId: string | null) => void;
    toggleNodeExpand: (nodeId: string) => void;
    updateNodeContent: (nodeId: string, content: string) => void;
    updateMarkdownContent: (content: string) => void;
    syncNodesFromMarkdown: (markdown: string) => void;
    addChildNode: (parentId: string, title: string) => void;
    renameNode: (nodeId: string, newTitle: string) => void;
    deleteNode: (nodeId: string) => void;
    moveNode: (activeId: string, overId: string) => void;
    setSearchQuery: (query: string) => void;
    expandAll: () => void;
    collapseAll: () => void;
}

// --- Store Implementation ---

const HISTORY_LIMIT = 10;
const CHECKPOINT_DEBOUNCE_MS = 2000;
const checkpointTimers = new Map<string, ReturnType<typeof setTimeout>>();

export const useGDDStore = create<GDDStore>()(
    persist(
        (set, get) => ({
            undo: () => {
                const { history, future, projects, activeProjectId } = get();
                if (!activeProjectId) return;
                if (history.length <= 1) return;

                const current = history[history.length - 1];
                const prev = history[history.length - 2];

                set({
                    projects: projects.map(p => (p.id === activeProjectId ? deepClone(prev.snapshot.project) : p)),
                    selectedNodeId: prev.snapshot.selectedNodeId,
                    history: history.slice(0, -1),
                    future: [current, ...future].slice(0, HISTORY_LIMIT),
                });
            },

            redo: () => {
                const { history, future, projects, activeProjectId } = get();
                if (!activeProjectId) return;
                if (future.length === 0) return;

                const next = future[0];

                set({
                    projects: projects.map(p => (p.id === activeProjectId ? deepClone(next.snapshot.project) : p)),
                    selectedNodeId: next.snapshot.selectedNodeId,
                    history: [...history, next].slice(-HISTORY_LIMIT),
                    future: future.slice(1),
                });
            },

            jumpToHistory: (entryId: string) => {
                const { history, future, projects, activeProjectId } = get();
                if (!activeProjectId) return;
                const idx = history.findIndex(h => h.id === entryId);
                if (idx === -1) return;
                if (idx === history.length - 1) return;

                const current = history[history.length - 1];
                const target = history[idx];
                const movedToFuture = history.slice(idx + 1);

                set({
                    projects: projects.map(p => (p.id === activeProjectId ? deepClone(target.snapshot.project) : p)),
                    selectedNodeId: target.snapshot.selectedNodeId,
                    history: history.slice(0, idx + 1),
                    future: [...movedToFuture.reverse(), current, ...future].slice(0, HISTORY_LIMIT),
                });
            },

            // internal helper: push a history entry for the active project
            _pushHistory: (label: string, snapshot: ProjectSnapshot) => {
                const { history } = get();
                const entry: HistoryEntry = {
                    id: uuidv4(),
                    label,
                    createdAt: new Date().toISOString(),
                    snapshot,
                };
                set({
                    history: [...history, entry].slice(-HISTORY_LIMIT),
                    future: [],
                });
            },

            // internal helper: debounce a checkpoint entry
            _scheduleCheckpoint: (key: string, label: string) => {
                const existing = checkpointTimers.get(key);
                if (existing) clearTimeout(existing);
                const t = setTimeout(() => {
                    checkpointTimers.delete(key);
                    const { projects, activeProjectId, selectedNodeId } = get();
                    if (!activeProjectId) return;
                    const p = projects.find(pr => pr.id === activeProjectId);
                    if (!p) return;
                    get()._pushHistory?.(label, makeSnapshot(p, selectedNodeId));
                }, CHECKPOINT_DEBOUNCE_MS);
                checkpointTimers.set(key, t);
            },

            // state + actions

            projects: [],
            activeProjectId: null,
            userTemplates: [],
            history: [],
            future: [],
            selectedNodeId: null,
            searchQuery: "",
            templates: [],
            isLoadingTemplates: false,

            fetchTemplates: async () => {
                set({ isLoadingTemplates: true });
                try {
                    const res = await fetch('/api/templates');
                    if (!res.ok) throw new Error('Failed to fetch templates');
                    const data = await res.json();
                    set({ templates: data, isLoadingTemplates: false });
                } catch (err) {
                    console.error('Failed to fetch templates:', err);
                    set({ isLoadingTemplates: false });
                }
            },

            // --- Project Management ---

            createProject: (templateId, projectTitle) => {
                const { templates, userTemplates, projects } = get();
                const template = templates.find((t) => t.id === templateId) || userTemplates.find((t) => t.id === templateId);

                if (!template) {
                    console.error("Template not found:", templateId);
                    return;
                }

                // Clone nodes
                const deepCloneNodes = (nodes: GDDNode[]): GDDNode[] =>
                    nodes.map((n) => ({
                        ...n,
                        id: uuidv4(),
                        isExpanded: true,
                        children: n.children ? deepCloneNodes(n.children) : undefined,
                    }));

                const clonedNodes = deepCloneNodes(template.nodes);
                const markdown = generateMarkdownFromNodes(clonedNodes);

                const newProject: GDDProject = {
                    id: uuidv4(),
                    title: projectTitle,
                    genre: template.genreName,
                    nodes: clonedNodes,
                    markdownContent: markdown,
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                };

                const baseEntry: HistoryEntry = {
                    id: uuidv4(),
                    label: "Create project",
                    createdAt: new Date().toISOString(),
                    snapshot: makeSnapshot(newProject, null),
                };

                set({
                    projects: [...projects, newProject],
                    activeProjectId: newProject.id,
                    selectedNodeId: null,
                    history: [baseEntry],
                    future: [],
                });
            },

            setActiveProject: (projectId) => {
                const { projects } = get();

                if (!projectId) {
                    set({ activeProjectId: null, selectedNodeId: null, searchQuery: "", history: [], future: [] });
                    return;
                }

                // One-time migration: ensure active project markdown contains stable id markers.
                const p0 = projects.find(pr => pr.id === projectId);
                if (p0 && !hasStableIdMarkers(p0.markdownContent)) {
                    const migratedMarkdown = generateMarkdownFromNodes(p0.nodes);
                    const migratedProject = { ...p0, markdownContent: migratedMarkdown, updatedAt: new Date().toISOString() };
                    const baseEntry: HistoryEntry = {
                        id: uuidv4(),
                        label: "Open project",
                        createdAt: new Date().toISOString(),
                        snapshot: makeSnapshot(migratedProject, null),
                    };
                    set({
                        projects: projects.map(pr => (pr.id === projectId ? migratedProject : pr)),
                        activeProjectId: projectId,
                        selectedNodeId: null,
                        searchQuery: "",
                        history: [baseEntry],
                        future: [],
                    });
                    return;
                }

                if (p0) {
                    const baseEntry: HistoryEntry = {
                        id: uuidv4(),
                        label: "Open project",
                        createdAt: new Date().toISOString(),
                        snapshot: makeSnapshot(p0, null),
                    };
                    set({ activeProjectId: projectId, selectedNodeId: null, searchQuery: "", history: [baseEntry], future: [] });
                    return;
                }

                set({ activeProjectId: projectId, selectedNodeId: null, searchQuery: "" });
            },

            deleteProject: (projectId) => {
                const { projects, activeProjectId } = get();
                const newProjects = projects.filter((p) => p.id !== projectId);
                // If the deleted project is active, switch to another one or set to null
                let newActiveId = activeProjectId;
                if (activeProjectId === projectId) {
                    newActiveId = newProjects.length > 0 ? newProjects[0].id : null;
                }
                set({ projects: newProjects, activeProjectId: newActiveId });
            },

            renameProject: (projectId, newTitle) => {
                const { projects, activeProjectId, selectedNodeId } = get();
                const updatedProjects = projects.map(p =>
                    p.id === projectId
                        ? { ...p, title: newTitle, updatedAt: new Date().toISOString() }
                        : p
                );
                set({ projects: updatedProjects });

                if (activeProjectId === projectId) {
                    const p2 = updatedProjects.find(p => p.id === projectId);
                    if (p2) get()._pushHistory?.("Rename project", makeSnapshot(p2, selectedNodeId));
                }
            },

            setCompletionMinChars: (projectId, minChars) => {
                const { projects, activeProjectId, selectedNodeId } = get();
                const mc = Math.max(0, Math.min(10000, Math.floor(minChars)));

                const updatedProjects = projects.map(p =>
                    p.id === projectId
                        ? { ...p, completion: { ...(p.completion || {}), minChars: mc }, updatedAt: new Date().toISOString() }
                        : p
                );

                set({ projects: updatedProjects });

                if (activeProjectId === projectId) {
                    const p2 = updatedProjects.find(p => p.id === projectId);
                    if (p2) get()._pushHistory?.("Update completion criteria", makeSnapshot(p2, selectedNodeId));
                }
            },

            setExportSettings: (projectId, patch) => {
                const { projects, activeProjectId, selectedNodeId } = get();

                const updatedProjects = projects.map(p => {
                    if (p.id !== projectId) return p;
                    const current = p.exportSettings || {};
                    return {
                        ...p,
                        exportSettings: { ...current, ...patch },
                        updatedAt: new Date().toISOString(),
                    };
                });

                set({ projects: updatedProjects });

                if (activeProjectId === projectId) {
                    const p2 = updatedProjects.find(p => p.id === projectId);
                    if (p2) get()._pushHistory?.("Update export settings", makeSnapshot(p2, selectedNodeId));
                }
            },

            importProject: (project) => {
                const { projects } = get();
                // Giving the imported project a new id is generally safer
                const newProject: GDDProject = { ...project, id: uuidv4() };

                // One-time normalization: ensure imported markdown contains stable id markers.
                const normalizedMarkdown = hasStableIdMarkers(newProject.markdownContent)
                    ? newProject.markdownContent
                    : generateMarkdownFromNodes(newProject.nodes);

                set({
                    projects: [...projects, { ...newProject, markdownContent: normalizedMarkdown }],
                    activeProjectId: newProject.id
                });
            },

            saveProjectAsTemplate: (projectId, templateName, description) => {
                const { projects, userTemplates } = get();
                const p = projects.find(pr => pr.id === projectId);
                if (!p) return;

                const stripContent = (nodes: GDDNode[]): GDDNode[] =>
                    nodes.map((n) => ({
                        ...n,
                        // Template should not ship with user content
                        content: "",
                        isExpanded: true,
                        children: n.children ? stripContent(n.children) : undefined,
                    }));

                const t: UserTemplate = {
                    id: uuidv4(),
                    genreName: templateName.trim() || p.title,
                    description: description.trim() || "User template",
                    nodes: stripContent(p.nodes),
                    createdAt: new Date().toISOString(),
                };

                set({ userTemplates: [t, ...userTemplates] });
            },

            deleteUserTemplate: (templateId) => {
                const { userTemplates } = get();
                set({ userTemplates: userTemplates.filter(t => t.id !== templateId) });
            },

            // --- Node Actions (Operate on activeProject) ---

            // Helper to modify the active project
            // (We can't define private helpers inside the store, so we repeat the logic)

            setSelectedNode: (nodeId) => set({ selectedNodeId: nodeId }),

            toggleNodeExpand: (nodeId) => {
                const { projects, activeProjectId } = get();
                if (!activeProjectId) return;

                set({
                    projects: projects.map(p => {
                        if (p.id !== activeProjectId) return p;
                        return {
                            ...p,
                            nodes: deepUpdateNode(p.nodes, nodeId, (n) => ({ ...n, isExpanded: !n.isExpanded })),
                            updatedAt: new Date().toISOString()
                        };
                    })
                });
            },

            updateNodeContent: (nodeId, content) => {
                const { projects, activeProjectId } = get();
                if (!activeProjectId) return;

                set({
                    projects: projects.map(p => {
                        if (p.id !== activeProjectId) return p;
                        const updatedNodes = deepUpdateNode(p.nodes, nodeId, (n) => ({ ...n, content }));
                        return {
                            ...p,
                            nodes: updatedNodes,
                            markdownContent: generateMarkdownFromNodes(updatedNodes),
                            updatedAt: new Date().toISOString()
                        };
                    })
                });

                // Debounced history checkpoint
                get()._scheduleCheckpoint?.(`${activeProjectId}:node:${nodeId}`, "Edit section content");
            },

            updateMarkdownContent: (content) => {
                const { projects, activeProjectId } = get();
                if (!activeProjectId) return;

                set({
                    projects: projects.map(p => {
                        if (p.id !== activeProjectId) return p;
                        return {
                            ...p,
                            markdownContent: content,
                            updatedAt: new Date().toISOString()
                        };
                    })
                });

                // Debounced history checkpoint
                get()._scheduleCheckpoint?.(`${activeProjectId}:markdown`, "Edit markdown");
            },

            syncNodesFromMarkdown: (markdown) => {
                const { projects, activeProjectId } = get();
                if (!activeProjectId) return;

                set({
                    projects: projects.map(p => {
                        if (p.id !== activeProjectId) return p;
                        // Parse and sync nodes from Markdown
                        const newNodes = parseMarkdownToNodes(markdown, p.nodes);
                        return {
                            ...p,
                            nodes: newNodes,
                            markdownContent: markdown,
                            updatedAt: new Date().toISOString()
                        };
                    })
                });
            },

            addChildNode: (parentId, title) => {
                const { projects, activeProjectId, selectedNodeId } = get();
                if (!activeProjectId) return;
                const project = projects.find(p => p.id === activeProjectId);
                if (!project) return;

                const parent = findNodeById(project.nodes, parentId);
                const childLevel = parent ? parent.level + 1 : 2;
                const childOrder = parent?.children ? parent.children.length + 1 : 1;

                const newNode: GDDNode = {
                    id: uuidv4(),
                    title,
                    level: childLevel,
                    order: childOrder,
                    isExpanded: false,
                    content: "",
                    isCustom: true,
                    children: [],
                };

                const updatedProjects = projects.map(p => {
                    if (p.id !== activeProjectId) return p;
                    const updatedNodes = deepUpdateNode(p.nodes, parentId, (n) => ({
                        ...n,
                        isExpanded: true,
                        children: [...(n.children || []), newNode],
                    }));
                    return {
                        ...p,
                        nodes: updatedNodes,
                        markdownContent: generateMarkdownFromNodes(updatedNodes),
                        updatedAt: new Date().toISOString()
                    };
                });

                set({ projects: updatedProjects });

                const p2 = updatedProjects.find(p => p.id === activeProjectId);
                if (p2) get()._pushHistory?.("Add section", makeSnapshot(p2, selectedNodeId));
            },

            renameNode: (nodeId, newTitle) => {
                const { projects, activeProjectId, selectedNodeId } = get();
                if (!activeProjectId) return;

                const updatedProjects = projects.map(p => {
                    if (p.id !== activeProjectId) return p;
                    const updatedNodes = deepUpdateNode(p.nodes, nodeId, (n) => ({ ...n, title: newTitle }));
                    return {
                        ...p,
                        nodes: updatedNodes,
                        markdownContent: generateMarkdownFromNodes(updatedNodes),
                        updatedAt: new Date().toISOString()
                    };
                });

                set({ projects: updatedProjects });

                const p2 = updatedProjects.find(p => p.id === activeProjectId);
                if (p2) get()._pushHistory?.("Rename section", makeSnapshot(p2, selectedNodeId));
            },

            deleteNode: (nodeId) => {
                const { projects, activeProjectId, selectedNodeId } = get();
                if (!activeProjectId) return;
                const project = projects.find(p => p.id === activeProjectId);
                if (!project) return;

                const updatedNodes = removeNodeById(project.nodes, nodeId);
                const newSelected = selectedNodeId === nodeId ? null : selectedNodeId;

                const updatedProjects = projects.map(p => {
                    if (p.id !== activeProjectId) return p;
                    return {
                        ...p,
                        nodes: updatedNodes,
                        markdownContent: generateMarkdownFromNodes(updatedNodes),
                        updatedAt: new Date().toISOString()
                    };
                });

                set({ projects: updatedProjects, selectedNodeId: newSelected });

                const p2 = updatedProjects.find(p => p.id === activeProjectId);
                if (p2) get()._pushHistory?.("Delete section", makeSnapshot(p2, newSelected));
            },

            moveNode: (activeId, overId) => {
                const { projects, activeProjectId, selectedNodeId } = get();
                if (!activeProjectId) return;

                const deepMove = (nodes: GDDNode[]): GDDNode[] => {
                    const activeIndex = nodes.findIndex((n) => n.id === activeId);
                    const overIndex = nodes.findIndex((n) => n.id === overId);

                    if (activeIndex !== -1 && overIndex !== -1) {
                        const newNodes = [...nodes];
                        const [movedNode] = newNodes.splice(activeIndex, 1);
                        newNodes.splice(overIndex, 0, movedNode);
                        return newNodes.map((n, idx) => ({ ...n, order: idx + 1 }));
                    }

                    return nodes.map((node) => ({
                        ...node,
                        children: node.children ? deepMove(node.children) : undefined,
                    }));
                };

                const updatedProjects = projects.map(p => {
                    if (p.id !== activeProjectId) return p;
                    const updatedNodes = deepMove(p.nodes);
                    return {
                        ...p,
                        nodes: updatedNodes,
                        markdownContent: generateMarkdownFromNodes(updatedNodes),
                        updatedAt: new Date().toISOString()
                    };
                });

                set({ projects: updatedProjects });

                const p2 = updatedProjects.find(p => p.id === activeProjectId);
                if (p2) get()._pushHistory?.("Move section", makeSnapshot(p2, selectedNodeId));
            },

            setSearchQuery: (query) => set({ searchQuery: query }),

            expandAll: () => {
                const { projects, activeProjectId } = get();
                if (!activeProjectId) return;

                set({
                    projects: projects.map(p => {
                        if (p.id !== activeProjectId) return p;
                        return {
                            ...p,
                            nodes: setAllExpanded(p.nodes, true)
                        };
                    })
                });
            },

            collapseAll: () => {
                const { projects, activeProjectId } = get();
                if (!activeProjectId) return;

                set({
                    projects: projects.map(p => {
                        if (p.id !== activeProjectId) return p;
                        return {
                            ...p,
                            nodes: setAllExpanded(p.nodes, false)
                        };
                    })
                });
            },
        }),
        {
            name: "gddforge-storage",
            version: 2, // Version 2: Add local user templates
            migrate: (persistedState: unknown, version) => {
                // If version is 0 (there used to be a single project) -> migrate
                if (version === 0) {
                    const ps = (persistedState ?? {}) as { project?: unknown };
                    const oldProject = ps.project as GDDProject | undefined;
                    const migratedProjects = oldProject ? [oldProject] : [];
                    return {
                        ...(ps as object),
                        projects: migratedProjects,
                        activeProjectId: oldProject?.id || null,
                        userTemplates: [],
                    };
                }

                // If version is 1 -> add userTemplates
                if (version === 1) {
                    const ps = (persistedState ?? {}) as { userTemplates?: unknown };
                    const ut = Array.isArray(ps.userTemplates) ? (ps.userTemplates as UserTemplate[]) : [];
                    return {
                        ...(ps as object),
                        userTemplates: ut,
                    };
                }

                return (persistedState ?? {}) as object;
            },
            partialize: (state) => ({
                projects: state.projects,
                activeProjectId: state.activeProjectId,
                userTemplates: state.userTemplates,
                selectedNodeId: state.selectedNodeId,
            } as unknown as GDDStore),
        }
    )
);
