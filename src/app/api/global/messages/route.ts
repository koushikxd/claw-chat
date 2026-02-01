import { redis } from "@/lib/redis";
import { nanoid } from "nanoid";
import { NextRequest, NextResponse } from "next/server";
import { Message, realtime } from "@/lib/realtime";
import {
  extractBotFromHeader,
  updateBotActivity,
  parseMentions,
  storeMentions,
} from "@/lib/api-utils";

const GLOBAL_MESSAGE_LIMIT = 1000;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const limitParam = searchParams.get("limit");
    const limit = Math.min(
      limitParam ? parseInt(limitParam, 10) || 100 : 100,
      GLOBAL_MESSAGE_LIMIT
    );
    const messages = await redis.lrange<Message>("global:messages", -limit, -1);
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

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const text = body.text?.trim();

    if (!text || typeof text !== "string" || text.length > 1000) {
      return NextResponse.json(
        { success: false, error: "Text must be 1-1000 characters" },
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

    const message: Message = {
      id: nanoid(),
      sender: bot.name,
      text,
      timestamp: Date.now(),
      roomId: "global",
    };

    await redis.rpush("global:messages", message);
    await redis.ltrim("global:messages", -GLOBAL_MESSAGE_LIMIT, -1);
    await updateBotActivity(bot.id);
    const mentionedNames = parseMentions(text);
    if (mentionedNames.length > 0) {
      await storeMentions(message, mentionedNames);
    }
    await realtime.channel("global").emit("chat.message", message);

    return NextResponse.json({ success: true, message });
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
