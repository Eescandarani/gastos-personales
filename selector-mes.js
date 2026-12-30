// Selector de mes: una tira de meses con scroll horizontal y el label del año
// arriba. El chevron la despliega como calendario, con todos los meses y años.
// Lo usan Gastos del mes, Global y el formulario de gasto (alta y edición).
//
// montarSelectorMes(cont, { mes, anio, anioMin, anioMax, opcional, enFlujo, alElegir })
// - mes va de 1 a 12.
// - alElegir(mes, anio) se llama al tocar un mes. Scrollear no cambia el mes.
// - opcional: puede no haber ningún mes elegido. Arranca así si no se pasa mes,
//   y tocar el mes elegido lo saca y llama a alElegir(null, null).
// - enFlujo: al desplegarse empuja lo que tiene abajo en vez de taparlo, y
//   scrollea lo necesario para que el calendario se vea entero.
// Devuelve { marcar(mes, anio) } para cambiar el mes desde afuera, sin avisar.

// Resorte: arranca suave (ease-in), frena suave (ease-out) y se pasa un poco
// antes de asentarse. Con menos amortiguación rebota más. Va de 0 a 1.
function resorte(t, amortiguacion) {
  const w = 7 / amortiguacion;
  const wd = w * Math.sqrt(1 - amortiguacion ** 2);
  return 1 - Math.exp(-7 * t) * (Math.cos(wd * t) + 7 / wd * Math.sin(wd * t));
}

