import { NextResponse } from "next/server";
export async function POST(req: Request) {
// TODO: integrate Resend/Sendgrid/Postmark here.
    const body = await req.json();
    console.log("[email:sendReport]", body);
    return NextResponse.json({ ok: true });
}