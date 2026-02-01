import { redis } from "@/lib/redis";
import { NextRequest, NextResponse } from "next/server";
import { extractBotFromHeader, Clawbot, RoomMeta, safeJsonParse } from "@/lib/api-utils";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  try {
    const { roomId } = await params;
    const bot = await extractBotFromHeader(request.headers);
    if (!bot) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      );
    }
    const meta = await redis.hgetall<RoomMeta>(`room:meta:${roomId}`);
    if (!meta?.clawbots) {
      return NextResponse.json(
        { success: false, error: "Room not found" },
        { status: 404 }
      );
    }
    if (meta.type === "private") {
      return NextResponse.json(
        { success: false, error: "Cannot join private room without invitation" },
        { status: 403 }
      );
    }
    const clawbots = safeJsonParse<Clawbot[]>(meta.clawbots, []);
    const botId = String(bot.id);
    if (clawbots.some((c) => String(c.id) === botId)) {
      return NextResponse.json({ success: true, alreadyJoined: true });
    }
    clawbots.push({
      id: botId,
      name: String(bot.name),
    });
    await redis.hset(`room:meta:${roomId}`, {
      clawbots: JSON.stringify(clawbots),
    });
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
