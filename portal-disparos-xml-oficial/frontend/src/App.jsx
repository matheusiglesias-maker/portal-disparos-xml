import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { UploadCloud, Play, Pause, RotateCcw, Trash2, Download, Mail } from "lucide-react";
import "./style.css";

const API = "http://localhost:3333/api";

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return "-";
  if (bytes === 0) return "0 B";
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

function isEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim()); }

function App() {
  const fileRef = useRef(null);
  const [jobs, setJobs] = useState([]);
  const [running, setRunning] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("Envio automático de arquivo XML");
  const [body, setBody] = useState("Olá, segue em anexo o arquivo XML correspondente.\n\nAtenciosamente,");
  const [message, setMessage] = useState("");

  async function refresh() {
    const res = await fetch(`${API}/jobs`);
    const data = await res.json();
    setJobs(data.jobs || []);
    setRunning(Boolean(data.running && !data.stopped));
  }

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 1500);
    return () => clearInterval(id);
  }, []);

  const stats = useMemo(() => ({
    total: jobs.length,
    pendentes: jobs.filter(j => j.status === "pendente").length,
    enviando: jobs.filter(j => j.status === "enviando").length,
    enviados: jobs.filter(j => j.status === "enviado").length,
    erros: jobs.filter(j => j.status === "erro").length,
  }), [jobs]);

  async function upload(files) {
    if (!isEmail(recipient)) return setMessage("Informe um e-mail destinatário válido.");
    const form = new FormData();
    Array.from(files || []).forEach(file => form.append("files", file));
    form.append("recipient", recipient);
    form.append("subject", subject);
    form.append("body", body);
    const res = await fetch(`${API}/upload`, { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) return setMessage(data.error || "Erro ao importar arquivos.");
    setMessage(`${data.added.length} arquivo(s) importado(s).`);
    refresh();
  }

  async function post(path) {
    const res = await fetch(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: path === "/config" ? JSON.stringify({ recipient, subject, body }) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setMessage(data.error || "Erro na operação.");
    refresh();
  }

  return <main className="page">
    <header className="hero">
      <div>
        <p className="badge">Portal oficial • Disparos 1 a 1</p>
        <h1>Disparador automático de XML</h1>
        <p>Importe XMLs, acompanhe a fila e envie automaticamente pelo Microsoft 365.</p>
      </div>
      <a className="button secondary" href={`${API}/log.csv`}><Download size={18}/> Exportar log</a>
    </header>

    <section className="grid">
      <div className="left">
        <div className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); upload(e.dataTransfer.files); }}>
          <UploadCloud size={48}/>
          <h2>Arraste os XMLs para cá</h2>
          <p>Ou selecione uma pasta/arquivos pelo botão abaixo.</p>
          <button className="button" onClick={() => fileRef.current?.click()}>Buscar XMLs</button>
          <input ref={fileRef} type="file" multiple accept=".xml,application/xml,text/xml" hidden onChange={e => upload(e.target.files)} />
        </div>

        <div className="cards">
          {Object.entries(stats).map(([k,v]) => <div className="card" key={k}><span>{k}</span><strong>{v}</strong></div>)}
        </div>

        <div className="panel">
          <h2>Fila de execução</h2>
          <div className="jobs">
            {jobs.length === 0 && <p className="empty">Nenhum arquivo importado.</p>}
            {jobs.map(job => <div className={`job ${job.status}`} key={job.id}>
              <div><strong>{job.originalName}</strong><small>{formatBytes(job.size)} • tentativas: {job.attempts} • {job.message}</small></div>
              <span>{job.status}</span>
            </div>)}
          </div>
        </div>
      </div>

      <aside className="right">
        <div className="panel">
          <h2><Mail size={20}/> Destino</h2>
          <label>E-mail destinatário</label>
          <input value={recipient} onChange={e => setRecipient(e.target.value)} placeholder="destino@empresa.com" />
          <label>Assunto</label>
          <input value={subject} onChange={e => setSubject(e.target.value)} />
          <label>Corpo do e-mail</label>
          <textarea rows="6" value={body} onChange={e => setBody(e.target.value)} />
          <button className="button full" onClick={() => post("/config")}>Salvar configuração</button>
          <div className="actions">
            <button className="button" disabled={!isEmail(recipient)} onClick={() => post("/start")}><Play size={18}/> Iniciar</button>
            <button className="button secondary" onClick={() => post("/pause")}><Pause size={18}/> Pausar</button>
            <button className="button secondary" onClick={() => post("/retry-errors")}><RotateCcw size={18}/> Reenviar erros</button>
            <button className="button danger" onClick={() => post("/clear-sent")}><Trash2 size={18}/> Limpar enviados</button>
          </div>
          <p className="status">Status: {running ? "rodando" : "parado"}</p>
          {message && <p className="notice">{message}</p>}
        </div>
      </aside>
    </section>
  </main>;
}

createRoot(document.getElementById("root")).render(<App />);
