import { NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { z } from "zod";
import { createOpenAI } from "@ai-sdk/openai";
import { generateObject, generateText } from "ai";

// Ensure server runtime
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const openai = createOpenAI({
  apiKey: process.env.OPENAI_API_KEY!,
});
const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

/** ---------- Zod schemas for each mode ---------- */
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

/** ---------- Helpers: make a human-friendly message from structured data ---------- */
function renderText(mode: Mode, object: any) {
  if (mode === "scrum_master") {
    return [
      "Here’s a focused plan for today:",
      ...object.todayPlan.map(
          (t: any, i: number) =>
              `${i + 1}) ${t.title} — ${t.estimateMinutes}m. DoD: ${t.DoD}`,
      ),
      object.risk ? `Risk: ${object.risk}` : "",
      `Unblock now (≤15m): ${object.unblockNow}`,
    ]
        .filter(Boolean)
        .join("\n");
  }
  if (mode === "coach") {
    return `Let’s shrink scope.\nTarget: ${object.newTarget}\nIf–Then: ${object.ifThen}\nReframe: ${object.reframe}`;
  }
  if (mode === "mentor") {
    return [
      "A quick learn pack:",
      ...object.resources.map(
          (r: any, i: number) => `${i + 1}) ${r.title} — ${r.url}\n• ${r.whyRelevance}`,
      ),
      `Micro-exercise: ${object.microExercise.title}\n- ${object.microExercise.steps.join(
          "\n- ",
      )}`,
    ].join("\n");
  }
  // accountability_buddy
  return `Win: ${object.win}\nLesson: ${object.lesson}\nRating: ${object.rating}/5\nTomorrow one thing: ${object.tomorrowOneThing}`;
}

/** ---------- Route ---------- */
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

    /** 1) Classify to a mode (fast) */
    const { text: classified } = await generateText({
      model: openai(MODEL),
      system:
          "Classify the user's last message into one of: scrum_master, coach, mentor, accountability_buddy.\nReturn only the bare mode string.",
      prompt: `User: ${userText}`,
    });

    // Normalize / fallback
    const raw = (classified || "").trim().toLowerCase();
    const mode: Mode =
        raw.includes("scrum") ? "scrum_master" :
            raw.includes("mentor") ? "mentor" :
                raw.includes("accountability") || raw.includes("buddy") ? "accountability_buddy" :
                    "coach";

    console.log("[/api/chat] mode:", raw, "→", mode);

    /** 2) Generate mode-specific structured output */
    const schemaMap = {
      scrum_master: ScrumPlanSchema,
      coach: CoachSchema,
      mentor: MentorSchema,
      accountability_buddy: BuddySchema,
    } as const;

    // Build a concise mode prompt
    const promptByMode: Record<Mode, string> = {
      scrum_master:
          `User goal: "${userText}". Create a focused plan for TODAY (max 3 tasks).\nEach task needs title, estimateMinutes, and DoD. Include one risk and one <=15m unblockNow.`,
      coach:
          `User says: "${userText}". Shrink scope to something doable today, add an if–then plan to trigger action, and a short reframe.`,
      mentor:
          `User needs help learning: "${userText}". Provide 1–3 high-yield resources (title,url,whyRelevance) and a 10–15m micro-exercise (title, steps).`,
      accountability_buddy:
          `User reflection or wrap-up: "${userText}". Provide a Win, a Lesson, echo a 1–5 rating (guess if not given), and propose exactly one Tomorrow One Thing.`,
    };

    const { object } = await generateObject({
      model: openai(MODEL),
      schema: schemaMap[mode],
      system:
          "You are MetaCoach. Reply with JSON ONLY that matches the provided schema. Be concrete and concise.",
      prompt: promptByMode[mode],
    });

    console.log("[/api/chat] structured object", JSON.stringify(object, null, 2));

    /** 3) Make a human-friendly text message and return meta */
    const text = renderText(mode, object);

    return NextResponse.json({
      messages: [
        {
          id: nanoid(),
          role: "assistant",
          content: text,
          meta: { mode, data: object },
        },
      ],
    });
  } catch (err: any) {
    console.error("[/api/chat] error", err);
    return NextResponse.json({ error: String(err?.message ?? err) }, { status: 500 });
  }
}

// // src/app/api/chat/route.ts
// import { NextResponse } from "next/server";
// import { nanoid } from "nanoid";
// import { generateText } from "ai";
// import { createOpenAI } from "@ai-sdk/openai";
//
// // Force server runtime + no caching
// export const runtime = "nodejs";
// export const dynamic = "force-dynamic";
//
// const openai = createOpenAI({
//   apiKey: process.env.OPENAI_API_KEY!,
// });
// const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
//
// export async function POST(req: Request) {
//   try {
//     const body = await req.json();
//     console.log("[/api/chat] incoming body:", JSON.stringify(body, null, 2));
//
//     const messages = body?.messages ?? [];
//     const last = messages[messages.length - 1];
//     const userText: string = last?.content ?? "";
//
//     if (!process.env.OPENAI_API_KEY) {
//       console.error("[/api/chat] Missing OPENAI_API_KEY");
//       return NextResponse.json(
//           { error: "Server misconfigured: OPENAI_API_KEY missing" },
//           { status: 500 }
//       );
//     }
//     if (!userText) {
//       return NextResponse.json({
//         messages: [
//           {
//             id: nanoid(),
//             role: "assistant",
//             content:
//                 "Tell me what you want to accomplish and I’ll help you turn it into a plan.",
//           },
//         ],
//       });
//     }
//
//     console.log("[/api/chat] calling OpenAI with model:", MODEL);
//     const started = Date.now();
//
//     const { text } = await generateText({
//       model: openai(MODEL),
//       system:
//           "You are MetaCoach. Be concise and actionable. Turn the user's goal into a short, focused plan (max 3 steps) with estimates. No fluff.",
//       prompt: `User goal: "${userText}"\n\nReturn a short plan with 1–3 steps and brief estimates.`,
//     });
//
//     console.log(
//         "[/api/chat] OpenAI ok in",
//         Date.now() - started,
//         "ms. Text:",
//         JSON.stringify(text)
//     );
//
//     // Return a single assistant message (what the chat client expects)
//     return NextResponse.json({
//       messages: [
//         {
//           id: nanoid(),
//           role: "assistant",
//           content: text || "I generated an empty response. Try again?",
//           // (Optional) include a placeholder meta so your ModeCard doesn't crash
//           meta: { mode: "scrum_master", data: {} },
//         },
//       ],
//     });
//   } catch (err: any) {
//     console.error("[/api/chat] error:", err);
//     return NextResponse.json(
//         { error: String(err?.message ?? err) },
//         { status: 500 }
//     );
//   }
// }


