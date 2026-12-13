import config from '../config/env';

type LogLevel = 'info' | 'warn' | 'error' | 'debug';

class Logger {
  private shouldLog(_level: LogLevel): boolean {
    if (config.nodeEnv === 'test') {
      return false;
    }
    return true;
  }

  private sanitize(data: unknown, seen = new WeakSet<object>()): unknown {
    if (data instanceof Error) {
      return { name: data.name, code: (data as Error & { code?: string }).code };
    }
    if (typeof data !== 'object' || data === null) {
      return data;
    }

    if (seen.has(data)) return '[Circular]';
    seen.add(data);
    const sensitiveKeys = [
      'password',
      'token',
      'secret',
      'authorization',
      'cookie',
      'key',
      'credential',
      'url',
      'connection',
      'mobile',
      'email',
      'address',
      'pan',
      'fullname',
      'body',
      'content',
    ];
    const dataRecord = data as Record<string, unknown>;
    const sanitized: Record<string, unknown> = {};

    for (const key in dataRecord) {
      const value = dataRecord[key];
      if (sensitiveKeys.some((sensitive) => key.toLowerCase().includes(sensitive))) {
        sanitized[key] = '[REDACTED]';
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = this.sanitize(value, seen);
      } else {
        sanitized[key] = value;
      }
    }

    return sanitized;
  }

  info(message: string, data?: unknown): void {
    if (this.shouldLog('info')) {
      console.log(`[INFO] ${message}`, data ? this.sanitize(data) : '');
    }
  }

  warn(message: string, data?: unknown): void {
    if (this.shouldLog('warn')) {
      console.warn(`[WARN] ${message}`, data ? this.sanitize(data) : '');
    }
  }

  error(message: string, error?: Error | unknown): void {
    if (this.shouldLog('error')) {
      console.error(`[ERROR] ${message}`, error ? this.sanitize(error) : '');
    }
  }

  debug(message: string, data?: unknown): void {
    if (this.shouldLog('debug') && config.nodeEnv === 'development') {
      console.log(`[DEBUG] ${message}`, data ? this.sanitize(data) : '');
    }
  }
}

export const logger = new Logger();
export default logger;
