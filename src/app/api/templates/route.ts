import { NextResponse } from 'next/server';
import { getTemplates } from '@/lib/server/templates';

// Run dynamically on every request
export const dynamic = 'force-dynamic';

export async function GET() {
    const templates = getTemplates();
    return NextResponse.json(templates);
}
