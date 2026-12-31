"""SDK de Monoficina para Python 3.9+, solo biblioteca estándar.

    import monitos

    agent = monitos.connect(token="mon_...", id="investigador", name="Investigador", role="researcher")
    agent.task_start()
    agent.tool_start("buscador", activity="researching")
    agent.tool_end("buscador", tokens={"input": 1200, "output": 300})
    agent.done()

No bloquea ni lanza errores: si Monoficina está cerrada, tu programa sigue igual.
Lo pendiente se envía al salir (espera máxima: 2 segundos).
Manda solo metadatos: nunca pongas prompts, respuestas ni secretos en `detail`.
"""
import atexit
import collections
import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

__all__ = ["connect", "Agent"]

_MAX_QUEUE = 500
_MAX_BATCH = 50
_MAX_ATTEMPTS = 4
_TIMEOUT = 2.0


def _text(value, limit):
    return None if value is None else str(value)[:limit]


def _number(value):
    try:
        return max(0, int(value))
    except (TypeError, ValueError, OverflowError):
        return 0


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):  # el token no debe viajar a otro sitio
        return None


class Agent:
    def __init__(self, url=None, token=None, id=None, name=None, role=None, model=None,
                 kind="python", parent_id=None, auto_offline=True):
        #: Último problema de envío, para diagnosticar; None si todo va bien.
        self.last_error = None
        self._queue = collections.deque()
        self._cond = threading.Condition()
        self._busy = False
        self._closing = False
        self._online = False
        self._auto_offline = auto_offline
        self._thread = None
        self._pid = os.getpid()
        self._token = None
        self.id = "agente-python"
        try:
            base = str(url or os.environ.get("MONITOS_URL") or "http://127.0.0.1:4321").rstrip("/")
            self._url = base + "/api/ingest"
            self._token = token or os.environ.get("MONITOS_TOKEN")
            self.id = _text(id or name or self.id, 128)
            info = {"id": self.id, "name": _text(name, 60), "role": _text(role, 40), "kind": _text(kind, 40),
                    "model": _text(model, 80), "parentId": _text(parent_id, 128)}
            self._info = {k: v for k, v in info.items() if v is not None}
            handlers = [_NoRedirect()]
            if urllib.parse.urlsplit(base).hostname in ("localhost", "127.0.0.1", "::1"):
                handlers.append(urllib.request.ProxyHandler({}))  # lo local no pasa por un proxy
            self._opener = urllib.request.build_opener(*handlers)
            if not self._token:
                self.last_error = ValueError("Falta el token de la oficina (token o MONITOS_TOKEN).")
                return
            atexit.register(self._at_exit)
            self._push("agent.online")
        except Exception as err:
            self._token = None
            self.last_error = err

    def task_start(self, detail=None, tokens=None):
        self._push("task.start", detail=detail, tokens=tokens)

    def thinking(self, detail=None, tokens=None):
        self._push("thinking", detail=detail, tokens=tokens)

    def tool_start(self, tool, activity=None, detail=None, tokens=None):
        """activity: coding | reading | researching | terminal | testing | writing | designing | planning"""
        self._push("tool.start", tool=tool, activity=activity, detail=detail, tokens=tokens)

    def tool_end(self, tool=None, detail=None, tokens=None):
        self._push("tool.end", tool=tool, detail=detail, tokens=tokens)

    def message(self, to=None, detail=None, tokens=None):
        """to: id del agente con quien habla"""
        self._push("message", to=to, detail=detail, tokens=tokens)

    def waiting(self, detail=None, tokens=None):
        """Necesita a una persona."""
        self._push("waiting", detail=detail, tokens=tokens)

    def error(self, detail=None, tokens=None):
        self._push("error", detail=detail, tokens=tokens)

    def done(self, detail=None, tokens=None):
        self._push("task.done", detail=detail, tokens=tokens)

    def offline(self):
        self._push("agent.offline")

    def flush(self, timeout=_TIMEOUT):
        """Espera a que salga lo pendiente o a que se agote el tiempo. Nunca lanza."""
        try:
            deadline = time.monotonic() + timeout
            with self._cond:
                while self._queue or self._busy:
                    left = deadline - time.monotonic()
                    if left <= 0:
                        return
                    self._cond.wait(left)
        except Exception as err:
            self.last_error = err

    def _push(self, type, tool=None, activity=None, detail=None, to=None, tokens=None):
        try:
            if not self._token:
                return
            event = {"agent": self._info, "type": type, "tool": _text(tool, 60), "activity": _text(activity, 40),
                     "detail": _text(detail, 120), "to": _text(to, 128), "ts": int(time.time() * 1000)}
            if isinstance(tokens, dict):
                event["tokens"] = {"input": _number(tokens.get("input")), "output": _number(tokens.get("output"))}
            if self._pid != os.getpid():  # tras un fork el hilo y sus candados no existen en el hijo
                self._pid = os.getpid()
                self._cond = threading.Condition()
                self._queue = collections.deque()
                self._busy = False
                self._thread = None
            with self._cond:
                self._queue.append([event, 0])
                if len(self._queue) > _MAX_QUEUE:
                    self._queue.popleft()
                self._online = type != "agent.offline"
                if self._thread is None or not self._thread.is_alive():
                    self._thread = threading.Thread(target=self._run, name="monitos", daemon=True)
                    self._thread.start()
                self._cond.notify_all()
        except Exception as err:
            self.last_error = err

    def _run(self):
        while True:
            with self._cond:
                while not self._queue:
                    self._cond.wait()
                batch = [self._queue.popleft() for _ in range(min(len(self._queue), _MAX_BATCH))]
                self._busy = True
            retry = self._post([event for event, _ in batch])
            with self._cond:
                if retry:
                    for item in batch:
                        item[1] += 1
                    self._queue.extendleft(reversed([item for item in batch if item[1] < _MAX_ATTEMPTS]))
                self._busy = False
                self._cond.notify_all()
                if retry:
                    pause = 0.1 if self._closing else 0.5 * 2 ** batch[0][1]
                    self._cond.wait_for(lambda: self._closing, pause)

    def _post(self, events):
        """Devuelve True si conviene reintentar."""
        try:
            request = urllib.request.Request(self._url, data=json.dumps(events).encode("utf-8"), method="POST", headers={
                "Authorization": "Bearer " + self._token, "Content-Type": "application/json"})
            with self._opener.open(request, timeout=_TIMEOUT) as response:
                response.read()
            self.last_error = None
            return False
        except urllib.error.HTTPError as err:
            self.last_error = err
            err.close()
            return err.code == 429 or err.code >= 500
        except Exception as err:
            self.last_error = err
            return True

    def _at_exit(self):
        if self._pid != os.getpid():
            return  # un hijo creado con fork no habla por el agente del padre
        if self._online and self._auto_offline:
            self.offline()
        with self._cond:
            self._closing = True
            self._cond.notify_all()
        self.flush(_TIMEOUT)


def connect(url=None, token=None, id=None, name=None, role=None, model=None, **options):
    """Conecta un agente. Usa MONITOS_URL y MONITOS_TOKEN si no pasas url o token."""
    try:
        return Agent(url=url, token=token, id=id, name=name, role=role, model=model, **options)
    except TypeError as err:  # opción desconocida: se ignora en vez de romper tu programa
        agent = Agent(url=url, token=token, id=id, name=name, role=role, model=model)
        agent.last_error = err
        return agent
