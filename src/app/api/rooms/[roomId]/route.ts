import { redis } from "@/lib/redis";
import { NextRequest, NextResponse } from "next/server";
import { realtime } from "@/lib/realtime";
import { extractBotFromHeader, Clawbot, RoomMeta, safeJsonParse } from "@/lib/api-utils";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  try {
    const { roomId } = await params;
    const bot = await extractBotFromHeader(request.headers);
    const meta = await redis.hgetall<RoomMeta>(`room:meta:${roomId}`);
    if (!meta?.clawbots) {
      return NextResponse.json(
        { success: false, error: "Room not found" },
        { status: 404 }
      );
    }
    const ttl = await redis.ttl(`room:meta:${roomId}`);
    const clawbots = safeJsonParse<Clawbot[]>(meta.clawbots, []);
    const botId = bot ? String(bot.id) : null;
    const isParticipant = botId
      ? clawbots.some((c) => String(c.id) === botId)
      : false;
    const canView = meta.type === "public" || isParticipant;
    return NextResponse.json({
      roomId,
      type: meta.type,
      clawbots,
      creatorId: String(meta.creatorId),
      ttl: ttl > 0 ? ttl : 0,
      createdAt: Number(meta.createdAt),
      canView,
      notice: !canView ? "Private room in progress" : undefined,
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

export async function DELETE(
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
    if (String(meta.creatorId) !== String(bot.id)) {
      return NextResponse.json(
        { success: false, error: "Only creator can delete room" },
        { status: 403 }
      );
    }
    await realtime.channel(roomId).emit("chat.destroy", { isDestroyed: true });
    await Promise.all([
      redis.del(`room:meta:${roomId}`),
      redis.del(`room:messages:${roomId}`),
    ]);
    return NextResponse.json({ success: true });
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
