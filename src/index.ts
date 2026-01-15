/**
 * FAP Agent Template
 *
 * This is a minimal FAP-compliant agent that you can customize.
 * Replace the TODO sections with your agent's logic.
 */

import express from 'express';
import { createServer } from 'http';
import { FAPAgent } from './fap/agent.js';
import { MyAgentLogic } from './agent-logic.js';
import { config } from './config.js';
import { logger } from './utils/logger.js';

async function main() {
  const app = express();
  const server = createServer(app);

  // Initialize your agent logic
  const agentLogic = new MyAgentLogic();

  // Create FAP-compliant agent
  const fapAgent = new FAPAgent({
    config: config.agent,
    logic: agentLogic,
    server,
  });

  // Mount FAP routes
  app.use('/fap/v1', fapAgent.router);

  // Health check at root (for Docker/K8s)
  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  // Start server
  server.listen(config.port, () => {
    logger.info({ port: config.port }, 'FAP Agent started');
    logger.info({ endpoint: `http://localhost:${config.port}/fap/v1` }, 'FAP endpoint');
  });
}

main().catch((err) => {
  logger.fatal(err, 'Failed to start agent');
  process.exit(1);
});
