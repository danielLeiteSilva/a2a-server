// Interactive demo client — talks directly to the Orchestrator Agent
import fetch from 'node-fetch';

const ORCHESTRATOR = process.env.ORCHESTRATOR_URL || 'http://localhost:3000';

async function sendTask(text) {
  console.log(`\n>>> Sending: "${text}"`);

  const sendRes = await fetch(`${ORCHESTRATOR}/tasks/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: { role: 'user', parts: [{ type: 'text', text }] },
    }),
  });

  const { result: created } = await sendRes.json();
  const taskId = created.id;
  console.log(`    Task created: ${taskId} (state: ${created.status.state})`);

  // Poll until terminal state
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 400));
    const pollRes = await fetch(`${ORCHESTRATOR}/tasks/${taskId}`);
    const { result: task } = await pollRes.json();
    const state = task.status.state;

    if (['completed', 'failed', 'canceled', 'input-required'].includes(state)) {
      const lastMsg = task.history.at(-1);
      const reply = lastMsg?.parts?.find((p) => p.type === 'text')?.text ?? '(no text reply)';
      console.log(`    State: ${state}`);
      console.log(`    Reply: ${reply}`);
      if (task.artifacts.length) {
        console.log('    Artifacts:', JSON.stringify(task.artifacts, null, 2));
      }
      return;
    }
  }
  console.log('    Timed out waiting for task completion.');
}

// Discover agent first
const cardRes = await fetch(`${ORCHESTRATOR}/.well-known/agent.json`);
const card = await cardRes.json();
console.log(`Connected to: ${card.name} — ${card.description}`);

// Run demo scenarios
await sendTask('12 * 7 + 3');
await sendTask('What is the weather in Tokyo?');
await sendTask('weather in São Paulo');
await sendTask('Hello, what can you do?');
