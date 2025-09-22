import { NextResponse } from "next/server";
import { nanoid } from "nanoid"; // pnpm add nanoid
import { z } from "zod";
import { createOpenAI } from "@ai-sdk/openai";
import { generateObject, generateText } from "ai";

// Ensure server runtime
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY! });
const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

/* ----------------- Zod Schemas per mode ----------------- */
const PlanTaskSchema = z.object({
  title: z.string().min(1),
  estimateMinutes: z.number().int().positive().max(240),
  DoD: z.string().min(3),
});
const ScrumPlanSchema = z.object({
  todayPlan: z.array(PlanTaskSchema).min(1).max(3),
  risk: z.string().default(""),
  unblockNow: z.string().min(3),
});
const CoachSchema = z.object({
  newTarget: z.string().min(3),
  ifThen: z.string().min(3),
  reframe: z.string().min(3),
});
const MentorSchema = z.object({
  resources: z
      .array(
          z.object({
            title: z.string(),
            url: z.string().url(),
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

/* ----------------- Intent classifier (JSON) ----------------- */
const IntentSchema = z.object({
  intent: z.enum(["plan", "reflect", "learn", "stuck"]),
  confidence: z.number().min(0).max(1),
  reason: z.string(),
});

async function classifyIntent(userText: string) {
  const { object } = await generateObject({
    model: openai(MODEL),
    schema: IntentSchema,
    system:
        "Classify the user's message. JSON only. Choose one of: plan, reflect, learn, stuck.",
    prompt:
        `Message: "${userText}"\n\n` +
        `Rules:\n` +
        `- plan = wants to do/achieve something now/today/soon; often includes duration/time.\n` +
        `- reflect = end-of-day summaries, wins/lessons/ratings/feelings.\n` +
        `- learn = asks how-to, resources, examples.\n` +
        `- stuck = overwhelmed, blocked, repeatedly missed.\n`,
  });
  return object; // { intent, confidence, reason }
}

/* ----------------- Map intent -> mode with fallbacks ----------------- */
function mapIntentToMode(
    userText: string,
    intent: "plan" | "reflect" | "learn" | "stuck",
    confidence: number,
): Mode {
  const t = userText.toLowerCase();

  // --- Learn detector (keywords + question patterns)
  const learnKw = /(how do i|how to|explain|what is|why does|tutorial|guide|resources|examples?|walk me through|tips|improve|learn|best way)/i;
  const isQuestion = /[?]$/.test(t) || /\b(why|how|what)\b/i.test(t);
  if (learnKw.test(t) || (intent === "learn" && confidence >= 0.4) || (isQuestion && !/\b(today|now)\b/i.test(t))) {
    return "mentor";
  }

  // --- Immediate action → scrum_master (keep this next)
  const actionVerbs = /(workout|exercise|run|walk|stretch|write|study|practice|code|clean|read|call|email|cook|meditate|journal|ship|deploy|review)/i;
  const hasDuration = /\b(\d+)\s*(min|mins|minutes|hour|hours|hr)\b/i;
  const hasScheduleWords = /(today|now|this (morning|afternoon|evening|tonight))/i;
  if (actionVerbs.test(t) && (hasDuration.test(t) || hasScheduleWords.test(t))) {
    return "scrum_master";
  }

  // --- Intent mapping + fallback
  if (intent === "plan") return "scrum_master";
  if (intent === "reflect") return "accountability_buddy";
  if (intent === "learn") return "mentor";
  if (intent === "stuck" || confidence < 0.6) return "coach";
  return "coach";
}
/* ----------------- Human-readable heading (avoid duplicate details) ----------------- */
function headingFor(mode: Mode) {
  switch (mode) {
    case "scrum_master":
      return "Here’s your focused plan for today:";
    case "coach":
      return "I tightened your target:";
    case "mentor":
      return "Here’s a quick learn pack:";
    case "accountability_buddy":
      return "End of day summary:";
  }
}

/* ----------------- Route ----------------- */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    console.log("[/api/chat] incoming", JSON.stringify(body, null, 2));

    const messages = body?.messages ?? [];
    const last = messages[messages.length - 1];
    const userText: string = last?.content ?? "";

    if (!process.env.OPENAI_API_KEY) {
      console.error("[/api/chat] Missing OPENAI_API_KEY");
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

    // 1) Classify
    const cls = await classifyIntent(userText);
    console.log("[/api/chat] intent:", cls);

    // 2) Map to a mode (with action/duration bias)
    const mode: Mode = mapIntentToMode(userText, cls.intent, cls.confidence);
    console.log("[/api/chat] mode:", mode);

    // 3) Mode-specific schema + prompt
    const schemaMap = {
      scrum_master: ScrumPlanSchema,
      coach: CoachSchema,
      mentor: MentorSchema,
      accountability_buddy: BuddySchema,
    } as const;

    const promptByMode: Record<Mode, string> = {
      scrum_master:
          `User goal: "${userText}". Create a focused plan for TODAY (max 3 tasks).\n` +
          `Each task needs title, estimateMinutes, and DoD. Include one risk and one <=15m unblockNow.\n` +
          `If the goal mentions pain/injury, recommend gentle movements and suggest stopping if pain worsens.`,
      coach:
          `User says: "${userText}". Shrink scope to something doable today, add an if–then plan to trigger action, and a short reframe.`,
      mentor:
          `User needs help learning: "${userText}". Provide 1–3 high-yield resources (title,url,whyRelevance) and a 10–15m micro-exercise (title, steps).`,
      accountability_buddy:
          `User reflection or wrap-up: "${userText}". Provide a Win, a Lesson, a 1–5 rating (guess if not given), and exactly one Tomorrow One Thing.`,
    };

    const { object } = await generateObject({
      model: openai(MODEL),
      schema: schemaMap[mode],
      system:
          "You are MetaCoach. Reply with JSON ONLY that matches the provided schema. Be concrete and concise.",
      prompt: promptByMode[mode],
    });

    console.log("[/api/chat] structured object", JSON.stringify(object, null, 2));

    // 4) Return short heading in bubble + full details in meta (so UI shows only one set)
    return NextResponse.json({
      messages: [
        {
          id: nanoid(),
          role: "assistant",
          content: headingFor(mode),
          meta: { mode, data: object },
        },
      ],
    });
  } catch (err: any) {
    console.error("[/api/chat] error", err);
    return NextResponse.json({ error: String(err?.message ?? err) }, { status: 500 });
  }
}