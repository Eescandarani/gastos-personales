// Formulario de gasto. Lo usan la pantalla de alta y el modal de editar.
//
// crearFormulario(contenedor, prefijo) dibuja los campos adentro del
// contenedor y devuelve funciones para leerlo, cargarlo y limpiarlo.
// El prefijo hace únicos los id, por si hay más de un formulario en la página.

const TIPOS_INVERSION = ["S&P500", "Bonos", "Compra de USD"];
const CATEGORIAS = ["Comida", "Transporte", "Salud", "Gustos", "Hogar", "Inversiones", "Deporte", "Otro"];

function crearFormulario(contenedor, prefijo) {
  const id = nombre => `${prefijo}-${nombre}`;
  const hoy = new Date();

  contenedor.innerHTML = `
    <div class="monto-hero">
      <span class="monto-prefix">$</span>
      <input type="text" class="monto-input" id="${id("monto")}" placeholder="0" inputmode="numeric" autocomplete="off" aria-label="Monto">
    </div>
    <input class="desc-input" type="text" id="${id("descripcion")}" placeholder="Descripción" autocomplete="off" autocorrect="off" aria-label="Descripción">

    <div class="card">
      <div class="field">
        <div class="select-wrap">
          <select id="${id("categoria")}" class="unset" aria-label="Categoría">
            <option value="" disabled selected>Categoría</option>
            ${CATEGORIAS.map(c => `<option>${c}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="field hidden" id="${id("fieldTipoInversion")}">
        <div class="select-wrap">
          <select id="${id("tipoInversion")}" class="unset" aria-label="Tipo de inversión">
            <option value="" disabled selected>Tipo de inversión</option>
            ${TIPOS_INVERSION.map(t => `<option value="${t}">${escapar(t)}</option>`).join("")}
            <option value="Otros">Otros</option>
          </select>
        </div>
      </div>
      <div class="field hidden" id="${id("fieldInvOtros")}">
        <label for="${id("invOtros")}">Detalle</label>
        <input type="text" id="${id("invOtros")}" placeholder="Describí la inversión" autocomplete="off">
      </div>
    </div>

    <div class="card">
      <div class="chips">
        <button type="button" class="chip active" id="${id("chipCredito")}">Tarjeta de crédito</button>
        <button type="button" class="chip" id="${id("chipContado")}">Contado</button>
      </div>
      <div class="stepper-field" id="${id("fieldCuotas")}">
        <span class="stepper-label">Cuotas</span>
        <div class="stepper">
          <button type="button" class="stepper-btn" id="${id("cuotasMinus")}" aria-label="Menos cuotas" disabled>−</button>
          <span class="stepper-value" id="${id("cuotasDisplay")}">1</span>
          <button type="button" class="stepper-btn" id="${id("cuotasPlus")}" aria-label="Más cuotas">+</button>
        </div>
      </div>
      <div class="mes-cab">
        <span class="stepper-label">Mes de pago</span>
        <span class="valor" id="${id("mesElegido")}" aria-live="polite"></span>
      </div>
      <div class="selector-mes en-form" id="${id("mes")}"></div>
    </div>
  `;

  const el = nombre => document.getElementById(id(nombre));

  // Estado que no vive en un input
  let medio = "Crédito";
  let cuotas = 1;
  let minCuotas = 1;
  // El switch "Compartido con Iru" ya no está en pantalla: lo compartido se carga
  // en la planilla de compartidos. Se conserva el dato para que editar un gasto
  // viejo marcado como compartido no le quite la división por dos.
  let compartido = false;
  let cuotasBloqueadas = false;
  let mes = hoy.getMonth(); // de 0 a 11, como lo guarda el script
  let anio = hoy.getFullYear();

  let selector = null;
  let anioMin = hoy.getFullYear() - 1, anioMax = 2030;
  function montarMes() {
    const cont = document.createElement("div");
    cont.className = el("mes").className;
    cont.id = el("mes").id;
    el("mes").replaceWith(cont);
    selector = montarSelectorMes(cont, {
      mes: mes + 1, anio, anioMin, anioMax, enFlujo: true,
      alElegir: (m, a) => { mes = m - 1; anio = a; pintarMes(); }
    });
  }

  function pintarMes() { el("mesElegido").textContent = `${MESES[mes]} ${anio}`; }

  function pintarMedio() {
    el("chipCredito").classList.toggle("active", medio === "Crédito");
    el("chipContado").classList.toggle("active", medio === "Contado");
    el("fieldCuotas").classList.toggle("hidden", medio !== "Crédito");
  }

  function pintarCuotas() {
    el("cuotasDisplay").textContent = cuotas;
    el("cuotasMinus").disabled = cuotasBloqueadas || cuotas <= minCuotas;
    el("cuotasPlus").disabled = cuotasBloqueadas || cuotas >= 48;
    el("chipCredito").disabled = cuotasBloqueadas;
    el("chipContado").disabled = cuotasBloqueadas;
  }

  function pintarCategoria() {
    const cat = el("categoria");
    cat.classList.toggle("unset", cat.value === "");
    el("fieldTipoInversion").classList.toggle("hidden", cat.value !== "Inversiones");
    // En las inversiones el nombre es el tipo (o el detalle): no hace falta descripción
    el("descripcion").classList.toggle("hidden", cat.value === "Inversiones");
    const tipo = el("tipoInversion");
    tipo.classList.toggle("unset", tipo.value === "");
    el("fieldInvOtros").classList.toggle("hidden", cat.value !== "Inversiones" || tipo.value !== "Otros");
  }

  function formatearMonto(valor) {
    const raw = String(valor).replace(/\./g, "").replace(/[^0-9]/g, "");
    return raw.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  el("monto").addEventListener("input", e => { e.target.value = formatearMonto(e.target.value); });
  el("categoria").addEventListener("change", () => {
    el("tipoInversion").value = "";
    el("invOtros").value = "";
    pintarCategoria();
  });
  el("tipoInversion").addEventListener("change", pintarCategoria);
  el("chipCredito").addEventListener("click", () => { medio = "Crédito"; pintarMedio(); });
  el("chipContado").addEventListener("click", () => {
    medio = "Contado"; cuotas = 1;
    pintarMedio(); pintarCuotas();
  });
  el("cuotasMinus").addEventListener("click", () => { cuotas = Math.max(minCuotas, cuotas - 1); pintarCuotas(); });
  el("cuotasPlus").addEventListener("click", () => { cuotas = Math.min(48, cuotas + 1); pintarCuotas(); });

  function tipoInversionElegido() {
    if (el("categoria").value !== "Inversiones") return null;
    const tipo = el("tipoInversion").value;
    return tipo === "Otros" ? (el("invOtros").value.trim() || "Otros") : tipo;
  }

  const api = {
    // Datos tal como los espera el script
    getDatos() {
      const tipo = tipoInversionElegido();
      return {
        // El script pide descripción: en las inversiones va el tipo o el detalle
        descripcion: tipo !== null ? tipo : el("descripcion").value.trim(),
        montoTotal: parseInt(el("monto").value.replace(/\./g, "")) || 0,
        categoria: el("categoria").value,
        medioPago: medio,
        compartido: compartido ? "Si" : "No",
        mesResumen: mes,
        anioResumen: anio,
        cuotas: medio === "Crédito" ? cuotas : 1,
        tipoInversion: tipo
      };
    },

    // Devuelve el mensaje de error, o null si está todo bien
    validar() {
      const d = api.getDatos();
      if (!d.categoria) return "⚠️ Seleccioná una categoría";
      if (d.categoria === "Inversiones" && !el("tipoInversion").value) return "⚠️ Seleccioná el tipo de inversión";
      if (!d.descripcion) return "⚠️ Completá la descripción";
      if (!d.montoTotal || d.montoTotal <= 0) return "⚠️ Ingresá un monto válido";
      return null;
    },

    setDatos(d) {
      el("monto").value = formatearMonto(Math.round(d.montoTotal || 0));
      el("descripcion").value = d.descripcion || "";
      el("categoria").value = d.categoria || "";

      const tipo = d.tipoInversion || "";
      if (!tipo || TIPOS_INVERSION.includes(tipo)) {
        el("tipoInversion").value = tipo;
        el("invOtros").value = "";
      } else {
        el("tipoInversion").value = "Otros";
        el("invOtros").value = tipo === "Otros" ? "" : tipo;
      }

      medio = d.medioPago === "Contado" ? "Contado" : "Crédito";
      cuotas = medio === "Crédito" ? (d.cuotas || 1) : 1;
      compartido = d.compartido === "Si";
      mes = Number(d.mesResumen);
      anio = Number(d.anioResumen);
      // Si el año quedó fuera del selector, se amplía para no perderlo
      if (anio < anioMin || anio > anioMax) {
        anioMin = Math.min(anioMin, anio);
        anioMax = Math.max(anioMax, anio);
        montarMes();
      } else {
        selector.marcar(mes + 1, anio);
      }

      pintarMes(); pintarCategoria(); pintarMedio(); pintarCuotas();
    },

    // Limpia lo que se carga en cada gasto. Medio, mes y año quedan como estaban.
    reset() {
      el("monto").value = "";
      el("descripcion").value = "";
      el("categoria").value = "";
      el("tipoInversion").value = "";
      el("invOtros").value = "";
      cuotas = Math.max(1, minCuotas);
      compartido = false;
      pintarCategoria(); pintarCuotas();
    },

    // Para editar "solo esta cuota": no se puede cambiar el medio ni las cuotas
    bloquearCuotas(bloquear) {
      cuotasBloqueadas = bloquear;
      pintarCuotas();
    },

    // Para editar "esta y las siguientes": no se puede bajar de la cuota actual
    setMinCuotas(n) {
      minCuotas = n;
      pintarCuotas();
    }
  };

  montarMes(); pintarMes();
  pintarMedio(); pintarCuotas();

  return api;
}
