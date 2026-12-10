"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { createClient } from "@/lib/supabase/client";
import { useVoice } from "@/lib/useVoice";
import type { Doc, Msg, Post } from "@/lib/types";

let _sb: ReturnType<typeof createClient> | null = null;
const sb = () => (_sb ??= createClient());

const IDEAS = [
  "Haceme una prueba de fracciones para 5° grado, 8 ejercicios con respuestas",
  "Necesito una guía de lectura sobre el cuento La gallina degollada para 2° año",
  "Armame 5 problemas de proporcionalidad con situaciones del barrio",
];

type Profile = { name: string; school: string; city: string };

export default function Home() {
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<"chat" | "sala">("chat");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [docs, setDocs] = useState<Record<string, Doc>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [viewing, setViewing] = useState<Doc | null>(null);
  const [publishing, setPublishing] = useState<Doc | null>(null);
  const [filter, setFilter] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  // ---- arranque: sesión anónima + datos
  useEffect(() => {
    (async () => {
      const { data } = await sb().auth.getSession();
      if (!data.session) await sb().auth.signInAnonymously();
      const [{ data: m }, { data: d }, { data: p }] = await Promise.all([
        sb().from("messages").select("*").order("created_at"),
        sb().from("documents").select("*"),
        sb().from("posts").select("*").order("created_at", { ascending: false }).limit(100),
      ]);
      setMsgs(m ?? []);
      const map: Record<string, Doc> = {};
      (d ?? []).forEach((x: Doc) => (map[x.id] = x));
      setDocs(map);
      setPosts(p ?? []);
      const last = [...(m ?? [])].reverse().find((x: Msg) => x.document_id);
      if (last) setActiveId(last.document_id);
      setReady(true);
    })();
  }, []);

  // ---- sala de profes en vivo
  useEffect(() => {
    const ch = sb()
      .channel("sala")
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, (payload: any) => {
        if (payload.eventType === "INSERT")
          setPosts((ps) => [payload.new as Post, ...ps.filter((x) => x.id !== (payload.new as Post).id)]);
        else if (payload.eventType === "UPDATE")
          setPosts((ps) => ps.map((x) => (x.id === (payload.new as Post).id ? (payload.new as Post) : x)));
        else if (payload.eventType === "DELETE")
          setPosts((ps) => ps.filter((x) => x.id !== (payload.old as Post).id));
      })
      .subscribe();
    return () => {
      sb().removeChannel(ch);
    };
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, busy]);

  const addMsg = async (role: Msg["role"], text: string, document_id: string | null = null) => {
    const { data } = await sb().from("messages").insert({ role, text, document_id }).select().single();
    if (data) setMsgs((ms) => [...ms, data]);
  };

  // ---- pedido a Tiza (voz o texto)
  const ask = useCallback(
    async (instruction: string) => {
      if (!instruction.trim() || busy) return;
      setBusy(true);
      await addMsg("user", instruction);
      const current = activeId ? docs[activeId] : null;
      try {
        const { data, error } = await sb().functions.invoke("tiza", {
          body: { instruction, document: current },
        });
        if (error || data?.error) throw new Error(data?.error ?? error?.message);
        const fields = { title: data.title, subject: data.subject, grade: data.grade, content: data.content };
        let doc: Doc | null = null;
        if (data.is_new || !current) {
          const r = await sb().from("documents").insert(fields).select().single();
          doc = r.data;
        } else {
          const r = await sb()
            .from("documents")
            .update({ ...fields, version: current.version + 1, updated_at: new Date().toISOString() })
            .eq("id", current.id)
            .select()
            .single();
          doc = r.data;
        }
        if (doc) {
          setDocs((ds) => ({ ...ds, [doc!.id]: doc! }));
          setActiveId(doc.id);
        }
        await addMsg("assistant", data.reply, doc?.id ?? null);
      } catch (e) {
        await addMsg("assistant", "Uy, algo falló: " + (e as Error).message + ". ¿Probamos de nuevo?");
      } finally {
        setBusy(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeId, docs, busy],
  );

  const voice = useVoice(ask);

  // ---- sala: usar un material ajeno
  const usePost = async (p: Post) => {
    await sb().rpc("use_post", { post_id: p.id });
    const { data: doc } = await sb()
      .from("documents")
      .insert({ title: p.title, subject: p.subject, grade: p.grade, content: p.content, forked_from: p.id })
      .select()
      .single();
    if (!doc) return;
    setDocs((ds) => ({ ...ds, [doc.id]: doc }));
    setActiveId(doc.id);
    await addMsg(
      "assistant",
      `Te traje "${p.title}" de ${p.author_name}${p.city ? ` (${p.city})` : ""}. Decime por audio cómo lo adaptamos a tu curso.`,
      doc.id,
    );
    setTab("chat");
  };

  const publish = async (doc: Doc, prof: Profile) => {
    localStorage.setItem("tiza-perfil", JSON.stringify(prof));
    await sb().from("posts").insert({
      document_id: doc.id,
      author_name: prof.name,
      school: prof.school || null,
      city: prof.city || null,
      title: doc.title,
      subject: doc.subject,
      grade: doc.grade,
      content: doc.content,
    });
    setPublishing(null);
    await addMsg("assistant", `¡Listo! "${doc.title}" ya está en la Sala de profes. 🙌`, null);
  };

  const shownPosts = posts.filter((p) =>
    `${p.title} ${p.subject} ${p.grade} ${p.city} ${p.school} ${p.author_name}`.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <main className="mx-auto flex h-dvh max-w-2xl flex-col bg-wa-bg shadow-xl">
      {/* encabezado */}
      <header className="bg-wa-dark text-white">
        <div className="flex items-center gap-3 px-4 py-3">
          <img src="/icon.svg" alt="" className="h-10 w-10 rounded-full" />
          <div className="flex-1">
            <h1 className="text-lg font-semibold leading-tight">Tiza</h1>
            <p className="text-xs text-white/80">
              {busy ? "escribiendo…" : "tu asistente docente · hablale como en WhatsApp"}
            </p>
          </div>
        </div>
        <nav className="flex text-sm font-medium">
          {(["chat", "sala"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 py-2 uppercase tracking-wide ${tab === t ? "border-b-4 border-white" : "text-white/70"}`}
            >
              {t === "chat" ? "Mi chat" : `Sala de profes (${posts.length})`}
            </button>
          ))}
        </nav>
      </header>

      {tab === "chat" ? (
        <>
          <section className="flex-1 space-y-2 overflow-y-auto px-3 py-4">
            {ready && msgs.length === 0 && (
              <div className="mx-auto max-w-md rounded-lg bg-white/90 p-4 text-center text-sm shadow">
                <p className="mb-2 text-base font-semibold">¡Hola, profe! 👋</p>
                <p className="mb-3">
                  Mantené apretado el micrófono y pedime lo que necesites. Después podés cambiar todo hablando:
                  “sacá el 3”, “hacelo más fácil”, “haceme una versión B”.
                </p>
                <div className="space-y-2">
                  {IDEAS.map((i) => (
                    <button
                      key={i}
                      onClick={() => ask(i)}
                      className="block w-full rounded-lg bg-wa-bubble px-3 py-2 text-left hover:brightness-95"
                    >
                      🎙️ “{i}”
                    </button>
                  ))}
                </div>
              </div>
            )}
            {msgs.map((m) => (
              <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-lg px-3 py-2 text-[15px] shadow-sm ${
                    m.role === "user" ? "rounded-tr-none bg-wa-bubble" : "rounded-tl-none bg-white"
                  }`}
                >
                  {m.role === "user" && <span className="mr-1 text-xs text-wa">🎙️</span>}
                  {m.text}
                  {m.document_id && docs[m.document_id] && (
                    <DocCard
                      doc={docs[m.document_id]}
                      active={activeId === m.document_id}
                      onOpen={() => setViewing(docs[m.document_id!])}
                      onEdit={() => setActiveId(m.document_id)}
                      onPublish={() => setPublishing(docs[m.document_id!])}
                    />
                  )}
                  <div className="mt-1 text-right text-[10px] text-gray-500">
                    {new Date(m.created_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
                  </div>
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex">
                <div className="rounded-lg rounded-tl-none bg-white px-4 py-3 shadow-sm">
                  <span className="animate-pulse">✏️ Tiza está escribiendo en el pizarrón…</span>
                </div>
              </div>
            )}
            <div ref={bottom} />
          </section>

          {/* barra de entrada */}
          <footer className="bg-[#f0f0f0] px-2 py-2">
            {activeId && docs[activeId] && (
              <div className="mb-1 flex items-center justify-between rounded bg-white/70 px-3 py-1 text-xs text-gray-600">
                <span>
                  ✏️ Editando: <b>{docs[activeId].title}</b> (v{docs[activeId].version})
                </span>
                <button className="text-wa underline" onClick={() => setActiveId(null)}>
                  empezar uno nuevo
                </button>
              </div>
            )}
            {voice.listening && (
              <div className="mb-1 rounded bg-white px-3 py-2 text-sm text-gray-700">
                <span className="mr-2 inline-block h-2 w-2 animate-ping rounded-full bg-red-500" />
                {voice.interim || "Te escucho…"}
              </div>
            )}
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                ask(draft);
                setDraft("");
              }}
            >
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={voice.supported ? "Escribí o mantené el micrófono 🎙️" : "Escribí tu pedido"}
                className="flex-1 rounded-full bg-white px-4 py-3 text-[15px] outline-none"
              />
              {draft.trim() ? (
                <button className="h-12 w-12 rounded-full bg-wa text-xl text-white" aria-label="Enviar">
                  ➤
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!voice.supported || busy}
                  onPointerDown={voice.start}
                  onPointerUp={voice.stop}
                  onPointerLeave={() => voice.listening && voice.stop()}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`h-12 w-12 select-none rounded-full text-xl text-white transition ${
                    voice.listening ? "scale-125 bg-red-500" : "bg-wa"
                  } disabled:opacity-40`}
                  aria-label="Mantené apretado para hablar"
                >
                  🎙️
                </button>
              )}
            </form>
          </footer>
        </>
      ) : (
        <section className="flex-1 overflow-y-auto px-3 py-4">
          <p className="mb-3 rounded-lg bg-white/90 p-3 text-sm shadow">
            🏫 Materiales que publicaron docentes de distintas escuelas y ciudades. Tocá <b>Usar esta</b> y adaptala a
            tu curso por audio.
          </p>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Buscar: fracciones, 5° grado, Rosario…"
            className="mb-3 w-full rounded-full bg-white px-4 py-2 text-sm outline-none"
          />
          <div className="space-y-3">
            {shownPosts.map((p) => (
              <article key={p.id} className="rounded-lg bg-white p-3 shadow-sm">
                <div className="mb-1 text-xs text-gray-500">
                  <b className="text-wa-dark">{p.author_name}</b>
                  {p.school && ` · ${p.school}`}
                  {p.city && ` · 📍${p.city}`}
                </div>
                <h3 className="font-semibold">{p.title}</h3>
                <p className="text-xs text-gray-600">
                  {[p.subject, p.grade].filter(Boolean).join(" · ")}
                </p>
                <p className="mt-1 line-clamp-3 text-sm text-gray-700">{p.content.replace(/[#*_>]/g, "").slice(0, 220)}</p>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-xs text-gray-500">❤️ {p.uses} profes la usaron</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setViewing({ ...p, version: 1, forked_from: null, updated_at: p.created_at } as Doc)}
                      className="rounded-full border border-wa px-3 py-1 text-sm text-wa"
                    >
                      Ver
                    </button>
                    <button onClick={() => usePost(p)} className="rounded-full bg-wa px-3 py-1 text-sm text-white">
                      Usar esta
                    </button>
                  </div>
                </div>
              </article>
            ))}
            {shownPosts.length === 0 && (
              <p className="text-center text-sm text-gray-600">Todavía no hay nada acá. ¡Publicá el primero! ✨</p>
            )}
          </div>
        </section>
      )}

      {viewing && <Viewer doc={viewing} onClose={() => setViewing(null)} />}
      {publishing && (
        <PublishDialog doc={publishing} onCancel={() => setPublishing(null)} onPublish={publish} />
      )}
    </main>
  );
}

