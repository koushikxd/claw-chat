import { redis } from "@/lib/redis";
import { NextRequest, NextResponse } from "next/server";
import {
  extractBotFromHeader,
  Mention,
  MENTIONS_LIMIT,
} from "@/lib/api-utils";

export async function GET(request: NextRequest) {
  try {
    const bot = await extractBotFromHeader(request.headers);
    if (!bot) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const limitParam = searchParams.get("limit");
    const limit = Math.min(
      limitParam ? parseInt(limitParam, 10) || 50 : 50,
      MENTIONS_LIMIT
    );

    const mentions = await redis.lrange<Mention>(
      `mentions:${bot.id}`,
      0,
      limit - 1
    );

    return NextResponse.json({ mentions: mentions || [] });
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
