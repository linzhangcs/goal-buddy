import { NextResponse } from "next/server";
import { generateObject } from "ai";
import { openai, modelName } from "@/lib/ai";
import { routeMode } from "@/lib/router";
import { systemFor, makePrompt } from "@/lib/prompts";
import {
    BuddySchema,
    CoachSchema,
    MentorSchema,
    ScrumPlanSchema,
    type Mode,
} from "@/lib/schemas";
import { getPlannedToday, setPlannedToday } from "@/lib/db";

export async function POST(req: Request) {
    const body = await req.json();
// Signals from client
    const signals = {
        intent: body.intent as any,
        intentConfidence: body.intentConfidence as number | undefined,
        todayPlanned: getPlannedToday(),
        streakMisses3: body.streakMisses3 ?? 0,
        moodTrend7: body.moodTrend7 ?? 0,
        milestoneDueSoon: body.milestoneDueSoon ?? false,
        now: new Date(),
    };
    const mode: Mode = routeMode(signals);

    // Minimal demo contexts (replace with real state)
    const ctx = {
        goals: [{ title: "Become Senior FE" }],
        milestone: "Ship extension by Dec",
        habits: ["45m async practice", "ship 1 feature/wk"],
        window: body.window ?? 90,
        risks: "Context switching",
        misses: 0,
        hardStops: "5pm gym",
        skipped: ["Tue practice"],
        moodTrend: signals.moodTrend7,
        blockers: ["motivation"],
        habitTarget: "45m coding",
        topic: body.topic ?? "debounce vs throttle",
        level: body.level ?? "intermediate",
        budgetMinutes: 20,
        done: body.done ?? ["Practice: debounce tests"],
        missed: body.missed ?? [],
        streaks: { coding: 3 },
        rating: body.rating ?? 4,
        constraints: "AM meeting",
    };


    const system = systemFor(mode);
    const prompt = makePrompt(mode, ctx);


    const schemaMap = {
        scrum_master: ScrumPlanSchema,
        coach: CoachSchema,
        mentor: MentorSchema,
        accountability_buddy: BuddySchema,
    } as const;


    const { object } = await generateObject({
        model: openai(modelName()),
        system,
        prompt,
        schema: schemaMap[mode],
    });


// Side-effect: if we produced a plan, mark plannedToday
    if (mode === "scrum_master") setPlannedToday(true);

    return NextResponse.json({ mode, data: object });
}