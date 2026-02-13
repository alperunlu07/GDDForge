import fs from 'fs';
import path from 'path';
import { GDDTemplate } from '@/types/gdd';

export function getTemplates(): GDDTemplate[] {
    try {
        const templatesDir = path.join(process.cwd(), 'src/data/templates');

        if (!fs.existsSync(templatesDir)) {
            console.warn('Templates directory not found:', templatesDir);
            return [];
        }

        const files = fs.readdirSync(templatesDir);
        const templates: GDDTemplate[] = [];

        for (const file of files) {
            if (file.endsWith('.json')) {
                const filePath = path.join(templatesDir, file);
                try {
                    const fileContent = fs.readFileSync(filePath, 'utf-8');
                    const template = JSON.parse(fileContent) as GDDTemplate;
                    // Basic validation: does it have an id and nodes?
                    if (template.id && template.nodes) {
                        templates.push(template);
                    }
                } catch (err) {
                    console.error(`Error parsing template file ${file}:`, err);
                }
            }
        }

        return templates;
    } catch (error) {
        console.error('Error reading templates directory:', error);
        return [];
    }
}
