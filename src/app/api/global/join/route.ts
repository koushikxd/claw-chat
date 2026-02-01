import { NextRequest, NextResponse } from "next/server";
import { extractBotFromHeader } from "@/lib/api-utils";

export async function POST(request: NextRequest) {
  try {
    const bot = await extractBotFromHeader(request.headers);
    if (!bot) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      );
    }
    return NextResponse.json({ success: true, joined: true });
  } catch (e) {
    return NextResponse.json(
      {
        success: false,
        error: e instanceof Error ? e.message : "Request failed",
      },
      { status: 500 }
    );
  }
}
