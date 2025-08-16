// bot.js
const TelegramBot = require('node-telegram-bot-api');
const express = require('express');
const { Server } = require('socket.io');
const http = require('http');

const BOT_TOKEN = 'YOUR_BOT_TOKEN_HERE';
const bot = new TelegramBot(BOT_TOKEN, {polling: true});

// Express server for web API
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(express.json());

// In-memory match data
let currentMatch = {
  isLive: false,
  team1: 'Team Vijay',
  team2: 'Team Radar',
  toss: null,
  batting: null,
  bowling: null,
  innings: 1,
  currentBatsman: null,
  currentBowler: null,
  score: 0,
  wickets: 0,
  overs: 0,
  balls: 0,
  lastBall: null,
  matchId: Date.now(),
  players: {
    'Team Vijay': ['Ayush', 'G/K', 'Spyder', 'asad', 'Niggesh', 'Davinder', 'झिंग सा सुलेमी', 'Tahila McGrath'],
    'Team Radar': ['Linux X Modder', 'Ganesh', 'Prateek', 'Kichak', 'Praagy', 'BlueBoi', 'Dhruv']
  },
  batsmen: [],
  bowlers: [],
  partnership: { runs: 0, balls: 0 }
};

// Authorized scorers (team captains + official scorer)
const authorizedUsers = {
  'Vijaysai_18': 'Team Vijay',
  'Aakash181': 'Team Radar', 
  'Shaurya7781': 'Team Alpha',
  'Untold17000': 'Team Untold Powers',
  'btc_scorer': 'Official'
};

// Bot Commands

// Start command
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  const username = msg.from.username;
  const isAuthorized = authorizedUsers[username];
  
  const message = `
🏏 **BTC S2 Hand Cricket Bot**

${isAuthorized ? 
`✅ Authorized as: ${isAuthorized}

**Scorer Commands:**
🏁 /newmatch - Start new match
🎲 /toss - Flip coin for toss
🏏 /bat [0-6] - Play batting shot (0 = dot ball)
🎳 /bowl [0-6] - Bowl delivery
📊 /score - Current match status
🔄 /switch - Switch innings
🏁 /endmatch - End current match` :
`ℹ️ **Viewer Mode**
📊 /score - View live match
👥 /teams - View team lineups`}

🎮 **How to Play Hand Cricket:**
• Batsman chooses 0-6 (0 = dot ball, safe)
• Bowler chooses 0-6  
• Same number = OUT! (except 0-0 = dot ball)
• Different numbers = Runs scored
• 5 overs per side (30 balls)

**Special Rule:** 0 vs 0 = Dot ball (no runs, not out)
  `;
  
  bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
});

// New match command
bot.onText(/\/newmatch (.+) vs (.+)/, (msg, match) => {
  const chatId = msg.chat.id;
  const username = msg.from.username;
  
  if (!authorizedUsers[username]) {
    bot.sendMessage(chatId, '❌ Only authorized scorers can start matches');
    return;
  }
  
  currentMatch = {
    ...currentMatch,
    isLive: true,
    team1: match[1].trim(),
    team2: match.trim(),
    toss: null,
    batting: null,
    score: 0,
    wickets: 0,
    overs: 0,
    balls: 0,
    matchId: Date.now(),
    batsmen: [],
    bowlers: []
  };
  
  const message = `
🚀 **NEW MATCH STARTED!**

🏏 ${currentMatch.team1} vs ${currentMatch.team2}
📅 ${new Date().toLocaleDateString()}
⏰ 5 Overs per side

🎲 Use /toss to decide who bats first!
  `;
  
  bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
  broadcastToWebsite();
});

