import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import OpenAI from "openai";

// If GROQ_API_KEY exists, route traffic to Groq's free OpenAI-compatible API
const isGroq = !!process.env.GROQ_API_KEY;

const openai = new OpenAI({
  apiKey: process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY || "dummy",
  baseURL: isGroq ? "https://api.groq.com/openai/v1" : undefined,
});

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File;
    const isFree = formData.get("isFree") === "true";

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const { userId } = await auth();

    if (!isFree && !userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check subscription if user is logged in
    let isUserSubscribed;
    if (userId) {
      const dbUser = await prisma.user.upsert({
        where: { id: userId },
        update: {},
        create: {
          id: userId,
          email: "unknown@example.com", // Usually we get this from clerk, but keeping simple
          isSubscribed: false,
        },
      });
      isUserSubscribed = dbUser.isSubscribed;

      if (!isUserSubscribed && !isFree) {
         return NextResponse.json({ error: "Requires Subscription" }, { status: 403 });
      }
    }

    // Transcribe with Whisper
    const buffer = Buffer.from(await file.arrayBuffer());
    // Create a Blob or File-like object for OpenAI SDK
    const audioBlob = new Blob([buffer], { type: file.type });
    const audioFile = new File([audioBlob], "audio.webm", { type: file.type });

    let text = "";
    let responseText = "";

    try {
      const transcription = await openai.audio.transcriptions.create({
        file: audioFile,
        model: isGroq ? "whisper-large-v3" : "whisper-1",
      });

      text = transcription.text;

      // Optional: Get a ChatGPT response
      const chatCompletion = await openai.chat.completions.create({
        model: isGroq ? "llama-3.1-8b-instant" : "gpt-4o-mini",
        messages: [{ role: "user", content: text }],
      });

      responseText = chatCompletion.choices[0]?.message?.content || "";
    } catch (apiError: any) {
      console.warn("OpenAI API limit or error, falling back to mock text:", apiError.message);
      text = "OpenAI API is out of quota. This is a fallback mock transcription.";
      responseText = "If your OpenAI API had credits, ChatGPT would reply here. Mock mode active!";
    }

    // Save to DB if logged in
    if (userId) {
      await prisma.record.create({
        data: {
          userId,
          text,
          response: responseText,
        },
      });
    }

    return NextResponse.json({ transcription: text, response: responseText });
  } catch (error: any) {
    console.error("Transcribe Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
