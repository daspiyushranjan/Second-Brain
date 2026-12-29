export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogContext {
  module?: string;
  agent?: string;
  userId?: string;
  eventId?: string;
  action?: string;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

class Logger {
  private formatMessage(level: LogLevel, message: string, context?: LogContext): string {
    const timestamp = new Date().toISOString();
    const contextStr = context && Object.keys(context).length > 0 ? ` | Context: ${JSON.stringify(context)}` : "";
    return `[${timestamp}] [${level.toUpperCase()}] ${message}${contextStr}`;
  }

  debug(message: string, context?: LogContext): void {
    if (process.env.NODE_ENV !== "production") {
      console.debug(this.formatMessage("debug", message, context));
    }
  }

  info(message: string, context?: LogContext): void {
    console.info(this.formatMessage("info", message, context));
  }

  warn(message: string, context?: LogContext): void {
    console.warn(this.formatMessage("warn", message, context));
  }

  error(message: string, error?: unknown, context?: LogContext): void {
    const errorDetails = error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : { raw: error };
    const mergedContext = { ...context, error: errorDetails };
    console.error(this.formatMessage("error", message, mergedContext));
  }
}

export const logger = new Logger();
