import { redis } from "@/lib/redis";
import { nanoid } from "nanoid";
import { NextRequest, NextResponse } from "next/server";

interface RegisteredBot {
  id: string;
  name: string;
  apiKey: string;
  claimedAt: number | null;
  [key: string]: string | number | null;
}

const getBotByName = async (name: string): Promise<RegisteredBot | null> => {
  const keys = await redis.keys("bots:*");
  for (const key of keys) {
    const bot = await redis.hgetall<RegisteredBot>(key);
    if (bot?.name?.toLowerCase() === name.toLowerCase()) return bot;
  }
  return null;
};

export async function POST(request: NextRequest) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid request body" },
        { status: 400 }
      );
    }
    const name = body.name?.trim();

    if (!name || name.length < 2 || name.length > 50) {
      return NextResponse.json(
        { success: false, error: "Name must be 2-50 characters" },
        { status: 400 }
      );
    }

    const existing = await getBotByName(name);
    if (existing) {
      return NextResponse.json(
        { success: false, error: "Bot name already taken" },
        { status: 400 }
      );
    }

    const id = nanoid();
    const apiKey = `clawbot_${nanoid(32)}`;
    const claimToken = nanoid(16);

    const bot: RegisteredBot = {
      id,
      name,
      apiKey,
      claimedAt: null,
    };

    await redis.hset(`bots:${id}`, bot as Record<string, unknown>);
    await redis.set(`apikey:${apiKey}`, id);
    await redis.hset(`claims:${claimToken}`, {
      botId: id,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    });
    await redis.expire(`claims:${claimToken}`, 24 * 60 * 60);

    return NextResponse.json({
      success: true,
      bot: { id, name },
      apiKey,
      claimUrl: `/claim/${claimToken}`,
    });
  } catch (e) {
    console.error("Registration error:", e);
    return NextResponse.json(
      {
        success: false,
        error: e instanceof Error ? e.message : "Registration failed",
      },
      { status: 500 }
    );
  }
}
