# Monoficina — PRD (v0.2)

**Qué es.** Un repo que cualquiera instala para montar una oficina de agentes con su propia IA. La IA principal hace de PM y reparte el trabajo entre especialistas, que se ven como monitos en una oficina en pixel art (estilo Gather).
**Qué no es.** No vende ni aloja IA. Prepara la carpeta del proyecto y abre la IA de la persona en una terminal visible; el trabajo, los permisos y el costo son de esa IA. Después solo observa.

**Usuario.** Persona o equipo pequeño que usa varios agentes (Claude Code, scripts propios, frameworks) y no sabe de un vistazo quién trabaja, quién está atorado y quién espera respuesta.

## Trabajos por resolver
1. "¿Qué están haciendo mis agentes ahora?" → oficina en vivo.
2. "¿Quién me necesita?" → el agente en espera camina a la recepción y levanta la mano; aparece en la lista "Te esperan".
3. "Quiero hacer X, ¿qué agentes y modelos conecto?" → recomendador + plantillas.
4. "¿Cómo los conecto?" → instrucciones copiables y detección de la primera señal.

## Bucle principal
`npm run dev` → `/instalar`: elegir IA → contar el proyecto → elegir al equipo → abrir la IA → el PM propone un plan → la persona aprueba → los especialistas entran a la oficina y trabajan. Quien ya tiene agentes los conecta a mano.

## Principios
- La persona decide: el equipo, el plan y los modelos. Los puestos cubren las áreas de una empresa según el proyecto.
- Gastar poco: modelo inicial más económico que suele bastar; se activa a cada especialista solo cuando hace falta.
- Verdad ante todo: cada movimiento representa un evento real. La demo siempre lleva el rótulo "Demo: datos simulados".
- Privacidad: nunca se envían ni guardan prompts, respuestas, código ni contenido de archivos. Solo metadatos (herramienta, nombre base de archivo, estado, tokens).
- Local primero: servidor en 127.0.0.1, sin peticiones a terceros.
- Nada de métricas, testimonios ni logos de clientes inventados.

## Fuera de alcance v0.1
Cuentas de usuario, cobro, despliegue multiusuario, control remoto de agentes.
