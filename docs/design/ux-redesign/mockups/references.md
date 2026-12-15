# Referencias del rediseño: qué tomamos y qué no

Fuentes: documentación y material público (sin iniciar sesión), revisado el 13-12-2026. Microsoft Foundry: guía
"Navigate from classic" y módulo "Create an AI agent in the Foundry portal" (learn.microsoft.com). Globant
Enterprise AI: guías públicas del Lab ("GEAI Lab user guide", "Cómo crear un agente", "Panel de agentes",
"Flow builder") en training.genexus.com y páginas de producto en globant.com. Las pantallas no usan nombres,
logos ni recursos de marca de ninguna de las dos.

## Microsoft Foundry (portal nuevo, agentes y área de prueba)

- **Navegación:** pocas secciones arriba (crear, operar, descubrir…), y cada sección tiene su propio panel
  izquierdo plegable. Lo que importa está a un clic y el contenido ocupa el resto.
- **Área de prueba del agente:** la configuración (instrucciones, modelo, herramientas, conocimiento) va a un lado
  y la conversación de prueba al otro, en la misma vista. Se prueba sin publicar.
- **Densidad:** media y uniforme. Las listas son tablas de una línea por fila, con dueño, fecha y estado.

**Tomamos:** el panel izquierdo plegable a iconos, con la preferencia recordada. También configuración y prueba
lado a lado (ya decidido: "Probar borrador", §3.3), listas de una línea por agente con autor y actividad, y probar
el borrador antes de publicar.
**No tomamos:** la barra superior global con selector de proyecto, recursos y suscripción, porque OAF es una sola
instalación y la organización ya va en el cajón. Tampoco tomamos varias navegaciones izquierdas distintas por
sección (aquí hay un solo cajón), ni el vocabulario de nube (despliegues, recursos, endpoints) en la interfaz
general (queda en "Detalles técnicos").

## Globant Enterprise AI (Lab y Console)

- **Dos espacios:** el Lab es para quien crea (agentes, procesos, flujos) y la Console para administración
  (seguridad, costes, uso). Cada perfil ve primero lo suyo.
- **Crear conversando:** un asistente construye el agente a partir de una descripción. La definición resultante se
  puede ver y probar en la plataforma.
- **Panel de agentes:** tarjetas o filas con nombre, estado y acceso directo a configurar o probar.
- **Editor de flujos:** el flujo se construye sobre un lienzo que es el centro de la vista (sin verificar el detalle
  de su navegación: la guía pública está desactualizada).

**Tomamos:** crear con el asistente como entrada principal (ya en §3.1 y §3.5) y el lienzo del diagrama o flujo a
pantalla completa sin barra lateral (modo `immersive`, con un botón flotante para volver al menú). También
separamos el uso diario de la administración: Configuración queda abajo en el cajón, no en la navegación principal.
**No tomamos:** dos aplicaciones separadas para crear y administrar (OAF es una sola interfaz con permisos por
rol), la definición del agente en JSON como vista principal (solo en "Detalles técnicos"), ni las tarjetas grandes
en la lista de agentes, que tienen menos densidad que una fila por agente.

## Decisiones que salen de aquí

1. Sin barra superior. El cajón tiene tres modos: expandido, carril de iconos con tooltip u oculto (inmersivo).
   Por debajo de 1024 px es un cajón superpuesto con un solo botón flotante.
2. Todo lo global vive en el cajón: marca e instancia, búsqueda ⌘K, Te necesita con su número, ayuda,
   configuración, cuenta (tema y nivel técnico).
3. La vista principal de cada pantalla ocupa el espacio. Las vistas de un solo componente (diagrama) son
   inmersivas.
4. Las listas muestran una fila por elemento, con autor ("Tú") y el filtro Todos · Míos.
