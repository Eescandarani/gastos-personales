// Análisis global: gastado, invertido y cuotas, mes a mes, sobre todos los datos.

const MESES_CORTOS = ["ene","feb","mar","abr","may","jun","jul","ago","sept","oct","nov","dic"];
const AZUL = "#3987e5";
// Paleta validada para el fondo oscuro (orden fijo, no se recicla)
const SERIES_INV = [
  { nombre: "Compra de USD", color: "#3987e5" },
  { nombre: "S&P500", color: "#199e70" },
  { nombre: "Bonos", color: "#d95926" },
  { nombre: "Otros", color: "#9085e9" }
];
const SVGNS = "http://www.w3.org/2000/svg";
const $ = id => document.getElementById(id);

let personales = [];     // lo que devolvió el script de gastos personales
let compartidos = null;  // tu parte de los compartidos, o null si no cargaron
let gastos = [];         // personales + compartidos según el switch
let mesElegido = null;   // mes elegido (clave) o null: se marca en los gráficos y filtra las cuotas
let selectorMes = null;  // se monta cuando llegan los datos
const graficos = {};     // cada uno con fijar(clave), que deja marcado ese mes

// ---------- Utilidades ----------

const clave = g => g.anioResumen * 12 + g.mesResumen;
const etiqueta = k => `${MESES_CORTOS[k % 12]} ${Math.floor(k / 12)}`;
const etiquetaLarga = k => `${MESES[k % 12]} ${Math.floor(k / 12)}`;

function rango(desde, hasta) {
  const r = [];
  for (let k = desde; k <= hasta; k++) r.push(k);
  return r;
}

function compacto(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(".0", "").replace(".", ",") + " M";
  if (n >= 1e3) return Math.round(n / 1e3) + " mil";
  return String(Math.round(n));
}

// Máximo "redondo" y paso de la grilla para 4 divisiones
function escala(max) {
  if (max <= 0) return { tope: 1, paso: 1 };
  const bruto = max / 4;
  const pot = Math.pow(10, Math.floor(Math.log10(bruto)));
  const paso = [1, 2, 2.5, 5, 10].map(m => m * pot).find(p => p >= bruto);
  return { tope: Math.ceil(max / paso) * paso, paso };
}

function nodo(tag, attrs, padre) {
  const n = document.createElementNS(SVGNS, tag);
  Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
  if (padre) padre.appendChild(n);
  return n;
}

function texto(padre, x, y, contenido, attrs) {
  const t = nodo("text", { x, y, ...attrs }, padre);
  t.textContent = contenido;
  return t;
}

// Tooltip: los textos se ponen con textContent
function crearTooltip(cont) {
  const tip = document.createElement("div");
  tip.className = "tooltip";
  cont.appendChild(tip);
  return {
    mostrar(x, y, titulo, filas) {
      tip.replaceChildren();
      const t = document.createElement("div");
      t.className = "t-titulo";
      t.textContent = titulo;
      tip.appendChild(t);
      filas.forEach(f => {
        const fila = document.createElement("div");
        fila.className = "t-fila";
        const key = document.createElement("span");
        key.className = "t-key";
        if (f.color) {
          const i = document.createElement("i");
          i.style.background = f.color;
          key.appendChild(i);
        }
        key.appendChild(document.createTextNode(f.nombre));
        const b = document.createElement("b");
        b.textContent = f.valor;
        fila.append(key, b);
        tip.appendChild(fila);
      });
      tip.classList.add("visible");
      const ancho = cont.clientWidth;
      const w = tip.offsetWidth;
      tip.style.left = Math.min(Math.max(0, x - w / 2), ancho - w) + "px";
      tip.style.top = Math.max(0, y - tip.offsetHeight - 12) + "px";
    },
    ocultar() { tip.classList.remove("visible"); }
  };
}

const MARGEN = { izq: 56, der: 12, arr: 12, aba: 28 };