function DocCard({
  doc,
  active,
  onOpen,
  onEdit,
  onPublish,
}: {
  doc: Doc;
  active: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onPublish: () => void;
}) {
  return (
    <div className={`mt-2 overflow-hidden rounded-md border ${active ? "border-wa" : "border-gray-200"}`}>
      <button onClick={onOpen} className="block w-full bg-gray-50 p-3 text-left hover:bg-gray-100">
        <div className="text-xs text-gray-500">📄 Documento · v{doc.version}</div>
        <div className="font-semibold">{doc.title}</div>
        <div className="text-xs text-gray-600">{[doc.subject, doc.grade].filter(Boolean).join(" · ")}</div>
      </button>
      <div className="grid grid-cols-3 divide-x border-t text-center text-xs font-medium text-wa">
        <button onClick={onOpen} className="py-2 hover:bg-gray-50">Ver / imprimir</button>
        <button onClick={onEdit} className="py-2 hover:bg-gray-50">{active ? "✏️ Editando" : "Editar"}</button>
        <button onClick={onPublish} className="py-2 hover:bg-gray-50">Compartir</button>
      </div>
    </div>
  );
}

function Viewer({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/50 p-3" onClick={onClose}>
      <div className="flex max-h-full w-full max-w-2xl flex-col rounded-lg bg-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-4 py-2">
          <b className="truncate">{doc.title}</b>
          <div className="flex gap-2">
            <button onClick={() => window.print()} className="rounded-full bg-wa px-3 py-1 text-sm text-white">
              🖨️ Imprimir
            </button>
            <button onClick={onClose} className="px-2 text-xl">×</button>
          </div>
        </div>
        <div id="print" className="doc overflow-y-auto px-6 py-4">
          <p className="mb-3 text-sm">Nombre: ____________________ Curso: ______ Fecha: ________</p>
          <ReactMarkdown>{doc.content}</ReactMarkdown>
        </div>
      </div>
    </div>
  );
}

