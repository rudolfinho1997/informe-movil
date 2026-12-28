"use strict";
const $ = id => document.getElementById(id);
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
let informes = [], abierto = null;

const nombre = i => {
  const [a, m, d] = i.fecha.split("-").map(Number);
  return i.tipo === "mensual" ? `Mensual de ${MESES[m - 1]} de ${a}` : `Semanal del ${d} de ${MESES[m - 1]} de ${a}`;
};

async function importar(texto) {
  const b = Uint8Array.from(atob(texto.trim().replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  if (b.length !== 32) throw new Error("longitud");
  return crypto.subtle.importKey("raw", b, "AES-GCM", false, ["decrypt"]);
}

async function descifrar(i) {
  const clave = await importar(localStorage.getItem("clave"));
  const r = await fetch(i.archivo);
  if (!r.ok) throw new Error("descarga");
  const b = await r.arrayBuffer();
  const claro = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b.slice(0, 12), additionalData: new TextEncoder().encode(i.id) }, clave, b.slice(12));
  return new Response(new Blob([claro]).stream().pipeThrough(new DecompressionStream("gzip"))).blob();
}

function pedirClave(error = "") {
  $("acceso").hidden = false;
  $("informes").hidden = true;
  $("estado").textContent = "";
  $("error").textContent = error;
}

function cerrar() {
  abierto = null;
  document.querySelector("iframe")?.remove();
  $("visor").hidden = true;
  $("lista").hidden = false;
}

async function ver() {
  const id = location.hash.startsWith("#ver=") ? location.hash.slice(5) : null;
  if (id && id === abierto) return;
  cerrar();
  const i = informes.find(x => x.id === id);
  if (!i || !localStorage.getItem("clave")) return;
  abierto = id;
  $("lista").hidden = true;
  $("visor").hidden = false;
  $("titulo").textContent = nombre(i);
  $("aviso").textContent = "Abriendo…";
  try {
    const html = await descifrar(i);
    if (abierto !== id) return;
    const marco = document.createElement("iframe");
    // Sin «allow-same-origin»: el informe no puede leer la clave guardada.
    marco.sandbox = "allow-scripts allow-popups allow-popups-to-escape-sandbox";
    marco.title = nombre(i);
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    marco.onload = () => URL.revokeObjectURL(url);
    marco.src = url;
    $("visor").append(marco);
    $("aviso").textContent = "";
  } catch (e) {
    if (abierto !== id) return;
    if (e.name === "OperationError") {
      localStorage.removeItem("clave");
      history.replaceState(null, "", location.pathname);
      cerrar();
      pedirClave("Esa clave no abre los informes. Copia de nuevo la del enlace.");
    } else {
      $("aviso").textContent = "Este informe no está guardado en este dispositivo. Conéctate a internet y vuelve a abrirlo.";
    }
  }
}

function pintar() {
  $("acceso").hidden = true;
  $("informes").hidden = false;
  $("informes").replaceChildren(...informes.map(i => {
    const li = document.createElement("li"), a = document.createElement("a"), s = document.createElement("strong");
    a.href = `#ver=${i.id}`;
    s.textContent = nombre(i);
    a.append(s);
    li.append(a);
    return li;
  }));
}

async function cargar() {
  if (!localStorage.getItem("clave")) return pedirClave();
  try {
    const r = await fetch("indice.json", { cache: "no-cache" });
    if (!r.ok) throw new Error("índice");
    informes = await r.json();
    pintar();
    $("estado").textContent = !informes.length ? "Todavía no hay informes. El primero llegará el próximo lunes."
      : navigator.onLine ? "El semanal llega los lunes y el mensual, el día 1."
      : "Sin conexión: ves los informes guardados en este dispositivo.";
    navigator.serviceWorker?.ready.then(s => s.active.postMessage(informes.map(i => i.archivo)));
  } catch {
    $("estado").textContent = "No se ha podido cargar la lista. Conéctate a internet y vuelve a abrir la aplicación.";
  }
  ver();
}

async function guardar(texto) {
  try {
    await importar(texto);
  } catch {
    return pedirClave("La clave está incompleta. Copia todo lo que va detrás de «clave=».");
  }
  localStorage.setItem("clave", texto.trim());
  return cargar();
}

$("acceso").onsubmit = e => {
  e.preventDefault();
  guardar($("clave").value.split("clave=").pop());
};
$("volver").onclick = () => { history.replaceState(null, "", location.pathname); cerrar(); };
addEventListener("hashchange", () => {
  const c = location.hash.match(/^#clave=(.+)/);
  if (c) { history.replaceState(null, "", location.pathname); guardar(c[1]); } else ver();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && !abierto) cargar(); });

navigator.serviceWorker?.register("sw.js");
navigator.storage?.persist?.();
const enlace = location.hash.match(/^#clave=(.+)/);
if (enlace) {
  history.replaceState(null, "", location.pathname);  // la clave no se queda en el historial
  guardar(enlace[1]);
} else cargar();
