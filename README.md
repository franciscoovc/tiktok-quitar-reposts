# TikTok – Quitar reposts

Script de consola para quitar en masa los **reposts** de tu perfil de TikTok desde el navegador.

**Página con el código listo para copiar y bookmarklet:** https://franciscoovc.github.io/tiktok-quitar-reposts/

Basado en ideas de [tiktok-unrepost](https://github.com/bkovalev841-source/tiktok-unrepost). Versión para Instagram: [instagram-quitar-compartidos](https://github.com/franciscoovc/instagram-quitar-compartidos).

> ⚠️ No está afiliado a TikTok ni a ByteDance. Automatizar acciones va contra sus términos y puede causar bloqueos temporales. Úsalo bajo tu propio riesgo.

## Cómo funciona

- **Lista:** pide tus reposts a `/api/repost/item_list/`. Si no puede, baja por la pestaña Reposts y los junta de la página (videos y fotos).
- **Quitar:** manda la misma petición que usa tiktok.com al quitar un repost a mano (`POST /tiktok/v1/upvote/delete?item_id=…`), sin firma y con los mismos parámetros que tu navegador ya usa (región, idioma, `device_id`…), copiados de una petición real de la página.
- **Comprobación real:** solo marca un repost como "quitado" cuando TikTok responde `delete_result.delete_video_status = 1`. Si TikTok responde OK pero no quita 3 seguidos, se detiene solo.
- **Progreso guardado:** la lista y el estado de cada repost se guardan en tu navegador (`localStorage`). Si se detiene, vuelves a pegar el script y presionas **Continuar**.

### ¿Por qué no basta con revisar `status_code`?

TikTok puede responder `status_code: 0` ("OK") aunque no haya quitado nada. Otros scripts solo revisan eso y marcan cientos de reposts como quitados sin que cambie nada. Este revisa `delete_video_status`.

## Uso

1. Inicia sesión en TikTok desde la computadora y entra a tu perfil → pestaña **Reposts**.
2. Abre la consola del navegador (`Ctrl+Shift+J` en Windows/Linux, `Cmd+Opt+J` en Mac).
3. Copia todo el contenido de [`tiktok-quitar-reposts.js`](tiktok-quitar-reposts.js), pégalo y presiona Enter.
4. **1 · Escanear**.
5. **3 · Quitar seleccionados**: prueba primero con 2 o 3 (usa *Desmarcar* y marca solo esos), recarga para revisar y luego usa *Marcar todo*.

### Mientras corre

- No recargues ni cierres la pestaña, y déjala visible: los navegadores frenan los scripts de pestañas en segundo plano.
- Si TikTok te limita o tu sesión expira, el script se detiene y guarda tu progreso.
- **Borrar guardado** limpia la lista del navegador (no toca tu cuenta).

## Configuración

Al inicio del archivo, en `CFG`:

| Opción | Por defecto | Qué hace |
|---|---|---|
| `delayEntre` | `3000` ms | Espera entre cada repost (+0–50 % aleatorio) |
| `pausaCada` | `25` | Cada cuántos quitados hace una pausa larga |
| `pausaLarga` | `60000` ms | Duración de la pausa larga |
| `fallosSeguidos` | `3` | Cuántos "OK pero no quitó" seguidos antes de detenerse |

## Si algo falla

Los errores aparecen en la consola con la etiqueta `[TQR]`, incluida la respuesta completa de TikTok.

> 🔒 Nunca compartas capturas de la pestaña Network con cookies visibles (`sessionid`, `sid_tt`…): con ellas se puede entrar a tu cuenta.

## Licencia

[MIT](LICENSE)
