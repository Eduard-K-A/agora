import Groq from "groq-sdk";
import type { Env, TranscriptionResponse } from "./types";

function createGroqClient(env: Env): Groq {
  if (!env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY is missing");
  }

  return new Groq({ apiKey: env.GROQ_API_KEY });
}

export async function transcribeAudio(file: File, env: Env): Promise<TranscriptionResponse> {
  const client = createGroqClient(env);
  
  let fileType = file.type || "";
  const fileName = file.name || "audio.webm";
  
  if (fileType === "application/octet-stream" || !fileType) {
    if (fileName.endsWith(".wav")) {
      fileType = "audio/wav";
    } else if (fileName.endsWith(".webm")) {
      fileType = "audio/webm";
    } else if (fileName.endsWith(".ogg")) {
      fileType = "audio/ogg";
    } else if (fileName.endsWith(".m4a")) {
      fileType = "audio/mp4";
    }
  }

  const normalizedFile =
    fileType && fileType.startsWith("audio/")
      ? new File([file], fileName, { type: fileType })
      : new File([file], fileName, {
          type: fileType.includes("opus") ? "audio/webm;codecs=opus" : "audio/webm"
        });

  const transcription = await client.audio.transcriptions.create({
    file: normalizedFile,
    model: "whisper-large-v3-turbo",
    response_format: "text",
    temperature: 0
  });

  return {
    text: typeof transcription === "string" ? transcription : String(transcription)
  };
}
