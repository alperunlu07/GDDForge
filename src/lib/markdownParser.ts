import { GDDNode } from "@/types/gdd";
import { v4 as uuidv4 } from "uuid";

// We embed stable node ids into the markdown as HTML comments to avoid ambiguity
// when multiple sections share the same title.
// Example:
// <!-- gddforge:id=550e8400-e29b-41d4-a716-446655440000 -->
// ## Characters
const ID_MARKER_RE = /^<!--\s*gddforge:id=([a-f0-9-]+)\s*-->\s*$/i;

// Fallback helper (legacy): find an id in the existing tree by title.
function findNodeIdByTitle(nodes: GDDNode[], title: string): string | null {
    for (const node of nodes) {
        if (node.title === title) return node.id;
        if (node.children) {
            const found = findNodeIdByTitle(node.children, title);
            if (found) return found;
        }
    }
    return null;
}

export function parseMarkdownToNodes(
    markdown: string,
    existingNodes: GDDNode[]
): GDDNode[] {
    const lines = markdown.split("\n");
    const rootNodes: GDDNode[] = [];

    // Stack to track hierarchy (most recently added parents)
    // If the stack is empty, we're at the root level.
    const stack: GDDNode[] = [];

    let currentContentBuffer: string[] = [];

    // Flush the current buffer into the node at the top of the stack
    const flushContent = () => {
        if (stack.length > 0 && currentContentBuffer.length > 0) {
            const lastNode = stack[stack.length - 1];
            const content = currentContentBuffer.join("\n").trim();

            // If the node already has content (e.g., text continuing after a subheading)
            // Append it (in practice appending is safer than overwriting)
            if (lastNode.content) {
                lastNode.content += "\n\n" + content;
            } else {
                lastNode.content = content;
            }
            currentContentBuffer = [];
        } else if (stack.length === 0 && currentContentBuffer.length > 0) {
            // There's content at the root level without a heading -> we could create an "Introduction" node to preserve it
            // For now, we skip it (GDD format should start with a heading)
            currentContentBuffer = [];
        }
    };

    // If we see an id marker line, we attach it to the next heading.
    let pendingId: string | null = null;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        const markerMatch = line.match(ID_MARKER_RE);
        if (markerMatch) {
            pendingId = markerMatch[1];
            continue;
        }

        // Regex: 1-6 '#' characters at the start, then whitespace, then text
        const headerMatch = line.match(/^(#{1,6})\s+(.+)$/);

        if (headerMatch) {
            // Found a new heading -> flush the previous content
            flushContent();

            const level = headerMatch[1].length;
            const title = headerMatch[2].trim();

            // Recover id (prefer explicit marker; fallback to legacy title match)
            const existingId = pendingId || findNodeIdByTitle(existingNodes, title);
            pendingId = null;

            const newNode: GDDNode = {
                id: existingId || uuidv4(),
                title,
                level,
                order: 0,
                content: "",
                children: [],
                isExpanded: true,
                isCustom: !existingId,
            };

            // Stack management: where does the new node belong?
            // If the last node in the stack has a level >= the new node,
            // that node (and possibly others above it) can no longer be a parent (sibling/uncle case).
            // Pop it from the stack.
            while (stack.length > 0 && stack[stack.length - 1].level >= level) {
                stack.pop();
            }

            if (stack.length === 0) {
                // Add to root
                newNode.order = rootNodes.length;
                rootNodes.push(newNode);
            } else {
                // Add to parent
                const parent = stack[stack.length - 1];
                if (!parent.children) parent.children = [];
                newNode.order = parent.children.length;
                parent.children.push(newNode);
            }

            // The new node becomes the current parent candidate
            stack.push(newNode);
        } else {
            // Not a heading -> content line
            currentContentBuffer.push(line);
        }
    }

    // Loop finished -> flush remaining content
    flushContent();

    return rootNodes;
}
