import { errorResponse, synthesizeSpeech } from "@/lib/voice/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { text?: unknown; language?: unknown };
    if (typeof body.text !== "string" || !body.text.trim() || body.text.length > 1_200) {
      return Response.json({ error: { code: "invalid_text", message: "A short text is required." } }, { status: 400 });
    }
    const language = body.language === "en-US" ? "en-US" : "zh-CN";
    return Response.json(await synthesizeSpeech(body.text.trim(), language));
  } catch (error) {
    return errorResponse(error);
  }
}
