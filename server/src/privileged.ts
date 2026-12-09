// Privileged host functions for Lumière.
// Reading uploaded files needs host capabilities (zlib for CBZ/EPUB
// archives and for PDF content streams), which action code cannot
// import directly. The file is READ ONLY: text and page images are
// extracted in memory and returned; the file itself is never stored.

import { inflateRawSync, inflateSync } from "node:zlib";
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
definePrivilegedContracts,
definePrivilegedHandlers,
z,
} from "@hatch/space-sdk";

export const privileged = definePrivilegedContracts({
  readUploadedFile: {
    request: z.object({ dataBase64: z.string().min(4).max(24_000_000) }),
    response: z.object({
      text: z.string(),
      note: z.string().nullable(),
      images: z.array(
        z.object({ dataBase64: z.string(), mimeType: z.string() }),
      ),
    }),
    timeoutMs: 120_000,
  },
  // Google Drive link state for the backup sync: whether the
  // account is linked, and the official connect link when it is
  // not (the user taps it and links the account themselves —
  // credentials never pass through the app).
  driveStatus: {
    request: z.object({}),
    response: z.object({
      connected: z.boolean(),
      connectUrl: z.string().nullable(),
      unavailable: z.boolean(),
    }),
    timeoutMs: 30_000,
  },
  // Unlinks the Google Drive account: runs the connector's own
  // disconnect, which either completes on the spot or returns the
  // official disconnect URL the user taps to finish in the browser
  // (the same pattern as connecting — credentials never pass
  // through the app).
  driveDisconnect: {
    request: z.object({}),
    response: z.object({
      ok: z.boolean(),
      disconnectUrl: z.string().nullable(),
      message: z.string(),
    }),
    timeoutMs: 30_000,
  },
  // Uploads the three backup files into the "Lumiere Backup"
  // folder of the linked Google Drive (creating the folder and
  // replacing the files on later syncs).
  driveUploadBackup: {
    request: z.object({
      txt: z.string().max(4_000_000),
      json: z.string().max(8_000_000),
      info: z.string().max(10_000),
    }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    timeoutMs: 180_000,
  },
});

// ---------- Google Drive via the connector CLI ----------

const GWS_CLI = "/opt/hatch/bin/hatch_gws_cli";

function runCli(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(GWS_CLI, args, { timeout: 90_000, maxBuffer: 8_000_000 }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout);
    });
  });
}

function parseCliJson(out: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(out);
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function driveStatusRaw(): Promise<Record<string, unknown> | null> {
  try {
    return parseCliJson(await runCli(["drive", "status"]));
  } catch {
    return null;
  }
}

// Dependency-free PDF text extraction: walks the content streams
// (inflating FlateDecode ones with zlib) and pulls the strings shown
// by the text operators. Covers the common book/list PDFs; documents
// with exotic font encodings can still come out garbled, in which case
// the caller reports that no titles were found.
function decodePdfString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i] ?? "";
    if (ch === "\\" && i + 1 < raw.length) {
      const n = raw[++i] ?? "";
      if (n === "n") out += "\n";
      else if (n === "r") out += "\r";
      else if (n === "t") out += "\t";
      else if (n === "(" || n === ")" || n === "\\") out += n;
      else if (n >= "0" && n <= "7") {
        let oct = n;
        for (let k = 0; k < 2 && i + 1 < raw.length; k++) {
          const d = raw[i + 1] ?? "";
          if (d < "0" || d > "7") break;
          oct += raw[++i];
        }
        out += String.fromCharCode(parseInt(oct, 8));
      } else out += n;
    } else out += ch;
  }
  return out;
}

