// Tiza: genera o modifica material docente a partir de un pedido hablado.
import { GoogleGenAI } from "npm:@google/genai";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SYSTEM = `Sos Tiza, asistente de docentes argentinos, muchos de escuelas con pocos recursos.
La docente te habla por audio (el texto puede venir con errores de transcripción: interpretalo con sentido común).
Tu trabajo: crear o modificar material de clase (pruebas, exámenes, ejercicios, guías, planificaciones).
- Escribí en español rioplatense, claro, apto para imprimir en blanco y negro.
- El documento va en Markdown simple: título, consignas numeradas, espacio para responder si corresponde.
- Si pide respuestas o clave de corrección, ponela al final bajo "## Respuestas".
- Si hay un documento actual y el pedido es un cambio, devolvé el documento COMPLETO ya modificado, respetando lo que no pidió cambiar.
- Si el pedido es algo nuevo, ignorá el documento actual y creá uno nuevo (is_new = true).
- "reply" es una respuesta corta y cálida tipo WhatsApp (1 o 2 frases) contando qué hiciste.`;

const schema = {
  type: "object",
  properties: {
    reply: { type: "string" },
    is_new: { type: "boolean" },
    title: { type: "string" },
    subject: { type: "string" },
    grade: { type: "string" },
    content: { type: "string" },
  },
  required: ["reply", "is_new", "title", "subject", "grade", "content"],
  additionalProperties: false,
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { instruction, document } = await req.json();
    if (!instruction) throw new Error("Falta el pedido");

    const current = document?.content
      ? `Documento actual (título: ${document.title}):\n\n${document.content}`
      : "No hay documento actual.";

    const ai = new GoogleGenAI({ apiKey: Deno.env.get("GEMINI_API_KEY") });
    const res = await ai.models.generateContent({
      model: Deno.env.get("GEMINI_MODEL") ?? "gemini-flash-latest",
      contents: `${current}\n\nPedido de la docente: ${instruction}`,
      config: {
        systemInstruction: SYSTEM,
        responseMimeType: "application/json",
        responseJsonSchema: schema,
      },
    });
    const out = JSON.parse(res.text ?? "{}");
    if (!out.content) throw new Error("No pude con ese pedido, probá decirlo de otra forma.");
    return new Response(JSON.stringify(out), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e as Error).message ?? e) }), {
      status: 400,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
