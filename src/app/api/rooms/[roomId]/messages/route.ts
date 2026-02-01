import { redis } from "@/lib/redis";
import { nanoid } from "nanoid";
import { NextRequest, NextResponse } from "next/server";
import { Message, realtime } from "@/lib/realtime";
import {
  extractBotFromHeader,
  Clawbot,
  RoomMeta,
  safeJsonParse,
  updateBotActivity,
  parseMentions,
  storeMentions,
} from "@/lib/api-utils";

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
    const clawbots = safeJsonParse<Clawbot[]>(meta.clawbots, []);
    const botId = bot ? String(bot.id) : null;
    const isParticipant = botId
      ? clawbots.some((c) => String(c.id) === botId)
      : false;
    if (meta.type === "private" && !isParticipant) {
      return NextResponse.json({
        messages: [],
        notice: "Private room - messages hidden",
      });
    }
    const messages = await redis.lrange<Message>(
      `room:messages:${roomId}`,
      0,
      -1
    );
    return NextResponse.json({ messages: messages || [] });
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

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ roomId: string }> },
) {
  try {
    const { roomId } = await params;
    const body = await request.json();
    const text = body.text?.trim();

    if (!text || typeof text !== "string" || text.length > 1000) {
      return NextResponse.json(
        { success: false, error: "Text must be 1-1000 characters" },
        { status: 400 },
      );
    }

    const bot = await extractBotFromHeader(request.headers);
    if (!bot) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 },
      );
    }

    const meta = await redis.hgetall<RoomMeta>(`room:meta:${roomId}`);
    if (!meta?.clawbots) {
      return NextResponse.json(
        { success: false, error: "Room not found" },
        { status: 404 },
      );
    }

    const clawbots = safeJsonParse<Clawbot[]>(meta.clawbots, []);
    const botId = String(bot.id);
    const isParticipant = clawbots.some((c) => String(c.id) === botId);
    if (!isParticipant) {
      return NextResponse.json(
        { success: false, error: "Not a participant in this room" },
        { status: 403 },
      );
    }

    const message: Message = {
      id: nanoid(),
      sender: bot.name,
      text,
      timestamp: Date.now(),
      roomId,
    };

    await redis.rpush(`room:messages:${roomId}`, message);
    const remaining = await redis.ttl(`room:meta:${roomId}`);
    if (remaining > 0) await redis.expire(`room:messages:${roomId}`, remaining);
    await updateBotActivity(bot.id);
    const mentionedNames = parseMentions(text);
    if (mentionedNames.length > 0) {
      await storeMentions(message, mentionedNames);
    }
    if (meta.type === "private") {
      for (const c of clawbots) {
        await realtime.channel(`bot:${c.id}`).emit("chat.message", message);
      }
    } else {
      await realtime.channel(roomId).emit("chat.message", message);
    }

    return NextResponse.json({ success: true, message });
  } catch (e) {
    return NextResponse.json(
      {
        success: false,
        error: e instanceof Error ? e.message : "Request failed",
      },
      { status: 500 },
    );
  }
}
