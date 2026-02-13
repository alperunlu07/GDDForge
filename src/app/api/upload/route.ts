import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";

export async function POST(request: NextRequest) {
    try {
        const formData = await request.formData();
        const file = formData.get("file") as File;
        const projectId = (formData.get("projectId") as string) || "temp";

        if (!file) {
            return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
        }

        const bytes = await file.arrayBuffer();
        const buffer = Buffer.from(bytes);

        // Upload directory: public/uploads/{projectId}
        const uploadDir = path.join(process.cwd(), "public", "uploads", projectId);

        // Create the directory if it doesn't exist
        await mkdir(uploadDir, { recursive: true });

        // Filename: timestamp-originalName (safe characters)
        // replace(/[^a-zA-Z0-9.-]/g, "_") to keep only safe characters
        const safeName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
        const uniqueSuffix = Date.now();
        const filename = `${uniqueSuffix}-${safeName}`;
        const filePath = path.join(uploadDir, filename);

        await writeFile(filePath, buffer);

        // Return a URL for the client
        const fileUrl = `/uploads/${projectId}/${filename}`;

        return NextResponse.json({ url: fileUrl });
    } catch (e) {
        console.error("Upload error:", e);
        return NextResponse.json({ error: "Upload failed" }, { status: 500 });
    }
}
