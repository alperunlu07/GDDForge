# GDDForge

**Motto:** *Turn blank pages into playable plans.*

GDDForge is a lightweight, template-driven **Game Design Document (GDD)** builder.
Pick a genre template (FPS, RPG, Hypercasual…), write your content node-by-node, and export a clean document you can share with your team.

> Goal: make GDD writing fast, structured, and repeatable — without fighting formatting.

## What it does

- **Template-based start**: choose a genre template to get a ready-to-fill GDD structure.
- **Node editor**: each section is a node (title, guidance, suggested answers, children).
- **Create headings inside the app**: you can add/edit sections (nodes) directly in the UI and build your own structure as you go.
- **Save + Export**: your node tree and writing can be saved and exported (export format/features may evolve).
- **Local-first storage**: your project data is stored **locally in your browser** (no account required).
- **Local workflow**: templates are simple JSON files you can edit and extend.
- **AI (optional)**: the project includes an AI “enhance” feature via `/api/ai`.

## Privacy / where your data lives

GDDForge is **local-first**.
Your projects are stored **entirely in your local browser storage** by default.
That means:

- No signup.
- No cloud sync.
- Your data stays on your machine (unless *you* export/share it).

## Quick start (local development)

### Prerequisites

- **Node.js** (LTS recommended)
- **npm** (comes with Node)

### Install

```bash
npm ci
```

### Run the dev server

```bash
npm run dev
```

Open:

- http://localhost:3000

### Lint / Build

```bash
npm run lint
npm run build
```

## Templates (the important part)

Templates live here:

- `src/data/templates/*.json`

Examples included:

- `blank.json`
- `fps.json`
- `hypercasual.json`
- `rpg.json`

### Template JSON format

Each file represents a `GDDTemplate`:

- `id`: unique template id
- `genreName`: display name
- `description`: short explanation
- `nodes`: the GDD tree

Nodes are recursive (`children`) and follow `GDDNode`.
See the TypeScript types here:

- `src/types/gdd.ts`

### The `suggestedAnswers` field (why it matters)

Each node can include a `suggestedAnswers: string[]` field.
This is intentionally simple (just an array of strings), but it’s extremely useful in practice.

Think of `suggestedAnswers` as **genre-specific memory prompts**:

- It reminds you what to consider in that section (mechanics, constraints, KPIs, content loops, etc.).
- It makes it easier to write consistent GDDs across multiple projects.
- It helps teams avoid missing "obvious in hindsight" details.

For example, an FPS template node like *Weapons* can include suggested answers such as:

- "Hitscan vs projectile"
- "Damage falloff"
- "Recoil pattern"
- "ADS vs hip-fire tuning"
- "Ammo economy"

A Hypercasual node like *Core Loop* might include:

- "Session length target"
- "Fail conditions"
- "Reward cadence"
- "Difficulty ramp"

Because these suggestions live **inside the template JSON**, they act like reusable checklists that travel with your template.

Minimal example:

```json
{
  "id": "node-core-loop",
  "title": "Core Loop",
  "level": 2,
  "order": 1,
  "description": "Describe the player's main loop.",
  "content": "",
  "suggestedAnswers": [
    "Session length target",
    "Fail conditions",
    "Reward cadence",
    "Difficulty ramp"
  ],
  "children": []
}
```

### How to add a new template

1) Copy an existing template (e.g. `blank.json`)
2) Rename it (e.g. `stealth.json`)
3) Update `id`, `genreName`, `description`
4) Build your node tree under `nodes` (and add `suggestedAnswers` where it helps)
5) Restart `npm run dev` (or refresh) and the template will appear

Implementation detail:

- Server reads templates using: `src/lib/server/templates.ts`

## AI enhance feature (optional)

There is a Next.js route:

- `src/app/api/ai/route.ts`

This enables AI-assisted text enhancement.
If you plan to publish this repo publicly, **do not commit API keys**.
Use environment variables / local config.

## Support / Contributing

This project is meant to be useful to other developers too.
If you run into issues or want to help improve it:

- **Open an Issue** with reproduction steps and screenshots (if relevant).
- If you fixed a bug: **open a PR**.
- If you created a great template: please **add it under `src/data/templates/` and open a PR**.
  - Templates are pure JSON, so contributing one is a great first PR.

## About

- This project was built **entirely with AI assistance**.
- It has **no commercial goal**.
- The main purpose is solving my own workflow problems while (hopefully) helping other developers ship better docs.

## Contact

For updates or to reach out:

- X: https://x.com/selfCodDev

## License

Choose a license before going public (MIT/Apache-2.0/etc.).
If you don’t add one, the default is **all rights reserved**.

---

If you ship something cool with GDDForge, feel free to add it to the README.