// Toss command
bot.onText(/\/toss/, (msg) => {
  const chatId = msg.chat.id;
  const username = msg.from.username;
  
  if (!authorizedUsers[username] || !currentMatch.isLive) {
    bot.sendMessage(chatId, '❌ Not authorized or no match in progress');
    return;
  }
  
  const tossWinner = Math.random() > 0.5 ? currentMatch.team1 : currentMatch.team2;
  currentMatch.toss = tossWinner;
  // For simplicity, toss winner always bats first
  currentMatch.batting = tossWinner;
  currentMatch.bowling = tossWinner === currentMatch.team1 ? currentMatch.team2 : currentMatch.team1;
  
  const message = `
🪙 **TOSS RESULT**

🏆 ${tossWinner} won the toss!
🏏 ${currentMatch.batting} will bat first
🎳 ${currentMatch.bowling} will bowl first

Players can now start playing!
Use /bat [0-6] and /bowl [0-6]
Remember: 0 vs 0 = dot ball (safe!)
  `;
  
  bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
  broadcastToWebsite();
});

// Batting command (now includes 0)
let pendingBatShot = null;
bot.onText(/\/bat ([0-6])/, (msg, match) => {
  const chatId = msg.chat.id;
  const username = msg.from.username;
  const shot = parseInt(match[1]);
  
  if (!currentMatch.isLive || !currentMatch.batting) {
    bot.sendMessage(chatId, '❌ No live match or toss not done');
    return;
  }
  
  pendingBatShot = { shot, username, chatId };
  
  const shotDisplay = shot === 0 ? 'Defensive (0)' : shot.toString();
  bot.sendMessage(chatId, `🏏 Batsman played: **${shotDisplay}**\nWaiting for bowler...`, 
    { parse_mode: 'Markdown' });
  
  // Auto-notify for bowler (if needed)
  setTimeout(() => {
    if (pendingBatShot) {
      bot.sendMessage(chatId, '🎳 Bowler, use /bowl [0-6] to complete the delivery!');
    }
  }, 5000);
});

// Bowling command (now includes 0)
bot.onText(/\/bowl ([0-6])/, (msg, match) => {
  const chatId = msg.chat.id;
  const username = msg.from.username;
  const delivery = parseInt(match[1]);
  
  if (!pendingBatShot) {
    bot.sendMessage(chatId, '❌ No batting shot to respond to! Batsman use /bat first');
    return;
  }
  
  // Process the ball
  const batShot = pendingBatShot.shot;
  let runs = 0;
  let isOut = false;
  let ballResult = '';
  
  // Special case: 0 vs 0 = dot ball (not out)
  if (batShot === 0 && delivery === 0) {
    ballResult = '⚪ **DOT BALL!** (Bat: 0, Bowl: 0) - Safe play!';
  }
  // Normal out rule: same numbers (except 0-0)
  else if (batShot === delivery && batShot !== 0) {
    isOut = true;
    ballResult = `🚨 **WICKET!** Same numbers (${batShot}) - OUT!`;
    currentMatch.wickets++;
  }
  // Runs scored
  else {
    runs = batShot;
    ballResult = `✅ **${runs} RUN${runs !== 1 ? 'S' : ''}!** (Bat: ${batShot}, Bowl: ${delivery})`;
    currentMatch.score += runs;
    
    if (runs === 0) {
      ballResult = '⚪ **DOT BALL!** No runs scored';
    }
  }
  
  currentMatch.balls++;
  currentMatch.lastBall = ballResult;
  const oversBalls = `${Math.floor(currentMatch.balls/6)}.${currentMatch.balls%6}`;
  
  const message = `
🎯 **BALL RESULT**

${ballResult}

📊 **Current Score:**
${currentMatch.batting}: ${currentMatch.score}/${currentMatch.wickets} (${oversBalls}/5.0 overs)

${currentMatch.balls >= 30 || currentMatch.wickets >= 7 ? 
  '🔄 **INNINGS COMPLETE!** Use /switch for next innings' : 
  '🏏 Next ball - Batsman use /bat [0-6]'}
  `;
  
  bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
  
  // Clear pending shot
  pendingBatShot = null;
  
  // Broadcast to website
  broadcastToWebsite();
});

