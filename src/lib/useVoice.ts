"use client";
import { useEffect, useRef, useState } from "react";

// Voz a texto con el reconocimiento del navegador (gratis, sin clave).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rec = any;

export function useVoice(onFinal: (text: string) => void) {
  const recRef = useRef<Rec>(null);
  const cb = useRef(onFinal);
  cb.current = onFinal;
  const textRef = useRef("");
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setSupported(false);
      return;
    }
    const rec = new SR();
    rec.lang = "es-AR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e: Rec) => {
      let finalText = "";
      let partial = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else partial += r[0].transcript;
      }
      textRef.current = finalText;
      setInterim((finalText + " " + partial).trim());
    };
    rec.onend = () => {
      setListening(false);
      const t = (textRef.current || "").trim();
      textRef.current = "";
      setInterim("");
      if (t) cb.current(t);
    };
    recRef.current = rec;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = () => {
    if (!recRef.current || listening) return;
    textRef.current = "";
    setInterim("");
    try {
      recRef.current.start();
      setListening(true);
    } catch {}
  };
  const stop = () => {
    // pequeña espera para que llegue la última palabra
    setTimeout(() => recRef.current?.stop(), 350);
  };

  return { listening, interim, supported, start, stop };
}
