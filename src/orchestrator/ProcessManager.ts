import { spawn } from 'child_process';
import { randomUUID } from 'crypto';

export interface ClaudeResponse {
  type: string;
  subtype: string;
  is_error: boolean;
  result: string;
  session_id: string;
  duration_ms: number;
}

export interface AgentProcess {
  sessionId: string;
  name: string;
  systemPrompt: string;
  initialized: boolean;
  busy: boolean; // Prevent concurrent calls to same session
}

export class ProcessManager {
  private agents: Map<string, AgentProcess> = new Map();

  /**
   * Register a new agent with a unique session ID and system prompt.
   */
  registerAgent(name: string, systemPrompt: string): string {
    const sessionId = randomUUID();
    this.agents.set(name, {
      sessionId,
      name,
      systemPrompt,
      initialized: false,
      busy: false,
    });
    return sessionId;
  }

  /**
   * Send a one-off message (not part of any session).
   * Used for stance generation before the main conversation.
   */
  async sendOneOffMessage(message: string): Promise<string> {
    const args = [
      '-p',
      '--output-format', 'json',
      '--model', 'claude-sonnet-4-20250514',
      '--tools', '',
      '--no-session-persistence',
    ];

    const response = await this.executeClaudeCommand(message, args);
    return response.result;
  }

  /**
   * Send multiple one-off messages in parallel using Haiku for speed/cost.
   * Used for urgency evaluation where we need fast, cheap responses.
   */
  async sendParallelOneOffMessages(
    messages: { id: string; prompt: string }[]
  ): Promise<Map<string, string>> {
    const args = [
      '-p',
      '--output-format', 'json',
      '--model', 'claude-haiku-4-5-20251001',
      '--tools', '',
      '--no-session-persistence',
    ];

    const promises = messages.map(async ({ id, prompt }) => {
      try {
        const response = await this.executeClaudeCommand(prompt, args);
        return { id, result: response.result };
      } catch (error) {
        // On failure, return empty string (will be handled as low urgency)
        console.warn(`Urgency eval failed for ${id}: ${(error as Error).message.substring(0, 50)}`);
        return { id, result: '' };
      }
    });

    const results = await Promise.all(promises);

    const resultMap = new Map<string, string>();
    for (const { id, result } of results) {
      resultMap.set(id, result);
    }

    return resultMap;
  }

  /**
   * Send a message to an agent and get their response.
   * Uses --session-id on first call, --resume on subsequent calls.
   */
  async sendMessage(agentName: string, message: string): Promise<string> {
    const agent = this.agents.get(agentName);
    if (!agent) {
      throw new Error(`Agent ${agentName} not registered`);
    }

    // Wait if agent is busy (prevents concurrent session access)
    while (agent.busy) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    agent.busy = true;

    try {
      const args = this.buildArgs(agent);
      const response = await this.executeClaudeCommand(message, args);

      // Mark as initialized after first successful call
      if (!agent.initialized) {
        agent.initialized = true;
      }

      return response.result;
    } finally {
      agent.busy = false;
    }
  }

  private buildArgs(agent: AgentProcess): string[] {
    const args: string[] = [
      '-p',
      '--output-format', 'json',
      '--model', 'claude-sonnet-4-20250514',
      '--tools', '', // Disable all tools
    ];

    if (!agent.initialized) {
      // First call: use --session-id and --system-prompt
      args.push('--session-id', agent.sessionId);
      args.push('--system-prompt', agent.systemPrompt);
    } else {
      // Subsequent calls: use --resume
      args.push('--resume', agent.sessionId);
    }

    return args;
  }

  private async executeClaudeCommand(
    input: string,
    args: string[]
  ): Promise<ClaudeResponse> {
    return new Promise((resolve, reject) => {
      const proc = spawn('claude', args, {
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (data: Buffer) => {
        stdout += data.toString();
      });

      proc.stderr.on('data', (data: Buffer) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`Claude process exited with code ${code}: ${stderr.trim()}`));
          return;
        }

        try {
          const response = JSON.parse(stdout.trim()) as ClaudeResponse;
          if (response.is_error) {
            reject(new Error(`Claude returned error: ${response.result}`));
            return;
          }
          resolve(response);
        } catch (e) {
          // If we got some output but can't parse JSON, try to extract useful info
          if (stdout.trim()) {
            reject(new Error(`Failed to parse Claude response: ${stdout.substring(0, 200)}`));
          } else {
            reject(new Error(`Claude process failed with no output. stderr: ${stderr.trim()}`));
          }
        }
      });

      proc.on('error', (err) => {
        reject(new Error(`Failed to spawn Claude process: ${err.message}`));
      });

      // Send input via stdin
      proc.stdin.write(input);
      proc.stdin.end();
    });
  }

  /**
   * Check if an agent is registered
   */
  hasAgent(name: string): boolean {
    return this.agents.has(name);
  }

  /**
   * Clean up resources
   */
  async shutdown(): Promise<void> {
    this.agents.clear();
  }
}
