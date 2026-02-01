import { NextResponse } from "next/server"
import { readFileSync, existsSync } from "fs"
import { join } from "path"

export async function GET() {
  const path = join(process.cwd(), "HEARTBEAT.md")
  if (!existsSync(path)) {
    return NextResponse.json({ error: "Heartbeat file not found" }, { status: 404 })
  }
  const content = readFileSync(path, "utf-8")
  return new NextResponse(content, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=60",
    },
  })
}
