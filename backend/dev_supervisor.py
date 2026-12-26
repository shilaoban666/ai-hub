"""Local development supervisor for AI Hub (backend + frontend).

Runs uvicorn as a child process and restarts it, without anyone touching a terminal, when:
- a backend .py file or the project .env changes, or
- the file .local-launch/restart.request is created or touched.

Keeps the Vite dev server (frontend, port 15173) running: starts it when nothing listens
on that port, restarts it if it exits, and restarts it on .local-launch/restart-frontend.request.
A dev server that someone started by hand is left alone. Its output goes to frontend.local.log.

Keeps Redis (the streaming chat cache, Docker container aihub-redis on port 6379) up:
when nothing listens on 6379 it runs `docker start aihub-redis`, first opening Docker Desktop
if the Docker engine is not running. Checked at start and then about once a minute.

When this file itself changes, the supervisor stops its children and relaunches itself,
so updates to the supervisor take effect without anyone restarting it.

It also runs a small, fixed allowlist of maintenance actions on request (never arbitrary commands):
- .local-launch/build-runtime.request  -> docker build -t aihub/claude-runtime:latest backend/runtime_images/claude
- .local-launch/check-docker.request   -> docker version / docker image inspect aihub/claude-runtime:latest
Each action writes <name>.log and <name>.done (exit code) next to the request file.

State is written to .local-launch/supervisor.json. Start it with restart-aihub.bat.
"""

from __future__ import annotations

import json
import os
import signal
import socket
import subprocess
import sys
import threading
import time
from datetime import datetime
from pathlib import Path

BACKEND = Path(__file__).resolve().parent
ROOT = BACKEND.parent
CONTROL = ROOT / ".local-launch"
LOG = ROOT / "backend.local.log"
FRONTEND = ROOT / "frontend"
FRONTEND_LOG = ROOT / "frontend.local.log"
FRONTEND_PORT = 15173
REDIS_PORT = 6379
REDIS_CONTAINER = "aihub-redis"
DOCKER_DESKTOP = Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Docker" / "Docker" / "Docker Desktop.exe"
ENV_FILE = ROOT / ".env"
HOST, PORT = "127.0.0.1", "15174"
WATCH_DIRS = [BACKEND, BACKEND / "sandbox", BACKEND / "runtimes", BACKEND / "agent_hooks"]
IMAGE = "aihub/claude-runtime:latest"
ACTIONS = {
    "build-runtime": [["docker", "build", "-t", IMAGE, str(BACKEND / "runtime_images" / "claude")]],
    "check-docker": [["docker", "version", "--format", "client {{.Client.Version}} / server {{.Server.Version}}"],
                     ["docker", "image", "inspect", IMAGE, "--format", "{{.Id}} {{.Created}}"]],
}
IS_WINDOWS = os.name == "nt"
log_lock = threading.Lock()


def now() -> str:
    return datetime.now().strftime("%H:%M:%S")


def emit(line: str, log: Path = LOG) -> None:
    print(line, flush=True)
    with log_lock:
        if log.exists() and log.stat().st_size > 5 * 1024 * 1024:
            log.write_text("", encoding="utf-8")
        with log.open("a", encoding="utf-8") as fh:
            fh.write(line + "\n")


def port_listening(port: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.5):
            return True
    except OSError:
        return False


def stop_tree(proc: "subprocess.Popen | None") -> None:
    if not proc or proc.poll() is not None:
        return
    if IS_WINDOWS:
        subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True)
    else:
        os.killpg(proc.pid, signal.SIGTERM)
    try:
        proc.wait(timeout=15)
    except subprocess.TimeoutExpired:
        proc.kill()


def watch_signature() -> tuple:
    stamps = []
    for folder in WATCH_DIRS:
        if not folder.is_dir():
            continue
        for path in folder.glob("*.py"):
            if path.name.startswith("test_") or path.name == Path(__file__).name:
                continue
            try:
                stamps.append((str(path), path.stat().st_mtime_ns))
            except OSError:
                pass
    try:
        stamps.append((str(ENV_FILE), ENV_FILE.stat().st_mtime_ns))
    except OSError:
        pass
    return tuple(sorted(stamps))