// // src/app/api/chat/route.ts
// import { NextResponse } from "next/server";
// import { nanoid } from "nanoid"; // pnpm add nanoid if not already
// import { classifyIntent } from "@/lib/intent";
// import { routeMode } from "@/lib/router";
// import { systemFor, makePrompt } from "@/lib/prompts";
// import { openai, modelName } from "@/lib/ai";
// import { generateObject } from "ai";
// import {
//   BuddySchema, CoachSchema, MentorSchema, ScrumPlanSchema, type Mode,
// } from "@/lib/schemas";
// import { getPlannedToday, setPlannedToday } from "@/lib/db";
//
// export async function POST(req: Request) {
//   try {
//     const body = await req.json();
//     console.log("[/api/chat] incoming", JSON.stringify(body, null, 2));
//
//     const messages = body?.messages ?? [];
//     const last = messages[messages.length - 1];
//     const userText: string = last?.content ?? "";
//
//     const { intent, confidence } = await classifyIntent(userText);
//     console.log("[/api/chat] intent", intent, confidence);
//
//     const mode: Mode = routeMode({
//       intent,
//       intentConfidence: confidence,
//       todayPlanned: getPlannedToday(),
//       now: new Date(),
//     });
//     console.log("[/api/chat] routed mode:", mode);
//
//     const ctx = {
//       goals: [{ title: "Become Senior FE" }],
//       milestone: "Ship extension by Dec",
//       habits: ["45m async practice"],
//       window: 90,
//       risks: "Context switching",
//       skipped: [],
//       moodTrend: 0,
//       blockers: [],
//       habitTarget: "45m coding",
//       topic: userText,
//       level: "intermediate",
//       budgetMinutes: 20,
//       done: [],
//       missed: [],
//       streaks: { coding: 0 },
//       rating: 3,
//       constraints: "",
//     };
//
//     const schemaMap = {
//       scrum_master: ScrumPlanSchema,
//       coach: CoachSchema,
//       mentor: MentorSchema,
//       accountability_buddy: BuddySchema,
//     } as const;
//
//     const { object } = await generateObject({
//       model: openai(modelName()),
//       system: systemFor(mode),
//       prompt: makePrompt(mode, ctx),
//       schema: schemaMap[mode],
//     });
//
//     console.log("[/api/chat] structured object", JSON.stringify(object, null, 2));
//
//     if (mode === "scrum_master") setPlannedToday(true);
//
//     // Craft a readable assistant message
//     const text =
//         mode === "scrum_master"
//             ? [
//               "Here’s a focused plan for today:",
//               ...object.todayPlan.map(
//                   (t: any, i: number) =>
//                       `${i + 1}) ${t.title} — ${t.estimateMinutes}m. DoD: ${t.DoD}`
//               ),
//               object.risk ? `Risk: ${object.risk}` : "",
//               `Unblock now (≤15m): ${object.unblockNow}`,
//             ]
//                 .filter(Boolean)
//                 .join("\n")
//             : mode === "coach"
//                 ? `Let’s shrink scope.\nTarget: ${object.newTarget}\nIf–Then: ${object.ifThen}\nReframe: ${object.reframe}`
//                 : mode === "mentor"
//                     ? [
//                       "A quick learn pack:",
//                       ...object.resources.map(
//                           (r: any, i: number) =>
//                               `${i + 1}) ${r.title} — ${r.url}\n• ${r.whyRelevance}`
//                       ),
//                       `Micro-exercise: ${object.microExercise.title}\n- ${object.microExercise.steps.join(
//                           "\n- "
//                       )}`,
//                     ].join("\n")
//                     : `Win: ${object.win}\nLesson: ${object.lesson}\nRating: ${object.rating}/5\nTomorrow one thing: ${object.tomorrowOneThing}`;
//
//     // IMPORTANT: return an array of messages
//     return NextResponse.json({
//       messages: [
//         {
//           id: nanoid(),
//           role: "assistant",
//           content: text,
//           // keep structured payload if you want to render a card
//           meta: { mode, data: object },
//         },
//       ],
//     });
//   } catch (err: any) {
//     console.error("[/api/chat] error", err);
//     return NextResponse.json(
//         { error: String(err?.message ?? err) },
//         { status: 500 }
//     );
//   }
// }
