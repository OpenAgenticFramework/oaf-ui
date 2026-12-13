# Propuesta de sección nueva para `proposal/v1.md`

## 4.7 Diagrama del agente

**Para qué.** Hoy un agente solo se lee como formulario de 8 pestañas; solo los workflows tienen lienzo. El diagrama
responde de un vistazo a *qué lo inicia, qué es, qué puede tocar y qué entrega*. Se lee primero y se edita después. Es
la misma anatomía que el formulario, nunca un modelo distinto. Mockups: `screens/agent-diagram.html` (D1),
`builder.html?state=diagram-*` (D2) y `?state=run-trace` (D3).

**Dónde vive (sin 5.ª pestaña).**

| Lugar | Qué | Quién |
|---|---|---|
| **Editar** → conmutador *Formulario \| Diagrama* | el mismo borrador, el mismo autoguardado (§3.4). Se recuerda por persona | quien edita |
| **Usar** → *Conversación \| Cómo funciona* | diagrama de solo lectura | todos, también solo lectura |
| **Ejecución** → "Ver en el diagrama" | la ejecución sobre el diagrama | quien ve la ejecución |
| **Asistente** → panel *Agente* | el diagrama crece mientras el asistente trabaja | quien construye |

Por qué no es una pestaña: el diagrama no es una tarea nueva, es otra forma de leer Editar, Usar y una ejecución. Una
5.ª pestaña devolvería la saturación de D12. La vista de solo lectura en Usar cubre lo que una pestaña "Resumen" daría
a quien no puede editar: saber qué hace el agente sin que actúe sin preguntar (las aprobaciones son visibles para todos).

**Etapas y nodos (de izquierda a derecha, orden fijo).**

1. **Entradas:** Conversación · API (`startRun`) · webhook · horario (con zona horaria) · workflow que lo llama · MCP.
   Si el agente es un borrador, las entradas se ven, apagadas: "Se activa al publicar".
2. **Agente:** un nodo con nombre y cuatro filas: instrucciones (resumen + nº de reglas), modelo ("predeterminado
   (gpt-x)", nunca "None chosen"), memoria y límites (pasos, tiempo, gasto; "Los de Acme" si no tiene propios).
3. **Capacidades:** herramientas (de consulta o con efecto externo, y estas llevan **"Requiere aprobación"**),
   conexiones con su **cuenta** ("Correo de Acme · equipo@acme.com"), conocimiento (fuentes, estado, modo), agentes
   hijos (con la versión fijada).
4. **Salida:** formato (texto, estructurada con su esquema, archivos) y destino (responde a quien lo inicia, o un
   destino declarado).

Mismo lenguaje visual que el lienzo de workflows: el mosaico del tipo, el nombre, la línea del tipo y el estado dentro
del nodo, con los mismos iconos por tipo. Es más simple: sin puertos, sin arrastrar, sin zoom ni minimapa. El orden de
las etapas es el layout, así que no hay posiciones que guardar.

**Estados.** Publicado (por defecto) · **cambios sin publicar** (Nuevo / Cambiado / Quitado respecto a *Publicado vN*,
con leyenda en palabras y "Ver cambios") · **problema** (nodo en rojo, una frase y la acción que lo arregla: "Volver a
conectar") · **vacío** (agente nuevo: Conversación, el nodo Agente con sus valores por defecto y huecos "Añadir
herramienta…", y "descríbeselo al asistente") · **nodo seleccionado** (panel lateral con sus ajustes; se guarda solo, y
un cambio que quita una salvaguarda, como la aprobación de `email.send`, pide confirmación) · **solo lectura**.
El color nunca va solo: cada estado escribe su palabra.

**Creación por el asistente (§3.5).** El panel derecho del asistente se llama *Agente* y muestra *Diagrama | Probar
borrador*. Cada paso del asistente añade o cambia nodos, que aparecen marcados ("Añadiendo…", luego "Nuevo" con lo que
cambió: "5 reglas: …"). La prueba enciende la entrada usada. La aprobación de publicar está en el panel de aprobación de
siempre y nombra los nodos que publica, con enlaces a ellos. Con movimiento reducido, los nodos aparecen sin animación.

**Ejecución sobre el diagrama.** Desde la página de ejecución, "Ver en el diagrama" muestra la versión que corrió:
nodos usados con su número de paso, su estado (§2) y su duración. Los no usados quedan atenuados ("No se usó"). El
nodo que falló va en rojo con el **mensaje humano una sola vez** (§4.6). Al lado van el siguiente paso (Volver a
conectar · Reintentar con la misma entrada), los pasos en orden y "Ver detalles técnicos" (admin, o abierto en nivel
técnico). Sirve sobre todo para lo que no nace en la UI: horarios, API, webhooks y workflows (§4.1).

**Accesibilidad (§7).** El diagrama nunca es la única forma de leer o editar. "Ver como lista" muestra el mismo
contenido como cuatro listas con encabezado, navegables con teclado; en móvil (< 600 px) la lista es lo primero que se
ve, con un interruptor "Ver diagrama" que lo apila de arriba abajo sin desbordar. Cada nodo es un botón en orden de
lectura; los conectores son decorativos para el lector de pantalla, porque la estructura está en el orden de las
listas. Hay una región en vivo por vista, que anuncia solo los cambios de estado. Los conectores cumplen ≥ 3:1.

**Preguntas abiertas.**
1. ¿Se puede **editar directamente en el diagrama** (renombrar, reordenar herramientas) o basta con el panel lateral?
   Propuesta: solo el panel, por ahora.
2. **"Requiere aprobación"** (atributo de la herramienta) frente a **"Te necesita"** (estado de la ejecución): ¿se
   añade al glosario §2 o se usa "Pide aprobación"?
3. ¿Qué cuenta como **"efecto externo"** para marcar un nodo? Está ligado a la decisión abierta 8: ¿lo define el
   administrador por instalación?
4. ¿El diagrama de solo lectura en Usar se muestra también a quien **solo tiene permiso de uso**, o puede ocultar
   conexiones y cuentas?
5. ¿El conmutador Formulario | Diagrama se recuerda **por persona o por agente**? ¿Cuál es la vista por defecto para
   quien llega del asistente?
6. ¿La ejecución en el diagrama muestra **la versión que corrió** aunque ya no sea la publicada? Propuesta: sí, con un
   aviso "Esta ejecución usó v2".