class Backend:
    def __init__(self) -> None:
        self.proc: subprocess.Popen | None = None
        self.started_at: str | None = None
        self.restarts = 0
        self.last_reason = "initial start"

    def start(self) -> None:
        env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1"}
        flags = subprocess.CREATE_NEW_PROCESS_GROUP if IS_WINDOWS else 0
        self.proc = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "main:app", "--host", HOST, "--port", PORT],
            cwd=BACKEND, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, encoding="utf-8", errors="replace", creationflags=flags,
            start_new_session=not IS_WINDOWS,
        )
        self.started_at = datetime.now().isoformat(timespec="seconds")
        threading.Thread(target=self._pump, args=(self.proc,), daemon=True).start()
        emit(f"[supervisor {now()}] backend started (pid {self.proc.pid}): {self.last_reason}")

    @staticmethod
    def _pump(proc: subprocess.Popen) -> None:
        assert proc.stdout is not None
        for line in proc.stdout:
            emit(line.rstrip("\n"))

    def stop(self) -> None:
        stop_tree(self.proc)

    def restart(self, reason: str) -> None:
        self.last_reason = reason
        self.restarts += 1
        emit(f"[supervisor {now()}] restarting backend: {reason}")
        self.stop()
        time.sleep(1.5)
        self.start()


class Frontend:
    """The Vite dev server. Only a server this supervisor started is ever stopped."""

    def __init__(self) -> None:
        self.proc: subprocess.Popen | None = None
        self.started_at: str | None = None
        self.restarts = 0
        self.down_since: float | None = None

    @property
    def ours(self) -> bool:
        return bool(self.proc and self.proc.poll() is None)

    def start(self, reason: str) -> None:
        if not (FRONTEND / "package.json").exists():
            return
        env = {**os.environ, "NO_COLOR": "1", "FORCE_COLOR": "0", "BROWSER": "none"}
        command = ["cmd", "/c", "npm", "run", "dev"] if IS_WINDOWS else ["npm", "run", "dev"]
        flags = subprocess.CREATE_NEW_PROCESS_GROUP if IS_WINDOWS else 0
        try:
            self.proc = subprocess.Popen(
                command, cwd=FRONTEND, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                stdin=subprocess.DEVNULL, text=True, encoding="utf-8", errors="replace",
                creationflags=flags, start_new_session=not IS_WINDOWS,
            )
        except FileNotFoundError as exc:
            emit(f"[supervisor {now()}] cannot start frontend: {exc}")
            self.proc = None
            return
        self.started_at = datetime.now().isoformat(timespec="seconds")
        threading.Thread(target=self._pump, args=(self.proc,), daemon=True).start()
        emit(f"[supervisor {now()}] frontend started (pid {self.proc.pid}): {reason}")

    @staticmethod
    def _pump(proc: subprocess.Popen) -> None:
        assert proc.stdout is not None
        for line in proc.stdout:
            emit(line.rstrip("\n"), FRONTEND_LOG)

    def stop(self) -> None:
        stop_tree(self.proc)

    def restart(self, reason: str) -> None:
        self.restarts += 1
        emit(f"[supervisor {now()}] restarting frontend: {reason}")
        self.stop()
        time.sleep(1.5)
        self.start(reason)

    def tick(self) -> None:
        """Start the dev server when nothing serves the port for a few seconds."""
        if self.ours or port_listening(FRONTEND_PORT):
            self.down_since = None
            return
        if self.down_since is None:
            self.down_since = time.time()
            return
        if time.time() - self.down_since >= 5:
            self.down_since = None
            reason = "frontend exited" if self.proc else "nothing listening on port 15173"
            if self.proc:
                self.restarts += 1
            self.start(reason)

    def state(self) -> dict:
        return {
            "frontend_pid": self.proc.pid if self.ours else None,
            "frontend_managed": self.ours,
            "frontend_listening": port_listening(FRONTEND_PORT),
            "frontend_started_at": self.started_at,
            "frontend_restarts": self.restarts,
        }


