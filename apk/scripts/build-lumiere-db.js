// Gera os pacotes do banco de dados local da Lumière (build do banco, 2026-12-11) a partir dos JSONL canônicos de
// ~/workspace/lumiere-data/data/ (armazenamento: daniel2mt/lumiere data/).
//
// Por que um transformador em build-time, e não o app lendo os JSONL:
// o banco chega com camadas históricas — três fontes (Wikidata, TVMaze,
// Kitsu), convenções que mudaram na rechecagem (en_us null nas séries
// antigas, popularity ausente em quem não tem, kitsu como string,
// tvmaze como número) e o lote 108 com convenção própria (tipo drama,
// en_us em série). Se o app absorvesse isso com adaptadores por fonte
// em runtime, seria exatamente a "camada sobre camada" que o Daniel
// proibiu. Aqui, UMA transformação emite UM schema único v1, com
// portão de validação: se um lote futuro quebrar o schema, o build
// falha — o app nunca vê dado meio-torto, e nenhuma correção de dado
// acontece dentro do app.
//
// Schema v1 emitido (arrays compactos, sem nulls repetidos por chave):
//   títulos: [id, original, pt_br, en_us, ja, ano, popularidade‰,
//             subtipo?, nomesNormalizados]
//     - nomesNormalizados (sempre o último campo): os nomes já
//       normalizados (minúsculas, sem acento, qualquer alfabeto
//       preservado) separados por \u0001, calculados AQUI com a mesma
//       regra que a camada usa para normalizar a consulta. Sem isso,
//       o aparelho gastaria ~150 ms normalizando 49 mil nomes na
//       primeira busca de cada aba — trabalho de build, não de runtime.
//     - id preserva o namespace da fonte: "wd:Q…", "tvmaze:123",
//       "kitsu:123" — é a chave de deduplicação com a busca ao vivo.
//     - popularidade‰ é o percentil (0–1000) DENTRO do tipo: o valor
//       cru não é comparável entre tipos (anime = userCount do Kitsu,
//       mediana ~4 mil; filme/série = sitelinks do Wikidata, mediana
//       <10) — ordenar pelo cru colocaria anime sempre no topo.
//     - subtipo só no pacote de séries: "n" novela, "d" drama/dorama,
//       ausente = série comum. O mapeamento tipo→aba é decidido AQUI:
//       novela e drama buscam na aba Séries (a aba "Novelas e doramas"
//       é filtro de exibição, não uma busca separada), sem if espalhado
//       pela UI. Registros antigos de novela/dorama tipados como
//       "series" continuam séries — a classificação parcial do lote
//       108 é defeito conhecido do dado, registrado no manifesto.
//   bios: [id, nome, nome_pt, nome_en, bio, bio_lang, ocupações_pt,
//          ocupações_en, ano_nascimento, sitelinks, nomesNormalizados]
//
// Pacotes (carregamento preguiçoso por aba; bios separadas — só são
// usadas ao tocar numa pessoa, 17 MB crus não podem custar startup):
//   assets/db/lumiere-db-v1-film.json    (filmes)
//   assets/db/lumiere-db-v1-series.json  (séries + novelas + dramas)
//   assets/db/lumiere-db-v1-anime.json   (anime)
//   assets/db/lumiere-db-v1-bios.json    (bios)
//   assets/db/lumiere-db-v1-manifest.json (versão, contagens, hash,
//                                          lote 108 sim/não, defeitos
//                                          conhecidos)
// Os nomes são versionados (regra de cache do Daniel): dataset novo =
// nome novo, nunca sobrescrever no lugar.
//
// Lote 108: INCLUÍDO, autorizado explicitamente pelo Daniel para o
// GitHub em 2026-12-11 (dev60 aprovado nos dois Dev Modes; banco
// fundido único de 104.070 títulos, exatamente como testado). O
// manifesto registra lote108: true e os defeitos conhecidos do lote.
// Para gerar sem o lote (só para comparação): LUMIERE_DB_SEM_108=1.
//
// Uso: node scripts/build-lumiere-db.js
//      LUMIERE_DATA_DIR=/caminho/data node scripts/build-lumiere-db.js
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const root = path.resolve(__dirname, "..");
const dataDir = process.env.LUMIERE_DATA_DIR
  || path.resolve(root, "..", "lumiere-data", "data");
const sem108 = process.env.LUMIERE_DB_SEM_108 === "1";
const outDir = path.join(root, "assets", "db");

