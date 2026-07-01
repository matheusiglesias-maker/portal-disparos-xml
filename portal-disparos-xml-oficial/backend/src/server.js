import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { v4 as uuidv4 } from "uuid";
import { sendXmlMail } from "./graphMail.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, "..");
const storageRoot = path.join(root, "storage");
const folders = {
  pendentes: path.join(storageRoot, "pendentes"),
  enviados: path.join(storageRoot, "enviados"),
  erros: path.join(storageRoot, "erros"),
};

for (const folder of Object.values(folders)) {
  await fs.mkdir(folder, { recursive: true });
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const maxFileSizeMb = Number(process.env.MAX_FILE_SIZE_MB || 15);
const upload = multer({
  dest: folders.pendentes,
  limits: { fileSize: maxFileSizeMb * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.originalname.toLowerCase().endsWith(".xml")) return cb(new Error("Apenas arquivos XML são permitidos."));
    cb(null, true);
  },
});

let running = false;
let stopped = true;
let defaultConfig = {
  recipient: "",
  subject: "Envio automático de arquivo XML",
  body: "Olá, segue em anexo o arquivo XML correspondente.\n\nAtenciosamente,",
};

const jobs = [];

function publicJob(job) {
  return {
    id: job.id,
    originalName: job.originalName,
    size: job.size,
    status: job.status,
    attempts: job.attempts,
    message: job.message,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    recipient: job.recipient,
  };
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

async function moveJobFile(job, targetFolder) {
  const newPath = path.join(targetFolder, `${job.id}-${job.originalName}`);
  await fs.rename(job.filePath, newPath);
  job.filePath = newPath;
}

async function processQueue() {
  if (running) return;
  running = true;
  stopped = false;
  try {
    while (!stopped) {
      const job = jobs.find((item) => item.status === "pendente");
      if (!job) break;
      if (!isValidEmail(job.recipient)) {
        job.status = "erro";
        job.message = "E-mail destinatário inválido.";
        job.updatedAt = new Date().toISOString();
        await moveJobFile(job, folders.erros);
        continue;
      }

      job.status = "enviando";
      job.attempts += 1;
      job.message = "Enviando pelo Microsoft Graph.";
      job.updatedAt = new Date().toISOString();

      try {
        await sendXmlMail({
          filePath: job.filePath,
          fileName: job.originalName,
          recipient: job.recipient,
          subject: job.subject,
          body: job.body,
        });
        job.status = "enviado";
        job.message = "Enviado com sucesso. Arquivo movido para enviados.";
        job.updatedAt = new Date().toISOString();
        await moveJobFile(job, folders.enviados);
      } catch (error) {
        job.status = "erro";
        job.message = error?.response?.data?.error?.message || error.message || "Erro desconhecido no envio.";
        job.updatedAt = new Date().toISOString();
        try { await moveJobFile(job, folders.erros); } catch {}
      }

      const delayMs = Number(process.env.SEND_DELAY_MS || 1000);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  } finally {
    running = false;
  }
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, running, stopped, sender: process.env.SENDER_EMAIL });
});

app.get("/api/jobs", (req, res) => {
  res.json({ running, stopped, jobs: jobs.map(publicJob) });
});

app.post("/api/config", (req, res) => {
  const { recipient, subject, body } = req.body || {};
  if (!isValidEmail(recipient)) return res.status(400).json({ error: "E-mail destinatário inválido." });
  defaultConfig = {
    recipient: recipient.trim(),
    subject: subject || defaultConfig.subject,
    body: body || defaultConfig.body,
  };
  res.json({ ok: true, config: defaultConfig });
});

app.post("/api/upload", upload.array("files"), (req, res) => {
  const recipient = req.body.recipient || defaultConfig.recipient;
  const subject = req.body.subject || defaultConfig.subject;
  const body = req.body.body || defaultConfig.body;

  if (!isValidEmail(recipient)) return res.status(400).json({ error: "Informe um e-mail destinatário válido antes de importar." });

  const added = (req.files || []).map((file) => {
    const job = {
      id: uuidv4(),
      originalName: file.originalname,
      size: file.size,
      filePath: file.path,
      status: "pendente",
      attempts: 0,
      message: "Aguardando processamento.",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      recipient: recipient.trim(),
      subject,
      body,
    };
    jobs.push(job);
    return publicJob(job);
  });

  res.json({ added });
});

app.post("/api/start", (req, res) => {
  stopped = false;
  processQueue();
  res.json({ ok: true });
});

app.post("/api/pause", (req, res) => {
  stopped = true;
  res.json({ ok: true });
});

app.post("/api/retry-errors", async (req, res) => {
  for (const job of jobs.filter((item) => item.status === "erro")) {
    const newPath = path.join(folders.pendentes, `${job.id}-${job.originalName}`);
    try { await fs.rename(job.filePath, newPath); job.filePath = newPath; } catch {}
    job.status = "pendente";
    job.message = "Reenfileirado para nova tentativa.";
    job.updatedAt = new Date().toISOString();
  }
  res.json({ ok: true });
});

app.post("/api/clear-sent", (req, res) => {
  for (let i = jobs.length - 1; i >= 0; i--) {
    if (jobs[i].status === "enviado") jobs.splice(i, 1);
  }
  res.json({ ok: true });
});

app.get("/api/log.csv", (req, res) => {
  const header = "id,arquivo,tamanho,status,tentativas,mensagem,destinatario,criado,atualizado\n";
  const lines = jobs.map((job) => [job.id, job.originalName, job.size, job.status, job.attempts, job.message, job.recipient, job.createdAt, job.updatedAt].map((value) => `"${String(value || "").replace(/"/g, '""')}"`).join(","));
  res.setHeader("Content-Type", "text/csv;charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=log-disparos-xml.csv");
  res.send(header + lines.join("\n"));
});

app.use((err, req, res, next) => {
  res.status(400).json({ error: err.message || "Erro na requisição." });
});

const port = Number(process.env.PORT || 3333);
app.listen(port, () => console.log(`Backend do portal XML rodando em http://localhost:${port}`));
