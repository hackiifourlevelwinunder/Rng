const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const axios = require('axios');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*', methods: ['GET', 'POST'] } });

const PORT = process.env.PORT || 3000;
app.use(express.static('public'));

let rounds = {};
let lastRoundId = null;

function roundIdFromDate(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth()+1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;
}

async function fetchRandomNumber() {
  try {
    const res = await axios.post('https://api.random.org/json-rpc/4/invoke', {
      jsonrpc: '2.0',
      method: 'generateIntegers',
      params: {
        apiKey: process.env.RANDOM_API_KEY,
        n: 1,
        min: 0,
        max: 9
      },
      id: 42
    });
    return res.data.result.random.data[0];
  } catch (err) {
    console.error('Error fetching from Random.org:', err.response ? err.response.data : err.message);
    return null;
  }
}

setInterval(async () => {
  const now = new Date();
  const sec = now.getUTCSeconds();
  const id = roundIdFromDate(new Date(now.getTime()));

  if (sec === 1) {
    const rid = id;
    if (!rounds[rid]) {
      const num = await fetchRandomNumber();
      const startedAt = new Date(now.getTime());
      const finalAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours(), now.getUTCMinutes()+1, 0));
      rounds[rid] = { number: num, startedAt, finalAt };
      lastRoundId = rid;
      io.emit('round_event', { type: 'new', roundId: rid, number: num, startedAt: startedAt.toISOString(), finalAt: finalAt.toISOString() });
      console.log(`[${new Date().toISOString()}] GENERATED round ${rid} => ${num}`);
    }
  }

  if (sec === 30) {
    const prevDate = new Date(now.getTime() - 60_000);
    const prevId = roundIdFromDate(prevDate);
    if (rounds[prevId]) {
      io.emit('round_event', { type: 'previous', roundId: prevId, number: rounds[prevId].number, when: now.toISOString() });
      console.log(`[${new Date().toISOString()}] BROADCAST previous ${prevId} => ${rounds[prevId].number}`);
    }
  }

  if (sec === 0) {
    const prevDate = new Date(now.getTime() - 60_000);
    const currRoundId = roundIdFromDate(prevDate);
    if (rounds[currRoundId]) {
      io.emit('round_event', { type: 'final', roundId: currRoundId, number: rounds[currRoundId].number, when: now.toISOString() });
      console.log(`[${new Date().toISOString()}] FINAL ${currRoundId} => ${rounds[currRoundId].number}`);
    }
  }

  io.emit('heartbeat', {
    serverTime: now.toISOString(),
    msToNextFinal: 60000 - (now.getUTCSeconds() * 1000 + now.getUTCMilliseconds())
  });
}, 1000);

io.on('connection', (socket) => {
  console.log('Client connected');
  socket.emit('init', { serverTime: new Date().toISOString() });
});

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});