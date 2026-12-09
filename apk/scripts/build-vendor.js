// Gera os arquivos de vendor do APK em www/assets/vendor/:
// - pdf.js + pdf.worker.js (pdfjs-dist, build legacy)
// - jszip.min.js (JSZip)
// - unrar.js (unrar-js enrolado à mão: os arquivos lib/ são CommonJS;
//   este script tira os require/module.exports e junta tudo num IIFE
//   com um EventEmitter mínimo e um util.inherits mínimo, expondo
//   window.LxUnrar. Nada disto é código do app: são só bibliotecas.)
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const vendorDir = path.join(root, "www", "assets", "vendor");
fs.mkdirSync(vendorDir, { recursive: true });

function copy(src, dest) {
  fs.copyFileSync(src, dest);
  console.log("copied", path.relative(root, dest), fs.statSync(dest).size + " bytes");
}

copy(path.join(root, "node_modules", "pdfjs-dist", "legacy", "build", "pdf.js"), path.join(vendorDir, "pdf.js"));
copy(path.join(root, "node_modules", "pdfjs-dist", "legacy", "build", "pdf.worker.js"), path.join(vendorDir, "pdf.worker.js"));
copy(path.join(root, "node_modules", "jszip", "dist", "jszip.min.js"), path.join(vendorDir, "jszip.min.js"));

// ---- unrar-js ----
const libDir = path.join(root, "node_modules", "unrar-js", "lib");
const order = [
  "BitStream.js", "ByteBuffer.js", "RarEventMgr.js", "RarUtils.js",
  "RarUnpack15.js", "RarUnpack20.js", "RarUnpack29.js", "RarUnpack.js",
  "RarVolumeHeader.js", "RarLocalFile.js", "Unrar.js"
];
const requireMap = {
  "./BitStream": "BitStream", "./ByteBuffer": "ByteBuffer",
  "./RarEventMgr": "RarEventMgr", "./RarUtils": "RarUtils",
  "./RarUnpack15": "Unpack15", "./RarUnpack20": "Unpack20",
  "./RarUnpack29": "Unpack29", "./RarUnpack": "unpack",
  "./RarVolumeHeader": "RarVolumeHeader", "./RarLocalFile": "RarLocalFile",
  "./Unrar": "unrar"
};
const header = `(function () {
"use strict";
// unrar-js (lib/) enrolado para o navegador. Fonte: node_modules/unrar-js.
// EventEmitter e util.inherits mínimos: o RarEventMgr só emite eventos
// internos (start/progress/extract/finish/info/error), ninguém os escuta.
function __LxEventEmitter() { this._lxEvents = {}; }
__LxEventEmitter.prototype.on = function (t, fn) { (this._lxEvents[t] = this._lxEvents[t] || []).push(fn); return this; };
__LxEventEmitter.prototype.addListener = __LxEventEmitter.prototype.on;
__LxEventEmitter.prototype.emit = function (t) {
  var fns = this._lxEvents[t] || [];
  var args = Array.prototype.slice.call(arguments, 1);
  for (var i = 0; i < fns.length; i++) { try { fns[i].apply(this, args); } catch (e) {} }
  return fns.length > 0;
};
__LxEventEmitter.prototype.removeListener = function (t, fn) {
  var fns = this._lxEvents[t] || [];
  var idx = fns.indexOf(fn);
  if (idx >= 0) fns.splice(idx, 1);
  return this;
};
var __lxUtil = {
  inherits: function (ctor, superCtor) {
    ctor.prototype = Object.create(superCtor.prototype);
    ctor.prototype.constructor = ctor;
  }
};
`;
const exportName = {
  "BitStream.js": "BitStream", "ByteBuffer.js": "ByteBuffer",
  "RarEventMgr.js": "RarEventMgr", "RarUtils.js": "RarUtils",
  "RarUnpack15.js": "Unpack15", "RarUnpack20.js": "Unpack20",
  "RarUnpack29.js": "Unpack29", "RarUnpack.js": "unpack",
  "RarVolumeHeader.js": "RarVolumeHeader", "RarLocalFile.js": "RarLocalFile",
  "Unrar.js": "unrar"
};
let body = "";
for (const file of order) {
  let src = fs.readFileSync(path.join(libDir, file), "utf8");
  src = src.replace(/require\(\s*['"]\.\/([^'"]+)['"]\s*\)/g, function (m, name) {
    const key = "./" + name;
    if (!(key in requireMap)) throw new Error("require desconhecido em " + file + ": " + key);
    return requireMap[key];
  });
  src = src.replace(/require\(['"]events['"]\)/g, "__LxEventEmitter");
  src = src.replace(/require\(['"]util['"]\)/g, "__lxUtil");
  // module.exports = X; -> <variável do módulo> = X; (para RarEventMgr e
  // RarUtils, X é "new RarEventMgr()" / "new RarUtils()": o construtor é
  // avaliado antes da atribuição, então a instância fica no lugar certo).
  src = src.replace(/module\.exports\s*=\s*([^;]+);/g, function (m, expr) {
    return exportName[file] + " = " + expr.trim() + ";";
  });
  if (/require\(|module\.exports/.test(src)) throw new Error("sobrou require/module.exports em " + file);
  body += "\n/* ---- " + file + " ---- */\n" + src;
}
const out = header + body + "\nwindow.LxUnrar = unrar;\n})();\n";
fs.writeFileSync(path.join(vendorDir, "unrar.js"), out);
console.log("wrote www/assets/vendor/unrar.js", out.length + " bytes");
