"use client";

import React from "react";
import {
    Search,
    ChevronsUp,
    ChevronsDown,
} from "lucide-react";
import { GDDNode } from "@/types/gdd";
import TreeNodeItem from "./TreeNode";
import {
    DndContext,
    DragEndEvent,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    closestCenter,
} from "@dnd-kit/core";
import {
    SortableContext,
    sortableKeyboardCoordinates,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";

interface LeftPanelProps {
    nodes: GDDNode[];
    selectedNodeId: string | null;
    searchQuery: string;
    onSelect: (id: string) => void;
    onToggle: (id: string) => void;
    onAddChild: (parentId: string, title: string) => void;
    onRename: (id: string, newTitle: string) => void;
    onDelete: (id: string) => void;
    onSearchChange: (query: string) => void;
    onExpandAll: () => void;
    onCollapseAll: () => void;
    onMove: (activeId: string, overId: string) => void;
}

export default function LeftPanel({
    nodes,
    selectedNodeId,
    searchQuery,
    onSelect,
    onToggle,
    onAddChild,
    onRename,
    onDelete,
    onSearchChange,
    onExpandAll,
    onCollapseAll,
    onMove,
}: LeftPanelProps) {

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 5,
            }
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    );

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event;
        if (over && active.id !== over.id) {
            onMove(active.id as string, over.id as string);
        }
    };

    return (
        <div className="left-panel">
            <div className="left-panel-header">
                <h2 className="left-panel-title">📑 GDD Guide</h2>
                <div className="left-panel-toolbar">
                    <button
                        className="toolbar-btn"
                        onClick={onExpandAll}
                        title="Expand all"
                    >
                        <ChevronsDown size={16} />
                    </button>
                    <button
                        className="toolbar-btn"
                        onClick={onCollapseAll}
                        title="Collapse all"
                    >
                        <ChevronsUp size={16} />
                    </button>
                </div>
            </div>

            <div className="search-container">
                <Search size={14} className="search-icon" />
                <input
                    type="text"
                    placeholder="Search sections..."
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    className="search-input"
                />
            </div>

            <div className="tree-container">
                <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleDragEnd}
                >
                    <SortableContext
                        items={nodes.map((n) => n.id)}
                        strategy={verticalListSortingStrategy}
                    >
                        {nodes.map((node, index) => (
                            <TreeNodeItem
                                key={node.id}
                                node={node}
                                selectedId={selectedNodeId}
                                onSelect={onSelect}
                                onToggle={onToggle}
                                onAddChild={onAddChild}
                                onRename={onRename}
                                onDelete={onDelete}
                                searchQuery={searchQuery}
                                indexPrefix={searchQuery ? undefined : `${index + 1}`}
                            />
                        ))}
                    </SortableContext>
                </DndContext>
            </div>
        </div>
    );
}