// En pantallas táctiles no hay hover: el dato aparece al tocar o al arrastrar el
// dedo de costado sobre el gráfico, y queda visible hasta que se toca afuera.
let tooltipFijo = null;
document.addEventListener("pointerdown", e => {
  if (tooltipFijo && !tooltipFijo.cont.contains(e.target)) { tooltipFijo.limpiar(); tooltipFijo = null; }
});

function seguirPuntero(cont, zona, alMover, alLimpiar) {
  zona.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse") return;
    if (tooltipFijo && tooltipFijo.cont !== cont) tooltipFijo.limpiar();
    tooltipFijo = { cont, limpiar: alLimpiar };
    alMover(e);
  });
  zona.addEventListener("pointermove", alMover);
  zona.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") alLimpiar(); });
}

// Ejes, grilla y etiquetas del eje X (cada tantos meses para que no se pisen)
function ejes(svg, ancho, alto, meses, xDe, esc) {
  const plotH = alto - MARGEN.arr - MARGEN.aba;
  for (let v = 0; v <= esc.tope + 1e-9; v += esc.paso) {
    const y = MARGEN.arr + plotH - v / esc.tope * plotH;
    nodo("line", { x1: MARGEN.izq, x2: ancho - MARGEN.der, y1: y, y2: y, class: v === 0 ? "base" : "grilla" }, svg);
    texto(svg, MARGEN.izq - 8, y + 4, v === 0 ? "0" : compacto(v), { "text-anchor": "end" });
  }
  // Cada etiqueta ocupa ~64px: se salta las que quedarían encima de la anterior,
  // y la del último mes siempre se muestra.
  const SEPARACION = 72;
  const ultimo = meses.length - 1;
  let xPrevio = -Infinity;
  meses.forEach((k, i) => {
    const x = xDe(i);
    if (i !== ultimo && (x - xPrevio < SEPARACION || xDe(ultimo) - x < SEPARACION)) return;
    // Pegada al borde derecho se alinea a la derecha para no salirse
    const anchor = x > ancho - MARGEN.der - 30 ? "end" : "middle";
    texto(svg, x, alto - 8, etiqueta(k), { "text-anchor": anchor });
    xPrevio = x;
  });
}

// ---------- Gráfico de línea con crosshair ----------

