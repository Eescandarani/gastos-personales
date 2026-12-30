// Selector de mes: un slider de 12 posiciones con el año al costado.
//
// montarSliderMes(cont, { mes, anio, anioMin, anioMax, alMover, alElegir })
// - mes va de 1 a 12.
// - alMover(cambio) avisa mientras se elige: true si lo que se ve en el slider
//   ya no es el mes cargado, false si volvió a coincidir.
// - alElegir(mes, anio) se llama una sola vez, al soltar. Así arrastrar por
//   varios meses no dispara un pedido por cada uno.

const ESPERA_ELECCION = 350; // para agrupar toques seguidos en el año o el teclado

function montarSliderMes(cont, { mes, anio, anioMin, anioMax, alMover, alElegir }) {
  const hoy = new Date();
  const flecha = d => `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

  cont.innerHTML = `
    <div class="sm-cab">
      <span class="sm-mes" aria-hidden="true"></span>
      <div class="sm-anio" role="group" aria-label="Año">
        <button type="button" data-paso="-1" aria-label="Año anterior">${flecha("M10 3L5 8l5 5")}</button>
        <span class="sm-anio-valor" aria-live="polite"></span>
        <button type="button" data-paso="1" aria-label="Año siguiente">${flecha("M6 3l5 5-5 5")}</button>
      </div>
    </div>
    <div class="sm-pista">
      <input type="range" min="1" max="12" step="1" aria-label="Mes">
      <div class="sm-riel" aria-hidden="true"></div>
      <div class="sm-perilla" aria-hidden="true"></div>
      <div class="sm-meses" aria-hidden="true">
        ${MESES.map(m => `<span><i></i><b>${m[0]}<em>${m.slice(1, 3).toLowerCase()}</em></b></span>`).join("")}
      </div>
    </div>`;

  const pista = cont.querySelector(".sm-pista");
  const input = cont.querySelector("input");
  const items = [...cont.querySelectorAll(".sm-meses span")];
  const botones = [...cont.querySelectorAll("[data-paso]")];

  let cargado = { mes, anio };
  let previo = null;   // valor antes de arrastrar, por si el gesto se cancela
  let timer = null;

  function mover(m, a) {
    mes = m;
    anio = a;
    input.value = mes;
    input.setAttribute("aria-valuetext", `${MESES[mes - 1]} ${anio}`);
    cont.style.setProperty("--pos", mes - 1);
    cont.querySelector(".sm-mes").textContent = MESES[mes - 1];
    cont.querySelector(".sm-anio-valor").textContent = anio;
    items.forEach((el, i) => {
      el.classList.toggle("elegido", i === mes - 1);
      el.classList.toggle("hoy", i === hoy.getMonth() && anio === hoy.getFullYear());
    });
    botones[0].disabled = anio <= anioMin;
    botones[1].disabled = anio >= anioMax;
    alMover(mes !== cargado.mes || anio !== cargado.anio);
  }

  function confirmar(espera) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (mes === cargado.mes && anio === cargado.anio) return;
      cargado = { mes, anio };
      alMover(false);
      alElegir(mes, anio);
    }, espera);
  }

  // ---------- Arrastrar o tocar cualquier punto de la pista ----------

  function mesEn(x) {
    const box = pista.getBoundingClientRect();
    return Math.min(12, Math.max(1, Math.floor((x - box.left) / box.width * 12) + 1));
  }

  pista.addEventListener("pointerdown", e => {
    if (e.button !== 0 || previo) return;
    e.preventDefault();
    clearTimeout(timer);
    previo = { mes, anio, puntero: e.pointerId };
    pista.setPointerCapture(e.pointerId);
    pista.classList.add("arrastrando", "con-puntero");
    input.focus({ preventScroll: true });
    mover(mesEn(e.clientX), anio);
  });
  pista.addEventListener("pointermove", e => {
    if (!previo || e.pointerId !== previo.puntero) return;
    const m = mesEn(e.clientX);
    if (m !== mes) mover(m, anio);
  });
  function terminar(e, cancelado) {
    if (!previo || e.pointerId !== previo.puntero) return;
    // Si el dedo en realidad estaba scrolleando la página, el mes no cambia
    if (cancelado) mover(previo.mes, previo.anio);
    previo = null;
    pista.classList.remove("arrastrando");
    confirmar(0);
  }
  pista.addEventListener("pointerup", e => terminar(e, false));
  pista.addEventListener("pointercancel", e => terminar(e, true));

  // ---------- Teclado: en los extremos sigue de largo al año vecino ----------

  // El anillo de foco es solo para el teclado, no al arrastrar
  input.addEventListener("blur", () => pista.classList.remove("con-puntero"));
  input.addEventListener("keydown", e => {
    pista.classList.remove("con-puntero");
    const paso = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!paso) return;
    e.preventDefault();
    const k = anio * 12 + (mes - 1) + paso;
    const a = Math.floor(k / 12);
    if (a < anioMin || a > anioMax) return;
    mover(k % 12 + 1, a);
    confirmar(ESPERA_ELECCION);
  });
  // Inicio, Fin y los lectores de pantalla cambian el valor del input
  input.addEventListener("input", () => {
    mover(Number(input.value), anio);
    confirmar(ESPERA_ELECCION);
  });

  // ---------- Año ----------

  botones.forEach(b => b.addEventListener("click", () => {
    mover(mes, anio + Number(b.dataset.paso));
    confirmar(ESPERA_ELECCION);
  }));

  mover(mes, anio);
}
