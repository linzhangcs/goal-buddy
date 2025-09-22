// src/app/api/chat/route.ts
import { NextResponse } from "next/server";
import { nanoid } from "nanoid"; // pnpm add nanoid
import { z } from "zod";
import { createOpenAI } from "@ai-sdk/openai";
import { generateObject, generateText } from "ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY! });
const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

/* =========================
   Schemas (richer scrum plan)
   ========================= */
const PlanStepSchema = z.object({
    title: z.string().min(2),
    durationMinutes: z.number().int().positive().max(60),
    instructions: z.string().min(5),
});

const BlockSchema = z.object({
    title: z.string(),
    totalMinutes: z.number().int().positive().max(60),
    steps: z.array(PlanStepSchema).min(1).max(6),
});

const ScrumPlanSchema = z.object({
    timeBudgetMinutes: z.number().int().positive().max(180),
    environment: z.enum(["home", "gym", "office", "outdoors"]).optional(),
    equipment: z.array(z.string()).default([]),
    focusArea: z.string().optional(),
    blocks: z.array(BlockSchema).min(1).max(4),
    alternatives: z.array(z.string()).min(1).max(3),
    risk: z.string().default(""),
    safetyNote: z.string().default(""),
    doneDefinition: z.string().min(5),
    trackMetric: z.string().min(3),
    unblockNow: z.string().min(3),
});

const CoachSchema = z.object({
    newTarget: z.string().min(3),
    ifThen: z.string().min(3),
    reframe: z.string().min(3),
});

// Loosen URL slightly to avoid edge parse failures; we’ll still prefer https links
const UrlLike = z
    .string()
    .regex(/^https?:\/\/\S+/i, "expected http(s) URL");

const MentorSchema = z.object({
    resources: z
        .array(
            z.object({
                title: z.string(),
                url: UrlLike,
                whyRelevance: z.string(),
            }),
        )
        .min(1)
        .max(3),
    microExercise: z.object({
        title: z.string(),
        steps: z.array(z.string()).min(1).max(6),
    }),
});

const BuddySchema = z.object({
    win: z.string().min(1),
    lesson: z.string().min(1),
    rating: z.number().int().min(1).max(5),
    tomorrowOneThing: z.string().min(1),
    share: z.boolean().default(false),
});

type Mode = "scrum_master" | "coach" | "mentor" | "accountability_buddy";

/* =========================
   Classifier (JSON)
   ========================= */
const IntentSchema = z.object({
    intent: z.enum(["plan", "reflect", "learn", "stuck"]),
    confidence: z.number().min(0).max(1),
    reason: z.string(),
});

async function classifyIntent(userText: string) {
    const { object } = await generateObject({
        model: openai(MODEL),
        schema: IntentSchema,
        temperature: 0,
        system:
            "Classify the user's message. JSON only. Choose exactly one: plan, reflect, learn, stuck.",
        prompt:
            `Message: "${userText}"\n\n` +
            `Rules:\n` +
            `- plan = wants to do/achieve something now/today/soon; often includes duration/time.\n` +
            `- reflect = end-of-day summaries, wins/lessons/ratings/feelings.\n` +
            `- learn = asks how-to, resources, examples, explanations.\n` +
            `- stuck = overwhelmed, blocked, repeatedly missed, procrastinating.\n` +
            `Return {"intent":"...","confidence":0..1,"reason":"..."}.`,
    });
    return object;
}

/* =========================
   Heuristic detectors
   ========================= */