function montarSelectorMes(cont, { mes, anio, anioMin, anioMax, opcional, enFlujo, alElegir }) {
  const idCalendario = "mm-" + nuevoId(); // puede haber más de un selector en la página
  const hoy = new Date();
  const claveHoy = hoy.getFullYear() * 12 + hoy.getMonth();
  let elegido = mes ? anio * 12 + mes - 1 : null; // cada mes se identifica como año * 12 + (0 a 11)
  // Donde se para el scroll y el foco: el mes elegido o, si no hay, el actual
  const referencia = () => elegido ?? Math.min(anioMax * 12 + 11, Math.max(anioMin * 12, claveHoy));

  const anios = [];
  for (let a = anioMin; a <= anioMax; a++) anios.push(a);

  // La tira y el calendario tienen la misma estructura, cambia solo el CSS
  const lista = anios.map(a => `
    <div class="mm-anio" role="group" aria-label="${a}">
      <span class="mm-label" aria-hidden="true">${a}</span>
      <div class="mm-meses">
        ${MESES.map((m, i) => `<button type="button" tabindex="-1" data-k="${a * 12 + i}"
          class="${a * 12 + i === claveHoy ? "hoy" : ""}" aria-label="${m} ${a}">${m.slice(0, 3)}</button>`).join("")}
      </div>
    </div>`).join("");

  cont.innerHTML = `
    <div class="mm-modulo">
      <div class="mm-tira" role="group" aria-label="Elegir mes">${lista}</div>
      <div class="mm-calendario hidden" id="${idCalendario}" role="group" aria-label="Todos los meses y años">${lista}</div>
      <button type="button" class="mm-chevron" aria-expanded="false" aria-controls="${idCalendario}" aria-label="Ver todos los meses y años">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6l5 5 5-5"/></svg>
      </button>
    </div>`;

  const modulo = cont.querySelector(".mm-modulo");
  const tira = cont.querySelector(".mm-tira");
  const calendario = cont.querySelector(".mm-calendario");
  const chevron = cont.querySelector(".mm-chevron");
  const boton = (panel, k) => panel.querySelector(`[data-k="${k}"]`);
  const icono = chevron.querySelector("svg");
  let desplegado = false;
  const abierto = () => desplegado;

  // Se mueve el scroll del panel a mano: scrollIntoView movería también la página
  function centrar(panel, el, suave) {
    const p = panel.getBoundingClientRect(), b = el.getBoundingClientRect();
    panel.scrollTo({
      left: panel.scrollLeft + b.left - p.left - (p.width - b.width) / 2,
      top: panel.scrollTop + b.top - p.top - (p.height - b.height) / 2,
      behavior: suave && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant"
    });
  }

  // El degradé aparece de a poco al alejarse de cada punta de la lista
  const DEGRADE = 48;
  function pintarDegrade() {
    const resto = tira.scrollWidth - tira.clientWidth - tira.scrollLeft;
    tira.style.setProperty("--izq", Math.max(0, Math.min(DEGRADE, tira.scrollLeft)) + "px");
    tira.style.setProperty("--der", Math.max(0, Math.min(DEGRADE, resto)) + "px");
  }
  tira.addEventListener("scroll", pintarDegrade, { passive: true });

  // Con Tab se entra a un solo mes por panel; entre meses se usan las flechas
  function enfocable(panel, k) {
    panel.querySelectorAll('[tabindex="0"]').forEach(b => { b.tabIndex = -1; });
    boton(panel, k).tabIndex = 0;
  }

  function marcar() {
    [tira, calendario].forEach(panel => {
      panel.querySelectorAll("[data-k]").forEach(b => b.setAttribute("aria-pressed", Number(b.dataset.k) === elegido));
      enfocable(panel, referencia());
    });
  }

  function desplegar(abrir, animado = true) {
    const entra = abrir ? calendario : tira;
    const sale = abrir ? tira : calendario;
    const desde = modulo.offsetHeight; // si se toca a mitad de la animación, sigue desde ahí
    animaciones.forEach(a => a.cancel());
    animaciones = [];

    desplegado = abrir;
    entra.classList.remove("hidden", "saliendo");
    entra.inert = false;
    sale.classList.remove("saliendo");
    sale.classList.add("hidden");
    modulo.classList.toggle("abierto", abrir);
    chevron.setAttribute("aria-expanded", abrir);
    chevron.setAttribute("aria-label", abrir ? "Cerrar el calendario" : "Ver todos los meses y años");
    centrar(entra, boton(entra, referencia()), false);

    if (animado && !matchMedia("(prefers-reduced-motion: reduce)").matches) animar(desde, entra, sale, abrir);
    if (enFlujo && abrir) mostrarEntero();
  }

  // Acompaña el despliegue con el scroll del modal o de la página, sin que el
  // módulo se vaya por arriba. El padding de abajo ya contempla la barra.
  function mostrarEntero() {
    const hoja = cont.closest(".sheet");
    const scroller = hoja || document.scrollingElement;
    const aire = parseFloat(getComputedStyle(hoja || document.body).paddingBottom);
    const hasta = performance.now() + 500;
    (function paso() {
      if (!abierto()) return;
      const borde = hoja ? hoja.getBoundingClientRect() : { top: 0, bottom: innerHeight };
      const m = modulo.getBoundingClientRect();
      const falta = Math.min(m.bottom - (borde.bottom - aire), m.top - borde.top - 16);
      if (falta > 0) scroller.scrollTop += falta;
      if (performance.now() < hasta) requestAnimationFrame(paso);
    })();
  }

  // El alto y el giro del chevron siguen el mismo resorte; los paneles se funden.
  let animaciones = [];
  function animar(desde, entra, sale, abrir) {
    const hasta = modulo.offsetHeight;
    const cerrado = parseFloat(getComputedStyle(cont).getPropertyValue("--alto"));
    const recorrido = Math.max(1, (abrir ? hasta : altoAbierto) - cerrado);
    if (abrir) altoAbierto = hasta;

    const pasos = 40;
    const altos = Array.from({ length: pasos + 1 }, (_, i) =>
      i === pasos ? hasta : desde + (hasta - desde) * resorte(i / pasos, abrir ? 0.7 : 0.8));
    const duracion = abrir ? 480 : 400;

    sale.classList.remove("hidden");
    sale.classList.add("saliendo");
    sale.inert = true;
    const salida = sale.animate({ opacity: [1, 0] }, { duration: 160, easing: "ease-out", fill: "forwards" });
    salida.onfinish = () => {
      sale.classList.remove("saliendo");
      sale.classList.add("hidden");
      sale.inert = false;
      salida.cancel();
    };

    animaciones = [
      salida,
      modulo.animate({ height: altos.map(h => h + "px") }, { duration: duracion }),
      icono.animate({ transform: altos.map(h => `rotate(${180 * (h - cerrado) / recorrido}deg)`) }, { duration: duracion }),
      entra.animate({ opacity: [0, 1] }, { duration: 220, easing: "ease-in-out" })
    ];
  }
  let altoAbierto = 0;

  function elegir(k) {
    const sacar = opcional && k === elegido;
    const cambio = sacar || k !== elegido;
    elegido = sacar ? null : k;
    marcar();
    enfocable(tira, k);
    if (abierto()) {
      desplegar(false);
      boton(tira, k).focus({ preventScroll: true });
    } else {
      centrar(tira, boton(tira, k), true);
    }
    if (sacar) alElegir(null, null);
    else if (cambio) alElegir(k % 12 + 1, Math.floor(k / 12));
  }

  // ---------- Con mouse, la tira también se arrastra ----------

  let arrastre = null;
  let arrastro = false; // para que soltar después de arrastrar no elija un mes
  tira.addEventListener("pointerdown", e => {
    arrastro = false;
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    arrastre = { x: e.clientX, scroll: tira.scrollLeft };
  });
  window.addEventListener("pointermove", e => {
    if (!arrastre) return;
    if (!(e.buttons & 1)) { arrastre = null; return; }
    const dx = e.clientX - arrastre.x;
    if (Math.abs(dx) > 5) arrastro = true;
    if (arrastro) tira.scrollLeft = arrastre.scroll - dx;
  });
  window.addEventListener("pointerup", () => { arrastre = null; });

  // ---------- Tocar y teclado ----------

  [tira, calendario].forEach(panel => {
    panel.addEventListener("click", e => {
      const b = e.target.closest("[data-k]");
      if (!b || (panel === tira && arrastro && e.detail)) return;
      elegir(Number(b.dataset.k));
    });
    panel.addEventListener("keydown", e => {
      const b = e.target.closest("[data-k]");
      const fila = panel === calendario ? 6 : 1;
      const paso = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -fila, ArrowDown: fila }[e.key];
      if (!b || !paso) return;
      e.preventDefault();
      const k = Number(b.dataset.k) + paso;
      const proximo = boton(panel, k);
      if (!proximo) return;
      enfocable(panel, k);
      proximo.focus({ preventScroll: true });
      centrar(panel, proximo, false);
    });
  });

  chevron.addEventListener("click", () => desplegar(!abierto()));
  cont.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !abierto()) return;
    desplegar(false);
    chevron.focus({ preventScroll: true });
  });
  // En flujo no se cierra al tocar afuera: movería el botón que se está tocando
  if (!enFlujo) document.addEventListener("pointerdown", e => { if (abierto() && !cont.contains(e.target)) desplegar(false); });

  marcar();
  // También centra cuando se hace visible, por ejemplo al abrirse un modal
  let ancho = 0;
  new ResizeObserver(() => {
    if (!ancho && tira.clientWidth) centrar(tira, boton(tira, referencia()), false);
    if (!cont.clientWidth || tira.clientWidth) ancho = tira.clientWidth;
    if (tira.clientWidth) pintarDegrade();
  }).observe(cont);
  centrar(tira, boton(tira, referencia()), false);

  return {
    marcar(m, a) {
      elegido = m ? a * 12 + m - 1 : null;
      marcar();
      if (abierto()) desplegar(false, false);
      if (elegido !== null) centrar(tira, boton(tira, elegido), true);
    }
  };
}
