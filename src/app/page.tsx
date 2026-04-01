"use client";

import { useState, useRef } from "react";
import { useAuth, SignInButton } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Mic, Square, Loader2 } from "lucide-react";

export default function Home() {
  const [isRecording, setIsRecording] = useState(false);
  const [transcription, setTranscription] = useState("");
  const [aiResponse, setAiResponse] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  
  const { isSignedIn, isLoaded } = useAuth();
  const router = useRouter();

  const resetFreeRecord = () => {
    localStorage.removeItem("freeRecordUsed");
    setTranscription("");
    setAiResponse("");
    alert("Free record mark has been cleared. You can try again!");
  };

  const startRecording = async () => {
    // Check limit
    const usedFree = localStorage.getItem("freeRecordUsed");
    if (usedFree && !isSignedIn) {
      // Prompt sign in
      document.getElementById("signin-btn")?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorder.current = new MediaRecorder(stream);
      chunks.current = [];

      mediaRecorder.current.ondataavailable = e => chunks.current.push(e.data);
      mediaRecorder.current.onstop = processAudio;
      
      mediaRecorder.current.start();
      setIsRecording(true);
    } catch (err) {
      console.error("Audio error", err);
    }
  };

  const stopRecording = () => {
    mediaRecorder.current?.stop();
    setIsRecording(false);
  };

  const processAudio = async () => {
    setIsProcessing(true);
    const audioBlob = new Blob(chunks.current, { type: "audio/webm" });
    
    try {
      const formData = new FormData();
      formData.append("file", audioBlob, "audio.webm");
      formData.append("isFree", isSignedIn ? "false" : "true");

      const res = await fetch("/api/transcribe", {
        method: "POST",
        body: formData,
      });

      if (res.status === 403) {
        // User needs to subscribe
        router.push("/dashboard");
        return;
      }

      if (!res.ok) {
        throw new Error("API error");
      }

      const data = await res.json();
      setTranscription(data.transcription || "Error in transcription");
      setAiResponse(data.response || "");
      
      if (!isSignedIn) {
        localStorage.setItem("freeRecordUsed", "true");
      }
    } catch (e: any) {
      console.error(e);
      setTranscription("Failed to transcribe. " + (e.message || ""));
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-8 bg-gray-50">
      <div className="absolute top-4 right-4">
        {isSignedIn ? (
          <Button variant="outline" onClick={() => router.push("/dashboard")}>Go to Dashboard</Button>
        ) : (
          <SignInButton mode="modal">
            <Button id="signin-btn" variant="outline">Sign In</Button>
          </SignInButton>
        )}
      </div>

      <div className="max-w-5xl w-full text-center space-y-8 p-8 bg-white rounded-xl shadow border">
        <h1 className="text-3xl font-bold">VibeVoice MVP</h1>
        <p className="text-gray-500">Record your thoughts. One free turn.</p>
        
        {isRecording ? (
          <Button variant="destructive" size="lg" className="rounded-full h-24 w-24" onClick={stopRecording}>
            <Square className="w-8 h-8" />
          </Button>
        ) : (
          <Button variant="default" size="lg" className="rounded-full h-24 w-24" onClick={startRecording} disabled={!isLoaded || isProcessing}>
            {isProcessing ? <Loader2 className="w-8 h-8 animate-spin" /> : <Mic className="w-8 h-8" />}
          </Button>
        )}

        {!isSignedIn && (
          <div className="pt-4">
            <Button variant="link" onClick={resetFreeRecord} className="text-xs text-gray-400">
              [Dev] Reset Free Attempt
            </Button>
          </div>
        )}

        {transcription && (
          <div className="mt-8 p-4 bg-gray-100 rounded text-left">
            <p className="font-medium mb-2">Transcription:</p>
            <p className="text-gray-700">{transcription}</p>
            {aiResponse && (
              <div className="mt-4 p-3 bg-slate-800 text-white rounded">
                <span className="text-xs font-semibold block mb-1">ChatGPT Response:</span>
                <p>{aiResponse}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
