# Marketing de Monoficina (v0.2)

Borradores internos. Nada de esto se ha publicado.

## Posicionamiento

Para personas que quieren sacar adelante un proyecto con su propia IA, sepan programar o no, Monoficina arma al equipo, deja que su IA lo dirija como PM y lo muestra en una oficina en pixel art donde se ve de un vistazo quién trabaja, quién se atoró y quién espera respuesta. A diferencia de una terminal por agente o un panel de registros, el estado se lee por el lugar: cada monito camina a donde corresponde a lo que está haciendo.

**Categoría:** oficina visual para tu propia IA. No incluye ni vende agentes o modelos.

**Frase de una línea:** Cuenta tu proyecto, elige al equipo y mira a tu IA dirigirlo en una oficina de monitos.

## Público

| Segmento | Su problema | Qué mostrarle primero |
|---|---|---|
| Quien programa con Claude Code en varias sesiones | Descubre tarde que una sesión llevaba rato esperando permiso | Un monito en recepción con la mano alzada |
| Quien tiene scripts o agentes propios en Node o Python | Solo ve registros sueltos | El primer evento HTTP y el monito entrando por la puerta |
| Quien tiene una idea y no sabe programar | No sabe qué pedirle a su IA ni cómo organizarla | El instalador: cuatro pasos hasta ver el plan del PM |

No es para: quien busca que le vendan o alojen agentes, controlarlos a distancia o auditar qué escribieron.

## Mensajes

1. **Míralos trabajar.** La oficina muestra qué hace cada agente ahora mismo. Prueba: cada cambio de lugar sale de un evento real.
2. **Sabe quién te necesita.** El agente que espera va a recepción y levanta la mano.
3. **Arma el equipo según el proyecto.** Plantillas con roles, agentes y modelos sugeridos, y la razón de cada uno.
4. **Con tu propia IA.** Usa tu cuenta, corre en tu equipo y sugiere modelos económicos. La oficina recibe metadatos, nunca conversaciones ni código.

**Límites que siempre decimos:** no incluye agentes ni modelos. Claude Code tiene conector directo; lo demás se conecta con el SDK de Node o Python, o por HTTP. La demo usa datos simulados y lo dice.

**No decir:** "compatible con todo", "en segundos", "seguro al 100 %", cifras de usuarios o de ahorro, ni logos de terceros como si fueran clientes o socios.

**Tono:** claro, con humor ligero y de tú. El chiste lo pone la oficina; el texto explica.

## Nombre

**Monoficina** (mono + oficina) dice de qué trata y conserva a los monitos como personajes. Reemplaza a "Monitos", que ya es marca registrada para software de monitoreo (FREICON, registro internacional 1380477).

Revisado el 2026-12-31: sin resultados en TMview, GitHub ni npm; `.com`, `.app` y `.dev` sin registrar. Falta:
- Que un abogado confirme la marca en Colombia y en los países donde se quiera crecer.
- Revisar los usuarios en redes.
- Comprobar con varias personas que se entiende y se escribe bien al oírlo.

**No decir** que es la primera ni la única oficina de agentes en pixel art: hay varios proyectos parecidos. Lo que destaca: está en español, trae instalador guiado y arma el equipo según el proyecto.

## Lanzamiento en 4 semanas

Antes de empezar: verificar nombre y dominio, definir la licencia y dónde se descarga, y probar la instalación en un equipo limpio. Sustituir `[enlace]` en todos los textos.

### Semana 1: probar con pocas personas

Objetivo: que 8 a 10 personas conecten un agente real sin ayuda. Pedir que compartan pantalla y anotar dónde se detienen.

**Mensaje directo**
> Hola, [nombre]. Hice Monoficina: una oficina en pixel art donde ves trabajar a los agentes que ya usas. Corre en tu equipo y solo recibe metadatos. ¿Me regalas 20 minutos para ver cómo lo conectas? No te voy a explicar nada, quiero ver dónde se traba.

**Preguntas al terminar**
> 1. ¿Qué crees que hace Monoficina? 2. ¿Qué estaba haciendo cada monito? 3. ¿Qué te dio desconfianza? 4. ¿Lo dejarías abierto mañana? ¿Por qué?

### Semana 2: mostrar cómo se hace

Objetivo: corregir los tres tropiezos más repetidos y publicar avances.

**Publicación 1, el problema (LinkedIn o X)**
> Tenía cuatro agentes trabajando y uno llevaba rato esperando que le diera permiso. No me enteré.
>
> Así que les puse una oficina. Cuando un agente me necesita, camina a recepción y levanta la mano.
>
> Se llama Monoficina. Pronto lo comparto.

*(Publicar la primera frase solo si es cierta para quien firma; si no, empezar en "Les puse una oficina a mis agentes".)*

**Publicación 2, el detalle (con un clip de 10 s)**
> En Monoficina, el lugar es el estado:
>
> Biblioteca: está leyendo o investigando.
> Cuarto de servidores: usa la terminal o corre pruebas.
> Cafetería: terminó y está libre.
> Escritorio con humo: algo falló.
>
> Cada cambio de lugar sale de un evento real del agente.