function graficoLinea(cont, meses, valores, opciones = {}) {
  cont.replaceChildren();
  const ancho = cont.clientWidth;
  const alto = 240;
  const plotW = ancho - MARGEN.izq - MARGEN.der;
  const plotH = alto - MARGEN.arr - MARGEN.aba;
  const esc = escala(Math.max(...valores));
  const xDe = i => MARGEN.izq + (meses.length === 1 ? plotW / 2 : i / (meses.length - 1) * plotW);
  const yDe = v => MARGEN.arr + plotH - v / esc.tope * plotH;

  const svg = nodo("svg", { viewBox: `0 0 ${ancho} ${alto}`, height: alto, role: "img", "aria-label": opciones.titulo || "" }, cont);
  ejes(svg, ancho, alto, meses, xDe, esc);

  const puntos = valores.map((v, i) => `${xDe(i)},${yDe(v)}`);
  nodo("path", { d: `M${xDe(0)},${yDe(0)} L${puntos.join(" L")} L${xDe(meses.length - 1)},${yDe(0)} Z`, fill: AZUL, "fill-opacity": 0.1 }, svg);
  nodo("path", { d: `M${puntos.join(" L")}`, fill: "none", stroke: AZUL, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);

  if (opciones.marcadores) {
    valores.forEach((v, i) => nodo("circle", { cx: xDe(i), cy: yDe(v), r: 4, fill: AZUL, stroke: "#151b28", "stroke-width": 2 }, svg));
  }

  // Capa de hover: busca el mes más cercano al puntero
  const guia = nodo("line", { y1: MARGEN.arr, y2: MARGEN.arr + plotH, stroke: "rgba(238,241,248,0.35)", "stroke-width": 1, visibility: "hidden" }, svg);
  const punto = nodo("circle", { r: 5, fill: AZUL, stroke: "#151b28", "stroke-width": 2, visibility: "hidden" }, svg);
  const zona = nodo("rect", { x: MARGEN.izq, y: MARGEN.arr, width: plotW, height: plotH, class: "zona", tabindex: 0, "aria-label": `${opciones.titulo}: usá las flechas para recorrer los meses` }, svg);
  const tip = crearTooltip(cont);
  let actual = meses.length - 1;
  let fijo = -1; // el mes elegido queda marcado cuando no se está recorriendo el gráfico

  function marcar(i) {
    actual = i;
    const x = xDe(i), y = yDe(valores[i]);
    guia.setAttribute("x1", x); guia.setAttribute("x2", x);
    punto.setAttribute("cx", x); punto.setAttribute("cy", y);
    guia.setAttribute("visibility", "visible"); punto.setAttribute("visibility", "visible");
    tip.mostrar(x, y, etiquetaLarga(meses[i]), [{ nombre: opciones.serie || "Total", valor: plata(valores[i]), color: AZUL }]);
  }
  function limpiar() {
    if (fijo >= 0) return marcar(fijo);
    guia.setAttribute("visibility", "hidden"); punto.setAttribute("visibility", "hidden");
    tip.ocultar();
  }
  const indice = e => {
    const r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left) * (ancho / r.width);
    return Math.max(0, Math.min(meses.length - 1, Math.round((x - MARGEN.izq) / (plotW / Math.max(1, meses.length - 1)))));
  };

  seguirPuntero(cont, zona, e => marcar(indice(e)), limpiar);
  zona.addEventListener("focus", () => marcar(actual));
  zona.addEventListener("blur", limpiar);
  zona.addEventListener("keydown", e => {
    if (e.key === "ArrowLeft") { marcar(Math.max(0, actual - 1)); e.preventDefault(); }
    if (e.key === "ArrowRight") { marcar(Math.min(meses.length - 1, actual + 1)); e.preventDefault(); }
    if ((e.key === "Enter" || e.key === " ") && opciones.alElegir) { opciones.alElegir(meses[actual]); e.preventDefault(); }
  });
  if (opciones.alElegir) zona.addEventListener("click", e => opciones.alElegir(meses[indice(e)]));

  return { fijar(k) { fijo = meses.indexOf(k); limpiar(); } };
}

// ---------- Columnas apiladas ----------

function graficoColumnas(cont, meses, series) {
  cont.replaceChildren();
  const ancho = cont.clientWidth;
  const alto = 260;
  const plotW = ancho - MARGEN.izq - MARGEN.der;
  const plotH = alto - MARGEN.arr - MARGEN.aba;
  const totales = meses.map((_, i) => series.reduce((a, s) => a + s.valores[i], 0));
  const esc = escala(Math.max(...totales));
  const banda = plotW / meses.length;
  const barra = Math.max(4, Math.min(24, banda * 0.6));
  const xDe = i => MARGEN.izq + banda * i + banda / 2;
  const alturaDe = v => v / esc.tope * plotH;
  const base = MARGEN.arr + plotH;

  const svg = nodo("svg", { viewBox: `0 0 ${ancho} ${alto}`, height: alto, role: "img", "aria-label": "Invertido por mes, por tipo de inversión" }, cont);
  ejes(svg, ancho, alto, meses, xDe, esc);
  const tip = crearTooltip(cont);
  const grupos = [];
  let fijo = -1;

  function mostrar(i) {
    grupos.forEach((otro, j) => otro.setAttribute("opacity", j === i ? 1 : 0.45));
    tip.mostrar(xDe(i), base - alturaDe(totales[i]), etiquetaLarga(meses[i]), [
      ...series.filter(s => s.valores[i] > 0).map(s => ({ nombre: s.nombre, valor: plata(s.valores[i]), color: s.color })),
      { nombre: "Total", valor: plata(totales[i]) }
    ]);
  }
  function ocultar() {
    if (fijo >= 0) return mostrar(fijo);
    grupos.forEach(otro => otro.setAttribute("opacity", 1));
    tip.ocultar();
  }
  // El mes sale de la posición horizontal, así el dedo puede recorrer las columnas
  const indice = e => {
    const r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left) * (ancho / r.width);
    return Math.max(0, Math.min(meses.length - 1, Math.floor((x - MARGEN.izq) / banda)));
  };

  meses.forEach((k, i) => {
    const g = nodo("g", {}, svg);
    grupos.push(g);
    let y = base;
    const visibles = series.filter(s => s.valores[i] > 0);
    visibles.forEach((s, j) => {
      const h = alturaDe(s.valores[i]);
      const ultimo = j === visibles.length - 1;
      const x0 = xDe(i) - barra / 2;
      // 2px de separación entre segmentos; solo el de arriba lleva la punta redondeada
      const alto = Math.max(0, h - (j > 0 ? 2 : 0));
      const top = y - h;
      if (ultimo && alto > 4) {
        const r = 4;
        nodo("path", { d: `M${x0},${y - (j > 0 ? 2 : 0)} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + barra - r} Q${x0 + barra},${top} ${x0 + barra},${top + r} V${y - (j > 0 ? 2 : 0)} Z`, fill: s.color }, g);
      } else {
        nodo("rect", { x: x0, y: top, width: barra, height: alto, fill: s.color }, g);
      }
      y = top;
    });

    // Zona de hover: toda la banda del mes, más grande que la columna
    const hit = nodo("rect", { x: MARGEN.izq + banda * i, y: MARGEN.arr, width: banda, height: plotH, class: "columna-hit", tabindex: 0, "aria-label": `${etiquetaLarga(k)}: ${plata(totales[i])}` }, svg);
    hit.addEventListener("focus", () => mostrar(i));
    hit.addEventListener("blur", ocultar);
  });
  seguirPuntero(cont, svg, e => mostrar(indice(e)), ocultar);

  return { fijar(k) { fijo = meses.indexOf(k); ocultar(); } };
}