function stringsFromContent(content: string): string {
  // Manual scanner: PDF strings may contain balanced unescaped
  // parentheses, so a plain regex loses them — walk with depth count.
  const out: string[] = [];
  let i = 0;
  while (i < content.length) {
    const ch = content[i] ?? "";
    if (ch === "(") {
      let depth = 1;
      let j = i + 1;
      let raw = "";
      while (j < content.length && depth > 0) {
        const c = content[j] ?? "";
        if (c === "\\" && j + 1 < content.length) {
          raw += c + (content[j + 1] ?? "");
          j += 2;
          continue;
        }
        if (c === "(") depth++;
        else if (c === ")") {
          depth--;
          if (depth === 0) {
            j++;
            break;
          }
        }
        raw += c;
        j++;
      }
      out.push(decodePdfString(raw));
      i = j;
    } else if (ch === "<" && content[i + 1] !== "<") {
      const end = content.indexOf(">", i + 1);
      if (end > i + 1) {
        const hex = content.slice(i + 1, end).replace(/\s/g, "");
        if (/^[0-9A-Fa-f]+$/.test(hex) && hex.length >= 4 && hex.length % 2 === 0) {
          if (hex.slice(0, 4).toLowerCase() === "feff") {
            let s = "";
            for (let k = 4; k + 4 <= hex.length; k += 4) {
              s += String.fromCharCode(parseInt(hex.slice(k, k + 4), 16));
            }
            if (s.trim()) out.push(s);
          } else {
            let s = "";
            for (let k = 0; k + 1 < hex.length; k += 2) {
              s += String.fromCharCode(parseInt(hex.slice(k, k + 2), 16));
            }
            if (/^[\x20-\x7E\xA0-\xFF\s]+$/.test(s)) out.push(s);
          }
        }
        i = end + 1;
      } else {
        i++;
      }
    } else {
      i++;
    }
  }
  return out.join(" ");
}

function extractPdfText(bytes: Buffer): string {
  const latin = bytes.toString("latin1");
  const parts: string[] = [];
  let idx = 0;
  while (parts.join(" ").length < 150_000) {
    const s = latin.indexOf("stream", idx);
    if (s < 0) break;
    let start = s + 6;
    if (latin[start] === "\r") start++;
    if (latin[start] === "\n") start++;
    const e = latin.indexOf("endstream", start);
    if (e < 0) break;
    const rawStream = bytes.subarray(start, e);
    idx = e + 9;
    const dict = latin.slice(Math.max(0, s - 500), s);
    let content: Buffer | null = null;
    if (/FlateDecode/.test(dict)) {
      try {
        content = inflateSync(rawStream);
      } catch {
        content = null;
      }
    } else {
      content = Buffer.from(rawStream);
    }
    if (!content) continue;
    const text = content.toString("latin1");
    if (!/(BT|Tj|TJ)/.test(text)) continue;
    const pulled = stringsFromContent(text);
    if (pulled.trim()) parts.push(pulled);
  }
  return parts.join("\n").slice(0, 150_000);
}

interface ZipEntry {
  name: string;
  method: number;
  compSize: number;
  localOff: number;
}

