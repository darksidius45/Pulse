#!/usr/bin/env bash
# Запуск Pulse в Docker одной командой:
#   ./start.sh
# Порт можно сменить: PORT=8080 ./start.sh
# Если huggingface.co недоступен: PULSE_MODELS_HOST=https://hf-mirror.com/ ./start.sh
set -euo pipefail
cd "$(dirname "$0")"

export PORT="${PORT:-3000}"

# Адрес компьютера в локальной сети — его увидят телефоны в QR-коде.
detect_ip() {
  if [ "$(uname)" = "Darwin" ]; then
    for i in en0 en1 en2 en3; do
      ip=$(ipconfig getifaddr "$i" 2>/dev/null || true)
      if [ -n "$ip" ]; then echo "$ip"; return; fi
    done
  fi
  if command -v ip >/dev/null 2>&1; then
    ip route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i == "src") { print $(i + 1); exit }}'
    return
  fi
  hostname -I 2>/dev/null | awk '{print $1}'
}

if [ -z "${PUBLIC_URL:-}" ]; then
  IP="$(detect_ip)"
  export PUBLIC_URL="http://${IP:-localhost}:${PORT}"
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker не запущен. Запустите Docker Desktop и повторите." >&2
  exit 1
fi

echo "Собираем и запускаем Pulse (первая сборка скачивает модель, ~120 МБ)…"
docker compose up -d --build

printf "Ждём, пока сервер поднимется"
for _ in $(seq 1 60); do
  if curl -fsS "http://localhost:${PORT}/api/health" >/dev/null 2>&1; then
    echo
    echo
    echo "Pulse работает: ${PUBLIC_URL}"
    echo "Откройте этот адрес на компьютере, подключённом к проектору. Телефоны должны быть в той же сети."
    echo "Остановить: docker compose down"
    exit 0
  fi
  printf "."
  sleep 1
done
echo
echo "Сервер не ответил за минуту. Логи: docker compose logs pulse" >&2
exit 1