### Semana 3: lanzar

Objetivo: que quien llegue vea la demo y conecte su primer agente. Lanzar martes o miércoles y reservar el día para responder.

**Publicación de lanzamiento**
> Ya puedes ver trabajar a tus agentes de IA como monitos en una oficina.
>
> Conectas los que ya tienes. Claude Code tiene conector directo; los demás, con Node, Python o una petición HTTP.
>
> Corre en tu equipo. No recibe prompts, respuestas ni código.
>
> Si aún no sabes qué agentes usar, dile qué proyecto tienes y te propone un equipo.
>
> [enlace]

**Comunidades técnicas**
> Título: Monoficina: una oficina en pixel art para ver qué hacen tus agentes de IA
>
> Hice un monitor local para agentes. Cada agente es un personaje y su lugar en la oficina indica su estado: escritorio, biblioteca, servidores, recepción si espera respuesta.
>
> Es Node sin dependencias, con Canvas 2D y eventos por SSE. Escucha en 127.0.0.1. Recibe metadatos (herramienta, nombre base del archivo, estado, tokens) y no controla a los agentes.
>
> Limitaciones: es la versión 0.1, solo Claude Code tiene conector directo y no hay cuentas ni modo multiusuario.
>
> Me interesa saber qué agente conectarían primero y qué dato les falta ver. [enlace]

**Correo**
> Asunto: Tu oficina de agentes está lista
>
> Hola, [nombre]:
>
> Monoficina ya está disponible. Conecta un agente y lo verás entrar por la puerta y sentarse en su escritorio.
>
> Para empezar, elige una plantilla o abre la demo: [enlace]
>
> Si algo no funciona, responde a este correo con el paso en el que te quedaste.

### Semana 4: enseñar usos concretos

Objetivo: convertir las dudas reales en guías y decidir qué sigue.

**Publicación, plantilla**
> ¿Qué agentes necesitas para [tipo de proyecto]?
>
> Monoficina propone un equipo: los roles, qué modelo le va a cada uno y por qué. Marca cuáles son esenciales, para que no conectes de más.
>
> [enlace a la plantilla]

**Publicación, cierre del mes**
> Un mes de Monoficina. Lo que más nos pidieron: [1], [2] y [3].
>
> Empezamos por [1], porque [razón]. [2] tendrá que esperar.
>
> ¿Qué cambiarías tú?

## Guion del video demo (45 s)

Grabar la oficina real de la aplicación. Si se usa la demo, el rótulo "Demo: datos simulados" debe verse todo el tiempo. Subtítulos incrustados; se entiende sin sonido.

| Tiempo | Imagen | Voz |
|---|---|---|
| 0–5 s | Cuatro terminales abiertas, texto corriendo | "Tienes varios agentes trabajando. ¿Qué está haciendo cada uno?" |
| 5–10 s | Corte a la oficina completa; los monitos caminan | "Míralos. Esta es su oficina." |
| 10–19 s | Acercamiento a biblioteca, escritorios y cuarto de servidores | "Uno lee en la biblioteca. Otra escribe código en su escritorio. Alguien corre pruebas en servidores." |
| 19–26 s | Un monito camina a recepción y levanta la mano | "Y si alguien te necesita, va a recepción y levanta la mano." |
| 26–34 s | Se escribe un proyecto; aparecen escritorios vacíos con etiquetas | "¿No sabes qué agentes usar? Cuéntale tu proyecto y te propone el equipo." |
| 34–40 s | Se conecta un agente; el monito entra y se sienta | "Usa la IA que ya tienes, desde tu equipo." |
| 40–45 s | Oficina completa, nombre y enlace | "Monoficina. Ve trabajar a tus agentes." |

## Métricas

Monoficina no envía telemetría. Medimos solo lo que se obtiene fuera de la aplicación o lo que alguien decide contarnos.

| Pregunta | Medida | De dónde sale |
|---|---|---|
| ¿Se entiende? | Personas que explican bien qué es tras ver la portada | Sesiones de prueba |
| ¿Se logra conectar? | Personas que ven su primer monito real sin ayuda, y minutos que tardan | Sesiones de prueba, con permiso |
| ¿Se queda? | Personas que lo siguen abriendo a los 7 días | Pregunta directa a quien participó |
| ¿Interesa? | Visitas y descargas totales | Conteo agregado del alojamiento, sin cookies ni identificadores |
| ¿Qué falta? | Temas repetidos | Correos, comentarios y reportes públicos |

**Metas de la semana 1** (son objetivos, no resultados): 8 de 10 personas explican qué es; 6 de 10 conectan un agente sin ayuda.

**No recopilar:** nombres de agentes, oficinas, archivos o proyectos; eventos; direcciones IP guardadas; huellas del navegador. Si algún día hubiera telemetría, tendría que ser opcional, estar apagada de inicio y mostrar el envío exacto antes de activarla.
