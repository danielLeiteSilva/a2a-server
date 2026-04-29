import express from 'express';
import { createA2ARouter } from '../protocol/router.js';
import { buildAgentCard, agentMessage, textPart, dataPart, TaskState } from '../protocol/types.js';

const PORT = 3001;
const BASE_URL = `http://localhost:${PORT}`;

const agentCard = buildAgentCard({
  name: 'Calculator Agent',
  description: 'Evaluates arithmetic expressions safely.',
  url: BASE_URL,
  skills: [
    {
      id: 'calculate',
      name: 'Calculate',
      description: 'Evaluate a math expression like "2 + 2" or "(10 * 3) / 5"',
      examples: ['12 * 7', '(100 - 37) / 3', 'sqrt is not supported'],
    },
  ],
});

async function handler(task, store) {
  const userText = extractText(task.history);

  // Only allow digits and basic operators — no eval with arbitrary code
  const safeExpr = userText.replace(/[^0-9+\-*/().\s]/g, '').trim();

  if (!safeExpr) {
    store.setState(task.id, TaskState.COMPLETED,
      agentMessage(textPart('Please send a valid arithmetic expression, e.g. "10 * 3 + 7".')));
    return;
  }

  let result;
  try {
    // Use Function constructor scoped to math operations only
    result = Function(`"use strict"; return (${safeExpr})`)();
    if (!isFinite(result)) throw new Error('Result is not finite');
  } catch {
    store.setState(task.id, TaskState.FAILED,
      agentMessage(textPart(`Could not evaluate: "${safeExpr}"`)));
    return;
  }

  store.addArtifact(task.id, {
    name: 'result',
    parts: [dataPart({ expression: safeExpr, result })],
  });

  store.setState(task.id, TaskState.COMPLETED,
    agentMessage(textPart(`${safeExpr} = ${result}`)));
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
app.use(createA2ARouter(agentCard, handler));

app.listen(PORT, () => {
  console.log(`Calculator Agent running at ${BASE_URL}`);
  console.log(`Agent card: ${BASE_URL}/.well-known/agent.json`);
});
