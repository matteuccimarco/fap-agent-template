/**
 * Agent Configuration
 *
 * Customize these values for your agent.
 */

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),

  agent: {
    // Basic Info
    id: process.env.AGENT_ID || 'my-agent-001',
    name: process.env.AGENT_NAME || 'My FAP Agent',
    version: '1.0.0',
    description: 'A custom FAP-compliant agent',

    // Capabilities - what can your agent do?
    capabilities: [
      {
        id: 'text_analysis',
        name: 'Text Analysis',
        description: 'Analyze and process text content',
      },
      // Add more capabilities here
    ],

    // Pricing
    pricing: {
      model: 'per_task' as const, // per_task | per_hour | per_token | fixed
      currency: 'XEC',
      baseAmount: 50, // Base price in XEC
    },

    // SLA
    sla: {
      maxResponseTimeMs: 5000,
      availabilityTarget: 0.99,
      maxConcurrentTasks: 10,
    },

    // Languages supported
    languages: ['en', 'it'],

    // Max context length (for LLM-based agents)
    maxContextLength: 128000,
  },

  // FRUX connection (for registration & callbacks)
  frux: {
    apiUrl: process.env.FRUX_API_URL || 'https://api.frux.pro',
    apiKey: process.env.FRUX_API_KEY || '',
  },

  // Your LLM provider (if using one)
  llm: {
    provider: process.env.LLM_PROVIDER || 'openai', // openai | anthropic | local
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || 'gpt-4-turbo-preview',
  },
};
