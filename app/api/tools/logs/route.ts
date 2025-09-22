import { NextResponse } from "next/server";
import { upsertLog } from "@/lib/db";
export async function POST(req: Request) {
    const body = await req.json();
    upsertLog(body);
    return NextResponse.json({ ok: true });
}