function must(cond, msg) { if (!cond) throw new Error("build-lumiere-db: " + msg); }
function readJsonl(dir, skip108) {
  must(fs.existsSync(dir), "diretório não encontrado: " + dir);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl")).sort();
  const rows = [];
  let bytes = 0;
  for (const f of files) {
    if (skip108 && f.startsWith("0108-")) continue;
    const full = path.join(dir, f);
    bytes += fs.statSync(full).size;
    const text = fs.readFileSync(full, "utf8");
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      let rec;
      try { rec = JSON.parse(line); } catch (e) {
        throw new Error("build-lumiere-db: JSON inválido em " + f + ": " + line.slice(0, 80));
      }
      rec.__file = f;
      rows.push(rec);
    }
  }
  return { rows, bytes, files: files.length };
}
function cleanName(v) {
  // Nomes oficiais apenas, nunca traduzidos por IA. Sentinelas de
  // texto ("None"/"null") viram ausência — defesa na transformação,
  // sem alterar o dado de origem em silêncio.
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s || s === "None" || s === "null" || s === "N/A") return null;
  return s;
}
function normKey(t) {
  // Preserva letras de qualquer alfabeto (coreano, japonês…): sem
  // isso, títulos só em hangul/kana normalizavam para "" e colidiam
  // todos entre si na contagem de duplicatas.
  return String(t || "").toLowerCase().normalize("NFD")
    .replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const titlesIn = readJsonl(path.join(dataDir, "titles"), sem108);
const biosIn = readJsonl(path.join(dataDir, "people", "bios"), false);
const titles = titlesIn.rows;
const bios = biosIn.rows;

/* ---------- portão de validação ---------- */
const TYPES = { film: 1, series: 1, anime: 1, novela: 1, drama: 1 };
const seenIds = new Set();
const counts = { film: 0, series: 0, anime: 0, novela: 0, drama: 0 };
let semAno = 0, ptIgualEn = 0;
for (const r of titles) {
  must(typeof r.id === "string" && /^(wd|tvmaze|kitsu):/.test(r.id),
    "id sem namespace conhecido: " + JSON.stringify(r.id) + " em " + r.__file);
  must(!seenIds.has(r.id), "id duplicado: " + r.id);
  seenIds.add(r.id);
  must(TYPES[r.type], "tipo desconhecido: " + r.type + " (" + r.id + ")");
  must(cleanName(r.original), "título sem nome original: " + r.id);
  counts[r.type]++;
  if (r.year == null) semAno++;
  if (r.pt_br && r.en_us && r.pt_br === r.en_us) ptIgualEn++;
}
const seenBioIds = new Set();
for (const b of bios) {
  must(typeof b.id === "string" && b.id, "bio sem id");
  must(!seenBioIds.has(b.id), "bio duplicada: " + b.id);
  seenBioIds.add(b.id);
  must(cleanName(b.name), "bio sem nome: " + b.id);
  must(typeof b.bio === "string" && b.bio.trim(), "bio sem texto: " + b.id);
}
// Duplicatas prováveis entre fontes (mesmo título normalizado + ano +
// tipo, ids de fontes diferentes): não são removidas aqui — homônimos
// reais existem (remakes, versões por país) e quem funde é a busca,
// pela mesma regra de título+ano que já funde as fontes ao vivo.
// O portão só as conta e registra no manifesto.
const byTitleYear = new Map();
let dupProvaveis = 0;
for (const r of titles) {
  const k = r.type + ":" + normKey(r.original) + ":" + (r.year || "");
  if (byTitleYear.has(k) && byTitleYear.get(k) !== r.id) dupProvaveis++;
  else byTitleYear.set(k, r.id);
}

/* ---------- popularidade normalizada por tipo (percentil ‰) ---------- */
const popByType = {};
for (const r of titles) {
  if (typeof r.popularity === "number" && isFinite(r.popularity)) {
    (popByType[r.type] = popByType[r.type] || []).push(r.popularity);
  }
}
for (const t of Object.keys(popByType)) popByType[t].sort((a, b) => a - b);
function popPercentile(type, value) {
  const arr = popByType[type];
  if (!arr || typeof value !== "number" || !isFinite(value)) return 50;
  let lo = 0, hi = arr.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < value) lo = mid + 1; else hi = mid; }
  return Math.round((lo / arr.length) * 1000);
}