// ---------- Tablas (vista accesible de cada gráfico) ----------

function tabla(cont, columnas, filas) {
  const t = document.createElement("table");
  const cab = t.createTHead().insertRow();
  columnas.forEach((c, i) => {
    const th = document.createElement("th");
    th.textContent = c;
    if (i > 0) th.className = "num";
    cab.appendChild(th);
  });
  const cuerpo = t.createTBody();
  filas.forEach(f => {
    const tr = cuerpo.insertRow();
    f.forEach((v, i) => {
      const td = tr.insertCell();
      td.textContent = v;
      if (i > 0) td.className = "num";
    });
  });
  cont.replaceChildren(t);
}

// ---------- Armado ----------

function sumarPorMes(lista) {
  const m = {};
  lista.forEach(g => { m[clave(g)] = (m[clave(g)] || 0) + g.monto; });
  return m;
}

function extremos(lista) {
  const claves = lista.map(clave);
  return [Math.min(...claves), Math.max(...claves)];
}

function tipoDe(g) {
  return SERIES_INV.some(s => s.nombre === g.tipoInversion) ? g.tipoInversion : "Otros";
}

const esCuota = g => g.esCuotas || g.cuotas > 1;

function pintarGastado() {
  const lista = gastos.filter(g => g.categoria !== "Inversiones");
  if (!lista.length) return;
  const meses = rango(...extremos(lista));
  const suma = sumarPorMes(lista);
  const valores = meses.map(k => suma[k] || 0);
  graficos.gastado = graficoLinea($("grafGastado"), meses, valores, { titulo: "Gastado por mes", serie: "Gastado" });
  tabla($("tablaGastado"), ["Mes", "Gastado"], meses.map((k, i) => [etiquetaLarga(k), plata(valores[i])]).reverse());
}

function pintarInvertido() {
  // Las inversiones son solo personales: el switch de compartidos no las toca
  const lista = personales.filter(g => g.categoria === "Inversiones");
  if (!lista.length) return;
  const meses = rango(...extremos(lista));
  const series = SERIES_INV.map(s => {
    const suma = sumarPorMes(lista.filter(g => tipoDe(g) === s.nombre));
    return { ...s, valores: meses.map(k => suma[k] || 0) };
  }).filter(s => s.valores.some(v => v > 0));

  $("leyendaInv").replaceChildren(...series.map(s => {
    const span = document.createElement("span");
    const i = document.createElement("i");
    i.style.background = s.color;
    span.append(i, document.createTextNode(s.nombre));
    return span;
  }));
  graficos.invertido = graficoColumnas($("grafInvertido"), meses, series);
  tabla($("tablaInvertido"), ["Mes", ...series.map(s => s.nombre), "Total"],
    meses.map((k, i) => [etiquetaLarga(k), ...series.map(s => plata(s.valores[i])), plata(series.reduce((a, s) => a + s.valores[i], 0))]).reverse());
}

