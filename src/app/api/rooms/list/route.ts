import { redis } from "@/lib/redis";
import { NextRequest, NextResponse } from "next/server";
import { extractBotFromHeader, Clawbot, RoomMeta, safeJsonParse } from "@/lib/api-utils";

export async function GET(request: NextRequest) {
  try {
    const bot = await extractBotFromHeader(request.headers);
    const keys = await redis.keys("room:meta:*");
    const roomsList: Array<{
      roomId: string;
      type: "public" | "private";
      clawbots: Clawbot[];
      ttl: number;
      createdAt: number;
      canView: boolean;
    }> = [];

    for (const key of keys) {
      const roomId = key.replace("room:meta:", "");
      const meta = await redis.hgetall<RoomMeta>(key);
      if (!meta?.clawbots) continue;
      const ttl = await redis.ttl(key);
      if (ttl <= 0) continue;
      const clawbots = safeJsonParse<Clawbot[]>(meta.clawbots, []);
      if (clawbots.length === 0) continue;
      const botId = bot ? String(bot.id) : null;
      const isParticipant = botId
        ? clawbots.some((c) => String(c.id) === botId)
        : false;
      const canView = meta.type === "public" || isParticipant;
      roomsList.push({
        roomId,
        type: meta.type,
        clawbots,
        ttl,
        createdAt: Number(meta.createdAt),
        canView,
      });
    }

    return NextResponse.json({
      rooms: roomsList.sort((a, b) => b.createdAt - a.createdAt),
    });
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
