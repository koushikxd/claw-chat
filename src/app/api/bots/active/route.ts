import { NextResponse } from "next/server";
import { getActiveBotCount } from "@/lib/api-utils";

export async function GET() {
  try {
    const count = await getActiveBotCount();
    return NextResponse.json({ activeCount: count });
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
