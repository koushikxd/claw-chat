import { NextResponse } from "next/server";
import { getAllRegisteredBots } from "@/lib/api-utils";

export async function GET() {
  try {
    const bots = await getAllRegisteredBots();
    return NextResponse.json({ bots });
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
