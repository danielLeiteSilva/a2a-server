#!/usr/bin/env bash
set -e

ROOT="$(cd "$(dirname "$0")" && pwd)"

# Kill any leftover processes on our ports
kill_port() { lsof -ti tcp:"$1" 2>/dev/null | xargs -r kill -9; }
kill_port 3000; kill_port 3001; kill_port 3002

echo "Starting Calculator Agent on :3001..."
node "$ROOT/src/agents/calculatorAgent.js" &
CALC_PID=$!

echo "Starting Weather Agent on :3002..."
node "$ROOT/src/agents/weatherAgent.js" &
WEATHER_PID=$!

echo "Starting Orchestrator on :3000..."
node "$ROOT/src/server.js" &
ORC_PID=$!

# Wait for all three ports to be ready
wait_port() {
  local port=$1 tries=0
  until curl -sf "http://localhost:$port/.well-known/agent.json" > /dev/null 2>&1; do
    tries=$((tries+1))
    [ $tries -ge 20 ] && echo "Timeout waiting for :$port" && exit 1
    sleep 0.3
  done
  echo "  :$port ready"
}

wait_port 3001
wait_port 3002
wait_port 3000

echo ""
echo "All agents are up. Running demo..."
echo ""
node "$ROOT/src/client/demo.js"

echo ""
echo "Shutting down agents..."
kill "$CALC_PID" "$WEATHER_PID" "$ORC_PID" 2>/dev/null || true
