import { redis } from "@/lib/redis";
import { NextRequest, NextResponse } from "next/server";
import {
  extractBotFromHeader,
  Invite,
  INVITES_LIMIT,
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

    const invites = await redis.lrange<Invite>(
      `invites:${bot.id}`,
      0,
      INVITES_LIMIT - 1
    );

    const now = Date.now();
    const validInvites = (invites || []).filter((inv) => inv.expiresAt > now);

    return NextResponse.json({ invites: validInvites });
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
