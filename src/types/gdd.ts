// GDD tree structure types

export interface GDDNode {
  id: string;
  title: string;
  description?: string;         // "What should I write?" description
  suggestedAnswers?: string[];   // Suggested answers (chips)
  children?: GDDNode[];
  isExpanded?: boolean;
  content?: string;              // Markdown content for this node
  level: number;                 // Heading level (1=H1, 2=H2, etc.)
  order: number;                 // Ordering
  isCustom?: boolean;            // Was it added by the user?
}

export interface GDDTemplate {
  id: string;
  genreName: string;             // "RPG", "FPS", "Hypercasual"
  description: string;
  nodes: GDDNode[];
}

export interface GDDProject {
  id: string;
  title: string;
  genre: string;
  nodes: GDDNode[];
  markdownContent: string;

  // Completion criteria (offline, local-only)
  completion?: {
    minChars?: number; // default: 20
  };

  // Export settings (offline, local-only)
  exportSettings?: {
    includeCoverPage?: boolean; // default: true
    preparedBy?: string; // default: ""
    version?: string; // default: ""
    h1StartsOnNewPage?: boolean; // default: true
    numberHeadings?: boolean; // default: false
    includeToc?: boolean; // default: false
    tocDepth?: 2 | 3; // default: 2

    headerText?: string; // default: ""
    footerText?: string; // default: ""
    includePageNumbers?: boolean; // default: false
  };

  createdAt: string;
  updatedAt: string;
}

// --- AI Feature Types ---

export type AIProviderPreset = "openai" | "anthropic" | "gemini" | "ollama" | "custom";

export interface AIProviderConfig {
  preset: AIProviderPreset;
  apiKey: string;
  model: string;
  baseUrl: string;
}