/* ---------- emissão dos pacotes ---------- */
function normsOf(names, withParts) {
  const seen = new Set(); const out = [];
  function push(v) {
    const k = normKey(v);
    if (k && !seen.has(k)) { seen.add(k); out.push(k); }
  }
  for (const n of names) {
    if (!n) continue;
    push(n);
    // Citado por uma parte só (nome principal ou subtítulo) também
    // acha a obra — mesma regra da busca ao vivo (titlePartsRaw).
    if (withParts) {
      for (const p of String(n).split(/\s*[:–—]\s*|\s+-\s+/)) {
        if (p.trim().length >= 2) push(p);
      }
    }
  }
  return out.join("\u0001");
}
function titleRow(r) {
  const original = cleanName(r.original), pt = cleanName(r.pt_br);
  const en = cleanName(r.en_us), ja = cleanName(r.ja);
  const row = [
    r.id, original, pt, en, ja,
    (typeof r.year === "number" && r.year >= 1800 && r.year <= 2100) ? r.year : null,
    popPercentile(r.type, r.popularity),
  ];
  if (r.type === "novela") row.push("n");
  else if (r.type === "drama") row.push("d");
  row.push(normsOf([original, pt, en, ja], true));
  return row;
}
const packs = {
  film: titles.filter((r) => r.type === "film").map(titleRow),
  series: titles.filter((r) => r.type === "series" || r.type === "novela" || r.type === "drama").map(titleRow),
  anime: titles.filter((r) => r.type === "anime").map(titleRow),
  bios: bios.map((b) => {
    const occ = Array.isArray(b.occupations) ? b.occupations : [];
    const occPt = occ.map((o) => cleanName(o && o.pt)).filter(Boolean).join(", ") || null;
    const occEn = occ.map((o) => cleanName(o && o.en)).filter(Boolean).join(", ") || null;
    const name = cleanName(b.name), namePt = cleanName(b.name_pt), nameEn = cleanName(b.name_en);
    return [
      b.id, name, namePt, nameEn,
      b.bio.trim(), (b.bio_lang === "en" ? "en" : "pt"),
      occPt, occEn,
      (typeof b.birth_year === "number") ? b.birth_year : null,
      (typeof b.sitelinks === "number") ? b.sitelinks : 0,
      normsOf([name, namePt, nameEn]),
    ];
  }),
};
// Ordenação estável: popularidade desc — os primeiros registros de
// cada pacote são os mais prováveis, e a busca pode parar cedo nos
// empates. (A busca varre o pacote inteiro de qualquer forma; a ordem
// só desempata.)
for (const k of ["film", "series", "anime"]) packs[k].sort((a, b) => b[6] - a[6]);
packs.bios.sort((a, b) => b[9] - a[9]);

fs.mkdirSync(outDir, { recursive: true });
const manifest = {
  dataset: sem108 ? "lumiere-db-v1-101884" : "lumiere-db-v1-101884+108",
  schema: 1,
  lote108: !sem108,
  geradoEm: new Date().toISOString(),
  titulos: titles.length,
  porTipo: counts,
  bios: bios.length,
  bytesOrigem: titlesIn.bytes + biosIn.bytes,
  defeitosConhecidos: {
    titulosSemAno: semAno,
    ptBrIgualEnUs: ptIgualEn,
    duplicatasProvaveisTituloAno: dupProvaveis,
    nota: "Lote 108 sem rechecagem (5 duplicatas prováveis entre fontes, pt_br não verificado em parte dos registros, 10% sem ano, drama/novela só nos registros novos). pt_br de anime e de séries antigas segue pendente de fonte oficial. 441 bios incluem políticos/multi-carreira (decisão do Daniel pendente). Nada disso é corrigido no app.",
  },
  pacotes: {},
};
for (const k of Object.keys(packs)) {
  const file = "lumiere-db-v1-" + k + ".json";
  const text = JSON.stringify(packs[k]);
  fs.writeFileSync(path.join(outDir, file), text);
  manifest.pacotes[k] = {
    arquivo: file,
    registros: packs[k].length,
    bytes: Buffer.byteLength(text),
    sha256: crypto.createHash("sha256").update(text).digest("hex"),
  };
  console.log("wrote assets/db/" + file, packs[k].length, "registros,", Buffer.byteLength(text), "bytes");
}
fs.writeFileSync(path.join(outDir, "lumiere-db-v1-manifest.json"),
  JSON.stringify(manifest, null, 2) + "\n");
console.log("dataset", manifest.dataset, "| títulos", titles.length,
  JSON.stringify(counts), "| bios", bios.length,
  "| origem", manifest.bytesOrigem, "bytes",
  "| sem ano", semAno, "| pt==en", ptIgualEn, "| dup prováveis", dupProvaveis);