function pintarCuotas() {
  const lista = gastos.filter(esCuota);
  if (!lista.length) return;
  const meses = rango(...extremos(lista));
  const suma = sumarPorMes(lista);
  const valores = meses.map(k => suma[k] || 0);
  graficos.cuotas = graficoLinea($("grafCuotas"), meses, valores, {
    titulo: "Cuotas por mes", serie: "En cuotas", marcadores: true,
    alElegir: k => elegirMes(mesElegido === k ? null : k)
  });
  tabla($("tablaCuotas"), ["Mes", "En cuotas"], meses.map((k, i) => [etiquetaLarga(k), plata(valores[i])]).reverse());
  pintarListaCuotas();
}

// Junta las cuotas de cada compra. Las nuevas comparten grupo; las viejas se
// cargaron sueltas ("Remera cuota 3") y se juntan por el nombre.
const RE_CUOTA_VIEJA = /\s*cuota\s*(\d+)\s*$/i;

function comprasEnCuotas() {
  const hoyK = new Date().getFullYear() * 12 + new Date().getMonth();
  const compras = {};
  gastos.filter(esCuota).forEach(g => {
    const vieja = g.cuotas <= 1 && RE_CUOTA_VIEJA.exec(g.detalle);
    const nro = vieja ? Number(vieja[1]) : g.cuota;
    const id = vieja ? "v:" + g.detalle.replace(RE_CUOTA_VIEJA, "").toLowerCase() : g.grupo || g.id;
    const c = compras[id] || (compras[id] = { nombre: vieja ? g.detalle.replace(RE_CUOTA_VIEJA, "") : g.descripcion, compartido: !!g.deCompartidos, total: 0, pagadas: 0, monto: 0, meses: [] });
    c.total = Math.max(c.total, vieja ? nro : g.cuotas);
    // La cuota del mes en curso ya cuenta como pagada
    if (clave(g) <= hoyK) c.pagadas = Math.max(c.pagadas, nro);
    c.monto = g.monto;
    c.meses.push(clave(g));
  });
  return Object.values(compras).map(c => ({ ...c, faltan: Math.max(0, c.total - c.pagadas), ultimo: Math.max(...c.meses) }));
}

function pintarListaCuotas() {
  // Las compras ya terminadas no se muestran
  const lista = comprasEnCuotas()
    .filter(c => c.faltan > 0 && (mesElegido === null || c.meses.includes(mesElegido)))
    .sort((a, b) => b.faltan - a.faltan || b.ultimo - a.ultimo);

  $("cuotasTitulo").textContent = mesElegido === null ? `Gastos en cuotas · ${lista.length}` : `${etiquetaLarga(mesElegido)} · ${lista.length}`;
  $("cuotasTodas").classList.toggle("hidden", mesElegido === null);
  $("cuotasAlDia").textContent = `Cuotas pagas al mes actual (${MESES[new Date().getMonth()].toLowerCase()} ${new Date().getFullYear()}).`;

  if (!lista.length) {
    const vacio = document.createElement("p");
    vacio.className = "vacio";
    vacio.textContent = "No hay cuotas pendientes.";
    $("listaCuotas").replaceChildren(vacio);
    return;
  }

  $("listaCuotas").replaceChildren(...lista.map(c => {
    const fila = document.createElement("div");
    fila.className = "cuota";
    const arriba = document.createElement("div");
    arriba.className = "arriba";
    const desc = document.createElement("span");
    desc.className = "desc";
    desc.textContent = c.nombre;
    if (c.compartido) {
      const tag = document.createElement("span");
      tag.className = "etiqueta";
      tag.textContent = "Compartido";
      desc.append(tag);
    }
    const monto = document.createElement("span");
    monto.className = "monto";
    monto.textContent = plata(c.monto);
    arriba.append(desc, monto);

    const barra = document.createElement("div");
    barra.className = "avance";
    barra.setAttribute("role", "progressbar");
    barra.setAttribute("aria-valuemin", 0);
    barra.setAttribute("aria-valuemax", c.total);
    barra.setAttribute("aria-valuenow", c.pagadas);
    barra.setAttribute("aria-label", `${c.nombre}: ${c.pagadas} de ${c.total} cuotas pagadas`);
    const relleno = document.createElement("div");
    relleno.style.width = `${c.total ? c.pagadas / c.total * 100 : 0}%`;
    barra.append(relleno);

    const abajo = document.createElement("div");
    abajo.className = "abajo";
    abajo.textContent = `Falta${c.faltan === 1 ? "" : "n"} ${c.faltan} de ${c.total}`;

    fila.append(arriba, barra, abajo);
    return fila;
  }));
}

