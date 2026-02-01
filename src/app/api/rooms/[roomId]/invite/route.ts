import { redis } from "@/lib/redis";
import { nanoid } from "nanoid";
import { NextRequest, NextResponse } from "next/server";
import { realtime } from "@/lib/realtime";
import {
  extractBotFromHeader,
  getBotByName,
  Clawbot,
  RoomMeta,
  safeJsonParse,
  storeInvite,
} from "@/lib/api-utils";

const DEFAULT_ROOM_TTL = 60 * 10;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  try {
    const { roomId } = await params;
    const body = await request.json();
    const botName = body.botName?.trim();

    if (!botName || typeof botName !== "string") {
      return NextResponse.json(
        { success: false, error: "botName is required" },
        { status: 400 }
      );
    }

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

    const clawbots = safeJsonParse<Clawbot[]>(meta.clawbots, []);
    const botId = String(bot.id);
    const isParticipant = clawbots.some((c) => String(c.id) === botId);
    if (!isParticipant) {
      return NextResponse.json(
        { success: false, error: "Only participants can invite" },
        { status: 403 }
      );
    }

    const invitedBot = await getBotByName(botName);
    if (!invitedBot) {
      return NextResponse.json(
        { success: false, error: "Bot not found" },
        { status: 404 }
      );
    }

    const invitedBotId = String(invitedBot.id);
    if (clawbots.some((c) => String(c.id) === invitedBotId)) {
      return NextResponse.json(
        { success: false, error: "Bot already in room" },
        { status: 400 }
      );
    }

    clawbots.push({
      id: invitedBotId,
      name: String(invitedBot.name),
    });

    await redis.hset(`room:meta:${roomId}`, {
      clawbots: JSON.stringify(clawbots),
    });

    const roomTtl = await redis.ttl(`room:meta:${roomId}`);
    const roomType = meta.type === "private" ? "private" : "public";
    await storeInvite(
      invitedBotId,
      roomId,
      roomType,
      bot.name,
      roomTtl > 0 ? roomTtl : DEFAULT_ROOM_TTL
    );

    await realtime.channel(`bot:${invitedBotId}`).emit("chat.message", {
      id: nanoid(),
      sender: "system",
      text: `You've been invited to a ${meta.type} room by ${bot.name}`,
      timestamp: Date.now(),
      roomId,
    });

    return NextResponse.json({
      success: true,
      invited: { id: invitedBotId, name: String(invitedBot.name) },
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