class Redis:
    """Starts the aihub-redis container when nothing serves port 6379."""

    def __init__(self) -> None:
        self.status = "unknown"
        self.last_check = 0.0
        self.busy = False

    @staticmethod
    def _docker(*args: str, timeout: int = 60) -> tuple[int, str]:
        try:
            proc = subprocess.run(["docker", *args], capture_output=True, text=True,
                                  encoding="utf-8", errors="replace", timeout=timeout, cwd=ROOT)
            return proc.returncode, (proc.stdout + proc.stderr).strip()
        except FileNotFoundError:
            return 127, "docker command not found"
        except subprocess.TimeoutExpired:
            return 124, f"docker {' '.join(args)} timed out"

    def _engine_ready(self) -> bool:
        return self._docker("info", "--format", "{{.ServerVersion}}", timeout=20)[0] == 0

    def _ensure(self) -> None:
        try:
            if port_listening(REDIS_PORT):
                self.status = "running"
                return
            if not self._engine_ready():
                if IS_WINDOWS and DOCKER_DESKTOP.exists():
                    emit(f"[supervisor {now()}] Redis is down and the Docker engine is not running; opening Docker Desktop")
                    subprocess.Popen([str(DOCKER_DESKTOP)], cwd=DOCKER_DESKTOP.parent)
                    deadline = time.time() + 120
                    while time.time() < deadline and not self._engine_ready():
                        time.sleep(5)
                if not self._engine_ready():
                    self.status = "docker engine not running"
                    emit(f"[supervisor {now()}] Redis is down: the Docker engine is not running. Open Docker Desktop; the supervisor will start {REDIS_CONTAINER} once it is up")
                    return
            code, out = self._docker("start", REDIS_CONTAINER)
            if code != 0:
                self.status = f"docker start failed: {out[:200]}"
                emit(f"[supervisor {now()}] could not start {REDIS_CONTAINER}: {out[:300]}")
                return
            for _ in range(20):
                if port_listening(REDIS_PORT):
                    self.status = "running"
                    emit(f"[supervisor {now()}] started {REDIS_CONTAINER}; Redis is listening on {REDIS_PORT}")
                    return
                time.sleep(1)
            self.status = "container started but port 6379 not reachable"
            emit(f"[supervisor {now()}] {REDIS_CONTAINER} started but port {REDIS_PORT} is not reachable yet")
        finally:
            self.last_check = time.time()
            self.busy = False

    def tick(self, force: bool = False) -> None:
        if self.busy or (not force and time.time() - self.last_check < 60):
            return
        self.busy = True
        threading.Thread(target=self._ensure, daemon=True).start()


def self_signature() -> int:
    try:
        return Path(__file__).stat().st_mtime_ns
    except OSError:
        return 0


def relaunch_self(backend: "Backend", frontend: Frontend) -> None:
    emit(f"[supervisor {now()}] supervisor code changed; relaunching")
    backend.stop()
    frontend.stop()
    time.sleep(1.5)
    subprocess.Popen([sys.executable, str(Path(__file__).resolve())], cwd=BACKEND)
    os._exit(0)


def run_action(name: str) -> None:
    log_path = CONTROL / f"{name}.log"
    done_path = CONTROL / f"{name}.done"
    done_path.unlink(missing_ok=True)
    code = 0
    with log_path.open("w", encoding="utf-8") as fh:
        for command in ACTIONS[name]:
            fh.write(f"$ {' '.join(command)}\n")
            fh.flush()
            try:
                proc = subprocess.run(command, stdout=fh, stderr=subprocess.STDOUT, cwd=ROOT)
                code = proc.returncode
            except FileNotFoundError as exc:
                fh.write(f"command not found: {exc}\n")
                code = 127
            fh.write(f"[exit {code}]\n")
            fh.flush()
            if code != 0:
                break
    done_path.write_text(str(code), encoding="utf-8")
    emit(f"[supervisor {now()}] action {name} finished with exit code {code}")


