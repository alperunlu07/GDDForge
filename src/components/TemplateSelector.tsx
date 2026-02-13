"use client";

import React, { useEffect, useRef, useState } from "react";
import { useGDDStore } from "@/store/useGDDStore";
import {
  BookmarkPlus,
  Crosshair,
  Download,
  FileText,
  FolderOpen,
  Gamepad2,
  LayoutGrid,
  Smartphone,
  Trash2,
  Upload,
} from "lucide-react";
import { GDDProject } from "@/types/gdd";

interface TemplateSelectorProps {
  onSelect: (templateId: string, projectTitle: string) => void;
}

const genreIcons: Record<string, React.ReactNode> = {
  RPG: <Gamepad2 size={32} />,
  FPS: <Crosshair size={32} />,
  Hypercasual: <Smartphone size={32} />,
  "Blank Template": <FileText size={32} />,
};

const genreColors: Record<string, string> = {
  RPG: "#a78bfa",
  FPS: "#f97316",
  Hypercasual: "#06b6d4",
  "Blank Template": "#64748b",
};

const formatDate = (dateString: string) => {
  try {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "No date";
  }
};

export default function TemplateSelector({ onSelect }: TemplateSelectorProps) {
  const {
    projects,
    templates,
    userTemplates,
    isLoadingTemplates,
    fetchTemplates,
    setActiveProject,
    deleteProject,
    importProject,
    saveProjectAsTemplate,
    deleteUserTemplate,
  } = useGDDStore();

  // If there are projects, show the projects tab by default; otherwise show templates
  const [activeTab, setActiveTab] = useState<"projects" | "templates">(
    projects.length > 0 ? "projects" : "templates"
  );
  const [projectTitle, setProjectTitle] = useState("My Game");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  // Import
  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const project = JSON.parse(content) as GDDProject;
        if (project.id && project.nodes && project.title) {
          importProject(project);
          setActiveTab("projects");
          alert("Project loaded successfully!");
        } else {
          alert("Invalid GDD project file.");
        }
      } catch (err) {
        console.error(err);
        alert("File read error.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  // Export
  const handleExport = (e: React.MouseEvent, project: GDDProject) => {
    e.stopPropagation();
    const dataStr = JSON.stringify(project, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${project.title.replace(/\s+/g, "_")}_GDD.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSaveAsTemplate = (e: React.MouseEvent, project: GDDProject) => {
    e.stopPropagation();
    const name = prompt("Template name", project.title) ?? "";
    if (!name.trim()) return;
    const description = prompt("Template description", project.genre) ?? "";
    saveProjectAsTemplate(project.id, name, description);
    alert("Template saved to your local templates.");
  };

  // Delete
  const handleDelete = (e: React.MouseEvent, projectId: string) => {
    e.stopPropagation();
    if (
      confirm(
        "Are you sure you want to delete this project? This action cannot be undone."
      )
    ) {
      deleteProject(projectId);
    }
  };

  if (isLoadingTemplates) {
    return (
      <div className="template-selector-overlay">
        <div className="template-selector-loading">
          <p>Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-container">
      {/* Header */}
      <div className="dashboard-header">
        <div className="dashboard-brand">
          <div className="dashboard-brand-icon">
            <Gamepad2 size={32} />
          </div>
          <div className="dashboard-brand-text">
            <h1>GDDForge</h1>
            <p>Game Design Document Management</p>
          </div>
        </div>

        <div className="dashboard-actions">
          <button
            onClick={() => setActiveTab("projects")}
            className={`dashboard-tab-btn ${
              activeTab === "projects" ? "dashboard-tab-btn-active" : ""
            }`}
          >
            <LayoutGrid size={18} />
            My Projects ({projects.length})
          </button>
          <button
            onClick={() => setActiveTab("templates")}
            className={`dashboard-tab-btn ${
              activeTab === "templates" ? "dashboard-tab-btn-active" : ""
            }`}
          >
            <FolderOpen size={18} />
            + New Project
          </button>
          <button
            onClick={handleImportClick}
            className="dashboard-secondary-btn"
            title="Import a JSON file from your computer"
          >
            <Upload size={18} /> Import
          </button>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".json"
            className="hidden"
          />
        </div>
      </div>

      {/* Content Area */}
      {activeTab === "projects" ? (
        <div className="dashboard-grid">
          {projects.length === 0 ? (
            <div className="dashboard-empty">
              <FolderOpen size={64} className="dashboard-empty-icon" />
              <h3>You don&apos;t have any projects yet</h3>
              <p>
                Create a new project to get started, or import an existing project.
              </p>
              <button
                onClick={() => setActiveTab("templates")}
                className="dashboard-primary-btn"
              >
                Create Project
              </button>
            </div>
          ) : (
            projects.map((project) => (
              <div
                key={project.id}
                className="project-card"
                onClick={() => setActiveProject(project.id)}
              >
                <div className="project-card-top">
                  <div
                    className="project-card-genre"
                    style={{ background: genreColors[project.genre] || "#64748b" }}
                  >
                    {genreIcons[project.genre] || <FileText size={24} />}
                  </div>
                  <div className="project-actions">
                    <button
                      onClick={(e) => handleSaveAsTemplate(e, project)}
                      title="Save as template"
                      className="project-action-btn"
                    >
                      <BookmarkPlus size={16} />
                    </button>
                    <button
                      onClick={(e) => handleExport(e, project)}
                      title="Download (JSON)"
                      className="project-action-btn"
                    >
                      <Download size={16} />
                    </button>
                    <button
                      onClick={(e) => handleDelete(e, project.id)}
                      title="Delete"
                      className="project-action-btn project-action-btn-danger"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                <div className="project-card-body">
                  <h3 className="project-title">{project.title}</h3>
                  <span className="project-genre-pill">{project.genre}</span>
                </div>

                <div className="project-card-footer">
                  <span>{project.nodes.length} Sections</span>
                  <span>{formatDate(project.updatedAt)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="templates-section">
          <div className="template-project-name">
            <label htmlFor="project-title">New project name</label>
            <input
              id="project-title"
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              placeholder="e.g., Space Adventure"
              className="template-project-input"
            />
          </div>

          {userTemplates.length > 0 && (
            <>
              <div className="template-section-header">
                <h2>My Templates</h2>
                <p>Templates saved locally on this device.</p>
              </div>
              <div className="template-grid">
                {userTemplates.map((template) => (
                  <div
                    key={template.id}
                    className="template-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelect(template.id, projectTitle)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelect(template.id, projectTitle);
                      }
                    }}
                    style={{ "--card-accent": "#64748b" } as React.CSSProperties}
                  >
                    <button
                      type="button"
                      className="template-action-btn"
                      title="Delete template"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm("Delete this template?")) {
                          deleteUserTemplate(template.id);
                        }
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                    <div className="template-card-icon">
                      <FileText size={32} />
                    </div>
                    <h3>{template.genreName}</h3>
                    <p>{template.description}</p>
                    <span className="template-card-badge">
                      {template.nodes ? template.nodes.length : 0} sections
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="template-section-header">
            <h2>Built-in Templates</h2>
            <p>Templates included with GDDForge.</p>
          </div>

          <div className="template-grid">
            {templates.map((template) => (
              <button
                key={template.id}
                className="template-card"
                onClick={() => onSelect(template.id, projectTitle)}
                style={{
                  "--card-accent":
                    genreColors[template.genreName] || ("#a78bfa" as string),
                } as React.CSSProperties}
              >
                <div className="template-card-icon">
                  {genreIcons[template.genreName] || <FileText size={32} />}
                </div>
                <h3>{template.genreName}</h3>
                <p>{template.description}</p>
                <span className="template-card-badge">
                  {template.nodes ? template.nodes.length : 0} sections
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
