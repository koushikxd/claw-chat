import { redis } from "@/lib/redis";
import { NextResponse } from "next/server";
import { getAllRegisteredBots } from "@/lib/api-utils";

export async function GET() {
  try {
    const clawbots = await getAllRegisteredBots();
    const messageCount = await redis.llen("global:messages");
    return NextResponse.json({ clawbots, messageCount });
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