$("cuotasTodas").addEventListener("click", () => elegirMes(null));

// Se puede elegir desde el selector, el gráfico de cuotas o "Ver todas": los
// tres quedan siempre sincronizados.
function elegirMes(k) {
  mesElegido = k;
  if (k === null) selectorMes.marcar(null);
  else selectorMes.marcar(k % 12 + 1, Math.floor(k / 12));
  fijarMes();
  pintarListaCuotas();
}

function fijarMes() { Object.values(graficos).forEach(g => g.fijar(mesElegido)); }

function montarSelector() {
  const [desde, hasta] = extremos(personales.concat(compartidos || []));
  selectorMes = montarSelectorMes($("selectorMes"), {
    anioMin: Math.floor(desde / 12),
    anioMax: Math.floor(hasta / 12),
    opcional: true,
    alElegir: (mes, anio) => elegirMes(mes ? anio * 12 + mes - 1 : null)
  });
}

function pintarTodo() {
  const con = compartidos && switchCompartidos.prendido();
  gastos = con ? personales.concat(compartidos) : personales;
  $("bajadaGastado").textContent = con
    ? "Todo lo que no es inversión, mes a mes, con tu parte de los compartidos."
    : "Todo lo que no es inversión, mes a mes.";
  pintarGastado();
  pintarInvertido();
  pintarCuotas();
  fijarMes();
}

// Los gráficos se redibujan al cambiar el ancho (girar el teléfono, achicar la ventana)
let anchoPrevio = 0;
new ResizeObserver(entradas => {
  const w = entradas[0].contentRect.width;
  if (personales.length && Math.abs(w - anchoPrevio) > 2) { anchoPrevio = w; pintarTodo(); }
}).observe($("secciones"));

function mostrarEstado(mensaje) {
  ocultarCarga();
  $("selectorMes").classList.add("hidden");
  $("estado").textContent = mensaje;
  $("estado").classList.remove("hidden");
}

const switchCompartidos = montarSwitchCompartidos($("switchCompartidos"), () => {
  if (personales.length) pintarTodo();
});

mostrarCarga();
Promise.all([
  llamarScript({ accion: "listar", todos: true }),
  // Si los compartidos no cargan, se sigue solo con lo personal
  cargarCompartidos().catch(() => null)
])
.then(([res, comp]) => {
  if (!res.ok) throw new Error(res.error);
  personales = res.gastos;
  compartidos = comp;
  if (!comp) switchCompartidos.deshabilitar("No se pudieron cargar los compartidos");
  if (!personales.length) {
    mostrarEstado("No hay gastos para analizar. Si recién actualizaste el script, revisá que esté publicada la versión nueva.");
    return;
  }
  ocultarCarga();
  $("secciones").classList.remove("hidden");
  anchoPrevio = $("secciones").clientWidth;
  montarSelector();
  pintarTodo();
})
.catch(() => {
  mostrarEstado("No se pudieron cargar los gastos. Revisá la conexión y recargá la página.");
});