// Score status command
bot.onText(/\/score/, (msg) => {
  const chatId = msg.chat.id;
  
  if (!currentMatch.isLive) {
    bot.sendMessage(chatId, '❌ No live match in progress');
    return;
  }
  
  const oversBalls = `${Math.floor(currentMatch.balls/6)}.${currentMatch.balls%6}`;
  const runRate = currentMatch.balls > 0 ? (currentMatch.score / (currentMatch.balls/6)).toFixed(2) : '0.00';
  
  const message = `
📊 **LIVE MATCH STATUS**

🏏 **${currentMatch.team1} vs ${currentMatch.team2}**

${currentMatch.innings === 1 ? '1st' : '2nd'} Innings:
🎯 ${currentMatch.batting}: ${currentMatch.score}/${currentMatch.wickets} (${oversBalls}/5.0 overs)
⚡ Run Rate: ${runRate}

🎳 Bowling: ${currentMatch.bowling}

${pendingBatShot ? '⏳ Waiting for bowler...' : '🏏 Ready for next ball (0-6)'}

💡 Remember: 0 vs 0 = dot ball (safe)
  `;
  
  bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
});

// Switch innings
bot.onText(/\/switch/, (msg) => {
  const chatId = msg.chat.id;
  const username = msg.from.username;
  
  if (!authorizedUsers[username] || currentMatch.innings !== 1) {
    bot.sendMessage(chatId, '❌ Not authorized or not ready for 2nd innings');
    return;
  }
  
  // Switch teams
  const team1Score = `${currentMatch.score}/${currentMatch.wickets}`;
  const team1Total = currentMatch.score;
  currentMatch.innings = 2;
  const temp = currentMatch.batting;
  currentMatch.batting = currentMatch.bowling;
  currentMatch.bowling = temp;
  currentMatch.score = 0;
  currentMatch.wickets = 0;
  currentMatch.balls = 0;
  
  const target = team1Total + 1;
  
  const message = `
🔄 **INNINGS BREAK**

1st Innings: ${currentMatch.bowling} scored ${team1Score}

🎯 **TARGET:** ${target} runs
🏏 ${currentMatch.batting} needs ${target} runs in 30 balls

**2nd Innings Starting!**
Use /bat [0-6] and /bowl [0-6]
  `;
  
  bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
  broadcastToWebsite();
});

// End match
bot.onText(/\/endmatch/, (msg) => {
  const chatId = msg.chat.id;
  const username = msg.from.username;
  
  if (!authorizedUsers[username]) {
    bot.sendMessage(chatId, '❌ Not authorized');
    return;
  }
  
  currentMatch.isLive = false;
  
  bot.sendMessage(chatId, `
🏁 **MATCH ENDED**

Final Result will be updated on the website!
Thanks for following BTC S2! 🏏

Use /newmatch to start next game.
  `, { parse_mode: 'Markdown' });
  
  broadcastToWebsite();
});

// Rest of the code remains the same...
// (broadcastToWebsite, WebSocket, REST API, etc.)

// Broadcast to website via WebSocket
function broadcastToWebsite() {
  const matchData = {
    ...currentMatch,
    lastUpdated: new Date().toISOString()
  };
  
  io.emit('matchUpdate', matchData);
  
  console.log('📡 Broadcasted to website:', {
    score: `${matchData.score}/${matchData.wickets}`,
    overs: `${Math.floor(matchData.balls/6)}.${matchData.balls%6}`,
    isLive: matchData.isLive
  });
}

// WebSocket connection for website
io.on('connection', (socket) => {
  console.log('🌐 Website connected');
  socket.emit('matchUpdate', currentMatch);
  
  socket.on('disconnect', () => {
    console.log('🌐 Website disconnected');
  });
});

// REST API for website
app.get('/api/match', (req, res) => {
  res.json(currentMatch);
});

// Health check for Codespaces
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', uptime: process.uptime() });
});

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 BTC S2 Bot Server running on port ${PORT}`);
  console.log('📱 Telegram bot active');
  console.log('🌐 WebSocket ready for live updates');
});
