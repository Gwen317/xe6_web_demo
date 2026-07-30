import { errorResponse, transcribePcm } from "@/lib/voice/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const audio = form.get("audio");
    const rawSampleRate = Number(form.get("sampleRate") ?? 16_000);
    if (!(audio instanceof Blob) || audio.size === 0 || audio.size > 10 * 1024 * 1024) {
      return Response.json({ error: { code: "invalid_audio", message: "A PCM audio file up to 10 MB is required." } }, { status: 400 });
    }
    const sampleRate = Number.isFinite(rawSampleRate) && rawSampleRate >= 8_000 && rawSampleRate <= 48_000
      ? rawSampleRate
      : 16_000;
    return Response.json(await transcribePcm(new Uint8Array(await audio.arrayBuffer()), sampleRate));
  } catch (error) {
    return errorResponse(error);
  }
}
