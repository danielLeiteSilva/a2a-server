import express from 'express';
import { createA2ARouter } from '../protocol/router.js';
import { buildAgentCard, agentMessage, textPart, dataPart, TaskState } from '../protocol/types.js';

const PORT = 3002;
const BASE_URL = `http://localhost:${PORT}`;

const agentCard = buildAgentCard({
  name: 'Weather Agent',
  description: 'Returns simulated weather data for any city.',
  url: BASE_URL,
  skills: [
    {
      id: 'get_weather',
      name: 'Get Weather',
      description: 'Ask for the weather of a city, e.g. "weather in São Paulo"',
      examples: ['weather in Tokyo', 'What is the weather in Berlin?'],
    },
  ],
});

// Simulated data — replace with a real API (e.g. Open-Meteo) if desired
const MOCK_WEATHER = {
  'são paulo': { temp: 26, condition: 'Partly cloudy', humidity: 72 },
  'tokyo':     { temp: 18, condition: 'Clear',         humidity: 55 },
  'berlin':    { temp: 9,  condition: 'Overcast',      humidity: 80 },
  'new york':  { temp: 14, condition: 'Sunny',         humidity: 60 },
  'london':    { temp: 11, condition: 'Rainy',         humidity: 88 },
};

async function handler(task, store) {
  const userText = extractText(task.history).toLowerCase();

  const city = Object.keys(MOCK_WEATHER).find((c) => userText.includes(c));

  if (!city) {
    store.setState(task.id, TaskState.INPUT_REQUIRED,
      agentMessage(textPart(
        'Which city would you like the weather for? Try: São Paulo, Tokyo, Berlin, New York, or London.'
      )));
    return;
  }

  const data = MOCK_WEATHER[city];

  store.addArtifact(task.id, {
    name: 'weather',
    parts: [dataPart({ city, ...data })],
  });

  store.setState(task.id, TaskState.COMPLETED,
    agentMessage(textPart(
      `Weather in ${capitalize(city)}: ${data.condition}, ${data.temp}°C, humidity ${data.humidity}%.`
    )));
}

function extractText(history) {
  for (const msg of [...history].reverse()) {
    for (const part of msg.parts ?? []) {
      if (part.type === 'text') return part.text;
    }
  }
  return '';
}

function capitalize(str) {
  return str.split(' ').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

const app = express();
app.use(express.json());
app.use(createA2ARouter(agentCard, handler));

app.listen(PORT, () => {
  console.log(`Weather Agent running at ${BASE_URL}`);
  console.log(`Agent card: ${BASE_URL}/.well-known/agent.json`);
});