function zipEntries(bytes: Buffer): ZipEntry[] {
  let eocd = -1;
  const floor = Math.max(0, bytes.length - 22 - 65_536);
  for (let i = bytes.length - 22; i >= floor; i--) {
    if (bytes.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return [];
  const count = bytes.readUInt16LE(eocd + 10);
  let off = bytes.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];
  for (let n = 0; n < count && n < 300; n++) {
    if (off + 46 > bytes.length || bytes.readUInt32LE(off) !== 0x02014b50) break;
    const nameLen = bytes.readUInt16LE(off + 28);
    const extraLen = bytes.readUInt16LE(off + 30);
    const commentLen = bytes.readUInt16LE(off + 32);
    entries.push({
      name: bytes.subarray(off + 46, off + 46 + nameLen).toString("utf8"),
      method: bytes.readUInt16LE(off + 10),
      compSize: bytes.readUInt32LE(off + 20),
      localOff: bytes.readUInt32LE(off + 42),
    });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function zipEntryData(bytes: Buffer, e: ZipEntry): Buffer | null {
  if (e.compSize <= 0 || bytes.readUInt32LE(e.localOff) !== 0x04034b50) return null;
  const lName = bytes.readUInt16LE(e.localOff + 26);
  const lExtra = bytes.readUInt16LE(e.localOff + 28);
  const start = e.localOff + 30 + lName + lExtra;
  const comp = bytes.subarray(start, start + e.compSize);
  try {
    return e.method === 8 ? inflateRawSync(comp) : Buffer.from(comp);
  } catch {
    return null;
  }
}

function extractZipText(bytes: Buffer): string {
  const parts: string[] = [];
  const textExt = /\.(txt|nfo|md|xml|html|xhtml|json|csv|opf)$/i;
  for (const e of zipEntries(bytes)) {
    if (e.name) parts.push(e.name.replace(/[/_]+/g, " "));
    if (textExt.test(e.name) && e.compSize > 0 && e.compSize < 2_000_000) {
      const raw = zipEntryData(bytes, e);
      if (raw) parts.push(raw.toString("utf8").replace(/<[^>]+>/g, " "));
    }
  }
  return parts.join("\n").slice(0, 150_000);
}

function extractZipImages(
  bytes: Buffer,
): Array<{ dataBase64: string; mimeType: string }> {
  const imgs = zipEntries(bytes)
    .filter((e) => /\.(jpe?g|png)$/i.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const out: Array<{ dataBase64: string; mimeType: string }> = [];
  for (const e of imgs) {
    if (out.length >= 6) break;
    const data = zipEntryData(bytes, e);
    if (!data || data.length < 2_000 || data.length > 3_500_000) continue;
    out.push({
      dataBase64: data.toString("base64"),
      mimeType: /\.png$/i.test(e.name) ? "image/png" : "image/jpeg",
    });
  }
  return out;
}

export const privilegedHandlers = definePrivilegedHandlers(privileged, {
  async driveStatus() {
    const st = await driveStatusRaw();
    if (!st) return { connected: false, connectUrl: null, unavailable: true };
    if (st["status"] === "connected") return { connected: true, connectUrl: null, unavailable: false };
    const url = st["connect_url"];
    return {
      connected: false,
      connectUrl: typeof url === "string" && url.startsWith("https://") ? url : null,
      unavailable: false,
    };
  },

  async driveDisconnect() {
    let out: Record<string, unknown> | null = null;
    try {
      out = parseCliJson(await runCli(["drive", "disconnect"]));
    } catch {
      out = null;
    }
    if (!out) {
      // No answer from the connector: check the state once, as the
      // connector's own guidance prescribes, and report honestly.
      const st = await driveStatusRaw();
      if (st && st["status"] !== "connected") {
        return { ok: true, disconnectUrl: null, message: "A conta do Google Drive foi desvinculada." };
      }
      return { ok: false, disconnectUrl: null, message: "Não consegui desvincular o Google Drive agora. Tente de novo em instantes." };
    }
    const url = out["disconnect_url"];
    if (typeof url === "string" && url.startsWith("https://")) {
      return {
        ok: true,
        disconnectUrl: url,
        message: "Para concluir, toque em “Concluir a desvinculação” e confirme na página do Google. O Lumière já parou de usar o Drive como destino de backup.",
      };
    }
    if (out["status"] === "connected") {
      return { ok: false, disconnectUrl: null, message: "A conta do Google Drive continua vinculada. Tente de novo em instantes." };
    }
    return { ok: true, disconnectUrl: null, message: "A conta do Google Drive foi desvinculada." };
  },

  async driveUploadBackup(args) {
    const st = await driveStatusRaw();
    if (!st) return { ok: false, message: "O Google Drive não está disponível neste aparelho." };
    if (st["status"] !== "connected") {
      return { ok: false, message: "A conta do Google Drive ainda não está vinculada." };
    }
    try {
      const dir = join(homedir(), ".lumiere-backup");
      mkdirSync(dir, { recursive: true });
      const files: Array<{ name: string; content: string }> = [
        { name: "catalogo.txt", content: args.txt },
        { name: "backup-completo.json", content: args.json },
        { name: "info.txt", content: args.info },
      ];
      const paths = new Map<string, string>();
      for (const f of files) {
        const p = join(dir, f.name);
        writeFileSync(p, f.content, "utf8");
        paths.set(f.name, p);
      }
      // The "Lumiere Backup" folder: reuse it when it already
      // exists in the linked Drive, create it at the root when not.
      let folderId: string | null = null;
      const found = parseCliJson(
        await runCli([
          "drive", "files", "list", "--params",
          JSON.stringify({ q: "name = 'Lumiere Backup' and mimeType = 'application/vnd.google-apps.folder' and trashed = false", pageSize: 5, fields: "files(id,name)" }),
        ]),
      );
      const foundFiles = found && Array.isArray(found["files"]) ? found["files"] : [];
      const firstFolder = foundFiles[0] as Record<string, unknown> | undefined;
      if (firstFolder && typeof firstFolder["id"] === "string") folderId = firstFolder["id"];
      if (!folderId) {
        const created = parseCliJson(
          await runCli([
            "drive", "files", "create", "--params",
            JSON.stringify({ ignoreDefaultVisibility: true }),
            "--json",
            JSON.stringify({ name: "Lumiere Backup", mimeType: "application/vnd.google-apps.folder", parents: ["root"] }),
          ]),
        );
        if (created && typeof created["id"] === "string") folderId = created["id"];
      }
      if (!folderId) return { ok: false, message: "Não consegui abrir a pasta “Lumiere Backup” no Google Drive." };
      for (const f of files) {
        const p = paths.get(f.name) as string;
        const existing = parseCliJson(
          await runCli([
            "drive", "files", "list", "--params",
            JSON.stringify({ q: `name = '${f.name}' and '${folderId}' in parents and trashed = false`, pageSize: 5, fields: "files(id,name)" }),
          ]),
        );
        const exFiles = existing && Array.isArray(existing["files"]) ? existing["files"] : [];
        const exFirst = exFiles[0] as Record<string, unknown> | undefined;
        if (exFirst && typeof exFirst["id"] === "string") {
          await runCli(["drive", "files", "update", "--params", JSON.stringify({ fileId: exFirst["id"] }), "--upload", p]);
        } else {
          await runCli(["drive", "+upload", p, "--parent", folderId, "--name", f.name]);
        }
      }
      return { ok: true, message: "Backup sincronizado na pasta “Lumiere Backup” do seu Google Drive." };
    } catch {
      return { ok: false, message: "Não consegui sincronizar com o Google Drive agora. Tente de novo em instantes." };
    }
  },

  async readUploadedFile(args) {
    const bytes = Buffer.from(args.dataBase64, "base64");
    if (bytes.subarray(0, 4).toString("latin1") === "%PDF") {
      const text = extractPdfText(bytes);
      if (text.trim().length >= 3) return { text, note: null, images: [] };
      return {
        text: "",
        note: "Não consegui ler o texto desse PDF — ele pode ser só imagens escaneadas ou usar uma codificação rara.",
        images: [],
      };
    }
    if (bytes.subarray(0, 2).toString("latin1") === "PK") {
      return { text: extractZipText(bytes), note: null, images: extractZipImages(bytes) };
    }
    if (bytes.subarray(0, 4).toString("latin1") === "Rar!") {
      return {
        text: "",
        note: "Arquivos CBR (formato RAR) ainda não podem ser lidos. Converta para CBZ, PDF ou TXT e tente de novo.",
        images: [],
      };
    }
    const text = bytes.toString("utf8");
    const sample = text.slice(0, 4000);
    const printable = sample.replace(/[\n\r\t]/g, "");
    const bad = [...printable].filter((ch) => ch.charCodeAt(0) < 32 || ch === "�").length;
    if (sample.length > 0 && bad / sample.length > 0.05) {
      return {
        text: "",
        note: "Não reconheci texto legível nesse arquivo. TXT, PDF, CBZ e EPUB funcionam melhor.",
        images: [],
      };
    }
    return { text: text.slice(0, 150_000), note: null, images: [] };
  },
});
