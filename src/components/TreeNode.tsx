"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import {
    ChevronRight,
    ChevronDown,
    FileText,
    Plus,
    Pencil,
    Trash2,
    Check,
    X,
    GripVertical,
} from "lucide-react";
import { GDDNode } from "@/types/gdd";
import { useSortable, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

interface TreeNodeProps {
    node: GDDNode;
    selectedId: string | null;
    onSelect: (id: string) => void;
    onToggle: (id: string) => void;
    onAddChild: (parentId: string, title: string) => void;
    onRename: (id: string, newTitle: string) => void;
    onDelete: (id: string) => void;
    searchQuery: string;
    depth?: number;
    indexPrefix?: string;
}

function matchesSearch(node: GDDNode, query: string): boolean {
    if (!query) return true;
    const q = query.toLowerCase();

    const fields: Array<string | undefined> = [
        node.title,
        node.description,
        node.content,
        ...(node.suggestedAnswers || []),
    ];

    if (fields.some((f) => (f || "").toLowerCase().includes(q))) return true;

    if (node.children) {
        return node.children.some((child) => matchesSearch(child, q));
    }

    return false;
}

export default function TreeNodeItem({
    node,
    selectedId,
    onSelect,
    onToggle,
    onAddChild,
    onRename,
    onDelete,
    searchQuery,
    depth = 0,
    indexPrefix = "",
}: TreeNodeProps) {
    const [showActions, setShowActions] = useState(false);
    const [isRenaming, setIsRenaming] = useState(false);
    const [renameValue, setRenameValue] = useState(node.title);
    const [isAdding, setIsAdding] = useState(false);
    const [newChildTitle, setNewChildTitle] = useState("");
    const renameInputRef = useRef<HTMLInputElement>(null);
    const addInputRef = useRef<HTMLInputElement>(null);

    // DnD setup (only enabled when not searching)
    const isSortable = !searchQuery;
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({
        id: node.id,
        disabled: !isSortable,
        data: {
            type: "Node",
            node,
        }
    });

    const style = {
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
        // Provide indentation via a CSS variable (keeps layout styling in CSS)
        ["--tree-indent" as unknown as string]: `${depth * 16 + 8}px`,
    } as React.CSSProperties;

    const hasChildren = node.children && node.children.length > 0;
    const isSelected = selectedId === node.id;

    // Focus rename input
    useEffect(() => {
        if (isRenaming && renameInputRef.current) {
            renameInputRef.current.focus();
            renameInputRef.current.select();
        }
    }, [isRenaming]);

    // Focus add input
    useEffect(() => {
        if (isAdding && addInputRef.current) {
            addInputRef.current.focus();
        }
    }, [isAdding]);

    const handleRenameSubmit = useCallback(() => {
        const trimmed = renameValue.trim();
        if (trimmed && trimmed !== node.title) {
            onRename(node.id, trimmed);
        }
        setIsRenaming(false);
    }, [renameValue, node.id, node.title, onRename]);

    const handleRenameKeyDown = useCallback(
        (e: React.KeyboardEvent) => {
            if (e.key === "Enter") {
                handleRenameSubmit();
            } else if (e.key === "Escape") {
                setRenameValue(node.title);
                setIsRenaming(false);
            }
        },
        [handleRenameSubmit, node.title]
    );

    const handleAddSubmit = useCallback(() => {
        const trimmed = newChildTitle.trim();
        if (trimmed) {
            onAddChild(node.id, trimmed);
        }
        setNewChildTitle("");
        setIsAdding(false);
    }, [newChildTitle, node.id, onAddChild]);

    const handleAddKeyDown = useCallback(
        (e: React.KeyboardEvent) => {
            if (e.key === "Enter") {
                handleAddSubmit();
            } else if (e.key === "Escape") {
                setNewChildTitle("");
                setIsAdding(false);
            }
        },
        [handleAddSubmit]
    );

    const handleDeleteClick = useCallback(
        (e: React.MouseEvent) => {
            e.stopPropagation();
            onDelete(node.id);
        },
        [node.id, onDelete]
    );

    const rowRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (isSelected && rowRef.current) {
            rowRef.current.scrollIntoView({ block: "nearest" });
        }
    }, [isSelected]);

    if (searchQuery && !matchesSearch(node, searchQuery)) {
        return null;
    }

    return (
        <div
            className="tree-node-wrapper"
            ref={setNodeRef}
            style={style}
        >
            <div
                ref={rowRef}
                className={`tree-node ${isSelected ? "tree-node-selected" : ""} ${depth === 0 ? "tree-node-root" : ""}`}
                onClick={() => {
                    if (!isRenaming) onSelect(node.id);
                }}
                onMouseEnter={() => setShowActions(true)}
                onMouseLeave={() => setShowActions(false)}
            >
                {/* Drag Handle */}
                {isSortable && showActions && (
                    <div
                        className="tree-drag-handle"
                        {...attributes}
                        {...listeners}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <GripVertical size={12} />
                    </div>
                )}

                <div className="tree-node-left">
                    {hasChildren || (node.children && node.children.length === 0) ? (
                        <button
                            className="tree-expand-btn"
                            onClick={(e) => {
                                e.stopPropagation();
                                onToggle(node.id);
                            }}
                        >
                            {node.isExpanded ? (
                                <ChevronDown size={14} />
                            ) : (
                                <ChevronRight size={14} />
                            )}
                        </button>
                    ) : (
                        <span className="tree-expand-spacer">
                            <FileText size={12} />
                        </span>
                    )}

                    {isRenaming ? (
                        <div className="tree-inline-input-wrapper" onClick={(e) => e.stopPropagation()}>
                            <input
                                ref={renameInputRef}
                                type="text"
                                className="tree-inline-input"
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onKeyDown={handleRenameKeyDown}
                                onBlur={handleRenameSubmit}
                            />
                        </div>
                    ) : (
                        <span className="tree-node-title" onDoubleClick={(e) => {
                            e.stopPropagation();
                            setIsRenaming(true);
                        }}>
                            {/* Number prefix (when not searching) */}
                            {indexPrefix && !searchQuery && (
                                <span className="tree-node-index-prefix">
                                    {indexPrefix}
                                </span>
                            )}
                            {node.title}
                        </span>
                    )}
                </div>

                {showActions && !isRenaming && (
                    <div className="tree-node-actions">
                        <button
                            className="tree-action-btn"
                            onClick={(e) => {
                                e.stopPropagation();
                                setIsAdding(true);
                            }}
                            title="Add sub-section"
                        >
                            <Plus size={12} />
                        </button>
                        <button
                            className="tree-action-btn"
                            onClick={(e) => {
                                e.stopPropagation();
                                setRenameValue(node.title);
                                setIsRenaming(true);
                            }}
                            title="Rename"
                        >
                            <Pencil size={12} />
                        </button>
                        <button
                            className="tree-action-btn tree-action-delete"
                            onClick={handleDeleteClick}
                            title="Delete"
                        >
                            <Trash2 size={12} />
                        </button>
                    </div>
                )}
            </div>

            {/* Inline input for adding a sub-section */}
            {isAdding && (
                <div
                    className="tree-add-inline"
                    style={{ ["--tree-indent" as unknown as string]: `${(depth + 1) * 16 + 26}px` } as React.CSSProperties }
                >
                    <input
                        ref={addInputRef}
                        type="text"
                        className="tree-inline-input"
                        placeholder="New sub-section name..."
                        value={newChildTitle}
                        onChange={(e) => setNewChildTitle(e.target.value)}
                        onKeyDown={handleAddKeyDown}
                        onBlur={() => {
                            if (!newChildTitle.trim()) setIsAdding(false);
                        }}
                    />
                    <div className="tree-inline-actions">
                        <button
                            className="tree-inline-confirm"
                            onClick={handleAddSubmit}
                            title="Add"
                        >
                            <Check size={12} />
                        </button>
                        <button
                            className="tree-inline-cancel"
                            onClick={() => {
                                setNewChildTitle("");
                                setIsAdding(false);
                            }}
                            title="Cancel"
                        >
                            <X size={12} />
                        </button>
                    </div>
                </div>
            )}

            {/* Child nodes (recursive) */}
            {hasChildren && node.isExpanded && (
                <div className="tree-children">
                    <SortableContext
                        items={node.children!.map(c => c.id)}
                        strategy={verticalListSortingStrategy}
                    >
                        {node.children!.map((child, index) => (
                            <TreeNodeItem
                                key={child.id}
                                node={child}
                                selectedId={selectedId}
                                onSelect={onSelect}
                                onToggle={onToggle}
                                onAddChild={onAddChild}
                                onRename={onRename}
                                onDelete={onDelete}
                                searchQuery={searchQuery}
                                depth={depth + 1}
                                // Prefix calculation: if there is an existing prefix, append with a dot
                                indexPrefix={indexPrefix ? `${indexPrefix}.${index + 1}` : `${index + 1}`}
                            />
                        ))}
                    </SortableContext>
                </div>
            )}
        </div>
    );
}
