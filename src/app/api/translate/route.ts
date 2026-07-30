import { errorResponse, translateText } from "@/lib/voice/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { text?: unknown; sourceLanguage?: unknown };
    if (typeof body.text !== "string" || !body.text.trim() || body.text.length > 1_200) {
      return Response.json({ error: { code: "invalid_text", message: "A short text is required." } }, { status: 400 });
    }
    const sourceLanguage = body.sourceLanguage === "en-US" ? "en-US" : "zh-CN";
    const { translation, targetLanguage } = await translateText(body.text.trim(), sourceLanguage);
    return Response.json({ translation, sourceLanguage, targetLanguage });
  } catch (error) {
    return errorResponse(error);
  }
}