function PublishDialog({
  doc,
  onCancel,
  onPublish,
}: {
  doc: Doc;
  onCancel: () => void;
  onPublish: (d: Doc, p: Profile) => void;
}) {
  const [p, setP] = useState<Profile>(() => {
    if (typeof window === "undefined") return { name: "", school: "", city: "" };
    return JSON.parse(localStorage.getItem("tiza-perfil") ?? '{"name":"","school":"","city":""}');
  });
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/50 p-3" onClick={onCancel}>
      <form
        className="w-full max-w-sm space-y-3 rounded-lg bg-white p-4"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (p.name.trim()) onPublish(doc, p);
        }}
      >
        <h2 className="font-semibold">Compartir “{doc.title}” en la Sala de profes</h2>
        {(["name", "school", "city"] as const).map((k) => (
          <input
            key={k}
            required={k === "name"}
            value={p[k]}
            onChange={(e) => setP({ ...p, [k]: e.target.value })}
            placeholder={{ name: "Tu nombre (ej: Profe Laura)", school: "Escuela (opcional)", city: "Ciudad (opcional)" }[k]}
            className="w-full rounded border px-3 py-2 text-sm"
          />
        ))}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="px-3 py-1 text-sm">Cancelar</button>
          <button className="rounded-full bg-wa px-4 py-1 text-sm text-white">Publicar</button>
        </div>
      </form>
    </div>
  );
}
