"use client";

import React, { useEffect, useRef, useCallback, useMemo, useState } from "react";
import MarkdownEditor from "./MarkdownEditor";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import { Eye, Code, Download, FileJson, FileType, Printer, ChevronDown } from "lucide-react";
import { saveAs } from "file-saver";
import { asBlob } from "html-docx-js-typescript";
import { useReactToPrint } from "react-to-print";
import { getMedia } from "@/lib/mediaStore";
import { useGDDStore } from "@/store/useGDDStore";
import type { GDDNode } from "@/types/gdd";

interface RightPanelProps {
    markdownContent: string;
    isDark: boolean;
    onMarkdownChange: (content: string) => void;
    onSync: (content: string) => void;
    selectedNodeId?: string | null;
    onActiveNodeIdChange?: (nodeId: string | null) => void;
    scrollToNonce?: number;
}

export default function RightPanel({
    markdownContent,
    isDark,
    onMarkdownChange,
    onSync,
    selectedNodeId,
    onActiveNodeIdChange,
    scrollToNonce,
}: RightPanelProps) {
    const isTypingRef = useRef(false);
    const [viewMode, setViewMode] = useState<"editor" | "preview">("editor");
    const [showExportMenu, setShowExportMenu] = useState(false);

    const { projects, activeProjectId, setExportSettings } = useGDDStore();
    const project = useMemo(() => projects.find(p => p.id === activeProjectId) || null, [projects, activeProjectId]);

    const exportSettings = project?.exportSettings || {};
    const includeCoverPage = exportSettings.includeCoverPage ?? true;
    const preparedBy = exportSettings.preparedBy ?? "";
    const version = exportSettings.version ?? "";
    const h1StartsOnNewPage = exportSettings.h1StartsOnNewPage ?? true;
    const numberHeadings = exportSettings.numberHeadings ?? false;
    const includeToc = exportSettings.includeToc ?? false;
    const tocDepth = exportSettings.tocDepth ?? 2;
    const headerText = exportSettings.headerText ?? "";
    const footerText = exportSettings.footerText ?? "";
    const includePageNumbers = exportSettings.includePageNumbers ?? false;

    // Active print target (paged output or normal preview)
    const activePrintRef = useRef<HTMLDivElement | null>(null);

    // Preview ref (required for PDF and DOCX)
    const previewRef = useRef<HTMLDivElement>(null);

    const pagedRef = useRef<HTMLDivElement>(null);
    const pagedSourceContainerRef = useRef<HTMLDivElement | null>(null);
    const pagedTargetContainerRef = useRef<HTMLDivElement | null>(null);
    const [usePagedForPrint, setUsePagedForPrint] = useState(false);
    const [, setIsPaginating] = useState(false);

    // Editor search disabled for now.

    // Local media url cache: id -> object URL
    const mediaUrlCacheRef = useRef(new Map<string, string>());
    const [mediaUrlMap, setMediaUrlMap] = useState<Record<string, string>>({});

    const renderedMarkdown = useMemo(() => {
        return markdownContent.replace(/gddforge-media:\/\/([a-f0-9-]+)/gi, (full, id) => {
            const cached = mediaUrlMap[String(id)];
            return cached || full;
        });
    }, [markdownContent, mediaUrlMap]);

    const headingMeta = useMemo(() => {
        // For export/print features (numbering + TOC), we want to match the TREE order.
        // The tree is the source of truth; markdown can be edited manually and drift.
        const items: Array<{ level: 1 | 2 | 3; text: string; id: string }> = [];

        const walk = (nodes: GDDNode[] | undefined, depth: number) => {
            if (!nodes) return;
            for (const n of nodes) {
                const level = Math.min(3, Math.max(1, depth + 1)) as 1 | 2 | 3;
                items.push({ level, text: n.title, id: n.id });
                if (n.children?.length) walk(n.children, depth + 1);
            }
        };

        if (project?.nodes?.length) {
            walk(project.nodes, 0);
            return items;
        }

        // Fallback: parse headings from markdown (H1-H3)
        // Prefer stable ids from markers: <!-- gddforge:id=<uuid> -->
        const lines = String(markdownContent || "").split(/\r?\n/);
        let inFence = false;

        let pendingId: string | null = null;
        const markerRe = /^\s*<!--\s*gddforge:id=([a-f0-9-]+)\s*-->\s*$/i;

        for (const line of lines) {
            const fence = line.match(/^\s*```/);
            if (fence) {
                inFence = !inFence;
                continue;
            }
            if (inFence) continue;

            const marker = line.match(markerRe);
            if (marker) {
                pendingId = marker[1];
                continue;
            }

            const m = line.match(/^(#{1,3})\s+(.+?)\s*$/);
            if (!m) continue;

            const level = m[1].length as 1 | 2 | 3;
            const rawText = m[2]
                .replace(/\s+#+\s*$/, "")
                .trim();
            if (!rawText) {
                pendingId = null;
                continue;
            }

            const id = pendingId || `print-h-${items.length + 1}`;
            pendingId = null;
            items.push({ level, text: rawText, id });
        }

        return items;
    }, [markdownContent, project]);

    const tocItems = useMemo(() => {
        if (!includeToc) return [] as Array<{ level: 1 | 2 | 3; text: string; id: string }>;
        return headingMeta.filter(h => h.level <= tocDepth);
    }, [includeToc, headingMeta, tocDepth]);

    useEffect(() => {
        let cancelled = false;

        const ids = new Set<string>();
        const re = /gddforge-media:\/\/([a-f0-9-]+)/gi;
        let m: RegExpExecArray | null;
        while ((m = re.exec(markdownContent)) !== null) {
            ids.add(m[1]);
        }

        const resolveAll = async () => {
            for (const id of ids) {
                if (mediaUrlCacheRef.current.has(id)) continue;
                const rec = await getMedia(id);
                if (!rec) continue;
                const objUrl = URL.createObjectURL(rec.blob);
                if (cancelled) {
                    URL.revokeObjectURL(objUrl);
                    return;
                }
                mediaUrlCacheRef.current.set(id, objUrl);
                setMediaUrlMap((prev) => ({ ...prev, [id]: objUrl }));
            }
        };

        resolveAll();

        return () => {
            cancelled = true;
            // We intentionally keep object URLs cached for this component lifetime.
            // They will be released when the component unmounts.
        };
    }, [markdownContent]);

    useEffect(() => {
        const cache = mediaUrlCacheRef.current;
        return () => {
            // Cleanup object URLs
            for (const url of cache.values()) {
                try { URL.revokeObjectURL(url); } catch { /* noop */ }
            }
            cache.clear();
        };
    }, []);

    // Changes coming from the editor (user is typing)
    const handleEditorChange = useCallback((val: string) => {
        isTypingRef.current = true;
        onMarkdownChange(val);
    }, [onMarkdownChange]);

    // Debounced sync (only runs if the user typed)
    useEffect(() => {
        if (!isTypingRef.current) return;

        const handler = setTimeout(() => {
            onSync(markdownContent);
            isTypingRef.current = false; // Sync finished, reset the flag
        }, 1000);

        return () => clearTimeout(handler);
    }, [markdownContent, onSync]);

    // --- Export Functions ---

    const handleDownloadMarkdown = () => {
        const blob = new Blob([markdownContent], { type: "text/markdown;charset=utf-8" });
        saveAs(blob, "GDD_Project.md");
        setShowExportMenu(false);
    };

    const handleDownloadDocx = async () => {
        if (!previewRef.current && viewMode !== 'preview') {
            alert("Please switch to Preview mode first.");
            setViewMode('preview');
            setTimeout(() => handleDownloadDocx(), 100);
            return;
        }

        if (!previewRef.current) return;

        try {
            const content = previewRef.current.innerHTML;

            const buildExportBodyHtml = (html: string): string => {
                try {
                    const parser = new DOMParser();
                    const doc = parser.parseFromString(`<div id="root">${html}</div>`, "text/html");
                    const root = doc.getElementById("root");
                    if (!root) return html;

                    type TocItem = { level: 1 | 2 | 3; id: string; text: string; number?: string };
                    const tocItems: TocItem[] = [];

                    let h1 = 0;
                    let h2 = 0;
                    let h3 = 0;

                    const headings = Array.from(root.querySelectorAll("h1, h2, h3"));
                    headings.forEach((el, i) => {
                        const tag = el.tagName.toLowerCase();
                        const level = tag === "h1" ? 1 : tag === "h2" ? 2 : 3;

                        if (level === 1) {
                            h1 += 1;
                            h2 = 0;
                            h3 = 0;
                        } else if (level === 2) {
                            h2 += 1;
                            h3 = 0;
                        } else {
                            h3 += 1;
                        }

                        const num = level === 1 ? `${h1}` : level === 2 ? `${h1}.${h2}` : `${h1}.${h2}.${h3}`;

                        // Ensure each heading has a stable id for internal links
                        if (!el.id) {
                            el.id = `docx-h-${i + 1}`;
                        }

                        // Word (via HTML->DOCX) often requires a named anchor, not just an id.
                        // Add a hidden <a name="..."> anchor to improve TOC link behavior.
                        const existingAnchor = el.querySelector(":scope > a.docx-anchor");
                        if (existingAnchor) existingAnchor.remove();
                        const anchor = doc.createElement("a");
                        anchor.className = "docx-anchor";
                        anchor.setAttribute("name", el.id);
                        anchor.setAttribute("id", el.id);
                        anchor.textContent = "";
                        el.insertBefore(anchor, el.firstChild);

                        // Heading numbering (optional)
                        if (numberHeadings) {
                            const existing = el.querySelector(":scope > .docx-heading-number");
                            if (existing) existing.remove();

                            const span = doc.createElement("span");
                            span.className = "docx-heading-number";
                            span.textContent = `${num} `;
                            el.insertBefore(span, el.firstChild);
                        }

                        // TOC collection (optional)
                        if (includeToc && level <= tocDepth) {
                            const text = (el.textContent || "").trim();
                            tocItems.push({ level: level as 1 | 2 | 3, id: el.id, text, number: num });
                        }
                    });

                    if (includeToc && tocItems.length > 0) {
                        const tocWrap = doc.createElement("section");
                        tocWrap.className = "docx-toc";

                        const tocTitle = doc.createElement("h1");
                        tocTitle.textContent = "Table of Contents";
                        tocWrap.appendChild(tocTitle);

                        const list = doc.createElement("div");
                        list.className = "docx-toc-list";

                        tocItems.forEach((item) => {
                            const row = doc.createElement("div");
                            row.className = `docx-toc-item docx-toc-level-${item.level}`;

                            const a = doc.createElement("a");
                            a.setAttribute("href", `#${item.id}`);

                            const label = numberHeadings && item.number ? `${item.number} ${item.text}` : item.text;
                            a.textContent = label;

                            row.appendChild(a);
                            list.appendChild(row);
                        });

                        tocWrap.appendChild(list);

                        const br = doc.createElement("div");
                        br.className = "docx-page-break";
                        tocWrap.appendChild(br);

                        root.insertBefore(tocWrap, root.firstChild);
                    }

                    return root.innerHTML;
                } catch {
                    return html;
                }
            };

            const escapeHtml = (s: string) =>
                s.replace(/&/g, "&amp;")
                    .replace(/</g, "&lt;")
                    .replace(/>/g, "&gt;")
                    .replace(/\"/g, "&quot;")
                    .replace(/'/g, "&#39;");

            const title = escapeHtml(project?.title || "GDD Project");
            const genre = escapeHtml(project?.genre || "");
            const prepared = escapeHtml(preparedBy || "");
            const ver = escapeHtml(version || "");
            const exportDate = escapeHtml(new Date().toLocaleString());

            const coverHtml = includeCoverPage
                ? `
                <section class="docx-cover">
                    <div class="docx-cover-inner">
                        <h1 class="docx-cover-title">${title}</h1>
                        ${genre ? `<div class="docx-cover-line"><span class="docx-cover-key">Genre:</span> ${genre}</div>` : ""}
                        ${ver ? `<div class="docx-cover-line"><span class="docx-cover-key">Version:</span> ${ver}</div>` : ""}
                        ${prepared ? `<div class="docx-cover-line"><span class="docx-cover-key">Prepared by:</span> ${prepared}</div>` : ""}
                        <div class="docx-cover-line"><span class="docx-cover-key">Exported:</span> ${exportDate}</div>
                    </div>
                </section>
                <div class="docx-page-break"></div>
                `
                : "";

            const exportCss = `
                /* Base typography */
                body {
                  font-family: Calibri, Arial, sans-serif;
                  font-size: 11pt;
                  color: #111;
                }

                p {
                  margin: 0 0 10pt;
                  line-height: 1.5;
                }

                a { color: #1155cc; text-decoration: underline; }

                /* Headings */
                h1, h2, h3 {
                  font-family: Calibri, Arial, sans-serif;
                  font-weight: 700;
                }
                h1 { font-size: 22pt; margin: 20pt 0 10pt; }
                h2 { font-size: 16pt; margin: 16pt 0 8pt; }
                h3 { font-size: 13pt; margin: 12pt 0 6pt; }

                /* Lists */
                ul, ol { margin: 0 0 10pt 18pt; padding: 0; }
                li { margin: 0 0 4pt; }

                /* Tables */
                table { border-collapse: collapse; width: 100%; margin: 0 0 10pt; }
                th, td { border: 1px solid #ddd; padding: 6pt 8pt; vertical-align: top; }
                th { background: #f6f6f6; font-weight: 700; }

                /* Code */
                pre {
                  background: #f6f8fa;
                  border: 1px solid #e2e2e2;
                  padding: 10pt;
                  margin: 0 0 10pt;
                  white-space: pre-wrap;
                  word-break: break-word;
                }
                code { font-family: Consolas, "Courier New", monospace; font-size: 10pt; }

                /* Quotes */
                blockquote {
                  border-left: 3pt solid #ddd;
                  margin: 0 0 10pt;
                  padding: 0 0 0 10pt;
                  color: #333;
                }

                /* Media */
                img, video { max-width: 100%; height: auto; }

                /* Page breaks */
                .docx-page-break { page-break-before: always; break-before: page; height: 0; }

                /* Cover */
                .docx-cover { display: flex; align-items: center; justify-content: center; min-height: 90vh; }
                .docx-cover-inner { text-align: center; padding: 24pt; }
                .docx-cover-title { margin: 0 0 18pt; font-size: 28pt; }
                .docx-cover-line { margin: 6pt 0; font-size: 12pt; }
                .docx-cover-key { font-weight: 700; }

                /* Heading numbering */
                .docx-heading-number { font-weight: 700; }

                /* TOC */
                .docx-toc h1 { font-size: 18pt; margin-top: 0; }
                .docx-toc-list { margin-top: 10pt; }
                .docx-toc-item { margin: 0 0 6pt; }
                .docx-toc-item a { color: #111; text-decoration: none; }
                .docx-toc-level-2 { margin-left: 14pt; }
                .docx-toc-level-3 { margin-left: 28pt; }

                /* Hidden anchors used for internal links */
                .docx-anchor { display: none; }

                ${h1StartsOnNewPage ? `h1 { page-break-before: always; break-before: page; }
                h1:first-of-type { page-break-before: auto; break-before: auto; }` : ""}
            `;

            const exportContent = buildExportBodyHtml(content);

            const blobToDataUrl = (blob: Blob) =>
                new Promise<string>((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onerror = () => reject(new Error("Failed to read blob"));
                    reader.onload = () => resolve(String(reader.result));
                    reader.readAsDataURL(blob);
                });

            const inlineDocxMedia = async (html: string): Promise<string> => {
                try {
                    const parser = new DOMParser();
                    const doc = parser.parseFromString(`<div id="root">${html}</div>`, "text/html");
                    const root = doc.getElementById("root");
                    if (!root) return html;

                    const imgEls = Array.from(root.querySelectorAll("img"));
                    await Promise.all(imgEls.map(async (img) => {
                        const src = img.getAttribute("src") || "";
                        if (!src.startsWith("blob:")) return;
                        try {
                            const res = await fetch(src);
                            const b = await res.blob();
                            const dataUrl = await blobToDataUrl(b);
                            img.setAttribute("src", dataUrl);
                        } catch {
                            // If inlining fails, keep the original src.
                        }
                    }));

                    // Videos are not reliably embeddable via HTML->DOCX here; replace with a placeholder.
                    const videoEls = Array.from(root.querySelectorAll("video"));
                    videoEls.forEach((v) => {
                        const p = doc.createElement("p");
                        p.textContent = "[Video omitted in DOCX export]";
                        v.replaceWith(p);
                    });

                    return root.innerHTML;
                } catch {
                    return html;
                }
            };

            const inlinedExportContent = await inlineDocxMedia(exportContent);

            const htmlString = `<!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <title>GDD Export</title>
                <style>${exportCss}</style>
            </head>
            <body>
                ${coverHtml}
                ${inlinedExportContent}
            </body>
            </html>`;

            const data = await asBlob(htmlString, {
                orientation: 'portrait',
                margins: { top: 720, right: 720, bottom: 720, left: 720 }
            });

            // Ensure we have a Blob
            const blobDef: Blob = data instanceof Blob
                ? data
                : new Blob([data as unknown as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });

            saveAs(blobDef, "GDD_Project.docx");
            setShowExportMenu(false);
        } catch (error) {
            console.error("DOCX Export Error:", error);
            alert("An error occurred while generating the DOCX file.");
        }
    };

    const reactToPrintFn = useReactToPrint({
        contentRef: activePrintRef,
        documentTitle: "GDD_Project",
        pageStyle: `
          @media print {
            body { background: white !important; }
            /* Ensure paged output is visible in the print document */
            .print-paged { position: static !important; left: auto !important; top: auto !important; width: auto !important; height: auto !important; overflow: visible !important; visibility: visible !important; }
          }
        `,
        onAfterPrint: () => {
            // Keep containers to avoid pagedjs async measurement crashes, but revert UI state.
            setUsePagedForPrint(false);
            setShowExportMenu(false);
        },
    });

    const handlePrintClick = useCallback(async () => {
        const doPrint = async () => {
            const wantsPaged = Boolean(includePageNumbers || headerText || footerText);

            if (wantsPaged) {
                const sourceEl = previewRef.current;

                if (sourceEl) {
                    // Render paged output into a dedicated offscreen container attached to <body>
                    // to avoid offsetParent/getBoundingClientRect null issues.
                    let targetEl = pagedTargetContainerRef.current;
                    if (!targetEl) {
                        targetEl = document.createElement("div");
                        targetEl.className = "print-paged";
                        // Keep paged output from affecting the visible UI.
                        targetEl.style.position = "fixed";
                        targetEl.style.left = "-100000px";
                        targetEl.style.top = "0";
                        targetEl.style.width = "900px";
                        targetEl.style.height = "1px";
                        targetEl.style.overflow = "hidden";
                        targetEl.style.visibility = "hidden";
                        document.body.appendChild(targetEl);
                        pagedTargetContainerRef.current = targetEl;
                    }
                    setIsPaginating(true);
                    setUsePagedForPrint(false);
                    targetEl.innerHTML = "";

                    try {
                        const escCss = (s: string) =>
                            String(s)
                                .replace(/\\/g, "\\\\")
                                .replace(/\"/g, "\\\"")
                                .replace(/\r?\n/g, " ");

                        const css = `
                          @page {
                            margin: 18mm 14mm 18mm 14mm;
                            @top-left { content: "${escCss(headerText)}"; font-size: 9pt; color: #444; }
                            @bottom-left { content: "${escCss(footerText)}"; font-size: 9pt; color: #444; }
                            @bottom-right { content: ${includePageNumbers ? '"Page " counter(page) " of " counter(pages)' : '""'}; font-size: 9pt; color: #444; }
                          }
                        `;

                        const sourceClone = document.createElement("div");
                        sourceClone.innerHTML = sourceEl.innerHTML;

                        const ensurePagedLoaded = async () => {
                            const w = window as unknown as { Paged?: { Previewer?: unknown } };
                            if (w.Paged?.Previewer) return;

                            // Pagedjs (and some of its deps) still expect String.prototype.contains.
                            // Modern JS uses String.prototype.includes.
                            if (!(String.prototype as unknown as { contains?: unknown }).contains && typeof String.prototype.includes === "function") {
                                (String.prototype as unknown as { contains?: (s: string) => boolean }).contains = String.prototype.includes;
                            }

                            await new Promise<void>((resolve, reject) => {
                                const existing = document.querySelector('script[data-pagedjs="1"]') as HTMLScriptElement | null;
                                if (existing) {
                                    existing.addEventListener("load", () => resolve(), { once: true });
                                    existing.addEventListener("error", () => reject(new Error("Failed to load pagedjs")), { once: true });
                                    return;
                                }

                                const s = document.createElement("script");
                                s.src = "/vendor/pagedjs/paged.polyfill.js";
                                s.async = true;
                                s.dataset.pagedjs = "1";
                                s.onload = () => resolve();
                                s.onerror = () => reject(new Error("Failed to load pagedjs"));
                                document.head.appendChild(s);
                            });
                        };

                        // Load pagedjs polyfill (UMD) as a static asset.
                        await ensurePagedLoaded();

                        const PreviewerCtor = (window as unknown as { Paged?: { Previewer?: new () => { preview: (content: HTMLElement, stylesheets?: Array<string | Record<string, string>>, target?: HTMLElement) => Promise<unknown> } } }).Paged?.Previewer;
                        if (!PreviewerCtor) throw new Error("Pagedjs Previewer not available");

                        // Clone the source DOM into the document so getBoundingClientRect works reliably.
                        // (pagedjs can throw if it tries to measure nodes that aren't connected.)
                        let container = pagedSourceContainerRef.current;
                        if (!container) {
                            container = document.createElement("div");
                            container.style.position = "absolute";
                            container.style.left = "-100000px";
                            container.style.top = "0";
                            container.style.width = "800px";
                            container.style.pointerEvents = "none";
                            document.body.appendChild(container);
                            pagedSourceContainerRef.current = container;
                        }
                        container.innerHTML = sourceEl.innerHTML;

                        const previewer = new PreviewerCtor();
                        const stylesheets: Array<string | Record<string, string>> = [{ [window.location.href]: css }];
                        await previewer.preview(container, stylesheets, targetEl);
                        setUsePagedForPrint(true);
                    } catch (e) {
                        console.error("Pagination error:", e);
                        setUsePagedForPrint(false);
                        // Cleanup on failure
                        const c = pagedSourceContainerRef.current;
                        if (c) {
                            try { c.remove(); } catch { /* noop */ }
                            pagedSourceContainerRef.current = null;
                        }
                        // Keep target container attached; just stop using paged output for this print.
                        // Removing it may trigger async measurement errors inside pagedjs.
                        // (We keep it offscreen anyway.)
                    } finally {
                        setIsPaginating(false);
                    }
                }
            } else {
                setUsePagedForPrint(false);
            }

            // Choose what to print
            activePrintRef.current = (usePagedForPrint ? pagedTargetContainerRef.current : previewRef.current) as unknown as HTMLDivElement | null;
            reactToPrintFn();
        };

        if (viewMode !== 'preview') {
            setViewMode('preview');
            setTimeout(() => void doPrint(), 500);
        } else {
            await doPrint();
        }
    }, [viewMode, reactToPrintFn, includePageNumbers, headerText, footerText, usePagedForPrint]);

    const printMarkdown = useMemo(() => {
        // For Print/PDF preview we convert headings into raw HTML so we can:
        // - assign stable ids (from gddforge markers)
        // - apply numbering deterministically
        // - apply per-heading page breaks
        // This avoids render-order issues (e.g. React dev double-render affecting counters).

        const lines = String(renderedMarkdown || "").split(/\r?\n/);
        let inFence = false;
        let pendingId: string | null = null;
        const markerRe = /^\s*<!--\s*gddforge:id=([a-f0-9-]+)\s*-->\s*$/i;
        const out: string[] = [];

        let h1 = 0;
        let h2 = 0;
        let h3 = 0;
        let seenFirstH1 = false;

        const escapeHtml = (s: string) =>
            s.replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/\"/g, "&quot;")
                .replace(/'/g, "&#39;");

        for (const line of lines) {
            const fence = line.match(/^\s*```/);
            if (fence) {
                inFence = !inFence;
                out.push(line);
                continue;
            }
            if (inFence) {
                out.push(line);
                continue;
            }

            const marker = line.match(markerRe);
            if (marker) {
                pendingId = marker[1];
                // Do not include marker lines in print output.
                continue;
            }

            const m = line.match(/^(#{1,6})\s+(.+?)\s*$/);
            if (m) {
                const level = m[1].length;
                if (level >= 1 && level <= 3) {
                    const title = m[2].replace(/\s+#+\s*$/, "").trim();
                    const id = pendingId || `print-h-${h1 + h2 + h3 + 1}`;
                    pendingId = null;

                    if (level === 1) {
                        h1 += 1; h2 = 0; h3 = 0;
                        const num = `${h1}`;
                        const breakCls = (h1StartsOnNewPage && seenFirstH1) ? "print-h1-break" : "";
                        seenFirstH1 = true;
                        out.push(
                            `<h1 id="${escapeHtml(id)}" class="${breakCls}">` +
                            `${numberHeadings ? `<span class=\"print-heading-number\">${num} </span>` : ""}` +
                            `${escapeHtml(title)}` +
                            `</h1>`
                        );
                        continue;
                    }

                    if (level === 2) {
                        h2 += 1; h3 = 0;
                        const num = `${h1}.${h2}`;
                        out.push(
                            `<h2 id="${escapeHtml(id)}">` +
                            `${numberHeadings ? `<span class=\"print-heading-number\">${num} </span>` : ""}` +
                            `${escapeHtml(title)}` +
                            `</h2>`
                        );
                        continue;
                    }

                    if (level === 3) {
                        h3 += 1;
                        const num = `${h1}.${h2}.${h3}`;
                        out.push(
                            `<h3 id="${escapeHtml(id)}">` +
                            `${numberHeadings ? `<span class=\"print-heading-number\">${num} </span>` : ""}` +
                            `${escapeHtml(title)}` +
                            `</h3>`
                        );
                        continue;
                    }
                }
            }

            out.push(line);
        }

        return out.join("\n");
    }, [renderedMarkdown, h1StartsOnNewPage, numberHeadings]);

    return (
        <div className="right-panel">
            <div className="right-panel-header">
                <div className="right-panel-header-left">
                    <span className="right-panel-badge">
                        {viewMode === "editor" ? "Markup Editor" : "Preview"}
                    </span>
                </div>

                <div className="right-panel-actions">

                    {/* Find (Editor mode) disabled for now */}

                    {/* View mode toggle */}
                    <div className="view-toggle">
                        <button
                            className={`view-toggle-btn ${viewMode === "editor" ? "view-toggle-btn-active" : ""}`}
                            
onClick={() => setViewMode("editor")}
                            title="Editor view"
                        >
                            <Code size={14} />
                            Editor
                        </button>
                        <button
                            className={`view-toggle-btn ${viewMode === "preview" ? "view-toggle-btn-active" : ""}`}
                            onClick={() => setViewMode("preview")}
                            title="Preview view"
                        >
                            <Eye size={14} />
                            Preview
                        </button>
                    </div>

                    {/* Export Dropdown */}
                    <div className="export-menu-wrapper">
                        <button
                            onClick={() => setShowExportMenu(!showExportMenu)}
                            className="export-btn"
                        >
                            <Download size={14} />
                            Download
                            <ChevronDown size={12} />
                        </button>

                        {showExportMenu && (
                            <div className="export-dropdown">
                                <div className="export-settings">
                                    <div className="export-settings-title">Export settings</div>

                                    <label className="export-setting">
                                        <input
                                            type="checkbox"
                                            checked={includeCoverPage}
                                            onChange={(e) => activeProjectId && setExportSettings(activeProjectId, { includeCoverPage: e.target.checked })}
                                        />
                                        <span>Include cover page</span>
                                    </label>

                                    <label className="export-setting">
                                        <span className="export-setting-label">Prepared by</span>
                                        <input
                                            className="export-setting-input"
                                            type="text"
                                            value={preparedBy}
                                            onChange={(e) => activeProjectId && setExportSettings(activeProjectId, { preparedBy: e.target.value })}
                                            placeholder="Name"
                                        />
                                    </label>

                                    <label className="export-setting">
                                        <span className="export-setting-label">Version</span>
                                        <input
                                            className="export-setting-input"
                                            type="text"
                                            value={version}
                                            onChange={(e) => activeProjectId && setExportSettings(activeProjectId, { version: e.target.value })}
                                            placeholder="e.g., 0.1"
                                        />
                                    </label>

                                    <label className="export-setting">
                                        <input
                                            type="checkbox"
                                            checked={h1StartsOnNewPage}
                                            onChange={(e) => activeProjectId && setExportSettings(activeProjectId, { h1StartsOnNewPage: e.target.checked })}
                                        />
                                        <span>H1 starts on a new page</span>
                                    </label>

                                    <label className="export-setting">
                                        <input
                                            type="checkbox"
                                            checked={numberHeadings}
                                            onChange={(e) => activeProjectId && setExportSettings(activeProjectId, { numberHeadings: e.target.checked })}
                                        />
                                        <span>Number headings (H1–H3)</span>
                                    </label>

                                    <label className="export-setting">
                                        <input
                                            type="checkbox"
                                            checked={includeToc}
                                            onChange={(e) => activeProjectId && setExportSettings(activeProjectId, { includeToc: e.target.checked })}
                                        />
                                        <span>Include table of contents</span>
                                    </label>

                                    <label className="export-setting">
                                        <span className="export-setting-label">TOC depth</span>
                                        <select
                                            className="export-setting-select"
                                            value={String(tocDepth)}
                                            onChange={(e) => activeProjectId && setExportSettings(activeProjectId, { tocDepth: e.target.value === "3" ? 3 : 2 })}
                                            disabled={!includeToc}
                                        >
                                            <option value="2">H1–H2</option>
                                            <option value="3">H1–H3</option>
                                        </select>
                                    </label>
                                </div>

                                <div className="export-divider" />

                                <button onClick={handleDownloadMarkdown} className="export-item">
                                    <FileJson size={16} />
                                    Markdown (.md)
                                </button>
                                <button onClick={handleDownloadDocx} className="export-item">
                                    <FileType size={16} />
                                    Word (.docx)
                                </button>
                                <button
                                    onClick={() => handlePrintClick && handlePrintClick()}
                                    className="export-item"
                                    disabled
                                    title="PDF/Print export is temporarily disabled"
                                >
                                    <Printer size={16} />
                                    PDF / Print (disabled)
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className={`right-panel-content ${usePagedForPrint ? "print-root-paged" : ""}`}>
                {/* Paged output container for print/PDF (when header/footer/page numbers are enabled)
                    Keep it offscreen so it doesn't break the UI layout.
                */}
                <div
                    ref={pagedRef}
                    className="print-paged hidden"
                />
                {/* Editor Mode */}
                <div className={viewMode === "editor" ? "right-panel-mode right-panel-mode-active" : "right-panel-mode"}>
                    <MarkdownEditor
                        value={markdownContent}
                        onChange={handleEditorChange}
                        isDark={isDark}
                        readOnly={false}
                        scrollToNodeId={selectedNodeId}
                        scrollToNonce={scrollToNonce}
                        onActiveNodeIdChange={onActiveNodeIdChange}
                        // onViewReady (search disabled)
                    />
                </div>

                {/* Preview Mode */}
                <div
                    ref={previewRef}
                    className={viewMode === "preview" ? "markdown-preview right-panel-mode-active" : "markdown-preview"}
                >
                    <style>{`
                        @media print {
                            body { background: white; color: black; }
                            .markdown-preview { overflow: visible !important; height: auto !important; }
                            .print-page-break { break-before: page; page-break-before: always; }
                            .print-h1-break { break-before: page; page-break-before: always; }

                            /* When pagedjs output is used for printing, hide the normal preview */
                            .print-root-paged .markdown-preview { display: none !important; }
                        }

                        .print-cover {
                          min-height: 90vh;
                          display: flex;
                          align-items: center;
                          justify-content: center;
                          text-align: center;
                          padding: 32px;
                        }
                        .print-cover-title { font-size: 2.2em; font-weight: 800; margin: 0 0 16px; }
                        .print-cover-line { margin: 6px 0; color: var(--text-primary); }
                        .print-cover-key { font-weight: 800; }

                        .print-toc-title { font-size: 1.6em; font-weight: 800; margin: 0 0 12px; }
                        .print-toc-item { margin: 0 0 6px; }
                        .print-toc-level-2 { margin-left: 16px; }
                        .print-toc-level-3 { margin-left: 32px; }
                        .print-toc-item a { color: var(--text-primary); text-decoration: none; }

                        .print-paged { position: absolute; left: -100000px; top: 0; width: 900px; }
                        @media print {
                          .print-paged { position: static; left: auto; width: auto; }
                        }

                        .markdown-preview h1 { font-size: 2em; margin-bottom: 0.5em; border-bottom: 1px solid var(--border-subtle); padding-bottom: 0.3em; }
                        .markdown-preview h2 { font-size: 1.5em; margin-top: 1em; margin-bottom: 0.5em; border-bottom: 1px solid var(--border-subtle); padding-bottom: 0.3em; }
                        .markdown-preview h3 { font-size: 1.25em; margin-top: 1em; margin-bottom: 0.5em; }
                        .markdown-preview p { margin-bottom: 1em; }
                        .markdown-preview ul, .markdown-preview ol { margin-bottom: 1em; padding-left: 2em; }
                        .markdown-preview blockquote { border-left: 4px solid var(--accent-primary); padding-left: 1em; margin-left: 0; opacity: 0.8; }
                        .markdown-preview img, .markdown-preview video { max-width: 100%; height: auto; border-radius: 8px; margin: 1em 0; box-shadow: var(--shadow-sm); }
                        .markdown-preview code { background: var(--bg-tertiary); padding: 2px 4px; borderRadius: 4px; font-family: monospace; }
                        .markdown-preview pre { background: var(--bg-elevated); padding: 1em; border-radius: 8px; overflow-x: auto; color: var(--text-primary); border: 1px solid var(--border-subtle); }
                        .markdown-preview pre code { background: none; padding: 0; }

                        .print-heading-number { font-weight: 900; }
                    `}</style>

                    {includeCoverPage && (
                        <section className="print-cover">
                            <div>
                                <div className="print-cover-title">{project?.title || "GDD Project"}</div>
                                {project?.genre && (
                                    <div className="print-cover-line"><span className="print-cover-key">Genre:</span> {project.genre}</div>
                                )}
                                {version && (
                                    <div className="print-cover-line"><span className="print-cover-key">Version:</span> {version}</div>
                                )}
                                {preparedBy && (
                                    <div className="print-cover-line"><span className="print-cover-key">Prepared by:</span> {preparedBy}</div>
                                )}
                                <div className="print-cover-line"><span className="print-cover-key">Exported:</span> {new Date().toLocaleString()}</div>
                            </div>
                        </section>
                    )}

                    {(includeCoverPage || includeToc) && <div className="print-page-break" />}

                    {includeToc && tocItems.length > 0 && (
                        <section>
                            <div className="print-toc-title">Table of Contents</div>
                            {tocItems.map((t) => {
                                // If numbering is enabled, compute the number based on headingMeta order.
                                // We'll calculate numbers in the markdown renderer too; here we compute directly.
                                let n1 = 0, n2 = 0, n3 = 0;
                                for (const h of headingMeta) {
                                    if (h.level === 1) { n1++; n2 = 0; n3 = 0; }
                                    else if (h.level === 2) { n2++; n3 = 0; }
                                    else { n3++; }
                                    if (h.id === t.id) break;
                                }
                                const num = t.level === 1 ? `${n1}` : t.level === 2 ? `${n1}.${n2}` : `${n1}.${n2}.${n3}`;
                                const label = numberHeadings ? `${num} ${t.text}` : t.text;
                                return (
                                    <div key={t.id} className={`print-toc-item print-toc-level-${t.level}`}>
                                        <a href={`#${t.id}`}>{label}</a>
                                    </div>
                                );
                            })}
                        </section>
                    )}

                    {includeToc && <div className="print-page-break" />}

                    <ReactMarkdown
                        rehypePlugins={[rehypeRaw]}
                        urlTransform={(url) => {
                            // Allow local-only media and blob/object URLs in offline mode.
                            // ReactMarkdown otherwise may strip unknown protocols.
                            if (!url) return "";
                            if (url.startsWith("blob:")) return url;
                            if (url.startsWith("gddforge-media:")) return url;
                            if (url.startsWith("http://") || url.startsWith("https://")) return url;
                            // Allow relative URLs
                            if (url.startsWith("/") || url.startsWith("./") || url.startsWith("../")) return url;
                            return "";
                        }}
                        components={{
                            img: ({ src, alt, ...props }) => {
                                const s = typeof src === "string" ? src : undefined;
                                if (!s) return null;
                                // eslint-disable-next-line @next/next/no-img-element
                                return <img src={s} alt={alt || ""} {...props} />;
                            },
                            video: ({ src, ...props }) => {
                                const s = typeof src === "string" ? src : undefined;
                                const p = props as unknown as React.VideoHTMLAttributes<HTMLVideoElement>;
                                return <video src={s} {...p} />;
                            },
                            audio: ({ src, ...props }) => {
                                const s = typeof src === "string" ? src : undefined;
                                const p = props as unknown as React.AudioHTMLAttributes<HTMLAudioElement>;
                                return <audio src={s} {...p} />;
                            },
                        }}
                    >
                        {printMarkdown}
                    </ReactMarkdown>
                </div>
            </div>

            {/* Click outside to close the menu (simple overlay) */}
            {showExportMenu && (
                <div
                    className="export-overlay"
                    onClick={() => setShowExportMenu(false)}
                />
            )}
        </div>
    );
}