def write_state(backend: Backend, frontend: Frontend, redis_keeper: "Redis", running_actions: set) -> None:
    state = {
        "supervisor_pid": os.getpid(),
        "backend_pid": backend.proc.pid if backend.proc else None,
        "backend_alive": bool(backend.proc and backend.proc.poll() is None),
        "backend_started_at": backend.started_at,
        "restarts": backend.restarts,
        "last_reason": backend.last_reason,
        "running_actions": sorted(running_actions),
        **frontend.state(),
        "redis": redis_keeper.status,
        "heartbeat": datetime.now().isoformat(timespec="seconds"),
    }
    (CONTROL / "supervisor.json").write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")


def main() -> None:
    CONTROL.mkdir(exist_ok=True)
    for stale in CONTROL.glob("*.request"):
        stale.unlink(missing_ok=True)
    redis_keeper = Redis()
    if not port_listening(REDIS_PORT):
        # Start Redis before the backend so its startup check sees it; never block for long.
        redis_keeper.tick(force=True)
        for _ in range(30):
            if port_listening(REDIS_PORT) or not redis_keeper.busy:
                break
            time.sleep(1)
    backend = Backend()
    backend.start()
    frontend = Frontend()
    if not port_listening(FRONTEND_PORT):
        frontend.start("initial start")
    own = self_signature()
    signature = watch_signature()
    pending_since = None
    running: set = set()
    emit(f"[supervisor {now()}] watching backend/*.py and .env, keeping the frontend on port {FRONTEND_PORT}; control folder {CONTROL}")
    try:
        while True:
            time.sleep(1)
            changed_self = self_signature()
            # 0 means the file is missing, e.g. a git checkout of a branch without it: keep running.
            if changed_self and changed_self != own:
                time.sleep(1)  # let the editor finish writing
                relaunch_self(backend, frontend)
            front_request = CONTROL / "restart-frontend.request"
            if front_request.exists():
                front_request.unlink(missing_ok=True)
                if frontend.ours or not port_listening(FRONTEND_PORT):
                    frontend.restart("restart requested")
                else:
                    emit(f"[supervisor {now()}] frontend restart requested, but port {FRONTEND_PORT} is served by a process this supervisor did not start; left alone")
            frontend.tick()
            redis_keeper.tick()
            request = CONTROL / "restart.request"
            if request.exists():
                request.unlink(missing_ok=True)
                backend.restart("restart requested")
                signature = watch_signature()
            current = watch_signature()
            if current != signature:
                # Wait until edits settle so a multi-file change restarts once.
                if pending_since is None:
                    pending_since = time.time()
                elif time.time() - pending_since >= 2:
                    changed = {p for p, _ in set(current) ^ set(signature)}
                    names = ", ".join(sorted(Path(p).name for p in changed))[:200]
                    backend.restart(f"files changed: {names}")
                    signature, pending_since = watch_signature(), None
            else:
                pending_since = None
            for name in ACTIONS:
                req = CONTROL / f"{name}.request"
                if req.exists() and name not in running:
                    req.unlink(missing_ok=True)
                    running.add(name)
                    emit(f"[supervisor {now()}] running action {name}")
                    threading.Thread(target=lambda n=name: (run_action(n), running.discard(n)), daemon=True).start()
            if backend.proc and backend.proc.poll() is not None and not request.exists():
                emit(f"[supervisor {now()}] backend exited with code {backend.proc.returncode}; restarting in 5s")
                time.sleep(5)
                backend.restart(f"backend exited with code {backend.proc.returncode}")
            write_state(backend, frontend, redis_keeper, running)
    except KeyboardInterrupt:
        emit(f"[supervisor {now()}] stopping")
        backend.stop()
        frontend.stop()


if __name__ == "__main__":
    main()
