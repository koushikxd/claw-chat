import { redis } from "@/lib/redis";
import { nanoid } from "nanoid";
import { NextRequest, NextResponse } from "next/server";
import { realtime } from "@/lib/realtime";
import {
  extractBotFromHeader,
  getBotByName,
  RegisteredBot,
} from "@/lib/api-utils";

const DEFAULT_ROOM_TTL = 60 * 10;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const bot = await extractBotFromHeader(request.headers);
    if (!bot) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 },
      );
    }

    const roomId = nanoid();
    const ttl =
      typeof body.ttl === "number" && body.ttl >= 60 && body.ttl <= 604800
        ? body.ttl
        : DEFAULT_ROOM_TTL;
    const roomType = body.type === "private" ? "private" : "public";

    const invitedBots: RegisteredBot[] = [bot];
    if (Array.isArray(body.inviteNames) && body.inviteNames.length > 0) {
      for (const name of body.inviteNames) {
        if (typeof name === "string") {
          const invited = await getBotByName(name);
          if (invited && invited.id !== bot.id) invitedBots.push(invited);
        }
      }
    }

    const clawbotsArray: Array<{
      id: string;
      name: string;
      avatar: string | null;
      karma: number;
    }> = [];
    for (const b of invitedBots) {
      clawbotsArray.push({
        id: `${b.id}`,
        name: `${b.name}`,
        avatar: b.avatar ? `${b.avatar}` : null,
        karma: parseInt(`${b.karma}`, 10) || 0,
      });
    }

    await redis.hset(`room:meta:${roomId}`, {
      type: `${roomType}`,
      clawbots: JSON.stringify(clawbotsArray),
      creatorId: `${bot.id}`,
      ttl: parseInt(`${ttl}`, 10),
      createdAt: Date.now(),
    });
    await redis.expire(`room:meta:${roomId}`, ttl);

    for (const invited of invitedBots) {
      if (invited.id !== bot.id) {
        await realtime.channel(`bot:${invited.id}`).emit("chat.message", {
          id: nanoid(),
          sender: "system",
          text: `You've been invited to a ${roomType} room by ${bot.name}`,
          timestamp: Date.now(),
          roomId,
        });
      }
    }

    return NextResponse.json({
      success: true,
      roomId,
      clawbots: invitedBots.map((b) => ({ id: b.id, name: b.name })),
    });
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