function detectLearn(t: string) {
    const learnKw =
        /(how do i|how to|explain|what is|why does|tutorial|guide|resources|references|examples?|walk me through|tips|improve|learn|best way|recommend.*(article|video|book))/i;
    const isQuestion = /[?]$/.test(t) || /\b(why|how|what|where|which)\b/i.test(t);
    const avoidsImmediateTimebox = !/\b(today|now|this (morning|afternoon|evening|tonight))\b/i.test(t);
    return learnKw.test(t) || (isQuestion && avoidsImmediateTimebox);
}
function detectReflection(t: string) {
    const reflKw =
        /(today i|i finished|i did|i got done|summary|wrap up|eod|end of day|win|lesson|rating|grateful|reflect|reflection|how was my day)/i;
    const hasRating = /\b([1-5])\s*\/\s*5\b/.test(t) || /\b(rate|rating)\b/i.test(t);
    const eveningWords = /(tonight|this evening|after work|before bed)/i;
    return reflKw.test(t) || hasRating || eveningWords.test(t);
}
function detectStuck(t: string) {
    const stuckKw =
        /(stuck|blocked|overwhelmed|procrastinat|can't start|cannot start|keep missing|slipped|fell off|no motivation|low energy|avoid|anxious|frustrat)/i;
    const repeatedMiss = /(miss(ed)? (my )?(habit|task|goal)s?)/i;
    return stuckKw.test(t) || repeatedMiss.test(t);
}
function detectPlanNow(t: string) {
    const actionVerbs =
        /(workout|exercise|run|walk|stretch|write|study|practice|code|clean|read|call|email|cook|meditate|journal|ship|deploy|review|organize|plan|design|draft|sketch|record|film)/i;
    const hasDuration = /\b(\d+)\s*(min|mins|minutes|hour|hours|hr)\b/i;
    const hasScheduleWords = /\b(today|now|this (morning|afternoon|evening|tonight))\b/i;
    return actionVerbs.test(t) && (hasDuration.test(t) || hasScheduleWords.test(t));
}
function mentionsPainOrInjury(t: string) {
    return /(pain|hurt|injur|tendon|shoulder|knee|back|elbow|wrist|ankle|neck|sore|tension)/i.test(t);
}

/* =========================
   Signal extraction
   ========================= */
function extractSignals(t: string) {
    const minutes = t.match(/\b(\d+)\s*(min|mins|minutes)\b/i)?.[1];
    const timeBudgetMinutes = minutes ? Math.min(parseInt(minutes, 10), 180) : 20;
    const env =
        /gym/i.test(t) ? "gym" :
            /outdoor|outside/i.test(t) ? "outdoors" :
                /office/i.test(t) ? "office" : "home";
    const equipment: string[] = [];
    if (/band/i.test(t)) equipment.push("light band");
    if (/mat/i.test(t)) equipment.push("yoga mat");
    if (/dumbbell|db/i.test(t)) equipment.push("light dumbbells");
    return {
        timeBudgetMinutes,
        environment: env as "home" | "gym" | "office" | "outdoors",
        equipment,
    };
}

/* =========================
   Mode mapping with checks
   ========================= */
function mapIntentToMode(
    userText: string,
    intent: "plan" | "reflect" | "learn" | "stuck",
    confidence: number,
): Mode {
    const t = userText.toLowerCase();

    // Dev override (e.g., "/mentor …")
    const forced = t.match(/^\/(mentor|scrum|coach|buddy)\b/);
    if (forced) {
        const f = forced[1];
        if (f === "mentor") return "mentor";
        if (f === "scrum") return "scrum_master";
        if (f === "coach") return "coach";
        if (f === "buddy") return "accountability_buddy";
    }

    const planPhrases = /(help me plan|plan my|make a plan|break.*down|roadmap|today's plan|plan for today)/i;
    if (planPhrases.test(t)) return "scrum_master";

    if (detectLearn(t) || (intent === "learn" && confidence >= 0.5)) return "mentor";
    if (detectReflection(t) || intent === "reflect") return "accountability_buddy";
    if (detectStuck(t) || intent === "stuck" || confidence < 0.5) return "coach";
    if (detectPlanNow(t) || intent === "plan") return "scrum_master";
    return "coach";
}

/* =========================
   Headings
   ========================= */
function headingFor(mode: Mode) {
    switch (mode) {
        case "scrum_master": return "Here’s your focused plan for today:";
        case "coach": return "I tightened your target:";
        case "mentor": return "Here’s a quick learn pack:";
        case "accountability_buddy": return "End of day summary:";
    }
}

/* =========================
   Safe JSON generator with fallback
   ========================= */
async function safeGenerateJSON<T>({
                                       schema,
                                       system,
                                       prompt,
                                       modeName,
                                   }: {
    schema: z.ZodType<T>;
    system: string;
    prompt: string;
    modeName: Mode;
}): Promise<{ ok: true; object: T } | { ok: false; text: string }> {
    try {
        const { object } = await generateObject({
            model: openai(MODEL),
            schema,
            system,
            prompt:
                prompt +
                `\n\nRules:\n- Output pure JSON only (no markdown, no prose).\n- Match the schema exactly (types and field names).\n`,
            temperature: 0.2,
            maxRetries: 1,
        });
        return { ok: true, object };
    } catch (e: any) {
        console.error(`[api/chat] ${modeName} JSON failed (attempt 1):`, e?.message || e);
        // Second attempt: stronger instruction
        try {
            const { object } = await generateObject({
                model: openai(MODEL),
                schema,
                system,
                prompt:
                    prompt +
                    `\n\nReturn JSON ONLY. DO NOT include backticks. DO NOT include explanations. Schema must be matched exactly.`,
                temperature: 0.1,
                maxRetries: 0,
            });
            return { ok: true, object };
        } catch (e2: any) {
            console.error(`[api/chat] ${modeName} JSON failed (attempt 2):`, e2?.message || e2);
            // Fallback to compact text so the UX continues
            const { text } = await generateText({
                model: openai(MODEL),
                temperature: 0.5,
                system:
                    "You are a pragmatic assistant. If structured JSON fails, produce a concise, actionable text answer.",
                prompt,
            });
            return { ok: false, text: text || "Could not produce structured output; here’s a concise answer." };
        }
    }
}

/* =========================
   Route
   ========================= */
export async function POST(req: Request) {
    try {
        const body = await req.json();
        const messages = body?.messages ?? [];
        const last = messages[messages.length - 1];
        let userText: string = last?.content ?? "";

        if (!process.env.OPENAI_API_KEY) {
            return NextResponse.json(
                { error: "Server misconfigured: OPENAI_API_KEY missing" },
                { status: 500 },
            );
        }

        if (!userText) {
            return NextResponse.json({
                messages: [
                    {
                        id: nanoid(),
                        role: "assistant",
                        content:
                            "Tell me what you want to accomplish and I’ll help you turn it into a plan.",
                        meta: { mode: "coach", data: {} },
                    },
                ],
            });
        }

        // Strip dev override command from the text (e.g., "/mentor learn X")
        userText = userText.replace(/^\/(mentor|scrum|coach|buddy)\s+/, "").trim();

        // Classify (JSON) + map to mode
        const cls = await classifyIntent(userText);
        const mode: Mode = mapIntentToMode(userText, cls.intent, cls.confidence);

        // Signals (time budget, environment, equipment)
        const sig = extractSignals(userText);
        const painFlag = mentionsPainOrInjury(userText);

        // Prompts per mode
        const promptByMode: Record<Mode, string> = {
            scrum_master: [
                `User goal: "${userText}".`,
                `Create a plan for TODAY that fits the time budget.`,
                `Use 2–3 blocks: Warm-up, Main Set, Cool-down.`,
                `Every step must include short instructions and minutes.`,
                painFlag
                    ? `Since the goal mentions pain/injury, select gentle, pain-free motions and include a safetyNote about stopping if pain worsens.`
                    : ``,
                `Always include: alternatives (1–3), safetyNote, doneDefinition, trackMetric, and a <=15m unblockNow.`,
                `Be concrete and concise; avoid generic waffle.`,
                `Constraints:\n- timeBudgetMinutes=${sig.timeBudgetMinutes}\n- environment=${sig.environment}\n- suggestedEquipment=${JSON.stringify(
                    sig.equipment,
                )}`,
            ].join("\n"),
            coach:
                `User says: "${userText}". Shrink scope to something doable today, add an if–then plan to trigger action, and a short, positive reframe (1 line).`,
            mentor:
                `User seeks learning help: "${userText}". Provide 1–3 reputable resources (title,url,whyRelevance) and a 10–15m micro-exercise (title, steps). Avoid paywalled links. Keep it actionable.`,
            accountability_buddy:
                `User reflection or wrap-up: "${userText}". Provide a Win, a Lesson, a 1–5 rating (guess if not given), and exactly one Tomorrow One Thing.`,
        };

        // Schemas per mode
        const schemaMap = {
            scrum_master: ScrumPlanSchema,
            coach: CoachSchema,
            mentor: MentorSchema,
            accountability_buddy: BuddySchema,
        } as const;

        // ---- Generate per mode with safety + fallback ----
        if (mode === "scrum_master") {
            const gen = await safeGenerateJSON({
                schema: ScrumPlanSchema,
                system:
                    "You are MetaCoach. Reply with JSON ONLY that matches the provided schema. Be concrete and concise.",
                prompt: promptByMode.scrum_master,
                modeName: mode,
            });

            if (gen.ok) {
                return NextResponse.json({
                    messages: [
                        {
                            id: nanoid(),
                            role: "assistant",
                            content: "Here’s your focused plan for today:",
                            meta: { mode, data: gen.object },
                        },
                    ],
                });
            } else {
                // Text fallback plan
                return NextResponse.json({
                    messages: [
                        {
                            id: nanoid(),
                            role: "assistant",
                            content: "Here’s your focused plan for today:",
                            meta: { mode, data: { textPlan: gen.text } },
                        },
                    ],
                });
            }
        }

        // Non-scrum modes
        const gen = await safeGenerateJSON({
            // @ts-expect-error generic mapping
            schema: schemaMap[mode],
            system:
                "You are MetaCoach. Reply with JSON ONLY that matches the provided schema. Be concrete and concise.",
            prompt: promptByMode[mode],
            modeName: mode,
        });

        if (gen.ok) {
            return NextResponse.json({
                messages: [
                    {
                        id: nanoid(),
                        role: "assistant",
                        content: headingFor(mode),
                        meta: { mode, data: gen.object },
                    },
                ],
            });
        } else {
            // Text fallback (coach/mentor/buddy)
            return NextResponse.json({
                messages: [
                    {
                        id: nanoid(),
                        role: "assistant",
                        content: headingFor(mode),
                        meta: { mode, data: { text: gen.text } },
                    },
                ],
            });
        }
    } catch (err: any) {
        // Final guard: respond with a friendly message instead of 500
        const msg = typeof err?.message === "string" ? err.message : String(err);
        console.error("[api/chat] fatal error:", msg);
        return NextResponse.json({
            messages: [
                {
                    id: nanoid(),
                    role: "assistant",
                    content:
                        "I hit an error generating structured output, but here’s a concise suggestion to keep you moving:",
                    meta: { mode: "coach", data: { text: msg } },
                },
            ],
        });
    }
}
