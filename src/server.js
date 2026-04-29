import 'dotenv/config';
import express from 'express';
import fetch from 'node-fetch';
import { buildAgentCard, agentMessage, textPart, TaskState } from './protocol/types.js';
import { createA2ARouter } from './protocol/router.js';

const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

// Addresses of sub-agents this orchestrator knows about
const SUB_AGENTS = {
  calculator: process.env.CALCULATOR_AGENT_URL || 'http://localhost:3001',
  weather:    process.env.WEATHER_AGENT_URL    || 'http://localhost:3002',
};

const agentCard = buildAgentCard({
  name: 'Orchestrator Agent',
  description: 'Routes requests to the right specialized sub-agent (calculator or weather).',
  url: BASE_URL,
  skills: [
    { id: 'route', name: 'Route', description: 'Delegates tasks to Calculator or Weather agents.' },
  ],
  capabilities: { streaming: true },
});

// Fetch an agent card to confirm a sub-agent is alive
async function discoverAgent(baseUrl) {
  const res = await fetch(`${baseUrl}/.well-known/agent.json`);
  if (!res.ok) throw new Error(`Agent at ${baseUrl} not reachable`);
  return res.json();
}

// Delegate a task to a sub-agent and poll until done
async function delegateTask(agentUrl, text) {
  const sendRes = await fetch(`${agentUrl}/tasks/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: { role: 'user', parts: [{ type: 'text', text }] },
    }),
  });

  const { result: created } = await sendRes.json();
  const taskId = created.id;

  // Poll until terminal state
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 300));
    const pollRes  = await fetch(`${agentUrl}/tasks/${taskId}`);
    const { result: task } = await pollRes.json();
    const state = task.status.state;

    if (['completed', 'failed', 'canceled', 'input-required'].includes(state)) {
      return task;
    }
  }
  throw new Error('Sub-agent task timed out');
}

async function orchestratorHandler(task, store) {
  const userText = extractText(task.history).toLowerCase();

  // Simple intent detection — swap for an LLM call if you want smarter routing
  const isCalc    = /\d[\d\s+\-*/().]*[\d)]/.test(userText) || userText.includes('calculat');
  const isWeather = userText.includes('weather') || userText.includes('temperatura') || userText.includes('clima');

  let targetUrl;
  let targetName;

  if (isCalc) {
    targetUrl  = SUB_AGENTS.calculator;
    targetName = 'Calculator Agent';
  } else if (isWeather) {
    targetUrl  = SUB_AGENTS.weather;
    targetName = 'Weather Agent';
  } else {
    store.setState(task.id, TaskState.COMPLETED,
      agentMessage(textPart(
        'I can help with math expressions (e.g. "12 * 7") or weather queries (e.g. "weather in Tokyo").'
      )));
    return;
  }

  // Discover sub-agent
  try {
    await discoverAgent(targetUrl);
  } catch {
    store.setState(task.id, TaskState.FAILED,
      agentMessage(textPart(`${targetName} is not reachable. Please start it first.`)));
    return;
  }

  // Capture user text before setState appends agent messages to history
  const originalText = extractText(task.history);

  store.setState(task.id, TaskState.WORKING,
    agentMessage(textPart(`Delegating to ${targetName}...`)));

  const subTask = await delegateTask(targetUrl, originalText);

  // Mirror sub-agent artifacts back
  const lastMsg = subTask.history.at(-1);
  for (const artifact of subTask.artifacts) {
    const { index: _i, ...rest } = artifact;
    store.addArtifact(task.id, rest);
  }

  const terminalOk = ['completed', 'input-required'];
  const finalState = terminalOk.includes(subTask.status.state) ? TaskState.COMPLETED : TaskState.FAILED;
  store.setState(task.id, finalState, lastMsg ? agentMessage(lastMsg.parts) : undefined);
}

function extractText(history) {
  for (const msg of [...history].reverse()) {
    for (const part of msg.parts ?? []) {
      if (part.type === 'text') return part.text;
    }
  }
  return '';
}

const app = express();
app.use(express.json());
app.use(createA2ARouter(agentCard, orchestratorHandler));

// Health check
app.get('/health', (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`Orchestrator Agent running at ${BASE_URL}`);
  console.log(`Agent card: ${BASE_URL}/.well-known/agent.json`);
  console.log(`Sub-agents: calculator=${SUB_AGENTS.calculator}  weather=${SUB_AGENTS.weather}`);
});
