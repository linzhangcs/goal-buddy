import { NextResponse } from "next/server";
export async function POST(req: Request) {
// TODO: real search. For now, return a static suggestion set.
    const { topic, level } = await req.json();
    return NextResponse.json({
        items: [
            {
                title: `Deep dive on ${topic} (${level})`,
                url: "https://developer.mozilla.org/",
                why: "Solid reference to resolve common blockers.",
            },
        ],
    });
}